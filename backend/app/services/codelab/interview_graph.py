import json
import logging
import re
from typing import Any, Dict, List, Optional, TypedDict

from langgraph.graph import END, StateGraph

from app.schemas.codelab import InterviewEvaluation
from app.services.codelab.prompts import (
    build_interview_evaluation_prompt,
    build_interview_turn_prompt,
)
from app.services.llm import LLMConfigurationError, LLMException, get_llm_provider

logger = logging.getLogger("studypilot.codelab.interview")

_VALID_STAGES = {
    "introduction",
    "problem_discussion",
    "approach_evaluation",
    "coding",
    "follow_up",
    "final_evaluation",
    "completed",
}


class InterviewGraphState(TypedDict, total=False):
    action: str  # "start" | "respond" | "submit_code" | "end"
    stage: str
    interview_type: str
    difficulty: str
    topic: str
    language: str
    style: str
    problem_title: str
    problem_description: str
    history: List[Dict[str, str]]
    candidate_message: Optional[str]
    source_code: Optional[str]
    execution_result: Optional[Dict[str, Any]]
    request_hint: bool
    advance_stage: Optional[str]
    next_stage: str
    system_instruction: str
    user_prompt: str
    interviewer_reply: str
    evaluation: Optional[Dict[str, Any]]
    model: str
    inference_ms: int


def _strip_json(raw: str) -> Dict[str, Any]:
    if not raw or not raw.strip():
        raise LLMException("AI Interviewer returned an empty response.")
    cleaned = raw.strip()
    m = re.match(r"^```(?:json)?\s*\n?(.*?)\n?```$", cleaned, re.DOTALL | re.IGNORECASE)
    if m:
        cleaned = m.group(1).strip()
    s = cleaned.find("{")
    e = cleaned.rfind("}")
    if s == -1 or e == -1 or e <= s:
        raise LLMException("AI Interviewer returned an invalid response format.")
    try:
        data = json.loads(cleaned[s : e + 1])
    except json.JSONDecodeError as exc:
        raise LLMException("AI Interviewer returned malformed JSON.") from exc
    if not isinstance(data, dict):
        raise LLMException("AI Interviewer returned an unexpected response structure.")
    return data


async def determine_stage_node(state: InterviewGraphState) -> Dict[str, Any]:
    action = state.get("action", "respond")
    current = state.get("stage", "introduction")
    requested = state.get("advance_stage")

    if action == "start":
        next_stage = "problem_discussion"
    elif action == "end":
        next_stage = "completed"
    elif action == "submit_code":
        next_stage = "follow_up" if current in ("coding", "follow_up") else "coding"
    elif requested and requested in _VALID_STAGES:
        next_stage = requested
    else:
        transitions = {
            "introduction": "problem_discussion",
            "problem_discussion": "approach_evaluation",
            "approach_evaluation": "coding",
            "coding": "follow_up",
            "follow_up": "follow_up",
        }
        next_stage = transitions.get(current, "follow_up")

    return {"next_stage": next_stage}


async def build_prompt_node(state: InterviewGraphState) -> Dict[str, Any]:
    action = state.get("action", "respond")
    if action == "end":
        sys_inst, usr_prompt = build_interview_evaluation_prompt(
            interview_type=state["interview_type"],
            difficulty=state["difficulty"],
            topic=state["topic"],
            language=state["language"],
            problem_title=state["problem_title"],
            problem_description=state["problem_description"],
            history=state.get("history", []),
            latest_code=state.get("source_code"),
            latest_execution=state.get("execution_result"),
        )
    else:
        sys_inst, usr_prompt = build_interview_turn_prompt(
            action=action,
            stage=state.get("next_stage", "problem_discussion"),
            interview_type=state["interview_type"],
            difficulty=state["difficulty"],
            topic=state["topic"],
            language=state["language"],
            style=state["style"],
            problem_title=state["problem_title"],
            problem_description=state["problem_description"],
            history=state.get("history", []),
            candidate_message=state.get("candidate_message"),
            source_code=state.get("source_code"),
            execution_result=state.get("execution_result"),
            request_hint=bool(state.get("request_hint", False)),
        )
    return {"system_instruction": sys_inst, "user_prompt": usr_prompt}


async def invoke_llm_node(state: InterviewGraphState) -> Dict[str, Any]:
    provider = get_llm_provider()
    if provider.provider_name == "deterministic":
        raise LLMConfigurationError(
            "AI Interview Mode requires Gemini (set LLM_PROVIDER='gemini' and GEMINI_API_KEY)."
        )

    llm_resp = await provider.generate_chat_response(
        messages=[{"role": "user", "content": state["user_prompt"]}],
        system_instruction=state["system_instruction"],
        temperature=0.35,
    )
    data = _strip_json(llm_resp.content)
    action = state.get("action", "respond")

    if action == "end":
        overall = str(data.get("overall_assessment") or "").strip()
        approach_q = str(data.get("approach_quality") or "").strip()
        code_q = str(data.get("code_quality") or "").strip()
        comp_a = str(data.get("complexity_analysis") or "").strip()
        comm_f = str(data.get("communication_feedback") or "").strip()
        if not overall or not approach_q or not code_q:
            raise LLMException("AI Interviewer returned an incomplete final evaluation.")

        exec_res = state.get("execution_result") or {}
        grounded = bool(exec_res.get("status_id") == 3)

        eval_obj = InterviewEvaluation(
            overall_assessment=overall,
            strengths=[str(x).strip() for x in (data.get("strengths") or []) if str(x).strip()],
            weaknesses=[str(x).strip() for x in (data.get("weaknesses") or []) if str(x).strip()],
            missed_edge_cases=[str(x).strip() for x in (data.get("missed_edge_cases") or []) if str(x).strip()],
            approach_quality=approach_q,
            code_quality=code_q,
            complexity_analysis=comp_a or "Not evaluated.",
            communication_feedback=comm_f or "Clear communication.",
            recommended_topics=[str(x).strip() for x in (data.get("recommended_topics") or []) if str(x).strip()],
            suggested_next_problems=[str(x).strip() for x in (data.get("suggested_next_problems") or []) if str(x).strip()],
            code_correctness_grounded=grounded,
        )
        return {
            "evaluation": eval_obj.model_dump(),
            "interviewer_reply": overall,
            "next_stage": "completed",
            "model": llm_resp.model,
            "inference_ms": llm_resp.inference_ms,
        }

    reply = str(data.get("interviewer_message") or "").strip()
    if not reply:
        raise LLMException("AI Interviewer returned an empty message.")

    raw_next = str(data.get("next_stage") or state.get("next_stage", "problem_discussion")).strip()
    next_stage = raw_next if raw_next in _VALID_STAGES and raw_next != "completed" else state.get("next_stage", "problem_discussion")

    return {
        "interviewer_reply": reply,
        "next_stage": next_stage,
        "model": llm_resp.model,
        "inference_ms": llm_resp.inference_ms,
    }


def _build_interview_graph():
    workflow = StateGraph(InterviewGraphState)
    workflow.add_node("determine_stage", determine_stage_node)
    workflow.add_node("build_prompt", build_prompt_node)
    workflow.add_node("invoke_llm", invoke_llm_node)

    workflow.set_entry_point("determine_stage")
    workflow.add_edge("determine_stage", "build_prompt")
    workflow.add_edge("build_prompt", "invoke_llm")
    workflow.add_edge("invoke_llm", END)
    return workflow.compile()


interview_graph = _build_interview_graph()
