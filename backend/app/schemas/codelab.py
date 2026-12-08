from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator

from app.schemas.code import SUPPORTED_LANGUAGES


def normalize_language_label(lang: str) -> str:
    norm = lang.strip().lower()
    if norm in ("cpp", "cpp17", "c++"):
        return "cpp"
    if norm in ("java", "java21"):
        return "java"
    if norm in ("python", "python3", "py"):
        return "python"
    return norm


class CodeExplainRequest(BaseModel):
    source_code: str = Field(
        ...,
        min_length=1,
        max_length=65536,
        description="Source code from the CodeLab editor (max 64 KB)",
    )
    language: str = Field(
        ...,
        description="Target programming language: cpp, java, or python",
    )
    problem_title: Optional[str] = Field(
        default=None,
        max_length=250,
        description="Optional problem title for context",
    )
    problem_description: Optional[str] = Field(
        default=None,
        max_length=16000,
        description="Optional problem statement context",
    )
    execution_output: Optional[str] = Field(
        default=None,
        max_length=16000,
        description="Optional stdout from the most recent sandbox execution",
    )
    execution_error: Optional[str] = Field(
        default=None,
        max_length=16000,
        description="Optional stderr or compile_output from the most recent sandbox execution",
    )

    @field_validator("language")
    @classmethod
    def validate_language(cls, v: str) -> str:
        norm = v.strip().lower()
        if norm not in SUPPORTED_LANGUAGES:
            raise ValueError(
                f"Unsupported language '{v}'. Supported languages: cpp, java, python"
            )
        return normalize_language_label(norm)

    @field_validator("source_code")
    @classmethod
    def validate_source_code(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Source code cannot be empty or purely whitespace.")
        return v


class CodeExplanationSections(BaseModel):
    overview: str = Field(..., description="Code overview: purpose and overall approach")
    approach: str = Field(..., description="Algorithm, why it works, key functions/variables")
    step_by_step: List[str] = Field(
        default_factory=list,
        description="Logical step-by-step walkthrough of execution flow",
    )
    example_walkthrough: Optional[str] = Field(
        default=None,
        description="Illustrative trace on an example input, distinct from actual execution output",
    )
    key_concepts: List[str] = Field(
        default_factory=list,
        description="Relevant programming concepts, data structures, and algorithms",
    )
    improvements: List[str] = Field(
        default_factory=list,
        description="Applicable readability, maintainability, or algorithmic improvements",
    )
    summary: str = Field(..., description="Concise summary of the implementation")


class CodeExplainResponse(BaseModel):
    language: str
    sections: CodeExplanationSections
    model: str
    has_execution_context: bool = False
    inference_ms: int = 0


class DebugTestCaseItem(BaseModel):
    input: Optional[str] = Field(default=None, max_length=4000)
    expected_output: Optional[str] = Field(default=None, max_length=4000)
    actual_output: Optional[str] = Field(default=None, max_length=4000)
    passed: Optional[bool] = None
    error: Optional[str] = Field(default=None, max_length=4000)


class CodeDebugRequest(BaseModel):
    source_code: str = Field(
        ...,
        min_length=1,
        max_length=65536,
        description="Source code from the CodeLab editor (max 64 KB)",
    )
    language: str = Field(
        ...,
        description="Target programming language: cpp, java, or python",
    )
    problem_title: Optional[str] = Field(default=None, max_length=250)
    problem_description: Optional[str] = Field(default=None, max_length=16000)
    compiler_error: Optional[str] = Field(default=None, max_length=16000)
    runtime_error: Optional[str] = Field(default=None, max_length=16000)
    execution_output: Optional[str] = Field(default=None, max_length=16000)
    expected_output: Optional[str] = Field(default=None, max_length=8000)
    actual_output: Optional[str] = Field(default=None, max_length=8000)
    test_results: Optional[List[DebugTestCaseItem]] = Field(default=None, max_length=25)
    failed_test_cases: Optional[List[DebugTestCaseItem]] = Field(default=None, max_length=25)

    @field_validator("language")
    @classmethod
    def validate_language(cls, v: str) -> str:
        norm = v.strip().lower()
        if norm not in SUPPORTED_LANGUAGES:
            raise ValueError(
                f"Unsupported language '{v}'. Supported languages: cpp, java, python"
            )
        return normalize_language_label(norm)

    @field_validator("source_code")
    @classmethod
    def validate_source_code(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Source code cannot be empty or purely whitespace.")
        return v


class DebugErrorLocation(BaseModel):
    line: Optional[int] = Field(default=None, ge=1)
    column: Optional[int] = Field(default=None, ge=1)
    snippet: Optional[str] = Field(default=None, max_length=500)


ErrorCategoryType = Literal["compilation", "runtime", "logical", "potential", "none"]
SeverityType = Literal["critical", "high", "medium", "low", "info"]
ConfidenceType = Literal["high", "medium", "low"]


class CodeDebugResponse(BaseModel):
    language: str
    analysis_mode: Literal["execution_backed", "static_analysis"]
    error_detected: bool
    error_category: ErrorCategoryType
    severity: SeverityType
    root_cause: str
    error_location: Optional[DebugErrorLocation] = None
    explanation: str
    suggested_fix: str
    corrected_code: Optional[str] = None
    prevention_tips: List[str] = Field(default_factory=list)
    confidence: ConfidenceType
    additional_notes: Optional[str] = None
    model: str
    inference_ms: int = 0


class CodeComplexityRequest(BaseModel):
    source_code: str = Field(
        ...,
        min_length=1,
        max_length=65536,
        description="Source code from the CodeLab editor (max 64 KB)",
    )
    language: str = Field(
        ...,
        description="Target programming language: cpp, java, or python",
    )
    problem_title: Optional[str] = Field(default=None, max_length=250)
    problem_description: Optional[str] = Field(default=None, max_length=16000)

    @field_validator("language")
    @classmethod
    def validate_language(cls, v: str) -> str:
        norm = v.strip().lower()
        if norm not in SUPPORTED_LANGUAGES:
            raise ValueError(
                f"Unsupported language '{v}'. Supported languages: cpp, java, python"
            )
        return normalize_language_label(norm)

    @field_validator("source_code")
    @classmethod
    def validate_source_code(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Source code cannot be empty or purely whitespace.")
        return v


class ComplexityDetail(BaseModel):
    big_o: str = Field(..., max_length=120)
    explanation: str
    assumptions: List[str] = Field(default_factory=list)


class BottleneckItem(BaseModel):
    section: str = Field(..., max_length=250)
    line_start: Optional[int] = Field(default=None, ge=1)
    line_end: Optional[int] = Field(default=None, ge=1)
    reason: str
    impact: str


class OptimizationSuggestion(BaseModel):
    approach: str
    expected_time: Optional[str] = Field(default=None, max_length=120)
    expected_space: Optional[str] = Field(default=None, max_length=120)
    trade_offs: str
    pseudocode: Optional[str] = None


class CodeComplexityResponse(BaseModel):
    language: str
    overview: str
    time_complexity: ComplexityDetail
    space_complexity: ComplexityDetail
    best_case: Optional[ComplexityDetail] = None
    average_case: Optional[ComplexityDetail] = None
    worst_case: Optional[ComplexityDetail] = None
    reasoning: str
    bottlenecks: List[BottleneckItem] = Field(default_factory=list)
    optimizations: List[OptimizationSuggestion] = Field(default_factory=list)
    assumptions: List[str] = Field(default_factory=list)
    confidence: ConfidenceType
    summary: str
    estimate_disclaimer: str = (
        "Static algorithmic estimate based on code structure; not a formal proof or measured runtime benchmark."
    )
    model: str
    inference_ms: int = 0


class PreviousHintItem(BaseModel):
    hint_level: int = Field(..., ge=1, le=5)
    hint_title: str = Field(..., max_length=250)
    hint_content: str = Field(..., max_length=8000)


class CodeHintRequest(BaseModel):
    problem_id: int = Field(..., ge=1, description="Problem ID from CodeLab catalog")
    problem_title: Optional[str] = Field(default=None, max_length=250)
    problem_description: Optional[str] = Field(default=None, max_length=16000)
    examples: Optional[List[str]] = Field(default=None, max_length=10)
    constraints: Optional[List[str]] = Field(default=None, max_length=20)
    difficulty: Optional[str] = Field(default=None, max_length=30)
    topic: Optional[str] = Field(default=None, max_length=120)
    pattern: Optional[str] = Field(default=None, max_length=120)
    language: str = Field(default="python", description="Selected language: cpp, java, or python")
    source_code: Optional[str] = Field(default=None, max_length=65536)
    failed_test_cases: Optional[List[DebugTestCaseItem]] = Field(default=None, max_length=25)
    execution_error: Optional[str] = Field(default=None, max_length=16000)
    current_hint_level: Optional[int] = Field(default=None, ge=1, le=5)
    reveal_solution: bool = Field(default=False)
    previous_hints: Optional[List[PreviousHintItem]] = Field(default=None, max_length=10)
    user_question: Optional[str] = Field(default=None, max_length=1000)

    @field_validator("language")
    @classmethod
    def validate_language(cls, v: str) -> str:
        norm = v.strip().lower()
        if norm not in SUPPORTED_LANGUAGES:
            raise ValueError(
                f"Unsupported language '{v}'. Supported languages: cpp, java, python"
            )
        return normalize_language_label(norm)


class HintAnalyticsSummary(BaseModel):
    hints_requested: int = 0
    highest_level: int = 0
    solution_revealed: bool = False
    is_solved: bool = False
    attempts: int = 0


class CodeHintResponse(BaseModel):
    problem_id: int
    hint_level: int = Field(..., ge=1, le=5)
    hint_title: str
    hint_content: str
    learning_objective: str
    next_step: str
    is_solution_revealed: bool = False
    solution_content: Optional[str] = None
    history: List["CodeHintHistoryItem"] = Field(default_factory=list)
    analytics: Optional[HintAnalyticsSummary] = None
    model: str
    inference_ms: int = 0


class CodeHintHistoryItem(BaseModel):
    hint_level: int = Field(..., ge=1, le=5)
    hint_title: str
    hint_content: str
    learning_objective: str
    next_step: str
    is_solution_revealed: bool = False
    solution_content: Optional[str] = None
    created_at: Optional[str] = None


class CodeHintSessionResponse(BaseModel):
    problem_id: int
    highest_level: int = 0
    is_solution_revealed: bool = False
    hints: List[CodeHintHistoryItem] = Field(default_factory=list)
    analytics: Optional[HintAnalyticsSummary] = None


class CodeHintResetRequest(BaseModel):
    problem_id: int = Field(..., ge=1)


TestCategoryType = Literal["normal", "edge", "boundary", "stress"]
ExpectedOutputStatusType = Literal["verified", "inferred", "unavailable"]
ComparisonModeType = Literal["exact", "unordered_tokens", "numeric_tolerance"]
TestExecutionVerdictType = Literal[
    "passed",
    "failed",
    "compilation_error",
    "runtime_error",
    "comparison_unavailable",
    "timeout",
]


class ExistingTestCaseInput(BaseModel):
    input: str = Field(..., min_length=1, max_length=16000)
    expected_output: str = Field(..., max_length=16000)


class TestGenerateRequest(BaseModel):
    problem_id: int = Field(..., ge=1)
    problem_title: Optional[str] = Field(default=None, max_length=250)
    problem_description: Optional[str] = Field(default=None, max_length=16000)
    input_format: Optional[str] = Field(default=None, max_length=4000)
    output_format: Optional[str] = Field(default=None, max_length=4000)
    constraints: Optional[List[str]] = Field(default=None, max_length=25)
    examples: Optional[List[ExistingTestCaseInput]] = Field(default=None, max_length=10)
    difficulty: Optional[str] = Field(default=None, max_length=30)
    language: str = Field(default="python")
    source_code: Optional[str] = Field(default=None, max_length=65536)
    failed_test_cases: Optional[List[DebugTestCaseItem]] = Field(default=None, max_length=25)
    max_cases: int = Field(default=6, ge=1, le=12)
    regenerate: bool = Field(default=False)

    @field_validator("language")
    @classmethod
    def validate_language(cls, v: str) -> str:
        norm = v.strip().lower()
        if norm not in SUPPORTED_LANGUAGES:
            raise ValueError(
                f"Unsupported language '{v}'. Supported languages: cpp, java, python"
            )
        return normalize_language_label(norm)


class GeneratedTestCase(BaseModel):
    test_case_id: str = Field(..., max_length=64)
    category: TestCategoryType
    title: str = Field(..., max_length=200)
    description: str
    input: str = Field(..., max_length=16384)
    expected_output: Optional[str] = Field(default=None, max_length=16384)
    explanation: str
    difficulty: str = Field(default="medium", max_length=30)
    constraints_checked: List[str] = Field(default_factory=list)
    confidence: ConfidenceType = "medium"
    expected_output_status: ExpectedOutputStatusType = "inferred"
    comparison_mode: ComparisonModeType = "exact"


class TestGenerateResponse(BaseModel):
    problem_id: int
    language: str
    test_cases: List[GeneratedTestCase] = Field(default_factory=list)
    missing_context_warning: Optional[str] = None
    model: str
    inference_ms: int = 0


class TestRunRequest(BaseModel):
    problem_id: int = Field(..., ge=1)
    language: str
    source_code: str = Field(..., min_length=1, max_length=65536)
    test_case_ids: Optional[List[str]] = Field(default=None, max_length=12)
    comparison_mode: Optional[ComparisonModeType] = None
    include_failure_analysis: bool = Field(default=True)

    @field_validator("language")
    @classmethod
    def validate_language(cls, v: str) -> str:
        norm = v.strip().lower()
        if norm not in SUPPORTED_LANGUAGES:
            raise ValueError(
                f"Unsupported language '{v}'. Supported languages: cpp, java, python"
            )
        return normalize_language_label(norm)

    @field_validator("source_code")
    @classmethod
    def validate_source_code(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Source code cannot be empty or purely whitespace.")
        return v


class TestCaseExecutionResult(BaseModel):
    test_case_id: str
    title: str
    category: TestCategoryType
    input: str
    expected_output: Optional[str] = None
    expected_output_status: ExpectedOutputStatusType
    actual_output: Optional[str] = None
    verdict: TestExecutionVerdictType
    status: str
    status_id: int
    compiler_error: Optional[str] = None
    runtime_error: Optional[str] = None
    time: Optional[str] = None
    memory: Optional[int] = None
    failure_explanation: Optional[str] = None


class TestRunResponse(BaseModel):
    problem_id: int
    language: str
    total: int
    passed_count: int
    failed_count: int
    error_count: int
    unavailable_count: int
    results: List[TestCaseExecutionResult] = Field(default_factory=list)


class TestSessionResponse(BaseModel):
    problem_id: int
    language: Optional[str] = None
    test_cases: List[GeneratedTestCase] = Field(default_factory=list)
    last_run: Optional[TestRunResponse] = None


ReviewSeverityType = Literal["critical", "high", "medium", "low", "informational"]
ReviewCategoryType = Literal[
    "readability",
    "maintainability",
    "performance",
    "best_practices",
    "error_handling",
    "security",
    "code_smell",
]
ReviewQualityType = Literal["excellent", "good", "fair", "needs_work"]


class CodeReviewRequest(BaseModel):
    source_code: str = Field(
        ...,
        min_length=1,
        max_length=65536,
        description="Source code from the CodeLab editor (max 64 KB)",
    )
    language: str = Field(
        ...,
        description="Target programming language: cpp, java, or python",
    )
    problem_id: Optional[int] = Field(default=None, ge=1)
    problem_title: Optional[str] = Field(default=None, max_length=250)
    problem_description: Optional[str] = Field(default=None, max_length=16000)
    execution_output: Optional[str] = Field(default=None, max_length=16000)
    execution_error: Optional[str] = Field(default=None, max_length=16000)
    complexity_summary: Optional[str] = Field(default=None, max_length=4000)

    @field_validator("language")
    @classmethod
    def validate_language(cls, v: str) -> str:
        norm = v.strip().lower()
        if norm not in SUPPORTED_LANGUAGES:
            raise ValueError(
                f"Unsupported language '{v}'. Supported languages: cpp, java, python"
            )
        return normalize_language_label(norm)

    @field_validator("source_code")
    @classmethod
    def validate_source_code(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Source code cannot be empty or purely whitespace.")
        return v


class CodeReviewFinding(BaseModel):
    finding_id: str = Field(..., max_length=64)
    title: str = Field(..., max_length=250)
    category: ReviewCategoryType
    severity: ReviewSeverityType
    description: str
    why_it_matters: str
    suggested_improvement: str
    line_start: Optional[int] = Field(default=None, ge=1)
    line_end: Optional[int] = Field(default=None, ge=1)
    confidence: ConfidenceType = "medium"


class CodeReviewResponse(BaseModel):
    language: str
    overall_assessment: str
    overall_quality: ReviewQualityType
    strengths: List[str] = Field(default_factory=list)
    findings: List[CodeReviewFinding] = Field(default_factory=list)
    suggested_refactoring: Optional[str] = None
    summary: str
    review_disclaimer: str = (
        "AI pull-request-style review based on code inspection; not a formal static-analysis or security certification."
    )
    model: str
    inference_ms: int = 0


InterviewType = Literal["dsa", "coding_fundamentals", "problem_solving"]
InterviewDifficulty = Literal["Easy", "Medium", "Hard"]
InterviewStyle = Literal["practice", "timed"]
InterviewStage = Literal[
    "introduction",
    "problem_discussion",
    "approach_evaluation",
    "coding",
    "follow_up",
    "final_evaluation",
    "completed",
]
InterviewStatus = Literal["active", "completed", "interrupted"]


class InterviewStartRequest(BaseModel):
    interview_type: InterviewType = "dsa"
    difficulty: InterviewDifficulty = "Medium"
    topic: str = Field(default="Arrays", min_length=2, max_length=100)
    language: str = Field(default="python")
    duration_minutes: int = Field(default=30, ge=5, le=120)
    style: InterviewStyle = "practice"
    problem_id: Optional[int] = Field(default=None, ge=1)
    problem_title: Optional[str] = Field(default=None, max_length=250)
    problem_description: Optional[str] = Field(default=None, max_length=16000)
    examples: Optional[List[ExistingTestCaseInput]] = Field(default=None, max_length=10)
    constraints: Optional[List[str]] = Field(default=None, max_length=25)

    @field_validator("language")
    @classmethod
    def validate_language(cls, v: str) -> str:
        norm = v.strip().lower()
        if norm not in SUPPORTED_LANGUAGES:
            raise ValueError(
                f"Unsupported language '{v}'. Supported languages: cpp, java, python"
            )
        return normalize_language_label(norm)


class InterviewRespondRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=8000)
    source_code: Optional[str] = Field(default=None, max_length=65536)
    request_hint: bool = Field(default=False)
    advance_stage: Optional[InterviewStage] = None

    @field_validator("message")
    @classmethod
    def validate_message(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Candidate response cannot be empty.")
        return v


class InterviewCodeSubmitRequest(BaseModel):
    source_code: str = Field(..., min_length=1, max_length=65536)
    stdin: Optional[str] = Field(default="", max_length=16000)
    language: Optional[str] = None

    @field_validator("source_code")
    @classmethod
    def validate_source_code(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Source code cannot be empty or purely whitespace.")
        return v

    @field_validator("language")
    @classmethod
    def validate_language(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        norm = v.strip().lower()
        if norm not in SUPPORTED_LANGUAGES:
            raise ValueError(
                f"Unsupported language '{v}'. Supported languages: cpp, java, python"
            )
        return normalize_language_label(norm)


class InterviewMessageItem(BaseModel):
    role: Literal["interviewer", "candidate"]
    content: str
    stage: InterviewStage
    created_at: Optional[str] = None


class InterviewEvaluation(BaseModel):
    overall_assessment: str
    evaluation_criteria_note: str = (
        "Qualitative rubric across problem understanding, approach, communication, complexity, and execution-grounded correctness."
    )
    strengths: List[str] = Field(default_factory=list)
    weaknesses: List[str] = Field(default_factory=list)
    missed_edge_cases: List[str] = Field(default_factory=list)
    approach_quality: str
    code_quality: str
    complexity_analysis: str
    communication_feedback: str
    recommended_topics: List[str] = Field(default_factory=list)
    suggested_next_problems: List[str] = Field(default_factory=list)
    code_correctness_grounded: bool = False


class InterviewSessionResponse(BaseModel):
    session_id: int
    interview_type: InterviewType
    difficulty: InterviewDifficulty
    topic: str
    language: str
    duration_minutes: int
    style: InterviewStyle
    stage: InterviewStage
    status: InterviewStatus
    problem_id: Optional[int] = None
    problem_title: str
    problem_description: str
    examples: List[ExistingTestCaseInput] = Field(default_factory=list)
    constraints: List[str] = Field(default_factory=list)
    messages: List[InterviewMessageItem] = Field(default_factory=list)
    latest_code: Optional[str] = None
    latest_execution: Optional[Dict[str, Any]] = None
    evaluation: Optional[InterviewEvaluation] = None
    started_at: Optional[str] = None
    updated_at: Optional[str] = None


class InterviewListItem(BaseModel):
    session_id: int
    problem_title: str
    difficulty: InterviewDifficulty
    topic: str
    language: str
    stage: InterviewStage
    status: InterviewStatus
    started_at: Optional[str] = None


# ---------------------------------------------------------------------------
# Stage 8: Coding Performance & Learning Insights Schemas
# ---------------------------------------------------------------------------

CodingEventType = Literal[
    "execute",
    "submit",
    "test_run",
    "debug",
    "hint",
    "complexity",
    "review",
    "interview",
]

CodingOutcomeType = Literal[
    "solved",
    "passed",
    "failed",
    "compilation_error",
    "runtime_error",
    "timeout",
    "partial",
    "abandoned",
    "info",
]


class CodingActivityCreate(BaseModel):
    problem_number: Optional[int] = Field(default=None, ge=1)
    problem_title: Optional[str] = Field(default=None, max_length=200)
    topic: Optional[str] = Field(default=None, max_length=100)
    difficulty: Optional[InterviewDifficulty] = None
    language: str = Field(default="python")
    event_type: CodingEventType
    outcome: CodingOutcomeType = "info"
    error_category: Optional[str] = Field(default=None, max_length=40)
    mistake_tag: Optional[str] = Field(default=None, max_length=120)
    duration_seconds: Optional[int] = Field(default=None, ge=0, le=28800)
    source_code: Optional[str] = Field(default=None, max_length=65536)

    @field_validator("language")
    @classmethod
    def validate_language(cls, v: str) -> str:
        norm = v.strip().lower()
        if norm not in SUPPORTED_LANGUAGES:
            raise ValueError(
                f"Unsupported language '{v}'. Supported languages: cpp, java, python"
            )
        return normalize_language_label(norm)


class CodingActivityItem(BaseModel):
    id: int
    problem_number: Optional[int] = None
    problem_title: Optional[str] = None
    topic: Optional[str] = None
    difficulty: Optional[str] = None
    language: str
    event_type: str
    outcome: str
    error_category: Optional[str] = None
    mistake_tag: Optional[str] = None
    duration_seconds: Optional[int] = None
    created_at: Optional[str] = None


class PaginatedActivityResponse(BaseModel):
    total: int
    page: int
    page_size: int
    items: List[CodingActivityItem] = Field(default_factory=list)


class CodingOverviewResponse(BaseModel):
    has_activity: bool
    range_days: int
    problems_attempted: int
    problems_solved: int
    problems_failed: int
    problems_partial: int
    problems_abandoned: int
    overall_success_rate: float
    current_streak_days: int
    longest_streak_days: int
    total_practice_seconds: Optional[int] = None
    total_submissions: int
    languages_used: Dict[str, int] = Field(default_factory=dict)
    hints_used_count: int = 0
    debug_sessions_count: int = 0
    interviews_completed: int = 0
    recent_activity: List[CodingActivityItem] = Field(default_factory=list)


TopicMasteryStatus = Literal["insufficient_data", "needs_focus", "developing", "proficient", "mastered"]


class TopicPerformanceItem(BaseModel):
    topic: str
    attempted: int
    solved: int
    success_rate: float
    recent_performance: str
    mastery_status: TopicMasteryStatus


class DifficultyPerformanceItem(BaseModel):
    difficulty: str
    attempted: int
    solved: int
    success_rate: float
    trend: str


class HeatmapDayItem(BaseModel):
    date: str
    attempted: int
    solved: int
    sessions: int
    practice_minutes: int


class TrendPointItem(BaseModel):
    period_label: str
    attempted: int
    solved: int
    success_rate: float
    attempt_to_success_ratio: Optional[float] = None


class CodingTrendsResponse(BaseModel):
    trends: List[TrendPointItem] = Field(default_factory=list)
    interview_sessions_total: int = 0
    interview_grounded_passes: int = 0
    avg_solving_seconds: Optional[int] = None


class WeaknessItem(BaseModel):
    area: str
    weakness_type: Literal["observed", "possible"]
    confidence: ConfidenceType
    reason: str
    evidence_count: int


class RecurringMistakeItem(BaseModel):
    mistake: str
    source_type: Literal["observed", "ai_suggested"]
    occurrences: int
    description: str


class LearningRecommendationItem(BaseModel):
    recommended_topic: str
    reason: str
    suggested_difficulty: InterviewDifficulty
    recommended_problems_count: int = Field(ge=1, le=10)
    suggested_resources: List[str] = Field(default_factory=list)
    suggested_task_title: str


class RecommendationsResponse(BaseModel):
    insufficient_data: bool = False
    message: Optional[str] = None
    recommendations: List[LearningRecommendationItem] = Field(default_factory=list)


class RecommendationTaskCreateRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=200)
    subject: str = Field(default="DSA Practice", max_length=100)
    description: Optional[str] = Field(default=None, max_length=2000)
    priority: Literal["P0", "P1", "P2"] = "P1"
    estimated_minutes: int = Field(default=45, ge=5, le=480)
    confirmed: bool = Field(..., description="Must be explicitly true to create a study task")


class ProgressReportRequest(BaseModel):
    period: Literal["weekly", "monthly"] = "weekly"
    force_refresh: bool = False


class CodingProgressReportResponse(BaseModel):
    report_id: Optional[int] = None
    period: Literal["weekly", "monthly"]
    insufficient_data: bool = False
    overall_summary: str
    problems_attempted: int
    problems_solved: int
    strongest_topics: List[str] = Field(default_factory=list)
    weakest_topics: List[str] = Field(default_factory=list)
    recently_improved: List[str] = Field(default_factory=list)
    recurring_mistakes: List[str] = Field(default_factory=list)
    difficulty_summary: Dict[str, Any] = Field(default_factory=dict)
    interview_summary: Optional[str] = None
    recommended_next_steps: List[str] = Field(default_factory=list)
    cached: bool = False
    generated_at: Optional[str] = None
