import logging
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.database import get_db
from app.models.user import User
from app.schemas.codelab import (
    CodeComplexityRequest,
    CodeComplexityResponse,
    CodeDebugRequest,
    CodeDebugResponse,
    CodeExplainRequest,
    CodeExplainResponse,
    CodeHintRequest,
    CodeHintResetRequest,
    CodeHintResponse,
    CodeHintSessionResponse,
    CodeReviewRequest,
    CodeReviewResponse,
    InterviewCodeSubmitRequest,
    InterviewListItem,
    InterviewRespondRequest,
    InterviewSessionResponse,
    InterviewStartRequest,
    TestGenerateRequest,
    TestGenerateResponse,
    TestRunRequest,
    TestRunResponse,
    TestSessionResponse,
)
from app.services.codelab.intelligence import CodeLabIntelligenceService
from app.services.llm import (
    LLMConfigurationError,
    LLMException,
    LLMQuotaExceededError,
    LLMTimeoutError,
)
from app.services.llm.rate_limiter import UserRateLimiter

logger = logging.getLogger("studypilot.codelab")

router = APIRouter(prefix="/code", tags=["CodeLab Intelligence"])

codelab_rate_limiter = UserRateLimiter(
    max_requests=settings.LLM_RATE_LIMIT_PER_MINUTE,
    window_seconds=60,
)


@router.post("/explain", response_model=CodeExplainResponse)
async def explain_code(
    req: CodeExplainRequest,
    current_user: User = Depends(get_current_user),
) -> CodeExplainResponse:
    """Generate a grounded, structured AI explanation for CodeLab editor code."""
    codelab_rate_limiter.check_rate_limit(f"user_{current_user.id}")

    logger.info(
        "User %s requested CodeLab AI explanation (%s, %d bytes)",
        current_user.id,
        req.language,
        len(req.source_code),
    )

    try:
        return await CodeLabIntelligenceService.explain_code(req=req, user=current_user)
    except LLMConfigurationError as err:
        logger.warning("CodeLab AI configuration error: %s", err)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI explanation service is currently unconfigured.",
        )
    except LLMQuotaExceededError as err:
        logger.warning("CodeLab AI quota error: %s", err)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="AI provider rate limit reached. Please try again shortly.",
        )
    except LLMTimeoutError as err:
        logger.warning("CodeLab AI timeout: %s", err)
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="AI explanation request timed out. Please try again.",
        )
    except LLMException as err:
        logger.warning("CodeLab AI provider error: %s", err)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(err) or "AI explanation service encountered an error.",
        )


@router.post("/debug", response_model=CodeDebugResponse)
async def debug_code(
    req: CodeDebugRequest,
    current_user: User = Depends(get_current_user),
) -> CodeDebugResponse:
    """Analyze compilation, runtime, or logical errors in CodeLab editor code."""
    codelab_rate_limiter.check_rate_limit(f"user_{current_user.id}")

    logger.info(
        "User %s requested CodeLab AI Debugger (%s, %d bytes)",
        current_user.id,
        req.language,
        len(req.source_code),
    )

    try:
        return await CodeLabIntelligenceService.debug_code(req=req, user=current_user)
    except LLMConfigurationError as err:
        logger.warning("CodeLab AI Debugger configuration error: %s", err)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI debugging service is currently unconfigured.",
        )
    except LLMQuotaExceededError as err:
        logger.warning("CodeLab AI Debugger quota error: %s", err)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="AI provider rate limit reached. Please try again shortly.",
        )
    except LLMTimeoutError as err:
        logger.warning("CodeLab AI Debugger timeout: %s", err)
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="AI debugging request timed out. Please try again.",
        )
    except LLMException as err:
        logger.warning("CodeLab AI Debugger provider error: %s", err)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(err) or "AI debugging service encountered an error.",
        )


@router.post("/complexity", response_model=CodeComplexityResponse)
async def analyze_complexity(
    req: CodeComplexityRequest,
    current_user: User = Depends(get_current_user),
) -> CodeComplexityResponse:
    """Analyze time and auxiliary space complexity of CodeLab editor code."""
    codelab_rate_limiter.check_rate_limit(f"user_{current_user.id}")

    logger.info(
        "User %s requested CodeLab Complexity Analysis (%s, %d bytes)",
        current_user.id,
        req.language,
        len(req.source_code),
    )

    try:
        return await CodeLabIntelligenceService.analyze_complexity(req=req, user=current_user)
    except LLMConfigurationError as err:
        logger.warning("CodeLab Complexity Analyzer configuration error: %s", err)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI complexity analysis service is currently unconfigured.",
        )
    except LLMQuotaExceededError as err:
        logger.warning("CodeLab Complexity Analyzer quota error: %s", err)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="AI provider rate limit reached. Please try again shortly.",
        )
    except LLMTimeoutError as err:
        logger.warning("CodeLab Complexity Analyzer timeout: %s", err)
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="AI complexity analysis request timed out. Please try again.",
        )
    except LLMException as err:
        logger.warning("CodeLab Complexity Analyzer provider error: %s", err)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(err) or "AI complexity analysis service encountered an error.",
        )


