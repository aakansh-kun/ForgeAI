"""Phase 5 — Critic + TargetedOptimizer.

The Critic analyzes failure patterns.
The Optimizer applies surgical patches to agent definition — never full regeneration.
Max 3 optimization iterations enforced.
"""
from __future__ import annotations

import json
import logging
import re
from pathlib import Path

from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.models import (
    Agent, AgentVersion, EvaluationResult, FactoryRun, Iteration, OptimizationChange,
)
from app.llm.base import LLMProviderError
from app.llm.gateway import LLMGateway
from app.prompts.evaluation import critic_optimizer as opt_prompts
from app.schemas.agent import AgentDefinitionSchema
from app.schemas.evaluation import TargetedChangePlan, OptimizationChangeSchema
from app.schemas.llm import LLMRequest
from app.services.intake_service import IntakeError

logger = logging.getLogger(__name__)

MAX_OPTIMIZATION_ITERATIONS = 3

# Retrieval parameter bounds
_TOP_K_MIN = 3
_TOP_K_MAX = 15
_THRESHOLD_MIN = 0.3
_THRESHOLD_MAX = 0.8


class Critic:
    """Analyzes failure patterns from evaluation results."""

    def analyze(
        self,
        failed_results: list[EvaluationResult],
        iteration_number: int,
        factory_run_id: str,
    ) -> TargetedChangePlan:
        """Group failures by category and build a change plan."""
        if not failed_results:
            return TargetedChangePlan(
                iteration_number=iteration_number,
                changes=[],
                failure_summary={},
                primary_failure_category=None,
            )

        # Count failures by category
        category_counts: dict[str, list[EvaluationResult]] = {}
        for r in failed_results:
            cat = r.failure_category or "unknown"
            category_counts.setdefault(cat, []).append(r)

        # Remove non-actionable
        category_counts.pop("evaluation_error", None)
        category_counts.pop("unknown", None)

        if not category_counts:
            return TargetedChangePlan(
                iteration_number=iteration_number,
                changes=[],
                failure_summary={k: len(v) for k, v in category_counts.items()},
                primary_failure_category=None,
            )

        # Pick the dominant failure category
        primary_cat = max(category_counts, key=lambda k: len(category_counts[k]))
        primary_cases = category_counts[primary_cat]

        # Build change description from failure evidence
        change = OptimizationChangeSchema(
            factory_run_id=factory_run_id,
            iteration_number=iteration_number,
            failure_category=primary_cat,
            target_component=self._target_for_category(primary_cat),
            parameter_or_section=self._param_for_category(primary_cat),
            reason=f"{len(primary_cases)} cases failed due to {primary_cat}",
            expected_effect=self._expected_effect(primary_cat),
            old_value=None,
            new_value=None,
        )

        return TargetedChangePlan(
            iteration_number=iteration_number,
            changes=[change],
            failure_summary={k: len(v) for k, v in category_counts.items()},
            primary_failure_category=primary_cat,
        )

    def _target_for_category(self, category: str) -> str:
        mapping = {
            "retrieval_miss": "retrieval",
            "hallucination": "system_prompt",
            "wrong_refusal": "system_prompt",
            "prompt_defect": "system_prompt",
        }
        return mapping.get(category, "system_prompt")

    def _param_for_category(self, category: str) -> str:
        mapping = {
            "retrieval_miss": "top_k",
            "hallucination": "grounding_instruction",
            "wrong_refusal": "must_answer_topics",
            "prompt_defect": "behavior_instruction",
        }
        return mapping.get(category, "system_prompt")

    def _expected_effect(self, category: str) -> str:
        effects = {
            "retrieval_miss": "More relevant chunks retrieved; fewer unanswered questions.",
            "hallucination": "Agent restricts claims to retrieved evidence only.",
            "wrong_refusal": "Agent answers questions within documented scope.",
            "prompt_defect": "Agent follows behavioral instructions more closely.",
        }
        return effects.get(category, "Improved behavior.")


