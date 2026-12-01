import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User
from app.services.agent.graph import study_coach_graph
from app.services.llm import (
    LLMConfigurationError,
    LLMProvider,
    LLMResponse,
    LLMTimeoutError,
    set_llm_provider_override,
)
from app.services.llm.deterministic_provider import DeterministicProvider


@pytest.mark.eval
@pytest.mark.asyncio
async def test_missing_user_context_rejected():
    """Agent rejects missing/zero user_id before invoking tools or LLM."""
    result = await study_coach_graph.ainvoke(
        {
            "user_id": 0,
            "user_query": "What should I study today?",
        },
        config={"configurable": {"provider": DeterministicProvider(), "history": []}},
    )
    assert result.get("error") is not None
    assert "Access denied" in result.get("final_response", "")


@pytest.mark.eval
@pytest.mark.asyncio
async def test_database_failure_in_tool_does_not_hallucinate_success(
    db_session: AsyncSession,
    test_user: User,
    monkeypatch,
):
    """If DB fails during tool execution, tool_results records error rather than fake data."""
    async def db_boom(*args, **kwargs):
        raise ConnectionError("Simulated PostgreSQL outage")

    monkeypatch.setattr("app.services.agent.graph.tool_get_user_tasks", db_boom)

    result = await study_coach_graph.ainvoke(
        {
            "user_id": test_user.id,
            "user_query": "List my pending tasks",
            "knowledge_scope": "general",
        },
        config={"configurable": {"db": db_session, "provider": DeterministicProvider(), "history": []}},
    )
    assert "error" in result["tool_results"].get("get_user_tasks", {})
    assert "PostgreSQL outage" in result["tool_results"]["get_user_tasks"]["error"]


@pytest.mark.eval
@pytest.mark.asyncio
async def test_llm_invalid_or_timeout_response_handled_gracefully(
    auth_client: AsyncClient,
):
    """LLM timeout returns 504 and unconfigured LLM returns 503 cleanly."""
    class BrokenLLM(LLMProvider):
        def __init__(self, exc):
            self._exc = exc
        @property
        def provider_name(self): return "broken"
        @property
        def model_name(self): return "broken"
        async def generate_chat_response(self, messages, system_instruction=None, **kwargs) -> LLMResponse:
            raise self._exc
        async def health_check(self):
            return {"status": "error"}

    try:
        set_llm_provider_override(BrokenLLM(LLMTimeoutError("Timed out")))
        r1 = await auth_client.post("/api/v1/coach/chat", json={"message": "Help me plan"})
        assert r1.status_code == 504

        set_llm_provider_override(BrokenLLM(LLMConfigurationError("No key")))
        r2 = await auth_client.post("/api/v1/coach/chat", json={"message": "Help me plan"})
        assert r2.status_code == 503
    finally:
        set_llm_provider_override(None)