@router.post("/hints", response_model=CodeHintResponse)
async def request_code_hint(
    req: CodeHintRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CodeHintResponse:
    """Generate a progressive, user-scoped Smart AI Hint (Levels 1-5) for a CodeLab problem."""
    codelab_rate_limiter.check_rate_limit(f"user_{current_user.id}")

    logger.info(
        "User %s requested Smart AI Hint for problem #%s (%s, level=%s, reveal=%s)",
        current_user.id,
        req.problem_id,
        req.language,
        req.current_hint_level,
        req.reveal_solution,
    )

    try:
        return await CodeLabIntelligenceService.generate_hint(
            req=req, user=current_user, db=db
        )
    except LLMConfigurationError as err:
        logger.warning("CodeLab Smart Hints configuration error: %s", err)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Smart AI Hints service is currently unconfigured.",
        )
    except LLMQuotaExceededError as err:
        logger.warning("CodeLab Smart Hints quota error: %s", err)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="AI provider rate limit reached. Please try again shortly.",
        )
    except LLMTimeoutError as err:
        logger.warning("CodeLab Smart Hints timeout: %s", err)
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Smart AI Hints request timed out. Please try again.",
        )
    except LLMException as err:
        logger.warning("CodeLab Smart Hints provider error: %s", err)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(err) or "Smart AI Hints service encountered an error.",
        )


@router.get("/hints/{problem_id}", response_model=CodeHintSessionResponse)
async def get_code_hint_session(
    problem_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CodeHintSessionResponse:
    """Retrieve the authenticated user's progressive hint history and analytics for a problem."""
    if problem_id < 1:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="problem_id must be >= 1",
        )
    return await CodeLabIntelligenceService.get_hint_session(
        problem_id=problem_id, user=current_user, db=db
    )


@router.post("/hints/reset")
async def reset_code_hint_session(
    req: CodeHintResetRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Reset the authenticated user's hint session for a CodeLab problem."""
    await CodeLabIntelligenceService.reset_hint_session(
        problem_id=req.problem_id, user=current_user, db=db
    )
    return {"status": "reset", "problem_id": req.problem_id}


@router.post("/tests/generate", response_model=TestGenerateResponse)
async def generate_test_cases(
    req: TestGenerateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TestGenerateResponse:
    """Generate categorized test cases (normal, edge, boundary, stress) for a CodeLab problem."""
    codelab_rate_limiter.check_rate_limit(f"user_{current_user.id}")

    logger.info(
        "User %s requested AI Test Case Generation for problem #%s (%s, max_cases=%d)",
        current_user.id,
        req.problem_id,
        req.language,
        req.max_cases,
    )

    try:
        return await CodeLabIntelligenceService.generate_test_cases(
            req=req, user=current_user, db=db
        )
    except LLMConfigurationError as err:
        logger.warning("CodeLab Test Generator configuration error: %s", err)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI Test Case Generator is currently unconfigured.",
        )
    except LLMQuotaExceededError as err:
        logger.warning("CodeLab Test Generator quota error: %s", err)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="AI provider rate limit reached. Please try again shortly.",
        )
    except LLMTimeoutError as err:
        logger.warning("CodeLab Test Generator timeout: %s", err)
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="AI test generation request timed out. Please try again.",
        )
    except LLMException as err:
        logger.warning("CodeLab Test Generator provider error: %s", err)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(err) or "AI test generation service encountered an error.",
        )


@router.get("/tests/{problem_id}", response_model=TestSessionResponse)
async def get_generated_tests(
    problem_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TestSessionResponse:
    """Retrieve the authenticated user's generated test cases and latest run results."""
    if problem_id < 1:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="problem_id must be >= 1",
        )
    return await CodeLabIntelligenceService.get_test_session(
        problem_id=problem_id, user=current_user, db=db
    )


@router.post("/tests/run", response_model=TestRunResponse)
async def run_generated_tests(
    req: TestRunRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TestRunResponse:
    """Execute selected generated test cases against user code via the isolated Judge0 sandbox."""
    result = await CodeLabIntelligenceService.run_generated_tests(
        req=req, user=current_user, db=db
    )
    if result is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No generated test cases found for this problem. Generate test cases first.",
        )
    return result


