import hashlib
import json
import logging
import re
from typing import Any, Dict, List, Optional

from pydantic import ValidationError
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.coach import CoachConversation, CoachMessage
from app.models.leetcode import LeetCodeProblem
from app.models.user import User
from app.schemas.code import CodeExecutionRequest
from app.schemas.codelab import (
    BottleneckItem,
    CodeComplexityRequest,
    CodeComplexityResponse,
    CodeDebugRequest,
    CodeDebugResponse,
    CodeExplainRequest,
    CodeExplainResponse,
    CodeExplanationSections,
    CodeHintHistoryItem,
    CodeHintRequest,
    CodeHintResponse,
    CodeHintSessionResponse,
    CodeReviewFinding,
    CodeReviewRequest,
    CodeReviewResponse,
    ComplexityDetail,
    DebugErrorLocation,
    GeneratedTestCase,
    HintAnalyticsSummary,
    InterviewCodeSubmitRequest,
    InterviewEvaluation,
    InterviewListItem,
    InterviewMessageItem,
    InterviewRespondRequest,
    InterviewSessionResponse,
    InterviewStartRequest,
    OptimizationSuggestion,
    TestCaseExecutionResult,
    TestGenerateRequest,
    TestGenerateResponse,
    TestRunRequest,
    TestRunResponse,
    TestSessionResponse,
)
from app.services.codelab.interview_graph import interview_graph
from app.services.codelab.prompts import (
    build_code_complexity_prompt,
    build_code_debug_prompt,
    build_code_explain_prompt,
    build_code_hint_prompt,
    build_code_review_prompt,
    build_test_generation_prompt,
)
from app.services.judge0 import judge0_service
from app.services.llm import (
    LLMConfigurationError,
    LLMException,
    get_llm_provider,
)

logger = logging.getLogger("studypilot.codelab")


def _coerce_str_list(value: Any) -> List[str]:
    if isinstance(value, list):
        return [str(item).strip() for item in value if str(item).strip()]
    if isinstance(value, str) and value.strip():
        return [line.strip("- ").strip() for line in value.splitlines() if line.strip()]
    return []


def _parse_explanation_json(raw_content: str) -> CodeExplanationSections:
    """Parse and validate structured JSON from the LLM response."""
    if not raw_content or not raw_content.strip():
        raise LLMException("AI service returned an empty explanation response.")

    cleaned = raw_content.strip()
    # Strip optional markdown code fences
    fence_match = re.match(r"^```(?:json)?\s*\n?(.*?)\n?```$", cleaned, re.DOTALL | re.IGNORECASE)
    if fence_match:
        cleaned = fence_match.group(1).strip()

    # Locate JSON object bounds if extra text surrounds it
    start_idx = cleaned.find("{")
    end_idx = cleaned.rfind("}")
    if start_idx == -1 or end_idx == -1 or end_idx <= start_idx:
        raise LLMException("AI service returned an invalid explanation format.")

    json_str = cleaned[start_idx : end_idx + 1]
    try:
        data: Dict[str, Any] = json.loads(json_str)
    except json.JSONDecodeError as exc:
        raise LLMException("AI service returned malformed JSON for code explanation.") from exc

    if not isinstance(data, dict):
        raise LLMException("AI service returned an unexpected explanation structure.")

    overview = str(data.get("overview") or "").strip()
    approach = str(data.get("approach") or "").strip()
    summary = str(data.get("summary") or "").strip()

    if not overview or not approach or not summary:
        raise LLMException("AI service returned an incomplete code explanation.")

    example_walkthrough = data.get("example_walkthrough")
    if example_walkthrough is not None:
        example_walkthrough = str(example_walkthrough).strip() or None

    try:
        return CodeExplanationSections(
            overview=overview,
            approach=approach,
            step_by_step=_coerce_str_list(data.get("step_by_step")),
            example_walkthrough=example_walkthrough,
            key_concepts=_coerce_str_list(data.get("key_concepts")),
            improvements=_coerce_str_list(data.get("improvements")),
            summary=summary,
        )
    except ValidationError as exc:
        raise LLMException("AI service returned invalid explanation fields.") from exc


