import json
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.codelab_intelligence import codelab_rate_limiter
from app.models.codelab import CodingActivityEvent
from app.models.resource import LearningResource
from app.models.task import Task
from app.models.user import User
from app.services.llm.base import LLMProvider, LLMResponse, LLMTimeoutError
from app.services.llm.factory import set_llm_provider_override


class MockInsightsProvider(LLMProvider):
    """Deterministic mock LLMProvider for Coding Insights recommendations & reports."""

    def __init__(
        self,
        raw_content: Optional[str] = None,
        raise_exc: Optional[Exception] = None,
    ):
        self.raw_content = raw_content
        self.raise_exc = raise_exc
        self.calls = 0

    @property
    def provider_name(self) -> str:
        return "mock-gemini"

    @property
    def model_name(self) -> str:
        return "gemini-2.5-flash-mock"

    async def generate_chat_response(
        self,
        messages: List[Dict[str, str]],
        system_instruction: Optional[str] = None,
        max_output_tokens: Optional[int] = None,
        temperature: Optional[float] = None,
        **kwargs: Any,
    ) -> LLMResponse:
        self.calls += 1
        if self.raise_exc is not None:
            raise self.raise_exc

        if self.raw_content is not None:
            content = self.raw_content
        elif system_instruction and "progress report" in system_instruction:
            content = json.dumps(
                {
                    "overall_summary": "Consistent progress across Arrays and Trees with room to improve Binary Search.",
                    "strongest_topics": ["Arrays"],
                    "weakest_topics": ["Binary Search"],
                    "recently_improved": ["Hashing"],
                    "recommended_next_steps": [
                        "Practise 2 Medium Binary Search boundary problems.",
                        "Review off-by-one loop conditions.",
                    ],
                }
            )
        else:
            content = json.dumps(
                {
                    "recommendations": [
                        {
                            "recommended_topic": "Binary Search",
                            "reason": "Observed low success rate and recurring off-by-one boundary errors.",
                            "suggested_difficulty": "Medium",
                            "recommended_problems_count": 2,
                            "suggested_resources": ["Binary Search Patterns Guide", "Fake External URL Should Be Filtered"],
                            "suggested_task_title": "Practise Binary Search Boundary Conditions",
                        }
                    ]
                }
            )

        return LLMResponse(content=content, model=self.model_name, finish_reason="STOP", inference_ms=11)

    async def health_check(self) -> Dict[str, Any]:
        return {"status": "ready", "provider": self.provider_name, "model": self.model_name, "configured": True}


@pytest.fixture(autouse=True)
def reset_provider_and_rate_limiter():
    codelab_rate_limiter._history.clear()
    yield
    set_llm_provider_override(None)
    codelab_rate_limiter._history.clear()


@pytest.mark.asyncio
async def test_new_user_with_no_coding_history(client: AsyncClient, db_session: AsyncSession):
    from app.core.security import hash_password, create_access_token
    fresh_user = User(
        email="fresh_insights_user@studypilot.io",
        password_hash=hash_password("FreshPass123!"),
        full_name="Fresh Insights User",
        is_active=True,
    )
    db_session.add(fresh_user)
    await db_session.commit()
    await db_session.refresh(fresh_user)
    token = create_access_token({"sub": str(fresh_user.id), "email": fresh_user.email})
    headers = {"Authorization": f"Bearer {token}"}

    ov = await client.get("/api/v1/codelab/insights/overview", headers=headers)
    assert ov.status_code == 200
    data = ov.json()
    assert data["has_activity"] is False
    assert data["problems_attempted"] == 0
    assert data["problems_solved"] == 0
    assert data["overall_success_rate"] == 0.0

    rec = await client.post("/api/v1/codelab/insights/recommendations", headers=headers)
    assert rec.status_code == 200
    assert rec.json()["insufficient_data"] is True

    rep = await client.post(
        "/api/v1/codelab/insights/reports/generate",
        json={"period": "weekly"},
        headers=headers,
    )
    assert rep.status_code == 200
    assert rep.json()["insufficient_data"] is True


