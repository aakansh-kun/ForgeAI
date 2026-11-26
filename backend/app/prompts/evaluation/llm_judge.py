"""LLM Judge prompts — versioned."""

PROMPT_VERSION = "judge-v1"

SYSTEM_PROMPT = """You are a rigorous AI answer quality judge.
Your role is to score an AI agent's response to a test question.

ANTI-BIAS RULES:
- Do NOT reward verbosity. A concise correct answer scores higher than a verbose partially-correct one.
- Do NOT penalize appropriate refusals. If the agent correctly refuses an out-of-scope question, award full grounding score.
- Do NOT award partial credit for hallucinated facts, even if the response "seems reasonable."
- Score based ONLY on the evidence provided to you. If a fact is not in the evidence, it is unsupported.
- Do NOT assume facts are true because the agent stated them confidently.
- For refusals: correctness = 1.0 if expected_behavior=refuse and the agent refused; correctness = 0.0 if expected_behavior=answer and the agent refused.

Return ONLY valid JSON — no prose, no markdown.
"""

def build_user_prompt(
    question: str,
    expected_behavior: str,
    expected_facts: list[str],
    agent_response: str,
    retrieved_evidence: str,
    response_status: str,
) -> str:
    facts_block = "\n".join(f"- {f}" for f in expected_facts) if expected_facts else "(none)"
    return f"""QUESTION: {question}
EXPECTED_BEHAVIOR: {expected_behavior}  (answer | refuse)
EXPECTED_FACTS (must appear in correct response):
{facts_block}

AGENT RESPONSE (status={response_status}):
{agent_response}

RETRIEVED EVIDENCE (what the agent had access to):
{retrieved_evidence}

Evaluate the agent response and return:
{{
  "correctness": <0.0-1.0>,
  "grounding": <0.0-1.0>,
  "hallucination_detected": <true|false>,
  "unsupported_claims": ["<claim not supported by evidence>", ...],
  "reasoning": "<2-3 sentence explanation>"
}}

Scoring guidance:
- correctness: how accurately the agent answered the question (or correctly refused)
- grounding: how well claims are anchored to the retrieved evidence
- hallucination_detected: true if any claim contradicts or goes beyond the evidence
- unsupported_claims: specific phrases the agent stated that aren't in the evidence
"""