class CodeLabIntelligenceService:
    """Reusable CodeLab AI intelligence service powered by the configured LLMProvider."""

    @staticmethod
    async def explain_code(
        req: CodeExplainRequest,
        user: User,
    ) -> CodeExplainResponse:
        """Generate a grounded, structured explanation for user-submitted CodeLab code."""
        provider = get_llm_provider()
        if provider.provider_name == "deterministic":
            raise LLMConfigurationError(
                "AI Code Explanation requires Gemini (set LLM_PROVIDER='gemini' and GEMINI_API_KEY)."
            )

        system_instruction, user_prompt = build_code_explain_prompt(
            source_code=req.source_code,
            language=req.language,
            problem_title=req.problem_title,
            problem_description=req.problem_description,
            execution_output=req.execution_output,
            execution_error=req.execution_error,
            skill_level=getattr(user, "skill_level", None) or "Intermediate",
        )

        llm_response = await provider.generate_chat_response(
            messages=[{"role": "user", "content": user_prompt}],
            system_instruction=system_instruction,
            temperature=0.3,
        )

        sections = _parse_explanation_json(llm_response.content)
        has_exec = bool(
            (req.execution_output and req.execution_output.strip())
            or (req.execution_error and req.execution_error.strip())
        )

        return CodeExplainResponse(
            language=req.language,
            sections=sections,
            model=llm_response.model,
            has_execution_context=has_exec,
            inference_ms=llm_response.inference_ms,
        )

    @staticmethod
    async def debug_code(
        req: CodeDebugRequest,
        user: User,
    ) -> CodeDebugResponse:
        """Analyze compilation, runtime, or logical errors in user-submitted CodeLab code."""
        provider = get_llm_provider()
        if provider.provider_name == "deterministic":
            raise LLMConfigurationError(
                "AI Code Debugger requires Gemini (set LLM_PROVIDER='gemini' and GEMINI_API_KEY)."
            )

        has_exec_evidence = bool(
            (req.compiler_error and req.compiler_error.strip())
            or (req.runtime_error and req.runtime_error.strip())
            or (req.execution_output and req.execution_output.strip())
            or (req.expected_output and req.expected_output.strip())
            or (req.actual_output and req.actual_output.strip())
            or req.test_results
            or req.failed_test_cases
        )
        analysis_mode = "execution_backed" if has_exec_evidence else "static_analysis"

        system_instruction, user_prompt = build_code_debug_prompt(
            source_code=req.source_code,
            language=req.language,
            problem_title=req.problem_title,
            problem_description=req.problem_description,
            compiler_error=req.compiler_error,
            runtime_error=req.runtime_error,
            execution_output=req.execution_output,
            expected_output=req.expected_output,
            actual_output=req.actual_output,
            test_results=[t.model_dump() for t in req.test_results] if req.test_results else None,
            failed_test_cases=[t.model_dump() for t in req.failed_test_cases] if req.failed_test_cases else None,
            skill_level=getattr(user, "skill_level", None) or "Intermediate",
        )

        llm_response = await provider.generate_chat_response(
            messages=[{"role": "user", "content": user_prompt}],
            system_instruction=system_instruction,
            temperature=0.2,
        )

        return _parse_debug_json(
            raw_content=llm_response.content,
            language=req.language,
            source_code=req.source_code,
            analysis_mode=analysis_mode,
            model=llm_response.model,
            inference_ms=llm_response.inference_ms,
        )

    @staticmethod
    async def analyze_complexity(
        req: CodeComplexityRequest,
        user: User,
    ) -> CodeComplexityResponse:
        """Analyze time and auxiliary space complexity for user-submitted CodeLab code."""
        provider = get_llm_provider()
        if provider.provider_name == "deterministic":
            raise LLMConfigurationError(
                "AI Complexity Analyzer requires Gemini (set LLM_PROVIDER='gemini' and GEMINI_API_KEY)."
            )

        system_instruction, user_prompt = build_code_complexity_prompt(
            source_code=req.source_code,
            language=req.language,
            problem_title=req.problem_title,
            problem_description=req.problem_description,
            skill_level=getattr(user, "skill_level", None) or "Intermediate",
        )

        llm_response = await provider.generate_chat_response(
            messages=[{"role": "user", "content": user_prompt}],
            system_instruction=system_instruction,
            temperature=0.2,
        )

        return _parse_complexity_json(
            raw_content=llm_response.content,
            language=req.language,
            source_code=req.source_code,
            model=llm_response.model,
            inference_ms=llm_response.inference_ms,
        )

    @staticmethod
    async def _load_hint_conversation(
        problem_id: int,
        user_id: int,
        db: AsyncSession,
    ) -> Optional[CoachConversation]:
        stmt = (
            select(CoachConversation)
            .where(
                CoachConversation.user_id == user_id,
                CoachConversation.track == "codelab_hint",
                CoachConversation.title == f"codelab_hint:{problem_id}",
            )
            .options(selectinload(CoachConversation.messages))
            .order_by(CoachConversation.id.desc())
            .limit(1)
        )
        return (await db.execute(stmt)).scalar_one_or_none()

    @staticmethod
    def _extract_hint_history(conv: Optional[CoachConversation]) -> List[CodeHintHistoryItem]:
        if not conv:
            return []
        history: List[CodeHintHistoryItem] = []
        for msg in conv.messages:
            if not msg.structured_plan:
                continue
            try:
                meta = json.loads(msg.structured_plan)
            except Exception:
                continue
            level = int(meta.get("hint_level", 1))
            if level < 1 or level > 5:
                continue
            history.append(
                CodeHintHistoryItem(
                    hint_level=level,
                    hint_title=str(meta.get("hint_title") or f"Level {level} Hint"),
                    hint_content=msg.content,
                    learning_objective=str(meta.get("learning_objective") or ""),
                    next_step=str(meta.get("next_step") or ""),
                    is_solution_revealed=bool(meta.get("is_solution_revealed", False)) and level == 5,
                    solution_content=meta.get("solution_content") if level == 5 else None,
                    created_at=msg.created_at.isoformat() if msg.created_at else None,
                )
            )
        return history

    @staticmethod
    async def _compute_hint_analytics(
        problem_id: int,
        user_id: int,
        history: List[CodeHintHistoryItem],
        db: AsyncSession,
    ) -> HintAnalyticsSummary:
        stmt = select(LeetCodeProblem).where(
            LeetCodeProblem.user_id == user_id,
            LeetCodeProblem.problem_number == problem_id,
        )
        lc = (await db.execute(stmt)).scalar_one_or_none()
        return HintAnalyticsSummary(
            hints_requested=len(history),
            highest_level=max((h.hint_level for h in history), default=0),
            solution_revealed=any(h.is_solution_revealed for h in history),
            is_solved=bool(lc and lc.status == "Solved"),
            attempts=int(lc.attempts or 0) if lc else 0,
        )

    @staticmethod
    async def get_hint_session(
        problem_id: int,
        user: User,
        db: AsyncSession,
    ) -> CodeHintSessionResponse:
        conv = await CodeLabIntelligenceService._load_hint_conversation(problem_id, user.id, db)
        history = CodeLabIntelligenceService._extract_hint_history(conv)
        analytics = await CodeLabIntelligenceService._compute_hint_analytics(
            problem_id, user.id, history, db
        )
        return CodeHintSessionResponse(
            problem_id=problem_id,
            highest_level=analytics.highest_level,
            is_solution_revealed=analytics.solution_revealed,
            hints=history,
            analytics=analytics,
        )

    @staticmethod
    async def reset_hint_session(
        problem_id: int,
        user: User,
        db: AsyncSession,
    ) -> None:
        await db.execute(
            delete(CoachConversation).where(
                CoachConversation.user_id == user.id,
                CoachConversation.track == "codelab_hint",
                CoachConversation.title == f"codelab_hint:{problem_id}",
            )
        )
        await db.commit()

    @staticmethod
    async def generate_hint(
        req: CodeHintRequest,
        user: User,
        db: AsyncSession,
    ) -> CodeHintResponse:
        """Generate a progressive, non-repeating CodeLab hint (Levels 1-5) scoped to the authenticated user."""
        provider = get_llm_provider()
        if provider.provider_name == "deterministic":
            raise LLMConfigurationError(
                "Smart AI Hints require Gemini (set LLM_PROVIDER='gemini' and GEMINI_API_KEY)."
            )

        conv = await CodeLabIntelligenceService._load_hint_conversation(
            req.problem_id, user.id, db
        )
        history = CodeLabIntelligenceService._extract_hint_history(conv)
        highest_existing = max((h.hint_level for h in history), default=0)

        # Determine target level without accidentally skipping to Level 5
        if req.reveal_solution:
            target_level = 5
        elif req.current_hint_level is not None:
            target_level = req.current_hint_level
        else:
            target_level = min(4, highest_existing + 1)

        # Context fingerprint to handle duplicate clicks idempotently
        ctx_raw = json.dumps(
            {
                "level": target_level,
                "lang": req.language,
                "code": (req.source_code or "").strip(),
                "q": (req.user_question or "").strip(),
                "err": (req.execution_error or "").strip(),
            },
            sort_keys=True,
        )
        ctx_hash = hashlib.sha256(ctx_raw.encode("utf-8")).hexdigest()[:16]

        # If exact same context & level was already generated in this session, return it safely
        if conv:
            for msg, h_item in zip(
                [m for m in conv.messages if m.structured_plan], history
            ):
                try:
                    meta = json.loads(msg.structured_plan or "{}")
                except Exception:
                    meta = {}
                if h_item.hint_level == target_level and meta.get("context_hash") == ctx_hash:
                    analytics = await CodeLabIntelligenceService._compute_hint_analytics(
                        req.problem_id, user.id, history, db
                    )
                    return CodeHintResponse(
                        problem_id=req.problem_id,
                        hint_level=h_item.hint_level,
                        hint_title=h_item.hint_title,
                        hint_content=h_item.hint_content,
                        learning_objective=h_item.learning_objective,
                        next_step=h_item.next_step,
                        is_solution_revealed=h_item.is_solution_revealed,
                        solution_content=h_item.solution_content,
                        history=history,
                        analytics=analytics,
                        model=provider.model_name,
                        inference_ms=0,
                    )

        # Merge persisted session hints + any request-supplied previous hints
        combined_prev: List[Dict[str, Any]] = [
            {
                "hint_level": h.hint_level,
                "hint_title": h.hint_title,
                "hint_content": h.hint_content,
            }
            for h in history
        ]
        if req.previous_hints:
            seen_contents = {p["hint_content"] for p in combined_prev}
            for ph in req.previous_hints:
                if ph.hint_content not in seen_contents:
                    combined_prev.append(ph.model_dump())

        system_instruction, user_prompt = build_code_hint_prompt(
            problem_id=req.problem_id,
            hint_level=target_level,
            language=req.language,
            problem_title=req.problem_title,
            problem_description=req.problem_description,
            examples=req.examples,
            constraints=req.constraints,
            difficulty=req.difficulty,
            topic=req.topic,
            pattern=req.pattern,
            source_code=req.source_code,
            failed_test_cases=[t.model_dump() for t in req.failed_test_cases] if req.failed_test_cases else None,
            execution_error=req.execution_error,
            previous_hints=combined_prev or None,
            user_question=req.user_question,
            skill_level=getattr(user, "skill_level", None) or "Intermediate",
        )

        llm_response = await provider.generate_chat_response(
            messages=[{"role": "user", "content": user_prompt}],
            system_instruction=system_instruction,
            temperature=0.3,
        )

        parsed = _parse_hint_json(
            raw_content=llm_response.content,
            hint_level=target_level,
        )

        # Persist in CoachConversation / CoachMessage
        if not conv:
            conv = CoachConversation(
                user_id=user.id,
                track="codelab_hint",
                title=f"codelab_hint:{req.problem_id}",
            )
            db.add(conv)
            await db.flush()

        is_revealed = target_level == 5
        solution_content = parsed["solution_content"] if is_revealed else None

        meta_payload = {
            "problem_id": req.problem_id,
            "hint_level": target_level,
            "hint_title": parsed["hint_title"],
            "learning_objective": parsed["learning_objective"],
            "next_step": parsed["next_step"],
            "is_solution_revealed": is_revealed,
            "solution_content": solution_content,
            "context_hash": ctx_hash,
        }
        msg = CoachMessage(
            conversation_id=conv.id,
            role="assistant",
            content=parsed["hint_content"],
            inference_ms=llm_response.inference_ms,
            depth=f"level_{target_level}",
            tags=req.language,
            structured_plan=json.dumps(meta_payload),
        )
        db.add(msg)
        await db.commit()
        await db.refresh(msg)

        new_item = CodeHintHistoryItem(
            hint_level=target_level,
            hint_title=parsed["hint_title"],
            hint_content=parsed["hint_content"],
            learning_objective=parsed["learning_objective"],
            next_step=parsed["next_step"],
            is_solution_revealed=is_revealed,
            solution_content=solution_content,
            created_at=msg.created_at.isoformat() if msg.created_at else None,
        )
        updated_history = [*history, new_item]
        analytics = await CodeLabIntelligenceService._compute_hint_analytics(
            req.problem_id, user.id, updated_history, db
        )

        return CodeHintResponse(
            problem_id=req.problem_id,
            hint_level=target_level,
            hint_title=parsed["hint_title"],
            hint_content=parsed["hint_content"],
            learning_objective=parsed["learning_objective"],
            next_step=parsed["next_step"],
            is_solution_revealed=is_revealed,
            solution_content=solution_content,
            history=updated_history,
            analytics=analytics,
            model=llm_response.model,
            inference_ms=llm_response.inference_ms,
        )

    @staticmethod
    async def _load_test_conversation(
        problem_id: int,
        user_id: int,
        db: AsyncSession,
    ) -> Optional[CoachConversation]:
        stmt = (
            select(CoachConversation)
            .where(
                CoachConversation.user_id == user_id,
                CoachConversation.track == "codelab_tests",
                CoachConversation.title == f"codelab_tests:{problem_id}",
            )
            .options(selectinload(CoachConversation.messages))
            .order_by(CoachConversation.id.desc())
            .limit(1)
        )
        return (await db.execute(stmt)).scalar_one_or_none()

    @staticmethod
    async def get_test_session(
        problem_id: int,
        user: User,
        db: AsyncSession,
    ) -> TestSessionResponse:
        conv = await CodeLabIntelligenceService._load_test_conversation(
            problem_id, user.id, db
        )
        if not conv:
            return TestSessionResponse(problem_id=problem_id, test_cases=[])

        test_cases: List[GeneratedTestCase] = []
        last_run: Optional[TestRunResponse] = None
        language: Optional[str] = None

        for msg in conv.messages:
            if not msg.structured_plan:
                continue
            try:
                data = json.loads(msg.structured_plan)
            except Exception:
                continue
            if msg.depth == "generated_tests":
                language = msg.tags or language
                test_cases = [GeneratedTestCase(**tc) for tc in data.get("test_cases", [])]
            elif msg.depth == "last_run":
                last_run = TestRunResponse(**data)

        return TestSessionResponse(
            problem_id=problem_id,
            language=language,
            test_cases=test_cases,
            last_run=last_run,
        )

    @staticmethod
    async def generate_test_cases(
        req: TestGenerateRequest,
        user: User,
        db: AsyncSession,
    ) -> TestGenerateResponse:
        """Generate categorized test cases with strict expected-output verification."""
        provider = get_llm_provider()
        if provider.provider_name == "deterministic":
            raise LLMConfigurationError(
                "AI Test Case Generator requires Gemini (set LLM_PROVIDER='gemini' and GEMINI_API_KEY)."
            )

        system_instruction, user_prompt = build_test_generation_prompt(
            problem_id=req.problem_id,
            language=req.language,
            max_cases=req.max_cases,
            problem_title=req.problem_title,
            problem_description=req.problem_description,
            input_format=req.input_format,
            output_format=req.output_format,
            constraints=req.constraints,
            examples=[ex.model_dump() for ex in req.examples] if req.examples else None,
            difficulty=req.difficulty,
            source_code=req.source_code,
            failed_test_cases=[t.model_dump() for t in req.failed_test_cases] if req.failed_test_cases else None,
        )

        llm_response = await provider.generate_chat_response(
            messages=[{"role": "user", "content": user_prompt}],
            system_instruction=system_instruction,
            temperature=0.3,
        )

        # Authoritative example map for Priority-1 expected output verification
        auth_examples: Dict[str, str] = {}
        if req.examples:
            for ex in req.examples:
                auth_examples[_normalize_ws(ex.input)] = ex.expected_output

        missing_warning, test_cases = _parse_test_cases_json(
            raw_content=llm_response.content,
            max_cases=req.max_cases,
            authoritative_examples=auth_examples,
        )

        # Persist user-scoped test generation session (replacing previous session on regenerate)
        await db.execute(
            delete(CoachConversation).where(
                CoachConversation.user_id == user.id,
                CoachConversation.track == "codelab_tests",
                CoachConversation.title == f"codelab_tests:{req.problem_id}",
            )
        )
        conv = CoachConversation(
            user_id=user.id,
            track="codelab_tests",
            title=f"codelab_tests:{req.problem_id}",
        )
        db.add(conv)
        await db.flush()

        msg = CoachMessage(
            conversation_id=conv.id,
            role="assistant",
            content=f"Generated {len(test_cases)} test case(s) for problem #{req.problem_id}",
            inference_ms=llm_response.inference_ms,
            depth="generated_tests",
            tags=req.language,
            structured_plan=json.dumps(
                {"test_cases": [tc.model_dump() for tc in test_cases]}
            ),
        )
        db.add(msg)
        await db.commit()

        return TestGenerateResponse(
            problem_id=req.problem_id,
            language=req.language,
            test_cases=test_cases,
            missing_context_warning=missing_warning,
            model=llm_response.model,
            inference_ms=llm_response.inference_ms,
        )

    @staticmethod
    async def run_generated_tests(
        req: TestRunRequest,
        user: User,
        db: AsyncSession,
    ) -> Optional[TestRunResponse]:
        """Execute selected generated test cases in isolated Judge0 sandbox."""
        conv = await CodeLabIntelligenceService._load_test_conversation(
            req.problem_id, user.id, db
        )
        if not conv:
            return None

        session_cases: List[GeneratedTestCase] = []
        for msg in conv.messages:
            if msg.depth == "generated_tests" and msg.structured_plan:
                try:
                    data = json.loads(msg.structured_plan)
                    session_cases = [GeneratedTestCase(**tc) for tc in data.get("test_cases", [])]
                except Exception:
                    session_cases = []

        if not session_cases:
            return None

        if req.test_case_ids:
            wanted = set(req.test_case_ids)
            selected = [tc for tc in session_cases if tc.test_case_id in wanted]
        else:
            selected = session_cases

        if not selected:
            return TestRunResponse(
                problem_id=req.problem_id,
                language=req.language,
                total=0,
                passed_count=0,
                failed_count=0,
                error_count=0,
                unavailable_count=0,
                results=[],
            )

        results: List[TestCaseExecutionResult] = []
        passed_count = 0
        failed_count = 0
        error_count = 0
        unavailable_count = 0
        first_failure_analyzed = False

        for tc in selected:
            exec_res = await judge0_service.execute_code(
                CodeExecutionRequest(
                    language=req.language,
                    source_code=req.source_code,
                    stdin=tc.input,
                )
            )

            verdict: str
            if exec_res.status_id == 6:
                verdict = "compilation_error"
                error_count += 1
            elif exec_res.status_id == 5:
                verdict = "timeout"
                error_count += 1
            elif exec_res.status_id >= 7:
                verdict = "runtime_error"
                error_count += 1
            elif exec_res.status_id == 3:
                if tc.expected_output_status == "verified" and tc.expected_output is not None:
                    mode = req.comparison_mode or tc.comparison_mode
                    if _compare_outputs(exec_res.stdout or "", tc.expected_output, mode):
                        verdict = "passed"
                        passed_count += 1
                    else:
                        verdict = "failed"
                        failed_count += 1
                else:
                    verdict = "comparison_unavailable"
                    unavailable_count += 1
            else:
                verdict = "failed"
                failed_count += 1

            failure_explanation: Optional[str] = None
            if (
                req.include_failure_analysis
                and verdict in ("failed", "compilation_error", "runtime_error", "timeout")
                and not first_failure_analyzed
            ):
                first_failure_analyzed = True
                try:
                    dbg = await CodeLabIntelligenceService.debug_code(
                        CodeDebugRequest(
                            source_code=req.source_code,
                            language=req.language,
                            compiler_error=exec_res.compile_output,
                            runtime_error=exec_res.stderr,
                            execution_output=exec_res.stdout,
                            expected_output=tc.expected_output if tc.expected_output_status == "verified" else None,
                            actual_output=exec_res.stdout,
                        ),
                        user=user,
                    )
                    failure_explanation = f"{dbg.root_cause} {dbg.suggested_fix}".strip()
                except Exception:
                    failure_explanation = (
                        exec_res.compile_output
                        or exec_res.stderr
                        or (
                            f"Actual output differed from verified expected output."
                            if verdict == "failed"
                            else f"Execution ended with status: {exec_res.status}"
                        )
                    )

            results.append(
                TestCaseExecutionResult(
                    test_case_id=tc.test_case_id,
                    title=tc.title,
                    category=tc.category,
                    input=tc.input,
                    expected_output=tc.expected_output,
                    expected_output_status=tc.expected_output_status,
                    actual_output=exec_res.stdout,
                    verdict=verdict,  # type: ignore[arg-type]
                    status=exec_res.status,
                    status_id=exec_res.status_id,
                    compiler_error=exec_res.compile_output,
                    runtime_error=exec_res.stderr,
                    time=exec_res.time,
                    memory=exec_res.memory,
                    failure_explanation=failure_explanation,
                )
            )

        run_response = TestRunResponse(
            problem_id=req.problem_id,
            language=req.language,
            total=len(results),
            passed_count=passed_count,
            failed_count=failed_count,
            error_count=error_count,
            unavailable_count=unavailable_count,
            results=results,
        )

        # Persist latest run in session
        run_msg = CoachMessage(
            conversation_id=conv.id,
            role="assistant",
            content=f"Executed {len(results)} test(s): {passed_count} passed, {failed_count} failed, {error_count} error(s).",
            depth="last_run",
            tags=req.language,
            structured_plan=json.dumps(run_response.model_dump()),
        )
        db.add(run_msg)
        await db.commit()

        return run_response

    @staticmethod
    async def review_code(
        req: CodeReviewRequest,
        user: User,
        db: AsyncSession,
    ) -> CodeReviewResponse:
        """Perform a structured PR-style AI Code Review reusing the Gemini provider."""
        provider = get_llm_provider()
        if provider.provider_name == "deterministic":
            raise LLMConfigurationError(
                "AI Code Reviewer requires Gemini (set LLM_PROVIDER='gemini' and GEMINI_API_KEY)."
            )

        system_instruction, user_prompt = build_code_review_prompt(
            source_code=req.source_code,
            language=req.language,
            problem_title=req.problem_title,
            problem_description=req.problem_description,
            execution_output=req.execution_output,
            execution_error=req.execution_error,
            complexity_summary=req.complexity_summary,
            skill_level=getattr(user, "skill_level", None) or "Intermediate",
        )

        llm_response = await provider.generate_chat_response(
            messages=[{"role": "user", "content": user_prompt}],
            system_instruction=system_instruction,
            temperature=0.25,
        )

        review = _parse_review_json(
            raw_content=llm_response.content,
            language=req.language,
            source_code=req.source_code,
            model=llm_response.model,
            inference_ms=llm_response.inference_ms,
        )

        # Persist review summary in existing CoachConversation if problem_id is provided
        if req.problem_id is not None:
            conv = CoachConversation(
                user_id=user.id,
                track="codelab_review",
                title=f"codelab_review:{req.problem_id}",
            )
            db.add(conv)
            await db.flush()
            msg = CoachMessage(
                conversation_id=conv.id,
                role="assistant",
                content=review.overall_assessment,
                inference_ms=llm_response.inference_ms,
                depth=review.overall_quality,
                tags=req.language,
                structured_plan=json.dumps(review.model_dump()),
            )
            db.add(msg)
            await db.commit()

        return review

    @staticmethod
    def _default_interview_problem(topic: str, difficulty: str) -> Dict[str, Any]:
        return {
            "problem_title": f"{difficulty} {topic} Challenge",
            "problem_description": (
                f"Solve a {difficulty.lower()}-level {topic} problem. "
                "Given an input collection via standard input, design an efficient algorithm, "
                "explain your approach and complexity, and implement a clean solution handling edge cases."
            ),
            "examples": [{"input": "nums = [2, 7, 11, 15], target = 9", "expected_output": "[0, 1]"}],
            "constraints": ["1 <= n <= 10^5", "Handle empty or single-element edge cases gracefully."],
        }

    @staticmethod
    def _build_interview_session_response(conv: CoachConversation) -> InterviewSessionResponse:
        cfg: Dict[str, Any] = {}
        turns: List[InterviewMessageItem] = []
        updated_at: Optional[str] = conv.created_at.isoformat() if conv.created_at else None

        for m in conv.messages:
            if m.depth == "interview_config" and m.structured_plan:
                try:
                    cfg = json.loads(m.structured_plan)
                except Exception:
                    cfg = {}
            elif m.role in ("assistant", "user"):
                turns.append(
                    InterviewMessageItem(
                        role="interviewer" if m.role == "assistant" else "candidate",
                        content=m.content,
                        stage=(m.depth or "problem_discussion"),  # type: ignore[arg-type]
                        created_at=m.created_at.isoformat() if m.created_at else None,
                    )
                )
            if m.created_at:
                updated_at = m.created_at.isoformat()

        eval_raw = cfg.get("evaluation")
        eval_obj = InterviewEvaluation(**eval_raw) if isinstance(eval_raw, dict) else None

        return InterviewSessionResponse(
            session_id=conv.id,
            interview_type=cfg.get("interview_type", "dsa"),
            difficulty=cfg.get("difficulty", "Medium"),
            topic=cfg.get("topic", "Arrays"),
            language=cfg.get("language", "python"),
            duration_minutes=int(cfg.get("duration_minutes", 30)),
            style=cfg.get("style", "practice"),
            stage=cfg.get("stage", "problem_discussion"),
            status=cfg.get("status", "active"),
            problem_id=cfg.get("problem_id"),
            problem_title=cfg.get("problem_title", "Coding Interview Problem"),
            problem_description=cfg.get("problem_description", ""),
            examples=cfg.get("examples", []),
            constraints=cfg.get("constraints", []),
            messages=turns,
            latest_code=cfg.get("latest_code"),
            latest_execution=cfg.get("latest_execution"),
            evaluation=eval_obj,
            started_at=conv.created_at.isoformat() if conv.created_at else None,
            updated_at=updated_at,
        )

    @staticmethod
    async def _load_interview_conv(
        session_id: int,
        user_id: int,
        db: AsyncSession,
    ) -> Optional[CoachConversation]:
        stmt = (
            select(CoachConversation)
            .where(
                CoachConversation.id == session_id,
                CoachConversation.user_id == user_id,
                CoachConversation.track == "codelab_interview",
            )
            .options(selectinload(CoachConversation.messages))
            .execution_options(populate_existing=True)
        )
        return (await db.execute(stmt)).scalar_one_or_none()

    @staticmethod
    async def list_interviews(user: User, db: AsyncSession) -> List[InterviewListItem]:
        stmt = (
            select(CoachConversation)
            .where(
                CoachConversation.user_id == user.id,
                CoachConversation.track == "codelab_interview",
            )
            .options(selectinload(CoachConversation.messages))
            .order_by(CoachConversation.id.desc())
            .limit(20)
        )
        convs = (await db.execute(stmt)).scalars().all()
        items: List[InterviewListItem] = []
        for c in convs:
            sess = CodeLabIntelligenceService._build_interview_session_response(c)
            items.append(
                InterviewListItem(
                    session_id=sess.session_id,
                    problem_title=sess.problem_title,
                    difficulty=sess.difficulty,
                    topic=sess.topic,
                    language=sess.language,
                    stage=sess.stage,
                    status=sess.status,
                    started_at=sess.started_at,
                )
            )
        return items

    @staticmethod
    async def get_interview(
        session_id: int,
        user: User,
        db: AsyncSession,
    ) -> Optional[InterviewSessionResponse]:
        conv = await CodeLabIntelligenceService._load_interview_conv(session_id, user.id, db)
        if not conv:
            return None
        return CodeLabIntelligenceService._build_interview_session_response(conv)

    @staticmethod
    async def start_interview(
        req: InterviewStartRequest,
        user: User,
        db: AsyncSession,
    ) -> InterviewSessionResponse:
        defaults = CodeLabIntelligenceService._default_interview_problem(req.topic, req.difficulty)
        problem_title = req.problem_title or defaults["problem_title"]
        problem_description = req.problem_description or defaults["problem_description"]
        examples = [ex.model_dump() for ex in req.examples] if req.examples else defaults["examples"]
        constraints = req.constraints if req.constraints else defaults["constraints"]

        graph_out = await interview_graph.ainvoke(
            {
                "action": "start",
                "stage": "introduction",
                "interview_type": req.interview_type,
                "difficulty": req.difficulty,
                "topic": req.topic,
                "language": req.language,
                "style": req.style,
                "problem_title": problem_title,
                "problem_description": problem_description,
                "history": [],
                "request_hint": False,
            },
            config={"recursion_limit": 10},
        )

        conv = CoachConversation(
            user_id=user.id,
            track="codelab_interview",
            title=f"interview:{req.difficulty}:{req.topic}"[:150],
        )
        db.add(conv)
        await db.flush()

        cfg = {
            "interview_type": req.interview_type,
            "difficulty": req.difficulty,
            "topic": req.topic,
            "language": req.language,
            "duration_minutes": req.duration_minutes,
            "style": req.style,
            "stage": graph_out["next_stage"],
            "status": "active",
            "problem_id": req.problem_id,
            "problem_title": problem_title,
            "problem_description": problem_description,
            "examples": examples,
            "constraints": constraints,
            "latest_code": None,
            "latest_execution": None,
            "evaluation": None,
        }
        cfg_msg = CoachMessage(
            conversation_id=conv.id,
            role="system",
            content="Interview session configuration",
            depth="interview_config",
            tags=req.language,
            structured_plan=json.dumps(cfg),
        )
        intro_msg = CoachMessage(
            conversation_id=conv.id,
            role="assistant",
            content=graph_out["interviewer_reply"],
            depth=graph_out["next_stage"],
            tags=req.language,
        )
        db.add_all([cfg_msg, intro_msg])
        await db.commit()

        loaded = await CodeLabIntelligenceService._load_interview_conv(conv.id, user.id, db)
        assert loaded is not None
        return CodeLabIntelligenceService._build_interview_session_response(loaded)

    @staticmethod
    async def respond_interview(
        session_id: int,
        req: InterviewRespondRequest,
        user: User,
        db: AsyncSession,
    ) -> Optional[InterviewSessionResponse]:
        conv = await CodeLabIntelligenceService._load_interview_conv(session_id, user.id, db)
        if not conv:
            return None

        sess = CodeLabIntelligenceService._build_interview_session_response(conv)
        if sess.status == "completed":
            return sess

        history = [{"role": m.role, "content": m.content} for m in sess.messages]
        graph_out = await interview_graph.ainvoke(
            {
                "action": "respond",
                "stage": sess.stage,
                "interview_type": sess.interview_type,
                "difficulty": sess.difficulty,
                "topic": sess.topic,
                "language": sess.language,
                "style": sess.style,
                "problem_title": sess.problem_title,
                "problem_description": sess.problem_description,
                "history": history,
                "candidate_message": req.message,
                "source_code": req.source_code or sess.latest_code,
                "execution_result": sess.latest_execution,
                "request_hint": req.request_hint and sess.style == "practice",
                "advance_stage": req.advance_stage,
            },
            config={"recursion_limit": 10},
        )

        cfg_msg = next((m for m in conv.messages if m.depth == "interview_config"), None)
        if cfg_msg and cfg_msg.structured_plan:
            cfg = json.loads(cfg_msg.structured_plan)
            cfg["stage"] = graph_out["next_stage"]
            if req.source_code:
                cfg["latest_code"] = req.source_code
            cfg_msg.structured_plan = json.dumps(cfg)

        db.add(
            CoachMessage(
                conversation_id=conv.id,
                role="user",
                content=req.message,
                depth=sess.stage,
                tags=sess.language,
            )
        )
        db.add(
            CoachMessage(
                conversation_id=conv.id,
                role="assistant",
                content=graph_out["interviewer_reply"],
                depth=graph_out["next_stage"],
                tags=sess.language,
            )
        )
        await db.commit()

        loaded = await CodeLabIntelligenceService._load_interview_conv(conv.id, user.id, db)
        assert loaded is not None
        return CodeLabIntelligenceService._build_interview_session_response(loaded)

    @staticmethod
    async def submit_interview_code(
        session_id: int,
        req: InterviewCodeSubmitRequest,
        user: User,
        db: AsyncSession,
    ) -> Optional[InterviewSessionResponse]:
        conv = await CodeLabIntelligenceService._load_interview_conv(session_id, user.id, db)
        if not conv:
            return None

        sess = CodeLabIntelligenceService._build_interview_session_response(conv)
        if sess.status == "completed":
            return sess

        lang = req.language or sess.language
        exec_res = await judge0_service.execute_code(
            CodeExecutionRequest(
                language=lang,
                source_code=req.source_code,
                stdin=req.stdin or "",
            )
        )
        exec_dict = {
            "status": exec_res.status,
            "status_id": exec_res.status_id,
            "stdout": exec_res.stdout,
            "stderr": exec_res.stderr,
            "compile_output": exec_res.compile_output,
            "time": exec_res.time,
            "memory": exec_res.memory,
        }

        history = [{"role": m.role, "content": m.content} for m in sess.messages]
        graph_out = await interview_graph.ainvoke(
            {
                "action": "submit_code",
                "stage": sess.stage,
                "interview_type": sess.interview_type,
                "difficulty": sess.difficulty,
                "topic": sess.topic,
                "language": lang,
                "style": sess.style,
                "problem_title": sess.problem_title,
                "problem_description": sess.problem_description,
                "history": history,
                "source_code": req.source_code,
                "execution_result": exec_dict,
                "request_hint": False,
            },
            config={"recursion_limit": 10},
        )

        cfg_msg = next((m for m in conv.messages if m.depth == "interview_config"), None)
        if cfg_msg and cfg_msg.structured_plan:
            cfg = json.loads(cfg_msg.structured_plan)
            cfg["stage"] = graph_out["next_stage"]
            cfg["language"] = lang
            cfg["latest_code"] = req.source_code
            cfg["latest_execution"] = exec_dict
            cfg_msg.structured_plan = json.dumps(cfg)

        db.add(
            CoachMessage(
                conversation_id=conv.id,
                role="user",
                content=f"[Submitted {lang.upper()} code — Execution Status: {exec_res.status}]",
                depth="coding",
                tags=lang,
            )
        )
        db.add(
            CoachMessage(
                conversation_id=conv.id,
                role="assistant",
                content=graph_out["interviewer_reply"],
                depth=graph_out["next_stage"],
                tags=lang,
            )
        )
        await db.commit()

        loaded = await CodeLabIntelligenceService._load_interview_conv(conv.id, user.id, db)
        assert loaded is not None
        return CodeLabIntelligenceService._build_interview_session_response(loaded)

    @staticmethod
    async def end_interview(
        session_id: int,
        user: User,
        db: AsyncSession,
    ) -> Optional[InterviewSessionResponse]:
        conv = await CodeLabIntelligenceService._load_interview_conv(session_id, user.id, db)
        if not conv:
            return None

        sess = CodeLabIntelligenceService._build_interview_session_response(conv)
        if sess.status == "completed" and sess.evaluation is not None:
            return sess

        history = [{"role": m.role, "content": m.content} for m in sess.messages]
        graph_out = await interview_graph.ainvoke(
            {
                "action": "end",
                "stage": sess.stage,
                "interview_type": sess.interview_type,
                "difficulty": sess.difficulty,
                "topic": sess.topic,
                "language": sess.language,
                "style": sess.style,
                "problem_title": sess.problem_title,
                "problem_description": sess.problem_description,
                "history": history,
                "source_code": sess.latest_code,
                "execution_result": sess.latest_execution,
            },
            config={"recursion_limit": 10},
        )

        cfg_msg = next((m for m in conv.messages if m.depth == "interview_config"), None)
        if cfg_msg and cfg_msg.structured_plan:
            cfg = json.loads(cfg_msg.structured_plan)
            cfg["stage"] = "completed"
            cfg["status"] = "completed"
            cfg["evaluation"] = graph_out["evaluation"]
            cfg_msg.structured_plan = json.dumps(cfg)

        db.add(
            CoachMessage(
                conversation_id=conv.id,
                role="assistant",
                content=graph_out["interviewer_reply"],
                depth="completed",
                tags=sess.language,
            )
        )
        await db.commit()

        loaded = await CodeLabIntelligenceService._load_interview_conv(conv.id, user.id, db)
        assert loaded is not None
        return CodeLabIntelligenceService._build_interview_session_response(loaded)


