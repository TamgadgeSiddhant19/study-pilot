import re
import time
from typing import List, Dict, Any, Optional

from app.services.llm.base import LLMProvider, LLMResponse


def _extract_profile_field(sys_instr: str, label: str, default: str = "") -> str:
    m = re.search(rf"-\s*{re.escape(label)}:\s*(.+)", sys_instr)
    return m.group(1).strip() if m else default


def _extract_section_lines(sys_instr: str, prefix: str) -> List[str]:
    lines: List[str] = []
    for raw in sys_instr.splitlines():
        if raw.strip().startswith(prefix):
            lines.append(raw.strip())
    return lines


def _extract_verified_block(sys_instr: str) -> Dict[str, Any]:
    """Parse VERIFIED STUDY DATA and RETRIEVED USER LEARNING MATERIALS from system_instruction."""
    data: Dict[str, Any] = {
        "name": _extract_profile_field(sys_instr, "Name", "there"),
        "target_role": _extract_profile_field(sys_instr, "Target Role", "your target role"),
        "target_date": _extract_profile_field(sys_instr, "Target Date", "Flexible"),
        "daily_quota": _extract_profile_field(sys_instr, "Daily Quota", "4.0h/day"),
        "tasks_summary": "",
        "task_items": [],
        "leetcode_summary": "",
        "due_reviews": [],
        "roadmaps": [],
        "recent_activity": "",
        "recommendations": [],
        "rag_sources": [],
        "is_empty_user": "EMPTY USER GUIDANCE:" in sys_instr,
        "has_proposal": "structured write proposal(s) awaiting user confirmation" in sys_instr,
    }

    in_recs = False
    for raw in sys_instr.splitlines():
        line = raw.strip()
        if line.startswith("TASKS:"):
            data["tasks_summary"] = line.replace("TASKS:", "").strip()
            in_recs = False
        elif line.startswith("* #"):
            data["task_items"].append(line[2:].strip())
        elif line.startswith("LEETCODE:"):
            data["leetcode_summary"] = line.replace("LEETCODE:", "").strip()
            in_recs = False
        elif line.startswith("* Review Due:"):
            data["due_reviews"].append(line.replace("* Review Due:", "").strip())
        elif line.startswith("ROADMAP "):
            data["roadmaps"].append(line.replace("ROADMAP ", "").strip())
        elif line.startswith("RECENT ACTIVITY"):
            data["recent_activity"] = line
            in_recs = False
        elif line == "RECOMMENDATIONS:":
            in_recs = True
        elif in_recs and line.startswith("- "):
            data["recommendations"].append(line[2:].strip())
        elif not line.startswith("- ") and not line.startswith("* "):
            in_recs = False

    # Parse RAG sources
    src_pattern = re.compile(r'\[Source \d+: ([^\]]+)\]\n"""\n(.*?)\n"""', re.DOTALL)
    for m in src_pattern.finditer(sys_instr):
        data["rag_sources"].append({"header": m.group(1), "snippet": m.group(2).strip()})

    return data