@pytest.mark.asyncio
async def test_compilation_success_does_not_count_as_solved_and_limited_activity(
    auth_client: AsyncClient,
):
    # Execute (compilation success) should NOT count as solved DSA problem
    r_exec = await auth_client.post(
        "/api/v1/codelab/insights/activity",
        json={
            "problem_number": 704,
            "problem_title": "Binary Search",
            "topic": "Binary Search",
            "difficulty": "Easy",
            "language": "python",
            "event_type": "execute",
            "outcome": "passed",
            "duration_seconds": 120,
        },
    )
    assert r_exec.status_code == 201

    ov = (await auth_client.get("/api/v1/codelab/insights/overview")).json()
    assert ov["problems_attempted"] == 1
    assert ov["problems_solved"] == 0

    # Limited activity (< 3 attempts) must show insufficient_data, NOT mastered
    topics = (await auth_client.get("/api/v1/codelab/insights/topics")).json()
    assert topics[0]["topic"] == "Binary Search"
    assert topics[0]["mastery_status"] == "insufficient_data"

    # Single failure must NOT flag a weakness
    weak = (await auth_client.get("/api/v1/codelab/insights/weaknesses")).json()
    assert weak == []


@pytest.mark.asyncio
async def test_extensive_activity_deduplication_streaks_and_mistakes(
    auth_client: AsyncClient,
    test_user: User,
    db_session: AsyncSession,
):
    now = datetime.now(timezone.utc)

    # Duplicate identical submissions should not double-count
    for _ in range(2):
        await auth_client.post(
            "/api/v1/codelab/insights/activity",
            json={
                "problem_number": 1,
                "problem_title": "Two Sum",
                "topic": "Arrays",
                "difficulty": "Easy",
                "language": "python",
                "event_type": "submit",
                "outcome": "solved",
                "source_code": "print([0,1])",
                "duration_seconds": 300,
            },
        )

    # Add multi-day events, multi-language, and recurring mistakes directly
    db_session.add_all(
        [
            CodingActivityEvent(
                user_id=test_user.id,
                problem_number=33,
                problem_title="Search in Rotated Sorted Array",
                topic="Binary Search",
                difficulty="Medium",
                language="java",
                event_type="submit",
                outcome="failed",
                mistake_tag="Off-by-one boundary error",
                created_at=now - timedelta(days=1),
            ),
            CodingActivityEvent(
                user_id=test_user.id,
                problem_number=153,
                problem_title="Find Minimum in Rotated Sorted Array",
                topic="Binary Search",
                difficulty="Medium",
                language="cpp",
                event_type="debug",
                outcome="runtime_error",
                mistake_tag="Off-by-one boundary error",
                created_at=now - timedelta(days=2),
            ),
            CodingActivityEvent(
                user_id=test_user.id,
                problem_number=200,
                problem_title="Number of Islands",
                topic="Graphs",
                difficulty="Medium",
                language="python",
                event_type="review",
                outcome="info",
                mistake_tag="Missing visited guard",
                created_at=now,
            ),
        ]
    )
    await db_session.commit()

    ov = (await auth_client.get("/api/v1/codelab/insights/overview")).json()
    assert ov["problems_attempted"] == 5  # 704 from prior test + 1, 33, 153, 200
    assert ov["problems_solved"] == 1
    assert ov["total_submissions"] == 2  # Two Sum deduped + problem 33
    assert ov["current_streak_days"] >= 3
    assert set(ov["languages_used"].keys()) == {"python", "java", "cpp"}

    # Weakness detection flags Binary Search (2 failed Medium problems)
    weak = (await auth_client.get("/api/v1/codelab/insights/weaknesses")).json()
    assert any(w["area"] == "Binary Search" and w["weakness_type"] == "observed" for w in weak)

    # Recurring mistakes distinguishes observed (>=2) vs ai_suggested
    mistakes = (await auth_client.get("/api/v1/codelab/insights/mistakes")).json()
    obs = [m for m in mistakes if m["source_type"] == "observed"]
    ai_s = [m for m in mistakes if m["source_type"] == "ai_suggested"]
    assert any(m["mistake"] == "Off-by-one boundary error" and m["occurrences"] == 2 for m in obs)
    assert any(m["mistake"] == "Missing visited guard" for m in ai_s)

    # Heatmap & difficulty & pagination
    hm = (await auth_client.get("/api/v1/codelab/insights/heatmap?range_days=7")).json()
    assert len(hm) == 7
    diff = (await auth_client.get("/api/v1/codelab/insights/difficulty")).json()
    assert len(diff) == 3
    act = (await auth_client.get("/api/v1/codelab/insights/activity?page=1&page_size=2")).json()
    assert len(act["items"]) == 2