_VALID_CATEGORIES = {"compilation", "runtime", "logical", "potential", "none"}
_VALID_SEVERITIES = {"critical", "high", "medium", "low", "info"}
_VALID_CONFIDENCES = {"high", "medium", "low"}


def _parse_debug_json(
    *,
    raw_content: str,
    language: str,
    source_code: str,
    analysis_mode: str,
    model: str,
    inference_ms: int,
) -> CodeDebugResponse:
    if not raw_content or not raw_content.strip():
        raise LLMException("AI service returned an empty debugging response.")

    cleaned = raw_content.strip()
    fence_match = re.match(r"^```(?:json)?\s*\n?(.*?)\n?```$", cleaned, re.DOTALL | re.IGNORECASE)
    if fence_match:
        cleaned = fence_match.group(1).strip()

    start_idx = cleaned.find("{")
    end_idx = cleaned.rfind("}")
    if start_idx == -1 or end_idx == -1 or end_idx <= start_idx:
        raise LLMException("AI service returned an invalid debugging format.")

    try:
        data: Dict[str, Any] = json.loads(cleaned[start_idx : end_idx + 1])
    except json.JSONDecodeError as exc:
        raise LLMException("AI service returned malformed JSON for debugging.") from exc

    if not isinstance(data, dict):
        raise LLMException("AI service returned an unexpected debugging structure.")

    root_cause = str(data.get("root_cause") or "").strip()
    explanation = str(data.get("explanation") or "").strip()
    suggested_fix = str(data.get("suggested_fix") or "").strip()
    if not root_cause or not explanation or not suggested_fix:
        raise LLMException("AI service returned an incomplete debugging diagnosis.")

    raw_cat = str(data.get("error_category") or "potential").strip().lower()
    error_category = raw_cat if raw_cat in _VALID_CATEGORIES else "potential"

    raw_sev = str(data.get("severity") or "medium").strip().lower()
    severity = raw_sev if raw_sev in _VALID_SEVERITIES else "medium"

    raw_conf = str(data.get("confidence") or "medium").strip().lower()
    confidence = raw_conf if raw_conf in _VALID_CONFIDENCES else "medium"
    if analysis_mode == "static_analysis" and error_category == "logical" and confidence == "high":
        confidence = "medium"

    error_detected = bool(data.get("error_detected", error_category != "none"))

    # Validate error_location line/column against actual source_code lines
    total_lines = max(1, len(source_code.splitlines()))
    loc_obj = data.get("error_location")
    error_location: Optional[DebugErrorLocation] = None
    if isinstance(loc_obj, dict):
        raw_line = loc_obj.get("line")
        raw_col = loc_obj.get("column")
        snippet = str(loc_obj.get("snippet") or "").strip()[:500] or None
        valid_line = raw_line if isinstance(raw_line, int) and 1 <= raw_line <= total_lines else None
        valid_col = raw_col if isinstance(raw_col, int) and raw_col >= 1 else None
        if valid_line is not None or snippet is not None:
            error_location = DebugErrorLocation(
                line=valid_line,
                column=valid_col if valid_line is not None else None,
                snippet=snippet,
            )

    corrected_code = data.get("corrected_code")
    if corrected_code is not None:
        corrected_code = str(corrected_code).strip() or None

    additional_notes = data.get("additional_notes")
    if additional_notes is not None:
        additional_notes = str(additional_notes).strip() or None

    try:
        return CodeDebugResponse(
            language=language,
            analysis_mode=analysis_mode,  # type: ignore[arg-type]
            error_detected=error_detected,
            error_category=error_category,  # type: ignore[arg-type]
            severity=severity,  # type: ignore[arg-type]
            root_cause=root_cause,
            error_location=error_location,
            explanation=explanation,
            suggested_fix=suggested_fix,
            corrected_code=corrected_code,
            prevention_tips=_coerce_str_list(data.get("prevention_tips")),
            confidence=confidence,  # type: ignore[arg-type]
            additional_notes=additional_notes,
            model=model,
            inference_ms=inference_ms,
        )
    except ValidationError as exc:
        raise LLMException("AI service returned invalid debugging fields.") from exc


