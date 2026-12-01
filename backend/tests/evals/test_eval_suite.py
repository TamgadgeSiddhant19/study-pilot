import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from tests.evals.dataset import EVAL_CASES
from tests.evals.runner import StudyPilotEvalRunner, export_evaluation_reports
from tests.evals.schema import EvalCase, EvalCaseResult


_SESSION_RESULTS: list[EvalCaseResult] = []


@pytest.fixture(scope="module", autouse=True)
def write_eval_reports_on_finish():
    _SESSION_RESULTS.clear()
    yield
    if _SESSION_RESULTS:
        export_evaluation_reports(_SESSION_RESULTS)


@pytest.mark.eval
@pytest.mark.asyncio
@pytest.mark.parametrize("eval_case", EVAL_CASES, ids=[c.id for c in EVAL_CASES])
async def test_studypilot_eval_case(
    eval_case: EvalCase,
    db_session: AsyncSession,
    monkeypatch,
):
    """Execute each structured StudyPilot evaluation scenario against the real LangGraph agent."""
    runner = StudyPilotEvalRunner()
    result = await runner.run_case(eval_case, db=db_session, monkeypatch=monkeypatch)
    _SESSION_RESULTS.append(result)
    assert result.passed, f"[{eval_case.id}] {result.failure_reason}\nActual: {result.actual_summary}"