class TargetedOptimizer:
    """Applies surgical patches to agent definition. Never regenerates fully."""

    def __init__(
        self,
        settings: Settings | None = None,
        gateway: LLMGateway | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.gateway = gateway or LLMGateway(self.settings)

    async def apply_patch(
        self,
        db: Session,
        run: FactoryRun,
        agent: Agent,
        change_plan: TargetedChangePlan,
        failed_results: list[EvaluationResult],
    ) -> Agent:
        """Apply the targeted patch, create a new AgentVersion, return updated agent."""
        if not change_plan.changes:
            logger.info("No changes to apply for iteration %d", change_plan.iteration_number)
            return agent

        definition = AgentDefinitionSchema.model_validate(agent.definition)
        old_definition = agent.definition.copy()

        change = change_plan.changes[0]
        new_definition_dict = await self._apply_one_change(
            db=db,
            run=run,
            agent=agent,
            definition=definition,
            change=change,
            failed_results=failed_results,
        )

        # Bump version
        current_v = int(re.sub(r"[^0-9]", "", agent.version) or "1")
        new_version = f"v{current_v + 1}"

        # Save AgentVersion (preserve old)
        old_av = AgentVersion(
            agent_id=agent.id,
            version=agent.version,
            definition=old_definition,
            change_summary=f"Preserved before optimization iteration {change_plan.iteration_number}",
        )
        db.add(old_av)

        # Update agent in-place
        agent.version = new_version
        agent.definition = new_definition_dict
        agent.updated_at = __import__("datetime").datetime.now(__import__("datetime").timezone.utc)

        # Persist optimization change record
        oc = OptimizationChange(
            factory_run_id=run.id,
            iteration_number=change_plan.iteration_number,
            failure_category=change.failure_category,
            target_component=change.target_component,
            parameter_or_section=change.parameter_or_section,
            old_value=change.old_value,
            new_value=change.new_value,
            reason=change.reason,
            expected_effect=change.expected_effect,
        )
        db.add(oc)
        db.commit()
        db.refresh(agent)

        # Write artifact
        self._write_artifact(run, agent)

        logger.info(
            "Applied optimization patch: %s.%s → agent now %s",
            change.target_component, change.parameter_or_section, new_version,
        )
        return agent

    async def _apply_one_change(
        self,
        db: Session,
        run: FactoryRun,
        agent: Agent,
        definition: AgentDefinitionSchema,
        change: OptimizationChangeSchema,
        failed_results: list[EvaluationResult],
    ) -> dict:
        """Apply a single targeted change and return the new definition dict."""
        def_dict = definition.model_dump(mode="json")

        if change.target_component == "retrieval":
            return self._patch_retrieval(def_dict, change, failed_results)
        else:
            return await self._patch_system_prompt(db, run, def_dict, change, failed_results)

    def _patch_retrieval(
        self,
        def_dict: dict,
        change: OptimizationChangeSchema,
        failed_results: list[EvaluationResult],
    ) -> dict:
        """Increase top_k and/or lower threshold to retrieve more chunks."""
        retrieval = def_dict.get("retrieval", {})
        old_top_k = retrieval.get("top_k", 5)
        old_threshold = retrieval.get("similarity_threshold", 0.6)

        # Gradually increase top_k
        new_top_k = min(_TOP_K_MAX, old_top_k + 3)
        # Slightly lower threshold to be more inclusive
        new_threshold = max(_THRESHOLD_MIN, old_threshold - 0.05)

        change.old_value = {"top_k": old_top_k, "similarity_threshold": old_threshold}
        change.new_value = {"top_k": new_top_k, "similarity_threshold": round(new_threshold, 2)}

        retrieval["top_k"] = new_top_k
        retrieval["similarity_threshold"] = round(new_threshold, 2)
        def_dict["retrieval"] = retrieval

        logger.info("Retrieval patch: top_k %d→%d, threshold %.2f→%.2f", old_top_k, new_top_k, old_threshold, new_threshold)
        return def_dict

    async def _patch_system_prompt(
        self,
        db: Session,
        run: FactoryRun,
        def_dict: dict,
        change: OptimizationChangeSchema,
        failed_results: list[EvaluationResult],
    ) -> dict:
        """Use LLM to patch a specific section of the system prompt."""
        behavior = def_dict.get("behavior", {})
        old_system_prompt = behavior.get("system_prompt", "")

        # Build examples text
        failure_examples = "\n".join(
            f"Q: {r.evaluation.question if hasattr(r, 'evaluation') else 'unknown'}\nA: {(r.agent_response or '')[:200]}\nIssue: {r.failure_explanation or ''}"
            for r in failed_results[:3]
        ) if failed_results else "No examples available."

        # Map failure category to patch instruction
        patch_instruction = self._build_patch_instruction(change.failure_category, failed_results)

        req = LLMRequest(
            system_prompt=opt_prompts.OPTIMIZER_SYSTEM_PROMPT,
            user_prompt=opt_prompts.build_optimizer_patch_prompt(
                section_name=change.parameter_or_section,
                current_section_text=old_system_prompt[:2000],
                patch_instruction=patch_instruction,
                failure_examples=failure_examples,
            ),
            temperature=0.3,
            max_tokens=2048,
            factory_run_id=run.id,
        )

        try:
            resp = await self.gateway.generate(req, db=db)
            new_system_prompt = resp.content.strip()
            if len(new_system_prompt) < 50:
                # Too short, use original with appended note
                new_system_prompt = old_system_prompt + f"\n\n[OPTIMIZATION NOTE: {patch_instruction}]"

            change.old_value = {"system_prompt_length": len(old_system_prompt)}
            change.new_value = {"system_prompt_length": len(new_system_prompt)}

            behavior["system_prompt"] = new_system_prompt
            def_dict["behavior"] = behavior
        except (LLMProviderError, Exception) as exc:
            logger.warning("System prompt patch LLM call failed: %s. Applying rule-based patch.", exc)
            # Fallback: append a targeted instruction
            appended = self._build_appended_instruction(change.failure_category)
            behavior["system_prompt"] = old_system_prompt + "\n\n" + appended
            def_dict["behavior"] = behavior

        return def_dict

    def _build_patch_instruction(self, failure_category: str, failed_results: list[EvaluationResult]) -> str:
        instructions = {
            "hallucination": (
                "Strengthen the grounding requirement. Add an explicit instruction: "
                "'You MUST only make claims that are directly supported by the retrieved evidence. "
                "If a fact is not in the evidence, do not state it. Never extrapolate beyond what the evidence says.'"
            ),
            "wrong_refusal": (
                "Relax the refusal conditions. The agent is refusing questions it should answer. "
                "Add: 'When relevant evidence is retrieved, prefer answering the question using that evidence "
                "rather than refusing. Only refuse if the question is clearly outside your documented scope.'"
            ),
            "prompt_defect": (
                "Clarify the behavioral instruction. Add a specific, concrete instruction about how to handle "
                "the question type that is failing. Be explicit about expected output format and content."
            ),
        }
        return instructions.get(failure_category, "Review and improve the relevant instruction section.")

    def _build_appended_instruction(self, failure_category: str) -> str:
        appended = {
            "hallucination": "IMPORTANT: Only state facts that are directly present in the retrieved evidence. Do not infer, extrapolate, or add information beyond what the evidence explicitly states.",
            "wrong_refusal": "IMPORTANT: When the retrieved evidence contains relevant information, use it to answer the question. Do not refuse questions that can be answered from the available evidence.",
            "prompt_defect": "IMPORTANT: Follow the instructions above precisely. Apply the stated rules consistently to every response.",
        }
        return appended.get(failure_category, "IMPORTANT: Follow all instructions carefully and consistently.")

    def _write_artifact(self, run: FactoryRun, agent: Agent) -> None:
        try:
            path = Path(self.settings.runs_dir) / run.run_code / "agent"
            path.mkdir(parents=True, exist_ok=True)
            (path / f"agent_{agent.version}.json").write_text(
                json.dumps(agent.definition, indent=2, default=str)
            )
        except Exception as exc:
            logger.warning("Could not write agent version artifact: %s", exc)