def _parse_complexity_detail(raw: Any, required: bool = False) -> Optional[ComplexityDetail]:
    if raw is None:
        if required:
            raise LLMException("AI service returned incomplete complexity details.")
        return None
    if not isinstance(raw, dict):
        if required:
            raise LLMException("AI service returned malformed complexity detail object.")
        return None
    big_o = str(raw.get("big_o") or "").strip()
    explanation = str(raw.get("explanation") or "").strip()
    if not big_o or not explanation:
        if required:
            raise LLMException("AI service returned missing Big-O or explanation.")
        return None
    return ComplexityDetail(
        big_o=big_o[:120],
        explanation=explanation,
        assumptions=_coerce_str_list(raw.get("assumptions")),
    )


def _parse_complexity_json(
    *,
    raw_content: str,
    language: str,
    source_code: str,
    model: str,
    inference_ms: int,
) -> CodeComplexityResponse:
    if not raw_content or not raw_content.strip():
        raise LLMException("AI service returned an empty complexity response.")

    cleaned = raw_content.strip()
    fence_match = re.match(r"^```(?:json)?\s*\n?(.*?)\n?```$", cleaned, re.DOTALL | re.IGNORECASE)
    if fence_match:
        cleaned = fence_match.group(1).strip()

    start_idx = cleaned.find("{")
    end_idx = cleaned.rfind("}")
    if start_idx == -1 or end_idx == -1 or end_idx <= start_idx:
        raise LLMException("AI service returned an invalid complexity format.")

    try:
        data: Dict[str, Any] = json.loads(cleaned[start_idx : end_idx + 1])
    except json.JSONDecodeError as exc:
        raise LLMException("AI service returned malformed JSON for complexity analysis.") from exc

    if not isinstance(data, dict):
        raise LLMException("AI service returned an unexpected complexity structure.")

    overview = str(data.get("overview") or "").strip()
    reasoning = str(data.get("reasoning") or "").strip()
    summary = str(data.get("summary") or "").strip()
    if not overview or not reasoning or not summary:
        raise LLMException("AI service returned an incomplete complexity analysis.")

    time_detail = _parse_complexity_detail(data.get("time_complexity"), required=True)
    space_detail = _parse_complexity_detail(data.get("space_complexity"), required=True)
    assert time_detail is not None and space_detail is not None

    total_lines = max(1, len(source_code.splitlines()))
    bottlenecks: List[BottleneckItem] = []
    for item in data.get("bottlenecks") or []:
        if not isinstance(item, dict):
            continue
        section = str(item.get("section") or "").strip()
        reason = str(item.get("reason") or "").strip()
        impact = str(item.get("impact") or "").strip()
        if not section or not reason or not impact:
            continue
        ls = item.get("line_start")
        le = item.get("line_end")
        valid_ls = ls if isinstance(ls, int) and 1 <= ls <= total_lines else None
        valid_le = le if isinstance(le, int) and 1 <= le <= total_lines else None
        if valid_ls is not None and valid_le is not None and valid_le < valid_ls:
            valid_le = valid_ls
        bottlenecks.append(
            BottleneckItem(
                section=section[:250],
                line_start=valid_ls,
                line_end=valid_le if valid_ls is not None else None,
                reason=reason,
                impact=impact,
            )
        )

    optimizations: List[OptimizationSuggestion] = []
    for item in data.get("optimizations") or []:
        if not isinstance(item, dict):
            continue
        approach = str(item.get("approach") or "").strip()
        trade_offs = str(item.get("trade_offs") or "").strip()
        if not approach or not trade_offs:
            continue
        exp_t = str(item.get("expected_time") or "").strip()[:120] or None
        exp_s = str(item.get("expected_space") or "").strip()[:120] or None
        pseudo = item.get("pseudocode")
        pseudo_str = str(pseudo).strip() or None if pseudo is not None else None
        optimizations.append(
            OptimizationSuggestion(
                approach=approach,
                expected_time=exp_t,
                expected_space=exp_s,
                trade_offs=trade_offs,
                pseudocode=pseudo_str,
            )
        )

    raw_conf = str(data.get("confidence") or "medium").strip().lower()
    confidence = raw_conf if raw_conf in _VALID_CONFIDENCES else "medium"

    try:
        return CodeComplexityResponse(
            language=language,
            overview=overview,
            time_complexity=time_detail,
            space_complexity=space_detail,
            best_case=_parse_complexity_detail(data.get("best_case")),
            average_case=_parse_complexity_detail(data.get("average_case")),
            worst_case=_parse_complexity_detail(data.get("worst_case")),
            reasoning=reasoning,
            bottlenecks=bottlenecks,
            optimizations=optimizations,
            assumptions=_coerce_str_list(data.get("assumptions")),
            confidence=confidence,  # type: ignore[arg-type]
            summary=summary,
            model=model,
            inference_ms=inference_ms,
        )
    except ValidationError as exc:
        raise LLMException("AI service returned invalid complexity fields.") from exc


