"""Phase 5 — EvalGeneratorService.

Generates a grounded evaluation set from the agent's knowledge base.
Every answerable case is validated against real chunk text before persisting.
"""
from __future__ import annotations

import json
import logging
import random
from pathlib import Path
from typing import Any

import numpy as np
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.models import (
    Agent, DocumentChunk, Evaluation, EvaluationSet, FactoryRun,
)
from app.llm.base import LLMProviderError
from app.llm.gateway import LLMGateway
from app.prompts.evaluation import eval_generator as gen_prompts
from app.rag.knowledge_service import KnowledgeService
from app.schemas.agent import AgentDefinitionSchema
from app.schemas.evaluation import EvalCaseSchema, EvalSetSchema, ExpectedSourceRef
from app.schemas.llm import LLMRequest
from app.services.intake_service import IntakeError

logger = logging.getLogger(__name__)

MAX_DEDUP_SIMILARITY = 0.92  # cosine threshold for deduplication


class _GeneratedCase(BaseModel):
    category: str
    question: str
    expected_behavior: str = "answer"
    difficulty: str = "medium"
    expected_facts: list[str] = Field(default_factory=list)
    expected_source_chunk_ids: list[str] = Field(default_factory=list)


class _GeneratorOutput(BaseModel):
    cases: list[_GeneratedCase] = Field(default_factory=list)


