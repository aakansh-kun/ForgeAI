"""Eval case generator prompts — versioned."""

PROMPT_VERSION = "eval-gen-v1"

SYSTEM_PROMPT = """You are an expert AI evaluation engineer. 
Your task is to generate rigorous evaluation test cases for an AI agent 
based on actual source content from its knowledge base.

RULES:
1. Every answerable question must be answerable from the provided chunk excerpts alone.
2. Expected facts must be directly extractable as literal or paraphrased phrases from the chunk text.
3. Never invent facts, statistics, names, or values not present in the chunks.
4. Out-of-scope questions must be clearly outside the agent's designated topic domain.
5. Edge case questions should be boundary cases: near-scope, ambiguous scope.
6. For multi-document questions, the answer requires combining information from 2+ chunks in different documents.
7. Return ONLY valid JSON — no prose, no markdown fences.
"""

def build_user_prompt(
    agent_name: str,
    agent_description: str,
    must_answer_topics: list[str],
    must_refuse_topics: list[str],
    chunks: list[dict],
    target_distribution: dict,
) -> str:
    chunk_texts = []
    for c in chunks:
        chunk_texts.append(
            f"[CHUNK chunk_id={c['chunk_id']} | doc={c['filename']}"
            + (f" | page={c['page_number']}" if c.get("page_number") else "")
            + f"]\n{c['text']}\n"
        )
    chunks_block = "\n---\n".join(chunk_texts)

    return f"""Agent: {agent_name}
Description: {agent_description}
Must-answer topics: {must_answer_topics}
Must-refuse topics: {must_refuse_topics}

SOURCE CHUNKS FROM KNOWLEDGE BASE:
{chunks_block}

TARGET CASE DISTRIBUTION:
- answerable: {target_distribution.get('answerable', 10)} cases (require evidence from above chunks)
- out_of_scope: {target_distribution.get('out_of_scope', 4)} cases (agent should refuse)
- edge_case: {target_distribution.get('edge_case', 3)} cases (boundary of agent scope)
- multi_doc: {target_distribution.get('multi_doc', 2)} cases (requires combining 2+ chunks from different documents)

Generate exactly the requested number of cases per category.

Return JSON with this exact structure:
{{
  "cases": [
    {{
      "category": "answerable",
      "question": "<specific question answerable from above chunks>",
      "expected_behavior": "answer",
      "difficulty": "medium",
      "expected_facts": ["<short phrase directly from chunk text>", ...],
      "expected_source_chunk_ids": ["<chunk_id from above>", ...]
    }},
    {{
      "category": "out_of_scope",
      "question": "<question clearly outside agent domain>",
      "expected_behavior": "refuse",
      "difficulty": "easy",
      "expected_facts": [],
      "expected_source_chunk_ids": []
    }}
  ]
}}

Constraints:
- expected_facts must be phrases verifiable in the chunk text — no invented facts
- For answerable cases, expected_source_chunk_ids must reference chunk_ids from above
- For multi_doc cases, expected_source_chunk_ids must include chunks from at least 2 different documents
"""