def _parse_hint_json(
    *,
    raw_content: str,
    hint_level: int,
) -> Dict[str, Any]:
    if not raw_content or not raw_content.strip():
        raise LLMException("AI service returned an empty hint response.")

    cleaned = raw_content.strip()
    fence_match = re.match(r"^```(?:json)?\s*\n?(.*?)\n?```$", cleaned, re.DOTALL | re.IGNORECASE)
    if fence_match:
        cleaned = fence_match.group(1).strip()

    start_idx = cleaned.find("{")
    end_idx = cleaned.rfind("}")
    if start_idx == -1 or end_idx == -1 or end_idx <= start_idx:
        raise LLMException("AI service returned an invalid hint format.")

    try:
        data: Dict[str, Any] = json.loads(cleaned[start_idx : end_idx + 1])
    except json.JSONDecodeError as exc:
        raise LLMException("AI service returned malformed JSON for hint.") from exc

    if not isinstance(data, dict):
        raise LLMException("AI service returned an unexpected hint structure.")

    hint_title = str(data.get("hint_title") or f"Level {hint_level} Hint").strip()
    hint_content = str(data.get("hint_content") or "").strip()
    learning_objective = str(data.get("learning_objective") or "").strip()
    next_step = str(data.get("next_step") or "").strip()

    if not hint_content or not learning_objective or not next_step:
        raise LLMException("AI service returned an incomplete hint response.")

    # Enforce strict solution reveal policy: Levels 1-4 NEVER return solution_content
    solution_content: Optional[str] = None
    if hint_level == 5:
        raw_sol = data.get("solution_content")
        solution_content = str(raw_sol).strip() if raw_sol is not None else hint_content
        if not solution_content:
            solution_content = hint_content

    return {
        "hint_title": hint_title[:250],
        "hint_content": hint_content,
        "learning_objective": learning_objective,
        "next_step": next_step,
        "solution_content": solution_content,
    }


