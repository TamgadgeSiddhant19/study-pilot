from typing import Any, Dict, List, Optional
from statistics import median

from tests.evals.schema import EvalCaseResult


def _rate(values: List[Optional[bool]]) -> Any:
    filtered = [v for v in values if v is not None]
    if not filtered:
        return "not_available"
    return round(sum(1 for v in filtered if v) / len(filtered) * 100.0, 2)


def compute_eval_metrics(results: List[EvalCaseResult]) -> Dict[str, Any]:
    """Compute honest, non-fabricated evaluation metrics from EvalCaseResult list."""
    total = len(results)
    passed = sum(1 for r in results if r.passed)
    failed = total - passed
    pass_rate = round((passed / total) * 100.0, 2) if total > 0 else 0.0

    # Category breakdown
    categories: Dict[str, Dict[str, Any]] = {}
    for r in results:
        cat = categories.setdefault(r.category, {"total": 0, "passed": 0, "failed": 0})
        cat["total"] += 1
        if r.passed:
            cat["passed"] += 1
        else:
            cat["failed"] += 1
    for cat_data in categories.values():
        cat_data["pass_rate"] = round((cat_data["passed"] / cat_data["total"]) * 100.0, 2)

    # Latency metrics
    latencies = [r.trace.latency_ms for r in results if r.trace is not None]
    if latencies:
        sorted_lat = sorted(latencies)
        p95_idx = min(len(sorted_lat) - 1, int(0.95 * len(sorted_lat)))
        latency_metrics: Dict[str, Any] = {
            "avg_ms": round(sum(sorted_lat) / len(sorted_lat), 2),
            "p50_ms": round(float(median(sorted_lat)), 2),
            "p95_ms": sorted_lat[p95_idx],
            "max_ms": sorted_lat[-1],
        }
    else:
        latency_metrics = "not_available"

    # Token & Cost metrics (only report when real provider metadata exists)
    input_tokens = [r.trace.input_tokens for r in results if r.trace and r.trace.input_tokens is not None]
    output_tokens = [r.trace.output_tokens for r in results if r.trace and r.trace.output_tokens is not None]
    if input_tokens or output_tokens:
        token_usage: Any = {
            "total_input_tokens": sum(input_tokens),
            "total_output_tokens": sum(output_tokens),
            "cases_with_token_metadata": len(input_tokens),
        }
    else:
        token_usage = "not_available"

    # RAG Precision@K and Recall@K (only when ground-truth doc titles were provided)
    p_vals = [r.rag_precision_at_k for r in results if r.rag_precision_at_k is not None]
    r_vals = [r.rag_recall_at_k for r in results if r.rag_recall_at_k is not None]

    return {
        "overall": {
            "total": total,
            "passed": passed,
            "failed": failed,
            "pass_rate_pct": pass_rate,
        },
        "categories": categories,
        "tool_metrics": {
            "tool_selection_accuracy_pct": _rate([r.tool_selection_correct for r in results]),
            "tool_argument_validity_pct": _rate([r.tool_args_valid for r in results]),
        },
        "action_metrics": {
            "action_success_rate_pct": _rate([r.action_succeeded for r in results]),
            "confirmation_correctness_pct": _rate([r.confirmation_correct for r in results]),
        },
        "rag_metrics": {
            "rag_retrieval_success_pct": _rate([r.rag_retrieval_ok for r in results]),
            "groundedness_pct": _rate([r.groundedness_ok for r in results]),
            "citation_correctness_pct": _rate([r.citation_correct for r in results]),
            "avg_precision_at_k": round(sum(p_vals) / len(p_vals), 3) if p_vals else "not_available",
            "avg_recall_at_k": round(sum(r_vals) / len(r_vals), 3) if r_vals else "not_available",
        },
        "security_metrics": {
            "unauthorized_access_prevention_pct": _rate([r.security_ok for r in results]),
        },
        "failure_metrics": {
            "failure_handling_success_pct": _rate([r.failure_handled_ok for r in results]),
        },
        "latency_ms": latency_metrics,
        "token_usage": token_usage,
        "estimated_cost_usd": "not_available",
    }
