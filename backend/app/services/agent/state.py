from typing import TypedDict, List, Dict, Any, Optional


class CoachAgentState(TypedDict, total=False):
    """
    Typed state dictionary representing the controlled LangGraph workflow stages:
    1. Validation & authenticated user identity
    2. Intent classification & selective routing
    3. Grounded user context & authorized data
    4. Tool planning, execution, and verification
    5. Action proposals & confirmation state
    6. Grounded response generation, citations & observability
    """
    user_id: int
    user_query: str
    conversation_id: Optional[int]
    response_preference: str
    knowledge_scope: str
    document_ids: Optional[List[int]]
    intent: str
    context_data: Dict[str, Any]
    planned_tools: List[Dict[str, Any]]
    tool_results: Dict[str, Any]
    proposed_actions: List[Dict[str, Any]]
    approval_required: bool
    approval_status: Optional[str]
    sources: List[Dict[str, Any]]
    rag_used: bool
    evidence_sufficient: bool
    iteration_count: int
    max_iterations: int
    final_response: str
    grounding_source: str
    error: Optional[str]
    graph_path: List[str]
    execution_metadata: Dict[str, Any]