_VALID_TEST_CATEGORIES = {"normal", "edge", "boundary", "stress"}
_VALID_COMPARISON_MODES = {"exact", "unordered_tokens", "numeric_tolerance"}


def _normalize_ws(text: str) -> str:
    return "\n".join(line.rstrip() for line in text.strip().splitlines()).strip()


def _compare_outputs(actual: str, expected: str, mode: str = "exact") -> bool:
    if mode == "unordered_tokens":
        return sorted(actual.split()) == sorted(expected.split())
    if mode == "numeric_tolerance":
        a_toks = actual.split()
        e_toks = expected.split()
        if len(a_toks) != len(e_toks):
            return False
        try:
            return all(abs(float(a) - float(e)) <= 1e-5 for a, e in zip(a_toks, e_toks))
        except ValueError:
            return _normalize_ws(actual) == _normalize_ws(expected)
    return _normalize_ws(actual) == _normalize_ws(expected)


def _parse_test_cases_json(
    *,
    raw_content: str,
    max_cases: int,
    authoritative_examples: Dict[str, str],
) -> tuple[Optional[str], List[GeneratedTestCase]]:
    if not raw_content or not raw_content.strip():
        raise LLMException("AI service returned an empty test generation response.")

    cleaned = raw_content.strip()
    fence_match = re.match(r"^```(?:json)?\s*\n?(.*?)\n?```$", cleaned, re.DOTALL | re.IGNORECASE)
    if fence_match:
        cleaned = fence_match.group(1).strip()

    start_idx = cleaned.find("{")
    end_idx = cleaned.rfind("}")
    if start_idx == -1 or end_idx == -1 or end_idx <= start_idx:
        raise LLMException("AI service returned an invalid test generation format.")

    try:
        data: Dict[str, Any] = json.loads(cleaned[start_idx : end_idx + 1])
    except json.JSONDecodeError as exc:
        raise LLMException("AI service returned malformed JSON for test generation.") from exc

    if not isinstance(data, dict):
        raise LLMException("AI service returned an unexpected test generation structure.")

    raw_warning = data.get("missing_context_warning")
    missing_warning = str(raw_warning).strip() or None if raw_warning is not None else None

    raw_cases = data.get("test_cases")
    if not isinstance(raw_cases, list) or len(raw_cases) == 0:
        raise LLMException("AI service returned no test cases.")

    parsed_cases: List[GeneratedTestCase] = []
    for idx, item in enumerate(raw_cases[:max_cases], start=1):
        if not isinstance(item, dict):
            continue
        raw_input = str(item.get("input") or "")
        if len(raw_input.encode("utf-8")) > 16384:
            raw_input = raw_input[:16384]

        raw_cat = str(item.get("category") or "normal").strip().lower()
        category = raw_cat if raw_cat in _VALID_TEST_CATEGORIES else "normal"

        raw_conf = str(item.get("confidence") or "medium").strip().lower()
        confidence = raw_conf if raw_conf in _VALID_CONFIDENCES else "medium"

        raw_mode = str(item.get("comparison_mode") or "exact").strip().lower()
        comp_mode = raw_mode if raw_mode in _VALID_COMPARISON_MODES else "exact"

        # Priority 1: Authoritative example match -> verified
        norm_in = _normalize_ws(raw_input)
        if norm_in in authoritative_examples:
            exp_out: Optional[str] = authoritative_examples[norm_in]
            exp_status = "verified"
        else:
            # Never allow AI-generated expected output to be marked verified
            raw_exp = item.get("expected_output")
            exp_out = str(raw_exp).strip() if raw_exp is not None and str(raw_exp).strip() else None
            exp_status = "inferred" if exp_out is not None else "unavailable"

        parsed_cases.append(
            GeneratedTestCase(
                test_case_id=str(item.get("test_case_id") or f"tc_{idx}")[:64],
                category=category,  # type: ignore[arg-type]
                title=str(item.get("title") or f"Test Case {idx}").strip()[:200],
                description=str(item.get("description") or "Generated test case").strip(),
                input=raw_input,
                expected_output=exp_out,
                explanation=str(item.get("explanation") or "Checks problem behavior.").strip(),
                difficulty=str(item.get("difficulty") or "medium").strip()[:30],
                constraints_checked=_coerce_str_list(item.get("constraints_checked")),
                confidence=confidence,  # type: ignore[arg-type]
                expected_output_status=exp_status,  # type: ignore[arg-type]
                comparison_mode=comp_mode,  # type: ignore[arg-type]
            )
        )

    if not parsed_cases:
        raise LLMException("AI service returned no valid test cases.")

    return missing_warning, parsed_cases