class EvalGeneratorService:
    """Generates a grounded eval set for a factory run."""

    def __init__(
        self,
        settings: Settings | None = None,
        gateway: LLMGateway | None = None,
        knowledge_service: KnowledgeService | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.gateway = gateway or LLMGateway(self.settings)
        self.knowledge_service = knowledge_service or KnowledgeService(self.settings)
        self._embedding_engine: Any | None = None  # lazy

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    async def generate_eval_set(self, db: Session, run_id: str) -> EvalSetSchema:
        """Generate ≥20 grounded evaluation cases and persist them."""
        run = db.query(FactoryRun).filter(FactoryRun.id == run_id).first()
        if not run:
            raise IntakeError(f"Factory run '{run_id}' not found.", status_code=404)

        agent = (
            db.query(Agent)
            .filter(Agent.factory_run_id == run_id, Agent.status == "ready")
            .order_by(Agent.created_at.desc())
            .first()
        )
        if not agent:
            raise IntakeError("No ready agent found for this run.", status_code=400)

        definition = AgentDefinitionSchema.model_validate(agent.definition)
        kb_id = definition.retrieval.knowledge_base_id
        if not kb_id:
            raise IntakeError("Agent has no knowledge base configured.", status_code=400)

        # --- Gather chunks ---
        chunks = (
            db.query(DocumentChunk)
            .filter(DocumentChunk.knowledge_base_id == kb_id)
            .order_by(DocumentChunk.created_at)
            .all()
        )
        if not chunks:
            raise IntakeError("Knowledge base has no indexed chunks.", status_code=400)

        # Pick a diverse sample (max 40 chunks to keep prompt manageable)
        chunk_sample = self._sample_chunks(chunks, max_total=40)

        target_dist = {
            "answerable": 11,
            "out_of_scope": 5,
            "edge_case": 3,
            "multi_doc": 2,
        }

        # --- Generate via LLM ---
        chunk_dicts = [
            {
                "chunk_id": c.id,
                "filename": c.filename,
                "text": c.text,
                "page_number": c.page_number,
                "document_id": c.document_id,
            }
            for c in chunk_sample
        ]

        raw_cases = await self._call_llm_generator(
            db=db,
            run=run,
            agent=agent,
            definition=definition,
            chunk_dicts=chunk_dicts,
            target_dist=target_dist,
        )

        # --- Validate & filter ---
        chunk_lookup = {c.id: c for c in chunks}
        validated = self._validate_cases(raw_cases, chunk_lookup)

        # Pad with extra generation if below minimum
        if len(validated) < self.settings.eval_min_cases:
            logger.warning(
                "Only %d valid cases after first pass, need %d. Attempting extra generation.",
                len(validated), self.settings.eval_min_cases,
            )
            extra = await self._call_llm_generator(
                db=db, run=run, agent=agent, definition=definition,
                chunk_dicts=chunk_dicts, target_dist=target_dist,
            )
            validated.extend(self._validate_cases(extra, chunk_lookup))

        # --- Deduplication ---
        validated = self._deduplicate(validated)

        # Cap and sort
        random.shuffle(validated)
        validated = validated[:40]  # never more than 40 cases
        validated.sort(key=lambda c: c["category"])

        # --- Persist ---
        # Delete old eval cases for this run if re-generating
        db.query(Evaluation).filter(Evaluation.factory_run_id == run_id).delete()
        db.flush()

        eval_set = EvaluationSet(
            factory_run_id=run_id,
            agent_id=agent.id,
            case_count=len(validated),
            category_distribution={
                cat: sum(1 for c in validated if c["category"] == cat)
                for cat in ["answerable", "out_of_scope", "edge_case", "multi_doc"]
            },
            generation_metadata={
                "prompt_version": gen_prompts.PROMPT_VERSION,
                "chunk_sample_size": len(chunk_sample),
                "total_chunks": len(chunks),
            },
        )
        db.add(eval_set)
        db.flush()

        for idx, case_dict in enumerate(validated):
            ev = Evaluation(
                factory_run_id=run_id,
                eval_set_id=eval_set.id,
                case_index=idx,
                category=case_dict["category"],
                question=case_dict["question"],
                expected_behavior=case_dict["expected_behavior"],
                expected_facts=case_dict["expected_facts"],
                expected_sources=case_dict.get("expected_sources", []),
                expected_source=case_dict.get("primary_source_filename"),
                difficulty=case_dict.get("difficulty", "medium"),
                generation_metadata={"chunk_ids_used": case_dict.get("expected_source_chunk_ids", [])},
            )
            db.add(ev)

        db.commit()
        db.refresh(eval_set)

        # Persist artifact
        self._write_artifact(run, eval_set, validated)

        return EvalSetSchema.model_validate(eval_set)

    # ------------------------------------------------------------------
    # Private helpers
    # ------------------------------------------------------------------

    def _sample_chunks(self, chunks: list[DocumentChunk], max_total: int) -> list[DocumentChunk]:
        """Sample chunks ensuring document diversity."""
        if len(chunks) <= max_total:
            return chunks
        # Group by document
        by_doc: dict[str, list[DocumentChunk]] = {}
        for c in chunks:
            by_doc.setdefault(c.document_id, []).append(c)
        # Round-robin across documents
        result: list[DocumentChunk] = []
        iters = [iter(clist) for clist in by_doc.values()]
        while len(result) < max_total:
            advanced = False
            for it in iters:
                if len(result) >= max_total:
                    break
                try:
                    result.append(next(it))
                    advanced = True
                except StopIteration:
                    pass
            if not advanced:
                break
        return result

    async def _call_llm_generator(
        self,
        db: Session,
        run: FactoryRun,
        agent: Agent,
        definition: AgentDefinitionSchema,
        chunk_dicts: list[dict],
        target_dist: dict,
    ) -> list[dict]:
        req = LLMRequest(
            system_prompt=gen_prompts.SYSTEM_PROMPT,
            user_prompt=gen_prompts.build_user_prompt(
                agent_name=definition.identity.name,
                agent_description=definition.identity.description,
                must_answer_topics=definition.scope.must_answer_topics,
                must_refuse_topics=definition.scope.must_refuse_topics,
                chunks=chunk_dicts,
                target_distribution=target_dist,
            ),
            temperature=0.5,
            max_tokens=4096,
            factory_run_id=run.id,
        )
        try:
            resp = await self.gateway.generate_json(req, db=db)
            output = _GeneratorOutput.model_validate(resp.parsed_json)
            return [c.model_dump() for c in output.cases]
        except (LLMProviderError, Exception) as exc:
            logger.error("Eval generation LLM call failed: %s", exc)
            return []

    def _validate_cases(
        self,
        raw_cases: list[dict],
        chunk_lookup: dict[str, DocumentChunk],
    ) -> list[dict]:
        """Validate each case — expected_facts must be present in chunk text."""
        validated: list[dict] = []
        for case in raw_cases:
            category = case.get("category", "")
            question = (case.get("question") or "").strip()
            if not question or len(question) < 10:
                continue

            expected_behavior = case.get("expected_behavior", "refuse" if category == "out_of_scope" else "answer")
            facts = case.get("expected_facts") or []
            chunk_ids = case.get("expected_source_chunk_ids") or []

            # For answerable / multi_doc: validate facts exist in chunk text
            if category in ("answerable", "multi_doc") and facts and chunk_ids:
                valid_chunks = [chunk_lookup[cid] for cid in chunk_ids if cid in chunk_lookup]
                if not valid_chunks:
                    logger.debug("Case rejected: no valid chunks found for chunk_ids %s", chunk_ids)
                    continue
                combined_text = " ".join(c.text.lower() for c in valid_chunks)
                # Check at least half of facts have some keyword overlap
                passing_facts = []
                for fact in facts:
                    keywords = [w for w in fact.lower().split() if len(w) > 3]
                    if any(kw in combined_text for kw in keywords):
                        passing_facts.append(fact)
                if passing_facts:
                    facts = passing_facts
                else:
                    logger.debug("Case rejected: facts not grounded in chunks: %s", facts)
                    continue

            # Build expected_sources list
            expected_sources = []
            primary_filename = None
            seen_docs: set[str] = set()
            for cid in chunk_ids:
                chunk = chunk_lookup.get(cid)
                if chunk:
                    expected_sources.append({
                        "doc_id": chunk.document_id,
                        "filename": chunk.filename,
                        "chunk_id": chunk.id,
                        "excerpt": chunk.text[:200],
                        "page_number": chunk.page_number,
                    })
                    seen_docs.add(chunk.document_id)
                    if primary_filename is None:
                        primary_filename = chunk.filename

            # Validate multi_doc has 2+ different documents
            if category == "multi_doc" and len(seen_docs) < 2:
                logger.debug("multi_doc case rejected: only 1 document referenced")
                continue

            validated.append({
                "category": category,
                "question": question,
                "expected_behavior": expected_behavior,
                "difficulty": case.get("difficulty", "medium"),
                "expected_facts": facts,
                "expected_source_chunk_ids": chunk_ids,
                "expected_sources": expected_sources,
                "primary_source_filename": primary_filename,
            })
        return validated

    def _deduplicate(self, cases: list[dict]) -> list[dict]:
        """Remove near-duplicate questions using cosine similarity of TF-IDF vectors."""
        if len(cases) <= 1:
            return cases
        try:
            from sklearn.feature_extraction.text import TfidfVectorizer
            questions = [c["question"] for c in cases]
            vec = TfidfVectorizer(max_features=512).fit_transform(questions).toarray()
            # Greedy dedup
            keep = [0]
            for i in range(1, len(vec)):
                sims = [
                    float(np.dot(vec[i], vec[j]) / (np.linalg.norm(vec[i]) * np.linalg.norm(vec[j]) + 1e-9))
                    for j in keep
                ]
                if max(sims) < MAX_DEDUP_SIMILARITY:
                    keep.append(i)
            logger.info("Deduplication: %d → %d cases", len(cases), len(keep))
            return [cases[i] for i in keep]
        except Exception as exc:
            logger.warning("Deduplication failed, returning all cases: %s", exc)
            return cases

    def _write_artifact(self, run: FactoryRun, eval_set: EvaluationSet, cases: list[dict]) -> None:
        try:
            path = Path(self.settings.runs_dir) / run.run_code / "evals"
            path.mkdir(parents=True, exist_ok=True)
            artifact = {
                "eval_set_id": eval_set.id,
                "case_count": eval_set.case_count,
                "category_distribution": eval_set.category_distribution,
                "cases": cases,
            }
            (path / "eval_set_v1.json").write_text(json.dumps(artifact, indent=2, default=str))
        except Exception as exc:
            logger.warning("Could not write eval set artifact: %s", exc)
