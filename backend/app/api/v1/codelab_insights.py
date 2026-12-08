import logging
from typing import List
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.user import User
from app.schemas.codelab import (
    CodingActivityCreate,
    CodingActivityItem,
    CodingOverviewResponse,
    CodingProgressReportResponse,
    CodingTrendsResponse,
    DifficultyPerformanceItem,
    HeatmapDayItem,
    PaginatedActivityResponse,
    ProgressReportRequest,
    RecommendationTaskCreateRequest,
    RecommendationsResponse,
    RecurringMistakeItem,
    TopicPerformanceItem,
    WeaknessItem,
)
from app.services.codelab.insights import CodingInsightsService
from app.services.llm import (
    LLMConfigurationError,
    LLMException,
    LLMQuotaExceededError,
    LLMTimeoutError,
)
from app.api.v1.codelab_intelligence import codelab_rate_limiter

logger = logging.getLogger("studypilot.codelab.insights")

router = APIRouter(prefix="/codelab/insights", tags=["CodeLab Insights & Analytics"])


def _map_llm_err(err: Exception) -> HTTPException:
    if isinstance(err, LLMConfigurationError):
        return HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="AI service is currently unconfigured.")
    if isinstance(err, LLMQuotaExceededError):
        return HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="AI provider rate limit reached.")
    if isinstance(err, LLMTimeoutError):
        return HTTPException(status_code=status.HTTP_504_GATEWAY_TIMEOUT, detail="AI request timed out. Please try again.")
    return HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(err) or "AI service error.")


@router.post("/activity", response_model=CodingActivityItem, status_code=status.HTTP_201_CREATED)
async def record_coding_activity(
    payload: CodingActivityCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CodingActivityItem:
    """Record a CodeLab coding activity event scoped to the authenticated user."""
    ev = await CodingInsightsService.record_activity(current_user.id, payload, db)
    return CodingActivityItem(
        id=ev.id,
        problem_number=ev.problem_number,
        problem_title=ev.problem_title,
        topic=ev.topic,
        difficulty=ev.difficulty,
        language=ev.language,
        event_type=ev.event_type,
        outcome=ev.outcome,
        error_category=ev.error_category,
        mistake_tag=ev.mistake_tag,
        duration_seconds=ev.duration_seconds,
        created_at=ev.created_at.isoformat() if ev.created_at else None,
    )


@router.get("/overview", response_model=CodingOverviewResponse)
async def get_coding_overview(
    range_days: int = Query(default=30, ge=1, le=365),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CodingOverviewResponse:
    return await CodingInsightsService.get_overview(current_user, db, range_days=range_days)


@router.get("/topics", response_model=List[TopicPerformanceItem])
async def get_topic_performance(
    range_days: int = Query(default=90, ge=1, le=365),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> List[TopicPerformanceItem]:
    return await CodingInsightsService.get_topic_performance(current_user, db, range_days=range_days)


@router.get("/difficulty", response_model=List[DifficultyPerformanceItem])
async def get_difficulty_performance(
    range_days: int = Query(default=90, ge=1, le=365),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> List[DifficultyPerformanceItem]:
    return await CodingInsightsService.get_difficulty_performance(current_user, db, range_days=range_days)


@router.get("/heatmap", response_model=List[HeatmapDayItem])
async def get_coding_heatmap(
    range_days: int = Query(default=90, ge=7, le=365),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> List[HeatmapDayItem]:
    return await CodingInsightsService.get_heatmap(current_user, db, range_days=range_days)


@router.get("/trends", response_model=CodingTrendsResponse)
async def get_coding_trends(
    range_days: int = Query(default=30, ge=7, le=365),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CodingTrendsResponse:
    return await CodingInsightsService.get_trends(current_user, db, range_days=range_days)


@router.get("/activity", response_model=PaginatedActivityResponse)
async def list_coding_activity(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PaginatedActivityResponse:
    return await CodingInsightsService.get_paginated_activity(
        current_user, db, page=page, page_size=page_size
    )


@router.get("/weaknesses", response_model=List[WeaknessItem])
async def get_weaknesses(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> List[WeaknessItem]:
    return await CodingInsightsService.detect_weaknesses(current_user, db)


@router.get("/mistakes", response_model=List[RecurringMistakeItem])
async def get_recurring_mistakes(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> List[RecurringMistakeItem]:
    return await CodingInsightsService.analyze_recurring_mistakes(current_user, db)


@router.post("/recommendations", response_model=RecommendationsResponse)
async def generate_recommendations(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> RecommendationsResponse:
    codelab_rate_limiter.check_rate_limit(f"user_{current_user.id}")
    try:
        return await CodingInsightsService.generate_recommendations(current_user, db)
    except LLMException as err:
        raise _map_llm_err(err)


@router.post("/recommendations/create-task")
async def create_task_from_recommendation(
    req: RecommendationTaskCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Create a study task from a recommendation ONLY when explicitly confirmed by the user."""
    if not req.confirmed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit user confirmation (confirmed=true) is required before creating a study task.",
        )
    task = await CodingInsightsService.create_task_from_recommendation(req, current_user, db)
    return {
        "status": "created",
        "task_id": task.id,
        "title": task.title,
        "subject": task.subject,
    }


@router.post("/reports/generate", response_model=CodingProgressReportResponse)
async def generate_progress_report(
    req: ProgressReportRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CodingProgressReportResponse:
    codelab_rate_limiter.check_rate_limit(f"user_{current_user.id}")
    try:
        return await CodingInsightsService.generate_progress_report(req, current_user, db)
    except LLMException as err:
        raise _map_llm_err(err)


@router.get("/reports", response_model=List[CodingProgressReportResponse])
async def list_progress_reports(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> List[CodingProgressReportResponse]:
    return await CodingInsightsService.list_reports(current_user, db)
