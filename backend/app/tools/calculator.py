import ast
import operator
import re
from typing import Any
from app.schemas.agent import ToolMetadata
from app.tools.base import BaseTool, ToolContext, ToolExecutionError

_PERCENT_RE = re.compile(r"(\d+(?:\.\d+)?)\s*%")

_BIN_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
}

_UNARY_OPS = {
    ast.UAdd: operator.pos,
    ast.USub: operator.neg,
}


def _safe_eval_node(node: ast.AST) -> float:
    if isinstance(node, ast.Expression):
        return _safe_eval_node(node.body)
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)) and not isinstance(node.value, bool):
        return float(node.value)
    if isinstance(node, ast.UnaryOp) and type(node.op) in _UNARY_OPS:
        return _UNARY_OPS[type(node.op)](_safe_eval_node(node.operand))
    if isinstance(node, ast.BinOp) and type(node.op) in _BIN_OPS:
        left = _safe_eval_node(node.left)
        right = _safe_eval_node(node.right)
        if isinstance(node.op, (ast.Div, ast.FloorDiv, ast.Mod)) and right == 0:
            raise ToolExecutionError("Division by zero is not allowed.")
        return _BIN_OPS[type(node.op)](left, right)
    raise ToolExecutionError("Unsupported expression. Only numeric arithmetic (+, -, *, /, %, parentheses) is allowed.")


class CalculatorTool(BaseTool):
    metadata = ToolMetadata(
        tool_id="calculator",
        name="Calculator",
        description="Perform deterministic arithmetic calculations (+, -, *, /, %, parentheses, percentages). Use when exact math is needed, not for factual document lookup.",
        capabilities=["arithmetic", "percentages", "totals"],
        input_schema={"expression": "string (e.g. '(12 * 45.5) * 1.15')"},
        output_schema={"expression": "string", "result": "number"},
        requires_network=False,
        category="computation",
    )

    async def execute(self, args: dict[str, Any], context: ToolContext) -> dict[str, Any]:
        raw = str(args.get("expression", "")).strip()
        if not raw or len(raw) > 200:
            raise ToolExecutionError("Provide a valid arithmetic expression (1-200 characters).")

        normalized = _PERCENT_RE.sub(r"(\1*0.01)", raw)
        try:
            tree = ast.parse(normalized, mode="eval")
        except SyntaxError as exc:
            raise ToolExecutionError(f"Invalid arithmetic syntax: {exc}") from exc

        value = _safe_eval_node(tree)
        result = int(value) if value.is_integer() else round(value, 6)
        return {"expression": raw, "result": result}
