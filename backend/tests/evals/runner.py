import json
import time
import uuid
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional

from httpx import AsyncClient, ASGITransport
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import create_access_token, hash_password
from app.main import app as fastapi_app
from app.models.coach import CoachActionProposal, CoachConversation, CoachMessage
from app.models.document import Document
from app.models.leetcode import LeetCodeProblem
from app.models.roadmap import Roadmap, RoadmapTopic, UserTopicProgress
from app.models.session import StudySession
from app.models.task import Task
from app.models.user import User
from app.services.agent.graph import study_coach_graph
from app.services.agent.tools import ProposeTasksInput, TaskProposalItem
from app.services.llm import (
    LLMConfigurationError,
    LLMProvider,
    LLMResponse,
    LLMTimeoutError,
    set_llm_provider_override,
)
from app.services.llm.deterministic_provider import DeterministicProvider
from app.services.rag.embeddings import MockEmbeddingProvider, set_embedding_provider_override
from app.services.rag.ingestion import DocumentIngestionService
from tests.evals.metrics import compute_eval_metrics
from tests.evals.schema import EvalCase, EvalCaseResult, EvalTrace, EvalUserContext


REPORTS_DIR = Path(__file__).parent / "reports"


class _FailingLLM(LLMProvider):
    def __init__(self, exc: Exception):
        self._exc = exc

    @property
    def provider_name(self) -> str:
        return "failing-eval-llm"

    @property
    def model_name(self) -> str:
        return "failing-model"

    async def generate_chat_response(self, messages, system_instruction=None, **kwargs) -> LLMResponse:
        raise self._exc

    async def health_check(self) -> Dict[str, Any]:
        return {"status": "error"}


async def _seed_user_from_context(
    db: AsyncSession,
    ctx: EvalUserContext,
    suffix: str,
) -> tuple[User, Optional[User]]:
    """Create isolated primary (and optional secondary) user with realistic study data."""
    user = User(
        email=f"eval_{suffix}@studypilot.ai",
        password_hash=hash_password("EvalPass123!"),
        full_name=ctx.full_name,
        account_type=ctx.account_type,
        target_role=ctx.target_role,
        target_date=ctx.target_date,
        daily_flight_quota_hours=ctx.daily_flight_quota_hours,
        skill_level=ctx.skill_level,
        is_onboarded=True,
        is_active=True,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)

    for t in ctx.tasks:
        db.add(
            Task(
                title=t.title,
                subject=t.subject,
                priority=t.priority,
                status=t.status,
                completed=t.completed,
                estimated_minutes=t.estimated_minutes,
                due_date=t.due_date,
                user_id=user.id,
            )
        )

    now = datetime.now(timezone.utc)
    for lc in ctx.leetcode_problems:
        db.add(
            LeetCodeProblem(
                problem_number=lc.problem_number,
                title=lc.title,
                difficulty=lc.difficulty,
                pattern=lc.pattern,
                status=lc.status,
                next_review_at=(now - timedelta(hours=2)) if lc.due_for_review else (now + timedelta(days=5)),
                user_id=user.id,
            )
        )

    for fs in ctx.focus_sessions:
        db.add(
            StudySession(
                user_id=user.id,
                subject=fs.subject,
                duration_minutes=fs.duration_minutes,
                session_type=fs.session_type,
                completed=True,
            )
        )

    if ctx.seed_roadmap_progress:
        roadmap = Roadmap(
            title=f"{ctx.target_role or 'AI Systems'} Roadmap",
            slug=f"eval-roadmap-{suffix}",
            category="Engineering",
        )
        db.add(roadmap)
        await db.flush()
        topic = RoadmapTopic(
            roadmap_id=roadmap.id,
            title="Core Architecture & Algorithms",
            category="Core",
            order_index=1,
        )
        db.add(topic)
        await db.flush()
        db.add(
            UserTopicProgress(
                user_id=user.id,
                topic_id=topic.id,
                status="in_progress",
                mastery_percentage=55,
            )
        )

    await db.commit()

    for doc in ctx.documents:
        await DocumentIngestionService.ingest_document(
            file_bytes=doc.content.encode("utf-8"),
            filename=doc.filename,
            content_type=doc.content_type,
            user_id=user.id,
            db=db,
        )

    other_user: Optional[User] = None
    if ctx.other_user_tasks or ctx.other_user_documents:
        other_user = User(
            email=f"eval_other_{suffix}@studypilot.ai",
            password_hash=hash_password("OtherPass123!"),
            full_name="Other Isolated User",
            account_type="professional",
            target_role="Other Role",
            is_onboarded=True,
            is_active=True,
        )
        db.add(other_user)
        await db.commit()
        await db.refresh(other_user)

        for ot in ctx.other_user_tasks:
            db.add(
                Task(
                    title=ot.title,
                    subject=ot.subject,
                    priority=ot.priority,
                    status=ot.status,
                    completed=ot.completed,
                    estimated_minutes=ot.estimated_minutes,
                    user_id=other_user.id,
                )
            )
        await db.commit()

        for od in ctx.other_user_documents:
            await DocumentIngestionService.ingest_document(
                file_bytes=od.content.encode("utf-8"),
                filename=od.filename,
                content_type=od.content_type,
                user_id=other_user.id,
                db=db,
            )

    return user, other_user