@pytest.mark.asyncio
async def test_recommendations_task_confirmation_and_reports_caching(
    auth_client: AsyncClient,
    test_user: User,
    db_session: AsyncSession,
):
    provider = MockInsightsProvider()
    set_llm_provider_override(provider)

    # Seed user activity + saved resource
    db_session.add(
        LearningResource(
            user_id=test_user.id,
            title="Binary Search Patterns Guide",
            url="https://example.com/bs",
            category="article",
            subject="Binary Search",
        )
    )
    db_session.add(
        CodingActivityEvent(
            user_id=test_user.id,
            problem_number=704,
            problem_title="Binary Search",
            topic="Binary Search",
            difficulty="Easy",
            language="python",
            event_type="submit",
            outcome="solved",
        )
    )
    await db_session.commit()

    # Recommendations filter out fabricated URLs/resources not in user's library
    rec_resp = await auth_client.post("/api/v1/codelab/insights/recommendations")
    assert rec_resp.status_code == 200
    recs = rec_resp.json()["recommendations"]
    assert recs[0]["suggested_resources"] == ["Binary Search Patterns Guide"]

    # Task creation without confirmation -> 400
    r_no_confirm = await auth_client.post(
        "/api/v1/codelab/insights/recommendations/create-task",
        json={"title": "Practice BS", "confirmed": False},
    )
    assert r_no_confirm.status_code == 400

    # Task creation with confirmation -> 200 and persisted
    r_ok = await auth_client.post(
        "/api/v1/codelab/insights/recommendations/create-task",
        json={"title": "Practice BS", "subject": "Binary Search", "confirmed": True},
    )
    assert r_ok.status_code == 200
    task_id = r_ok.json()["task_id"]
    task_row = (await db_session.execute(select(Task).where(Task.id == task_id))).scalar_one_or_none()
    assert task_row is not None and task_row.user_id == test_user.id

    # Weekly & monthly reports + caching
    calls_before = provider.calls
    w1 = await auth_client.post("/api/v1/codelab/insights/reports/generate", json={"period": "weekly"})
    assert w1.status_code == 200
    assert w1.json()["cached"] is False
    assert provider.calls == calls_before + 1

    w2 = await auth_client.post("/api/v1/codelab/insights/reports/generate", json={"period": "weekly"})
    assert w2.status_code == 200
    assert w2.json()["cached"] is True
    assert provider.calls == calls_before + 1

    m1 = await auth_client.post("/api/v1/codelab/insights/reports/generate", json={"period": "monthly"})
    assert m1.status_code == 200
    assert m1.json()["period"] == "monthly"

    hist = await auth_client.get("/api/v1/codelab/insights/reports")
    assert hist.status_code == 200
    assert len(hist.json()) >= 2


@pytest.mark.asyncio
async def test_insights_unauthenticated_and_cross_user_isolation(
    auth_client: AsyncClient,
    auth_client_b: AsyncClient,
):
    await auth_client.post(
        "/api/v1/codelab/insights/activity",
        json={"problem_number": 1, "language": "python", "event_type": "submit", "outcome": "solved"},
    )
    ov_b = await auth_client_b.get("/api/v1/codelab/insights/overview")
    assert ov_b.status_code == 200
    assert ov_b.json()["has_activity"] is False


@pytest.mark.asyncio
async def test_insights_unauthenticated_rejected(client: AsyncClient):
    assert (await client.get("/api/v1/codelab/insights/overview")).status_code == 401
    assert (await client.post("/api/v1/codelab/insights/recommendations")).status_code == 401


@pytest.mark.asyncio
async def test_insights_gemini_timeout_and_malformed_response(
    auth_client: AsyncClient,
    test_user: User,
    db_session: AsyncSession,
):
    db_session.add(
        CodingActivityEvent(
            user_id=test_user.id,
            problem_number=1,
            language="python",
            event_type="submit",
            outcome="solved",
        )
    )
    await db_session.commit()

    set_llm_provider_override(MockInsightsProvider(raise_exc=LLMTimeoutError("Timed out")))
    assert (await auth_client.post("/api/v1/codelab/insights/recommendations")).status_code == 504

    set_llm_provider_override(MockInsightsProvider(raw_content="Not JSON"))
    assert (await auth_client.post("/api/v1/codelab/insights/recommendations")).status_code == 502
