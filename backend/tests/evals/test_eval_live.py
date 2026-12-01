import os
import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.services.llm.langchain_provider import LangChainGeminiProvider
from tests.evals.dataset import EVAL_CASES
from tests.evals.runner import StudyPilotEvalRunner


@pytest.mark.eval_live
@pytest.mark.asyncio
async def test_live_gemini_eval_sample(db_session: AsyncSession):
    """
    Optional live Gemini evaluation (run manually with `pytest -m eval_live`).
    Skips cleanly when GEMINI_API_KEY is not configured or RUN_LIVE_EVALS!=1.
    """
    api_key = (settings.GEMINI_API_KEY or "").strip()
    if not api_key or api_key.startswith("your-") or os.getenv("RUN_LIVE_EVALS") != "1":
        pytest.skip("Live Gemini evals require GEMINI_API_KEY and RUN_LIVE_EVALS=1.")

    provider = LangChainGeminiProvider(api_key=api_key)
    runner = StudyPilotEvalRunner(provider=provider)
    sample_cases = [c for c in EVAL_CASES if c.id in ("pers_001", "tool_018", "rag_014")]

    for case in sample_cases:
        res = await runner.run_case(case, db=db_session)
        assert res.passed, f"[{case.id}] {res.failure_reason}"