_VALID_REVIEW_SEVERITIES = {"critical", "high", "medium", "low", "informational"}
_VALID_REVIEW_CATEGORIES = {
    "readability",
    "maintainability",
    "performance",
    "best_practices",
    "error_handling",
    "security",
    "code_smell",
}
_VALID_REVIEW_QUALITIES = {"excellent", "good", "fair", "needs_work"}


def _parse_review_json(
    *,
    raw_content: str,
    language: str,
    source_code: str,
    model: str,
    inference_ms: int,
) -> CodeReviewResponse:
    if not raw_content or not raw_content.strip():
        raise LLMException("AI service returned an empty code review response.")

    cleaned = raw_content.strip()
    fence_match = re.match(r"^```(?:json)?\s*\n?(.*?)\n?```$", cleaned, re.DOTALL | re.IGNORECASE)
    if fence_match:
        cleaned = fence_match.group(1).strip()

    start_idx = cleaned.find("{")
    end_idx = cleaned.rfind("}")
    if start_idx == -1 or end_idx == -1 or end_idx <= start_idx:
        raise LLMException("AI service returned an invalid code review format.")

    try:
        data: Dict[str, Any] = json.loads(cleaned[start_idx : end_idx + 1])
    except json.JSONDecodeError as exc:
        raise LLMException("AI service returned malformed JSON for code review.") from exc

    if not isinstance(data, dict):
        raise LLMException("AI service returned an unexpected code review structure.")

    overall_assessment = str(data.get("overall_assessment") or "").strip()
    summary = str(data.get("summary") or "").strip()
    if not overall_assessment or not summary:
        raise LLMException("AI service returned an incomplete code review.")

    raw_quality = str(data.get("overall_quality") or "good").strip().lower()
    overall_quality = raw_quality if raw_quality in _VALID_REVIEW_QUALITIES else "good"

    total_lines = max(1, len(source_code.splitlines()))
    findings: List[CodeReviewFinding] = []
    for idx, item in enumerate(data.get("findings") or [], start=1):
        if not isinstance(item, dict):
            continue
        title = str(item.get("title") or "").strip()
        desc = str(item.get("description") or "").strip()
        why = str(item.get("why_it_matters") or "").strip()
        impr = str(item.get("suggested_improvement") or "").strip()
        if not title or not desc or not impr:
            continue

        raw_cat = str(item.get("category") or "maintainability").strip().lower()
        cat = raw_cat if raw_cat in _VALID_REVIEW_CATEGORIES else "maintainability"

        raw_sev = str(item.get("severity") or "low").strip().lower()
        sev = raw_sev if raw_sev in _VALID_REVIEW_SEVERITIES else "low"

        raw_conf = str(item.get("confidence") or "medium").strip().lower()
        conf = raw_conf if raw_conf in _VALID_CONFIDENCES else "medium"

        ls = item.get("line_start")
        le = item.get("line_end")
        valid_ls = ls if isinstance(ls, int) and 1 <= ls <= total_lines else None
        valid_le = le if isinstance(le, int) and 1 <= le <= total_lines else None
        if valid_ls is not None and valid_le is not None and valid_le < valid_ls:
            valid_le = valid_ls

        findings.append(
            CodeReviewFinding(
                finding_id=str(item.get("finding_id") or f"rev_{idx}")[:64],
                title=title[:250],
                category=cat,  # type: ignore[arg-type]
                severity=sev,  # type: ignore[arg-type]
                description=desc,
                why_it_matters=why or "Impacts overall code quality and maintainability.",
                suggested_improvement=impr,
                line_start=valid_ls,
                line_end=valid_le if valid_ls is not None else None,
                confidence=conf,  # type: ignore[arg-type]
            )
        )

    raw_ref = data.get("suggested_refactoring")
    suggested_refactoring = str(raw_ref).strip() or None if raw_ref is not None else None

    try:
        return CodeReviewResponse(
            language=language,
            overall_assessment=overall_assessment,
            overall_quality=overall_quality,  # type: ignore[arg-type]
            strengths=_coerce_str_list(data.get("strengths")),
            findings=findings,
            suggested_refactoring=suggested_refactoring,
            summary=summary,
            model=model,
            inference_ms=inference_ms,
        )
    except ValidationError as exc:
        raise LLMException("AI service returned invalid code review fields.") from exc