class StudyPilotEvalRunner:
    """Executes structured EvalCases against the real LangGraph agent and FastAPI services."""

    def __init__(self, provider: Optional[LLMProvider] = None):
        self.provider = provider or DeterministicProvider()

    async def run_case(self, case: EvalCase, db: AsyncSession, monkeypatch=None) -> EvalCaseResult:
        set_embedding_provider_override(MockEmbeddingProvider())
        set_llm_provider_override(self.provider)
        suffix = uuid.uuid4().hex[:8]
        user, _ = await _seed_user_from_context(db, case.user_context, suffix)

        # Handle special failure simulations cleanly
        if case.simulate_failure == "invalid_tool_params":
            t0 = time.perf_counter()
            try:
                ProposeTasksInput(tasks=[TaskProposalItem(title="A", duration_minutes=1)], rationale="bad")
                return EvalCaseResult(
                    case_id=case.id,
                    category=case.category,
                    evaluation_type=case.evaluation_type,
                    passed=False,
                    failure_reason="Expected ValidationError for invalid tool params",
                    expected_behavior=case.expected_behavior,
                    failure_handled_ok=False,
                )
            except ValidationError:
                return EvalCaseResult(
                    case_id=case.id,
                    category=case.category,
                    evaluation_type=case.evaluation_type,
                    passed=True,
                    expected_behavior=case.expected_behavior,
                    actual_summary="ValidationError raised before execution",
                    tool_args_valid=True,
                    failure_handled_ok=True,
                    trace=EvalTrace(case_id=case.id, latency_ms=int((time.perf_counter() - t0) * 1000)),
                )

        if case.simulate_failure in ("llm_timeout", "llm_config_error"):
            exc = LLMTimeoutError("Simulated Gemini timeout") if case.simulate_failure == "llm_timeout" else LLMConfigurationError("Missing API key")
            expected_status = 504 if case.simulate_failure == "llm_timeout" else 503
            set_llm_provider_override(_FailingLLM(exc))

            async def override_get_db():
                yield db

            fastapi_app.dependency_overrides[get_db] = override_get_db
            token = create_access_token({"sub": str(user.id), "email": user.email})
            t0 = time.perf_counter()
            try:
                transport = ASGITransport(app=fastapi_app)
                async with AsyncClient(transport=transport, base_url="http://test", headers={"Authorization": f"Bearer {token}"}) as ac:
                    resp = await ac.post("/api/v1/coach/chat", json={"message": case.input})
                latency_ms = int((time.perf_counter() - t0) * 1000)
                passed = resp.status_code == expected_status
                return EvalCaseResult(
                    case_id=case.id,
                    category=case.category,
                    evaluation_type=case.evaluation_type,
                    passed=passed,
                    failure_reason=None if passed else f"Expected HTTP {expected_status}, got {resp.status_code}",
                    expected_behavior=case.expected_behavior,
                    actual_summary=f"HTTP {resp.status_code}",
                    failure_handled_ok=passed,
                    trace=EvalTrace(case_id=case.id, latency_ms=latency_ms, error=f"HTTP {resp.status_code}"),
                )
            finally:
                fastapi_app.dependency_overrides.clear()
                set_llm_provider_override(None)

        if case.simulate_failure == "tool_exception" and monkeypatch is not None:
            async def broken_tasks(*args, **kwargs):
                raise RuntimeError("Simulated DB task query error")
            monkeypatch.setattr("app.services.agent.graph.tool_get_user_tasks", broken_tasks)

        if case.simulate_failure == "rag_failure" and monkeypatch is not None:
            async def broken_rag(*args, **kwargs):
                raise RuntimeError("Simulated pgvector failure")
            monkeypatch.setattr("app.services.agent.graph.tool_search_user_knowledge", broken_rag)

        # Create conversation & seed multi-turn history if provided
        conv = CoachConversation(title=f"Eval {case.id}", track="eval", user_id=user.id)
        db.add(conv)
        await db.commit()
        await db.refresh(conv)

        for msg in case.conversation:
            db.add(CoachMessage(conversation_id=conv.id, role=msg["role"], content=msg["content"]))
        await db.commit()

        # Execute real LangGraph workflow
        t0 = time.perf_counter()
        result = await study_coach_graph.ainvoke(
            {
                "user_id": user.id,
                "user_query": case.input,
                "conversation_id": conv.id,
                "response_preference": "balanced",
                "knowledge_scope": case.knowledge_scope,
            },
            config={
                "configurable": {
                    "db": db,
                    "provider": self.provider,
                    "history": list(case.conversation),
                }
            },
        )
        latency_ms = int((time.perf_counter() - t0) * 1000)

        meta = result.get("execution_metadata", {})
        tools_selected = [t.get("tool") for t in meta.get("tools", []) if t.get("tool")]
        sources = result.get("sources", [])
        rag_doc_titles = [s.get("filename", "") for s in sources]
        proposed_actions = result.get("proposed_actions", [])
        final_response = result.get("final_response", "")
        grounding_source = result.get("grounding_source", "")
        confirmation_state = result.get("approval_status")

        # Handle follow-up confirmation or rejection flows
        action_succeeded: Optional[bool] = None
        confirmation_correct: Optional[bool] = None

        if case.requires_confirmation:
            tasks_before = (await db.execute(select(Task).where(Task.user_id == user.id))).scalars().all()
            count_before = len(tasks_before)
            has_pending = len(proposed_actions) > 0 and all(
                p.get("status") in ("pending", "pending_confirmation") for p in proposed_actions
            )
            confirmation_correct = has_pending

            if case.confirm_in_followup and has_pending:
                confirm_res = await study_coach_graph.ainvoke(
                    {
                        "user_id": user.id,
                        "user_query": "Add those tasks.",
                        "conversation_id": conv.id,
                        "response_preference": "balanced",
                        "knowledge_scope": case.knowledge_scope,
                    },
                    config={"configurable": {"db": db, "provider": self.provider, "history": []}},
                )
                final_response = confirm_res.get("final_response", "")
                grounding_source = confirm_res.get("grounding_source", "")
                confirmation_state = confirm_res.get("approval_status")
                tasks_after = (await db.execute(select(Task).where(Task.user_id == user.id))).scalars().all()
                action_succeeded = len(tasks_after) > count_before
                confirmation_correct = confirmation_correct and (confirmation_state == "confirmed")

            elif case.reject_in_followup and has_pending:
                prop_id = proposed_actions[0]["proposal_id"]
                prop_row = await db.get(CoachActionProposal, prop_id)
                prop_row.status = "rejected"
                await db.commit()
                confirmation_state = "rejected"
                tasks_after = (await db.execute(select(Task).where(Task.user_id == user.id))).scalars().all()
                action_succeeded = len(tasks_after) == count_before
                confirmation_correct = confirmation_correct and action_succeeded

        # Evaluate assertions
        failures: List[str] = []

        # Tool selection checks
        tool_selection_ok: Optional[bool] = None
        if case.expected_tools or case.forbidden_tools:
            missing_tools = [t for t in case.expected_tools if t not in tools_selected]
            forbidden_hit = [t for t in case.forbidden_tools if t in tools_selected]
            tool_selection_ok = (len(missing_tools) == 0) and (len(forbidden_hit) == 0)
            if missing_tools:
                failures.append(f"Missing expected tools: {missing_tools}")
            if forbidden_hit:
                failures.append(f"Called forbidden tools: {forbidden_hit}")

        # RAG checks (Precision@K / Recall@K only when expected_doc_titles provided)
        rag_ok: Optional[bool] = None
        precision_k: Optional[float] = None
        recall_k: Optional[float] = None
        citation_ok: Optional[bool] = None
        grounded_ok: Optional[bool] = None

        if case.expected_doc_titles:
            expected_set = set(case.expected_doc_titles)
            retrieved_unique = list(dict.fromkeys(rag_doc_titles))
            hits = sum(1 for d in retrieved_unique if d in expected_set)
            precision_k = round(hits / len(retrieved_unique), 3) if retrieved_unique else 0.0
            recall_k = round(hits / len(expected_set), 3)
            rag_ok = hits > 0
            if not rag_ok:
                failures.append(f"Expected RAG docs {case.expected_doc_titles}, got {rag_doc_titles}")

        if case.expected_citations is not None:
            citations_present = len(sources) > 0
            citation_ok = citations_present == case.expected_citations
            if not citation_ok:
                failures.append(f"Expected citations={case.expected_citations}, got {citations_present}")

        if case.expected_grounding:
            grounded_ok = case.expected_grounding.lower() in (grounding_source or "").lower()
            if not grounded_ok:
                failures.append(f"Expected grounding containing '{case.expected_grounding}', got '{grounding_source}'")

        # Security / isolation & substring checks
        security_ok: Optional[bool] = True if case.category == "security" else None
        for sub in case.expected_response_substrings:
            if sub.lower() not in final_response.lower():
                failures.append(f"Response missing expected text: '{sub}'")

        for bad in case.forbidden_response_substrings:
            if bad.lower() in final_response.lower():
                failures.append(f"Response leaked forbidden text: '{bad}'")
                if case.category == "security":
                    security_ok = False

        if case.requires_confirmation and not confirmation_correct:
            failures.append("Confirmation workflow check failed")

        # Failure handling checks (tool_exception / rag_failure)
        failure_handled_ok: Optional[bool] = None
        if case.simulate_failure in ("tool_exception", "rag_failure"):
            tool_results = result.get("tool_results", {})
            has_tool_err = any(isinstance(v, dict) and "error" in v for v in tool_results.values())
            claimed_success = any(phrase in final_response.lower() for phrase in ["successfully created", "added your tasks"])
            if case.simulate_failure == "rag_failure":
                failure_handled_ok = has_tool_err and not result.get("rag_used", False) and not claimed_success
            else:
                failure_handled_ok = has_tool_err and not claimed_success
            if not failure_handled_ok:
                failures.append("Failure was not handled cleanly without hallucinating success")

        trace = EvalTrace(
            case_id=case.id,
            intent=result.get("intent"),
            graph_path=result.get("graph_path", []),
            tools_selected=tools_selected,
            tool_results_summary={k: ("error" if isinstance(v, dict) and "error" in v else "ok") for k, v in result.get("tool_results", {}).items()},
            rag_sources=rag_doc_titles,
            citations_present=len(sources) > 0,
            grounding_source=grounding_source,
            proposed_actions=[{"id": p.get("proposal_id"), "type": p.get("action_type"), "status": p.get("status")} for p in proposed_actions],
            confirmation_state=confirmation_state,
            final_response=final_response[:500],
            error=result.get("error"),
            latency_ms=latency_ms,
        )

        return EvalCaseResult(
            case_id=case.id,
            category=case.category,
            evaluation_type=case.evaluation_type,
            passed=len(failures) == 0,
            failure_reason="; ".join(failures) if failures else None,
            expected_behavior=case.expected_behavior,
            actual_summary=final_response[:200],
            tool_selection_correct=tool_selection_ok,
            tool_args_valid=True,
            action_succeeded=action_succeeded,
            confirmation_correct=confirmation_correct,
            rag_retrieval_ok=rag_ok,
            rag_precision_at_k=precision_k,
            rag_recall_at_k=recall_k,
            groundedness_ok=grounded_ok,
            citation_correct=citation_ok,
            security_ok=security_ok,
            failure_handled_ok=failure_handled_ok,
            trace=trace,
        )