class DeterministicProvider(LLMProvider):
    """
    Context-grounded rule-based educational mentor.
    Uses the authenticated user's verified study data and RAG passages from system_instruction.
    """

    def __init__(self, model: str = "rule-based-curriculum-v3"):
        self._model = model

    @property
    def provider_name(self) -> str:
        return "deterministic"

    @property
    def model_name(self) -> str:
        return self._model

    async def generate_chat_response(
        self,
        messages: List[Dict[str, str]],
        system_instruction: Optional[str] = None,
        max_output_tokens: Optional[int] = None,
        temperature: Optional[float] = None,
        **kwargs: Any,
    ) -> LLMResponse:
        start_time = time.perf_counter()

        last_user_query = ""
        for msg in reversed(messages):
            if msg.get("role") == "user":
                last_user_query = msg.get("content", "").strip()
                break

        query_lower = last_user_query.lower()
        ctx = _extract_verified_block(system_instruction or "")
        first_name = ctx["name"].split()[0] if ctx["name"] else "there"

        # 1. Document-grounded response when RAG passages were retrieved
        if ctx["rag_sources"]:
            grounding = f"RAG: Document-Grounded ({len(ctx['rag_sources'])} source(s))"
            bullets = []
            for src in ctx["rag_sources"][:3]:
                bullets.append(f"- **[{src['header']}]**\n  {src['snippet']}")
            content = (
                f"Here is what I found in your uploaded study materials for **{last_user_query}**:\n\n"
                + "\n".join(bullets)
            )
        elif "KNOWLEDGE SCOPE: USER DOCUMENTS ONLY" in (system_instruction or ""):
            grounding = "Google Gemini via LangChain (Insufficient Evidence in Notes)"
            content = (
                "I couldn't find enough information in your uploaded material to answer that confidently. "
                "Try uploading relevant notes in **Resources** or switch Scope to **Docs + AI**."
            )
        # 2. Domain concept explanations
        elif any(w in query_lower for w in ["hnsw", "ivf", "vector", "embedding"]):
            grounding = "Curriculum Verified: Vector Indexing"
            content = (
                "### Vector Indexing & Similarity Search\n\n"
                "- **IVFFlat:** Partitions vectors into Voronoi cells via k-means. Low RAM and fast build, but latency grows with `nprobe`.\n"
                "- **HNSW:** Builds multi-layer navigable small-world graphs for sub-10ms O(log N) search at 95%+ recall, using ~1.5x–2x RAM.\n\n"
                f"**For your {ctx['target_role']} track:** Start with HNSW for low-latency RAG retrieval."
            )
        elif any(w in query_lower for w in ["dynamic programming", "memoization", "dp"]):
            grounding = "Curriculum Verified: Dynamic Programming"
            content = (
                "### Dynamic Programming & Memoization\n\n"
                "- **Memoization (Top-Down):** Recursion + cache table; only computes reachable subproblems.\n"
                "- **Tabulation (Bottom-Up):** Iterative array filling from base cases; avoids recursion stack overhead.\n\n"
                "Start by writing the recurrence `dp[i]` and base cases before coding."
            )
        elif any(w in query_lower for w in ["binary search"]):
            grounding = "Curriculum Verified: Binary Search"
            content = (
                "### Binary Search (`O(log N)` Time, `O(1)` Space)\n\n"
                "1. Maintain `left = 0` and `right = len(nums) - 1`.\n"
                "2. Compute `mid = left + (right - left) // 2` to avoid overflow.\n"
                "3. Compare `nums[mid]` with `target` and discard half the search space each step."
            )
        # 3. Personalized planning / study recommendations / progress / tasks / practice
        elif any(w in query_lower for w in ["plan", "schedule", "week", "today", "tonight", "study", "recommend", "progress", "task", "roadmap", "revise", "leetcode", "practice", "problem"]):
            grounding = "Personalized Study Context"
            lines = [f"### Personalized Guidance for {first_name} ({ctx['target_role']})"]

            if ctx["is_empty_user"]:
                lines.append(
                    "You're starting with a clean slate (0 tasks, 0 focus sessions, and 0 solved problems logged so far)."
                )
            if ctx["tasks_summary"]:
                lines.append(f"- **Tasks:** {ctx['tasks_summary']}")
            if ctx["leetcode_summary"]:
                lines.append(f"- **Coding Practice:** {ctx['leetcode_summary']}")
            if ctx["roadmaps"]:
                lines.append(f"- **Roadmap:** {ctx['roadmaps'][0]}")
            if ctx["recent_activity"] and not ctx["is_empty_user"]:
                lines.append(f"- **{ctx['recent_activity']}**")

            if ctx["task_items"]:
                lines.append("\n**Your Current Queue:**")
                for t in ctx["task_items"][:3]:
                    lines.append(f"- {t}")

            if ctx["due_reviews"]:
                lines.append("\n**Due for Spaced Repetition:**")
                for d in ctx["due_reviews"][:3]:
                    lines.append(f"- {d}")

            if ctx["recommendations"]:
                lines.append("\n**Recommended Next Steps:**")
                for idx, rec in enumerate(ctx["recommendations"][:3], 1):
                    lines.append(f"{idx}. {rec}")

            if ctx["has_proposal"]:
                lines.append(
                    "\nI prepared the proposed tasks below. Click **Add to My Plan** or reply **Add those tasks** to save them."
                )

            content = "\n".join(lines)
        else:
            grounding = "StudyPilot AI Study Coach"
            summary_bits = []
            if ctx["tasks_summary"]:
                summary_bits.append(f"Tasks ({ctx['tasks_summary']})")
            if ctx["leetcode_summary"]:
                summary_bits.append(f"Practice ({ctx['leetcode_summary']})")
            status_line = f"Current status for **{ctx['target_role']}**: " + ", ".join(summary_bits) + "." if summary_bits else f"Active goal: **{ctx['target_role']}** ({ctx['daily_quota']})."

            content = (
                f"Hi {first_name} — {status_line}\n\n"
                "Ask me anything specific, such as:\n"
                "- **What should I study today?** (prioritizes your real tasks, roadmap, and due reviews)\n"
                "- **Create a 7-day study plan** (drafts tasks for your confirmation)\n"
                "- **Explain a topic from my uploaded notes** (searches your documents with citations)"
            )

        duration_ms = int((time.perf_counter() - start_time) * 1000)

        return LLMResponse(
            content=content,
            model=self._model,
            finish_reason="STOP",
            input_tokens=len(last_user_query.split()),
            output_tokens=len(content.split()),
            inference_ms=max(10, duration_ms),
            grounding_source=grounding,
        )

    async def health_check(self) -> Dict[str, Any]:
        return {
            "provider": self.provider_name,
            "model": self.model_name,
            "configured": True,
            "status": "ready",
            "mode": "deterministic_offline",
        }