@router.post("/review", response_model=CodeReviewResponse)
async def review_code(
    req: CodeReviewRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CodeReviewResponse:
    """Perform a structured pull-request-style AI Code Review on CodeLab editor code."""
    codelab_rate_limiter.check_rate_limit(f"user_{current_user.id}")

    logger.info(
        "User %s requested AI Code Review (%s, %d bytes)",
        current_user.id,
        req.language,
        len(req.source_code),
    )

    try:
        return await CodeLabIntelligenceService.review_code(
            req=req, user=current_user, db=db
        )
    except LLMConfigurationError as err:
        logger.warning("CodeLab AI Reviewer configuration error: %s", err)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI Code Reviewer is currently unconfigured.",
        )
    except LLMQuotaExceededError as err:
        logger.warning("CodeLab AI Reviewer quota error: %s", err)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="AI provider rate limit reached. Please try again shortly.",
        )
    except LLMTimeoutError as err:
        logger.warning("CodeLab AI Reviewer timeout: %s", err)
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="AI code review request timed out. Please try again.",
        )
    except LLMException as err:
        logger.warning("CodeLab AI Reviewer provider error: %s", err)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(err) or "AI code review service encountered an error.",
        )


def _handle_interview_llm_error(err: Exception) -> HTTPException:
    if isinstance(err, LLMConfigurationError):
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI Interview Mode is currently unconfigured.",
        )
    if isinstance(err, LLMQuotaExceededError):
        return HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="AI provider rate limit reached. Please try again shortly.",
        )
    if isinstance(err, LLMTimeoutError):
        return HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="AI interviewer request timed out. Please try again.",
        )
    return HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail=str(err) or "AI interviewer service encountered an error.",
    )


@router.post("/interview/start", response_model=InterviewSessionResponse)
async def start_interview(
    req: InterviewStartRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> InterviewSessionResponse:
    """Start a new stateful AI technical interview session."""
    codelab_rate_limiter.check_rate_limit(f"user_{current_user.id}")
    try:
        return await CodeLabIntelligenceService.start_interview(req=req, user=current_user, db=db)
    except LLMException as err:
        raise _handle_interview_llm_error(err)


@router.get("/interview", response_model=List[InterviewListItem])
async def list_interviews(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> List[InterviewListItem]:
    """List previous AI interview sessions for the authenticated user."""
    return await CodeLabIntelligenceService.list_interviews(user=current_user, db=db)


@router.get("/interview/{session_id}", response_model=InterviewSessionResponse)
async def get_interview(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> InterviewSessionResponse:
    """Retrieve or resume an interview session owned by the authenticated user."""
    res = await CodeLabIntelligenceService.get_interview(session_id=session_id, user=current_user, db=db)
    if res is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Interview session not found.")
    return res


@router.post("/interview/{session_id}/respond", response_model=InterviewSessionResponse)
async def respond_interview(
    session_id: int,
    req: InterviewRespondRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> InterviewSessionResponse:
    """Submit a candidate response or hint request in an active interview session."""
    codelab_rate_limiter.check_rate_limit(f"user_{current_user.id}")
    try:
        res = await CodeLabIntelligenceService.respond_interview(
            session_id=session_id, req=req, user=current_user, db=db
        )
    except LLMException as err:
        raise _handle_interview_llm_error(err)
    if res is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Interview session not found.")
    return res


@router.post("/interview/{session_id}/submit-code", response_model=InterviewSessionResponse)
async def submit_interview_code(
    session_id: int,
    req: InterviewCodeSubmitRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> InterviewSessionResponse:
    """Execute candidate code in the isolated Judge0 sandbox and get interviewer follow-up."""
    codelab_rate_limiter.check_rate_limit(f"user_{current_user.id}")
    try:
        res = await CodeLabIntelligenceService.submit_interview_code(
            session_id=session_id, req=req, user=current_user, db=db
        )
    except LLMException as err:
        raise _handle_interview_llm_error(err)
    if res is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Interview session not found.")
    return res


@router.post("/interview/{session_id}/end", response_model=InterviewSessionResponse)
async def end_interview(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> InterviewSessionResponse:
    """Conclude the interview and generate a structured evaluation."""
    codelab_rate_limiter.check_rate_limit(f"user_{current_user.id}")
    try:
        res = await CodeLabIntelligenceService.end_interview(
            session_id=session_id, user=current_user, db=db
        )
    except LLMException as err:
        raise _handle_interview_llm_error(err)
    if res is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Interview session not found.")
    return res