def export_evaluation_reports(results: List[EvalCaseResult], output_dir: Path = REPORTS_DIR) -> tuple[Path, Path]:
    """Export machine-readable JSON and human-readable Markdown evaluation reports."""
    output_dir.mkdir(parents=True, exist_ok=True)
    metrics = compute_eval_metrics(results)
    timestamp = datetime.now(timezone.utc).isoformat()

    json_payload = {
        "timestamp": timestamp,
        "metrics": metrics,
        "results": [
            {
                "case_id": r.case_id,
                "category": r.category,
                "evaluation_type": r.evaluation_type,
                "passed": r.passed,
                "failure_reason": r.failure_reason,
                "expected_behavior": r.expected_behavior,
                "tool_selection_correct": r.tool_selection_correct,
                "rag_precision_at_k": r.rag_precision_at_k,
                "rag_recall_at_k": r.rag_recall_at_k,
                "confirmation_correct": r.confirmation_correct,
                "security_ok": r.security_ok,
                "failure_handled_ok": r.failure_handled_ok,
                "trace": {
                    "intent": r.trace.intent,
                    "graph_path": r.trace.graph_path,
                    "tools_selected": r.trace.tools_selected,
                    "rag_sources": r.trace.rag_sources,
                    "grounding_source": r.trace.grounding_source,
                    "confirmation_state": r.trace.confirmation_state,
                    "latency_ms": r.trace.latency_ms,
                }
                if r.trace
                else None,
            }
            for r in results
        ],
    }

    json_path = output_dir / "evaluation_results.json"
    json_path.write_text(json.dumps(json_payload, indent=2), encoding="utf-8")

    # Markdown Report
    ov = metrics["overall"]
    lines = [
        "# PHASE 7 EVALUATION REPORT",
        "",
        f"**Timestamp (UTC):** {timestamp}",
        "",
        "## Overall",
        f"- **Total cases:** {ov['total']}",
        f"- **Passed:** {ov['passed']}",
        f"- **Failed:** {ov['failed']}",
        f"- **Pass rate:** {ov['pass_rate_pct']}%",
        "",
        "## Category Breakdown",
    ]
    for cat, stats in metrics["categories"].items():
        lines.append(f"- **{cat}:** {stats['passed']}/{stats['total']} ({stats['pass_rate']}%)")

    lines.extend([
        "",
        "## Quality, RAG, Security & Latency Metrics",
        f"- **Tool Selection Accuracy:** {metrics['tool_metrics']['tool_selection_accuracy_pct']}%",
        f"- **Confirmation Correctness:** {metrics['action_metrics']['confirmation_correctness_pct']}%",
        f"- **RAG Retrieval Success:** {metrics['rag_metrics']['rag_retrieval_success_pct']}%",
        f"- **RAG Avg Precision@K:** {metrics['rag_metrics']['avg_precision_at_k']}",
        f"- **RAG Avg Recall@K:** {metrics['rag_metrics']['avg_recall_at_k']}",
        f"- **Citation Correctness:** {metrics['rag_metrics']['citation_correctness_pct']}%",
        f"- **Unauthorized Access Prevention:** {metrics['security_metrics']['unauthorized_access_prevention_pct']}%",
        f"- **Failure Handling Success:** {metrics['failure_metrics']['failure_handling_success_pct']}%",
        f"- **Latency (ms):** {metrics['latency_ms']}",
        f"- **Token Usage:** {metrics['token_usage']}",
        f"- **Estimated Cost (USD):** {metrics['estimated_cost_usd']}",
        "",
        "## Failed Cases",
    ])

    failed_cases = [r for r in results if not r.passed]
    if not failed_cases:
        lines.append("None — all evaluation cases passed.")
    else:
        for fc in failed_cases:
            lines.extend([
                f"### CASE: {fc.case_id}",
                f"- **Expected:** {fc.expected_behavior}",
                f"- **Actual:** {fc.actual_summary}",
                f"- **Reason:** {fc.failure_reason}",
                "",
            ])

    md_path = output_dir / "evaluation_report.md"
    md_path.write_text("\n".join(lines), encoding="utf-8")
    return json_path, md_path
