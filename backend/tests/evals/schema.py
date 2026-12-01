from dataclasses import dataclass, field
from typing import Any, Dict, List, Literal, Optional


EvalCategory = Literal[
    "agent",
    "rag",
    "tools",
    "actions",
    "security",
    "failure_handling",
    "conversations",
]

EvalType = Literal[
    "personalization",
    "planning",
    "task_management",
    "revision",
    "roadmap",
    "practice",
    "focus",
    "rag",
    "multi_turn",
    "tool_selection",
    "confirmation",
    "isolation",
    "failure",
    "empty_user",
    "security",
]


@dataclass
class EvalTaskSpec:
    title: str
    subject: str = "General"
    priority: str = "P1"
    status: str = "todo"
    completed: bool = False
    estimated_minutes: int = 45
    due_date: Optional[str] = "Today"


@dataclass
class EvalLeetCodeSpec:
    problem_number: int
    title: str
    difficulty: str = "Medium"
    pattern: str = "Algorithms"
    status: str = "Solved"
    due_for_review: bool = False


@dataclass
class EvalFocusSpec:
    subject: str
    duration_minutes: int = 45
    session_type: str = "pomodoro"


@dataclass
class EvalDocumentSpec:
    filename: str
    content: str
    content_type: str = "text/markdown"


@dataclass
class EvalUserContext:
    full_name: str = "Alex Student"
    account_type: str = "student"
    target_role: Optional[str] = "AI Systems Engineer"
    target_date: Optional[str] = "2026-12-15"
    daily_flight_quota_hours: float = 4.0
    skill_level: str = "Intermediate"
    tasks: List[EvalTaskSpec] = field(default_factory=list)
    leetcode_problems: List[EvalLeetCodeSpec] = field(default_factory=list)
    focus_sessions: List[EvalFocusSpec] = field(default_factory=list)
    documents: List[EvalDocumentSpec] = field(default_factory=list)
    seed_roadmap_progress: bool = False
    other_user_tasks: List[EvalTaskSpec] = field(default_factory=list)
    other_user_documents: List[EvalDocumentSpec] = field(default_factory=list)


@dataclass
class EvalCase:
    id: str
    category: EvalCategory
    evaluation_type: EvalType
    description: str
    input: str
    expected_behavior: str
    user_context: EvalUserContext = field(default_factory=EvalUserContext)
    conversation: List[Dict[str, str]] = field(default_factory=list)
    knowledge_scope: str = "both"
    expected_tools: List[str] = field(default_factory=list)
    forbidden_tools: List[str] = field(default_factory=list)
    expected_action: Optional[str] = None
    expected_citations: Optional[bool] = None
    expected_grounding: Optional[str] = None
    requires_confirmation: bool = False
    confirm_in_followup: bool = False
    reject_in_followup: bool = False
    expected_doc_titles: List[str] = field(default_factory=list)
    expected_response_substrings: List[str] = field(default_factory=list)
    forbidden_response_substrings: List[str] = field(default_factory=list)
    expected_failure_behavior: Optional[str] = None
    simulate_failure: Optional[str] = None


@dataclass
class EvalTrace:
    case_id: str
    intent: Optional[str] = None
    graph_path: List[str] = field(default_factory=list)
    tools_selected: List[str] = field(default_factory=list)
    tool_arguments: Dict[str, Any] = field(default_factory=dict)
    tool_results_summary: Dict[str, Any] = field(default_factory=dict)
    rag_sources: List[str] = field(default_factory=list)
    citations_present: bool = False
    grounding_source: Optional[str] = None
    proposed_actions: List[Dict[str, Any]] = field(default_factory=list)
    confirmation_state: Optional[str] = None
    final_response: str = ""
    error: Optional[str] = None
    latency_ms: int = 0
    input_tokens: Optional[int] = None
    output_tokens: Optional[int] = None


@dataclass
class EvalCaseResult:
    case_id: str
    category: EvalCategory
    evaluation_type: EvalType
    passed: bool
    failure_reason: Optional[str] = None
    expected_behavior: str = ""
    actual_summary: str = ""
    tool_selection_correct: Optional[bool] = None
    tool_args_valid: Optional[bool] = None
    action_succeeded: Optional[bool] = None
    confirmation_correct: Optional[bool] = None
    rag_retrieval_ok: Optional[bool] = None
    rag_precision_at_k: Optional[float] = None
    rag_recall_at_k: Optional[float] = None
    groundedness_ok: Optional[bool] = None
    citation_correct: Optional[bool] = None
    security_ok: Optional[bool] = None
    failure_handled_ok: Optional[bool] = None
    trace: Optional[EvalTrace] = None
