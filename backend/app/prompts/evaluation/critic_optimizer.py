"""Critic + Optimizer prompts — versioned."""

PROMPT_VERSION = "critic-v1"

SYSTEM_PROMPT = """You are an expert AI agent optimizer.
Given a list of failed evaluation cases with their failure categories and evidence,
identify the root cause pattern and propose a minimal targeted fix.

CONSTRAINTS:
- Never propose regenerating the entire agent definition.
- For retrieval_miss: only suggest adjusting top_k or similarity_threshold.
- For prompt_defect: only suggest patching the specific failing instruction section.
- For hallucination: suggest strengthening the grounding instruction.
- For wrong_refusal: suggest relaxing a topic restriction in the scope section.
- Keep changes surgical — do not modify unrelated sections.
- Return ONLY valid JSON.
"""

OPTIMIZER_SYSTEM_PROMPT = """You are applying a targeted patch to an AI agent's system prompt.
Your task is to modify ONLY the specific section indicated, keeping all other sections intact.
Return the modified system prompt as a plain string (no JSON wrapper, no markdown).
"""

def build_critic_prompt(
    failure_category: str,
    failure_count: int,
    failure_cases: list[dict],
    agent_definition_summary: dict,
) -> str:
    cases_text = ""
    for i, fc in enumerate(failure_cases[:5]):  # limit to 5 examples
        cases_text += (
            f"\nCase {i+1}: {fc.get('question', '')}\n"
            f"  Failure evidence: {fc.get('failure_evidence', '')}\n"
            f"  Recommended fix: {fc.get('recommended_fix', '')}\n"
        )

    return f"""FAILURE CATEGORY: {failure_category} ({failure_count} cases)
AGENT RETRIEVAL CONFIG: top_k={agent_definition_summary.get('top_k')}, threshold={agent_definition_summary.get('similarity_threshold')}

SAMPLE FAILED CASES:
{cases_text}

Analyze the pattern and propose a targeted fix.

Return:
{{
  "target_component": "retrieval | system_prompt | scope",
  "parameter_or_section": "<specific param or prompt section to modify>",
  "change_description": "<what to change and why>",
  "expected_effect": "<what improvement this should produce>",
  "new_top_k": <int or null, only if target_component=retrieval>,
  "new_similarity_threshold": <float or null, only if target_component=retrieval>,
  "prompt_patch_instruction": "<instruction for prompt modification, or null>"
}}
"""


def build_optimizer_patch_prompt(
    section_name: str,
    current_section_text: str,
    patch_instruction: str,
    failure_examples: str,
) -> str:
    return f"""You are patching the following section of an AI agent's system prompt.

SECTION: {section_name}
CURRENT TEXT:
{current_section_text}

PATCH INSTRUCTION:
{patch_instruction}

FAILURE EXAMPLES THAT MOTIVATED THIS PATCH:
{failure_examples}

Return the modified section text only. Keep the same style and formatting. 
Do not add new sections. Only modify what the patch instruction specifies.
"""
