import hashlib
import json
import logging
import re
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Set, Tuple

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.coach import CoachConversation, CoachMessage
from app.models.codelab import CodingActivityEvent
from app.models.leetcode import LeetCodeProblem
from app.models.resource import LearningResource
from app.models.task import Task
from app.models.user import User
from app.schemas.codelab import (
    CodingActivityCreate,
    CodingActivityItem,
    CodingOverviewResponse,
    CodingProgressReportResponse,
    CodingTrendsResponse,
    DifficultyPerformanceItem,
    HeatmapDayItem,
    LearningRecommendationItem,
    PaginatedActivityResponse,
    ProgressReportRequest,
    RecommendationTaskCreateRequest,
    RecommendationsResponse,
    RecurringMistakeItem,
    TopicPerformanceItem,
    TrendPointItem,
    WeaknessItem,
)
from app.services.llm import LLMConfigurationError, LLMException, get_llm_provider

logger = logging.getLogger("studypilot.codelab.insights")

CANONICAL_TOPICS = [
    "Arrays",
    "Strings",
    "Hashing",
    "Two Pointers",
    "Sliding Window",
    "Binary Search",
    "Linked Lists",
    "Stacks and Queues",
    "Trees",
    "Graphs",
    "Backtracking",
    "Greedy",
    "Dynamic Programming",
]

_TOPIC_ALIASES: Dict[str, str] = {
    "array": "Arrays",
    "arrays": "Arrays",
    "arrays & hashing": "Arrays",
    "string": "Strings",
    "strings": "Strings",
    "hash": "Hashing",
    "hashing": "Hashing",
    "hash table": "Hashing",
    "two pointers": "Two Pointers",
    "sliding window": "Sliding Window",
    "binary search": "Binary Search",
    "linked list": "Linked Lists",
    "linked lists": "Linked Lists",
    "stack": "Stacks and Queues",
    "stacks": "Stacks and Queues",
    "queue": "Stacks and Queues",
    "stacks & queues": "Stacks and Queues",
    "stacks and queues": "Stacks and Queues",
    "tree": "Trees",
    "trees": "Trees",
    "graph": "Graphs",
    "graphs": "Graphs",
    "backtracking": "Backtracking",
    "greedy": "Greedy",
    "dp": "Dynamic Programming",
    "dynamic programming": "Dynamic Programming",
}

MIN_TOPIC_ATTEMPTS_FOR_MASTERY = 3
MIN_WEAKNESS_SAMPLE = 2
MIN_RECURRING_MISTAKE_COUNT = 2


def _normalize_topic(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return None
    for part in raw.split(","):
        key = part.strip().lower()
        if key in _TOPIC_ALIASES:
            return _TOPIC_ALIASES[key]
        for alias, canon in _TOPIC_ALIASES.items():
            if alias in key:
                return canon
    cleaned = raw.split(",")[0].strip()
    return cleaned if cleaned else None


def _ensure_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _compute_streaks(active_dates: Set[date], today: date) -> Tuple[int, int]:
    if not active_dates:
        return 0, 0
    sorted_days = sorted(active_dates)
    longest = 1
    run = 1
    for i in range(1, len(sorted_days)):
        if (sorted_days[i] - sorted_days[i - 1]).days == 1:
            run += 1
            longest = max(longest, run)
        else:
            run = 1

    current = 0
    cursor = today if today in active_dates else (today - timedelta(days=1))
    while cursor in active_dates:
        current += 1
        cursor -= timedelta(days=1)
    return current, longest


def _strip_json(raw: str) -> Dict[str, Any]:
    if not raw or not raw.strip():
        raise LLMException("AI service returned an empty response.")
    cleaned = raw.strip()
    m = re.match(r"^```(?:json)?\s*\n?(.*?)\n?```$", cleaned, re.DOTALL | re.IGNORECASE)
    if m:
        cleaned = m.group(1).strip()
    s = cleaned.find("{")
    e = cleaned.rfind("}")
    if s == -1 or e == -1 or e <= s:
        raise LLMException("AI service returned an invalid JSON format.")
    try:
        data = json.loads(cleaned[s : e + 1])
    except json.JSONDecodeError as exc:
        raise LLMException("AI service returned malformed JSON.") from exc
    if not isinstance(data, dict):
        raise LLMException("AI service returned unexpected JSON structure.")
    return data


class CodingInsightsService:
    """User-scoped coding activity aggregation, weakness detection, and AI insights."""

    @staticmethod
    async def record_activity(
        user_id: int,
        payload: CodingActivityCreate,
        db: AsyncSession,
    ) -> CodingActivityEvent:
        sub_hash: Optional[str] = None
        if payload.source_code:
            raw_sig = f"{payload.problem_number}:{payload.language}:{payload.event_type}:{payload.source_code.strip()}"
            sub_hash = hashlib.sha256(raw_sig.encode("utf-8")).hexdigest()[:32]

        event = CodingActivityEvent(
            user_id=user_id,
            problem_number=payload.problem_number,
            problem_title=payload.problem_title,
            topic=_normalize_topic(payload.topic) or payload.topic,
            difficulty=payload.difficulty,
            language=payload.language,
            event_type=payload.event_type,
            outcome=payload.outcome,
            error_category=payload.error_category,
            mistake_tag=payload.mistake_tag,
            duration_seconds=payload.duration_seconds,
            submission_hash=sub_hash,
        )
        db.add(event)
        await db.commit()
        await db.refresh(event)
        return event

    @staticmethod
    async def _load_user_records(
        user_id: int,
        db: AsyncSession,
        range_days: Optional[int] = None,
    ) -> Tuple[List[CodingActivityEvent], List[LeetCodeProblem], List[CoachConversation]]:
        ev_stmt = select(CodingActivityEvent).where(CodingActivityEvent.user_id == user_id)
        if range_days is not None:
            cutoff = datetime.now(timezone.utc) - timedelta(days=range_days)
            ev_stmt = ev_stmt.where(CodingActivityEvent.created_at >= cutoff)
        ev_stmt = ev_stmt.order_by(CodingActivityEvent.created_at.desc())
        events = list((await db.execute(ev_stmt)).scalars().all())

        lc_stmt = select(LeetCodeProblem).where(LeetCodeProblem.user_id == user_id)
        lc_problems = list((await db.execute(lc_stmt)).scalars().all())

        conv_stmt = (
            select(CoachConversation)
            .where(
                CoachConversation.user_id == user_id,
                CoachConversation.track.in_(
                    ["codelab_hint", "codelab_tests", "codelab_review", "codelab_interview"]
                ),
            )
            .options(selectinload(CoachConversation.messages))
        )
        convs = list((await db.execute(conv_stmt)).scalars().all())
        return events, lc_problems, convs

    @staticmethod
    def _aggregate_problem_states(
        events: List[CodingActivityEvent],
        lc_problems: List[LeetCodeProblem],
    ) -> Dict[str, Dict[str, Any]]:
        """
        Build deduplicated per-problem state.
        Important: execution (`event_type == 'execute'`) alone NEVER marks a problem as solved.
        """
        problems: Dict[str, Dict[str, Any]] = {}

        for lc in lc_problems:
            key = f"num:{lc.problem_number}"
            topic = _normalize_topic(lc.topics) or _normalize_topic(lc.pattern) or "General"
            problems[key] = {
                "title": lc.title,
                "topic": topic,
                "difficulty": lc.difficulty or "Medium",
                "solved": lc.status == "Solved",
                "failed": False,
                "partial": lc.status == "In Progress",
                "abandoned": False,
                "attempts": max(1, int(lc.attempts or 1)),
                "last_ts": _ensure_utc(lc.last_solved_at or lc.created_at),
            }

        seen_hashes: Set[str] = set()
        for ev in sorted(events, key=lambda x: _ensure_utc(x.created_at) or datetime.min.replace(tzinfo=timezone.utc)):
            if ev.submission_hash and ev.event_type in ("submit", "test_run"):
                if ev.submission_hash in seen_hashes:
                    continue
                seen_hashes.add(ev.submission_hash)

            if ev.problem_number is not None:
                key = f"num:{ev.problem_number}"
            elif ev.problem_title:
                key = f"title:{ev.problem_title.strip().lower()}"
            else:
                continue

            entry = problems.setdefault(
                key,
                {
                    "title": ev.problem_title or f"Problem #{ev.problem_number}",
                    "topic": _normalize_topic(ev.topic) or "General",
                    "difficulty": ev.difficulty or "Medium",
                    "solved": False,
                    "failed": False,
                    "partial": False,
                    "abandoned": False,
                    "attempts": 0,
                    "last_ts": None,
                },
            )
            if ev.event_type in ("submit", "test_run", "execute", "interview"):
                entry["attempts"] += 1

            # Compilation success ('execute' with 'passed'/'info') does NOT count as solved DSA
            if ev.event_type in ("submit", "test_run") and ev.outcome in ("solved", "passed"):
                entry["solved"] = True
                entry["failed"] = False
                entry["partial"] = False
                entry["abandoned"] = False
            elif ev.outcome == "solved":
                entry["solved"] = True
                entry["failed"] = False
                entry["partial"] = False
                entry["abandoned"] = False
            elif not entry["solved"]:
                if ev.outcome == "abandoned":
                    entry["abandoned"] = True
                elif ev.outcome == "partial":
                    entry["partial"] = True
                elif ev.outcome in ("failed", "compilation_error", "runtime_error", "timeout"):
                    entry["failed"] = True

            ts = _ensure_utc(ev.created_at)
            if ts and (entry["last_ts"] is None or ts > entry["last_ts"]):
                entry["last_ts"] = ts

        return problems

    @staticmethod
    async def get_overview(
        user: User,
        db: AsyncSession,
        range_days: int = 30,
    ) -> CodingOverviewResponse:
        events, lc_problems, convs = await CodingInsightsService._load_user_records(
            user.id, db, range_days=range_days
        )
        # Also load all-time dates for accurate streak calculation
        all_events, all_lc, _ = await CodingInsightsService._load_user_records(
            user.id, db, range_days=None
        )

        prob_map = CodingInsightsService._aggregate_problem_states(events, lc_problems)
        attempted = len(prob_map)
        solved = sum(1 for p in prob_map.values() if p["solved"])
        abandoned = sum(1 for p in prob_map.values() if not p["solved"] and p["abandoned"])
        partial = sum(1 for p in prob_map.values() if not p["solved"] and not p["abandoned"] and p["partial"])
        failed = sum(1 for p in prob_map.values() if not p["solved"] and not p["abandoned"] and not p["partial"] and p["failed"])

        success_rate = round((solved / attempted) * 100.0, 1) if attempted > 0 else 0.0

        active_dates: Set[date] = set()
        for ev in all_events:
            ts = _ensure_utc(ev.created_at)
            if ts:
                active_dates.add(ts.date())
        for lc in all_lc:
            ts = _ensure_utc(lc.last_solved_at or lc.created_at)
            if ts:
                active_dates.add(ts.date())

        curr_streak, longest_streak = _compute_streaks(
            active_dates, datetime.now(timezone.utc).date()
        )

        durations = [ev.duration_seconds for ev in events if ev.duration_seconds is not None and ev.duration_seconds > 0]
        total_practice = sum(durations) if durations else None

        lang_counts: Dict[str, int] = dict(
            Counter(ev.language for ev in events if ev.language)
        )
        hints_used = sum(
            1
            for c in convs
            if c.track == "codelab_hint"
            for m in c.messages
            if m.role == "assistant"
        ) + sum(1 for ev in events if ev.event_type == "hint")
        debug_count = sum(1 for ev in events if ev.event_type == "debug")
        interviews_completed = sum(
            1
            for c in convs
            if c.track == "codelab_interview"
            and any(
                m.depth == "interview_config"
                and m.structured_plan
                and '"status": "completed"' in m.structured_plan
                for m in c.messages
            )
        )

        sub_hashes: Set[str] = set()
        total_submissions = 0
        for ev in events:
            if ev.event_type in ("submit", "test_run"):
                if ev.submission_hash and ev.submission_hash in sub_hashes:
                    continue
                if ev.submission_hash:
                    sub_hashes.add(ev.submission_hash)
                total_submissions += 1

        recent = [
            CodingActivityItem(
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
            for ev in events[:10]
        ]

        has_activity = attempted > 0 or len(events) > 0 or hints_used > 0 or interviews_completed > 0
        return CodingOverviewResponse(
            has_activity=has_activity,
            range_days=range_days,
            problems_attempted=attempted,
            problems_solved=solved,
            problems_failed=failed,
            problems_partial=partial,
            problems_abandoned=abandoned,
            overall_success_rate=success_rate,
            current_streak_days=curr_streak,
            longest_streak_days=longest_streak,
            total_practice_seconds=total_practice,
            total_submissions=total_submissions,
            languages_used=lang_counts,
            hints_used_count=hints_used,
            debug_sessions_count=debug_count,
            interviews_completed=interviews_completed,
            recent_activity=recent,
        )

    @staticmethod
    async def get_topic_performance(
        user: User,
        db: AsyncSession,
        range_days: int = 90,
    ) -> List[TopicPerformanceItem]:
        events, lc_problems, _ = await CodingInsightsService._load_user_records(
            user.id, db, range_days=range_days
        )
        prob_map = CodingInsightsService._aggregate_problem_states(events, lc_problems)
        buckets: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for p in prob_map.values():
            buckets[p["topic"]].append(p)

        results: List[TopicPerformanceItem] = []
        all_topics = list(dict.fromkeys([*CANONICAL_TOPICS, *buckets.keys()]))
        for topic in all_topics:
            items = buckets.get(topic, [])
            attempted = len(items)
            if attempted == 0:
                continue
            solved = sum(1 for x in items if x["solved"])
            rate = round((solved / attempted) * 100.0, 1)

            if attempted < MIN_TOPIC_ATTEMPTS_FOR_MASTERY:
                mastery = "insufficient_data"
                recent_perf = "Insufficient attempts for mastery classification"
            elif rate >= 80.0:
                mastery = "mastered"
                recent_perf = "Strong"
            elif rate >= 60.0:
                mastery = "proficient"
                recent_perf = "Steady"
            elif rate >= 40.0:
                mastery = "developing"
                recent_perf = "Improving"
            else:
                mastery = "needs_focus"
                recent_perf = "Needs practice"

            results.append(
                TopicPerformanceItem(
                    topic=topic,
                    attempted=attempted,
                    solved=solved,
                    success_rate=rate,
                    recent_performance=recent_perf,
                    mastery_status=mastery,  # type: ignore[arg-type]
                )
            )

        return sorted(results, key=lambda r: (-r.attempted, r.topic))

    @staticmethod
    async def get_difficulty_performance(
        user: User,
        db: AsyncSession,
        range_days: int = 90,
    ) -> List[DifficultyPerformanceItem]:
        events, lc_problems, _ = await CodingInsightsService._load_user_records(
            user.id, db, range_days=range_days
        )
        prob_map = CodingInsightsService._aggregate_problem_states(events, lc_problems)
        items_out: List[DifficultyPerformanceItem] = []
        for diff in ("Easy", "Medium", "Hard"):
            matched = [p for p in prob_map.values() if (p["difficulty"] or "").lower() == diff.lower()]
            attempted = len(matched)
            solved = sum(1 for p in matched if p["solved"])
            rate = round((solved / attempted) * 100.0, 1) if attempted > 0 else 0.0
            if attempted < 2:
                trend = "Insufficient data"
            elif rate >= 70.0:
                trend = "Strong"
            elif rate >= 45.0:
                trend = "Moderate"
            else:
                trend = "Challenging"
            items_out.append(
                DifficultyPerformanceItem(
                    difficulty=diff,
                    attempted=attempted,
                    solved=solved,
                    success_rate=rate,
                    trend=trend,
                )
            )
        return items_out

    @staticmethod
    async def get_heatmap(
        user: User,
        db: AsyncSession,
        range_days: int = 90,
    ) -> List[HeatmapDayItem]:
        events, lc_problems, _ = await CodingInsightsService._load_user_records(
            user.id, db, range_days=range_days
        )
        daily: Dict[str, Dict[str, Any]] = defaultdict(
            lambda: {"attempted": set(), "solved": set(), "sessions": 0, "seconds": 0}
        )

        for ev in events:
            ts = _ensure_utc(ev.created_at)
            if not ts:
                continue
            d_str = ts.date().isoformat()
            daily[d_str]["sessions"] += 1
            if ev.duration_seconds:
                daily[d_str]["seconds"] += ev.duration_seconds
            pkey = str(ev.problem_number or ev.problem_title or ev.id)
            if ev.event_type in ("submit", "test_run", "execute", "interview"):
                daily[d_str]["attempted"].add(pkey)
            if ev.event_type in ("submit", "test_run") and ev.outcome in ("solved", "passed"):
                daily[d_str]["solved"].add(pkey)
            elif ev.outcome == "solved":
                daily[d_str]["solved"].add(pkey)

        for lc in lc_problems:
            ts = _ensure_utc(lc.last_solved_at or lc.created_at)
            if not ts:
                continue
            d_str = ts.date().isoformat()
            pkey = str(lc.problem_number)
            daily[d_str]["attempted"].add(pkey)
            if lc.status == "Solved":
                daily[d_str]["solved"].add(pkey)
                daily[d_str]["sessions"] += 1

        today = datetime.now(timezone.utc).date()
        out: List[HeatmapDayItem] = []
        for offset in range(range_days - 1, -1, -1):
            d_str = (today - timedelta(days=offset)).isoformat()
            b = daily.get(d_str)
            out.append(
                HeatmapDayItem(
                    date=d_str,
                    attempted=len(b["attempted"]) if b else 0,
                    solved=len(b["solved"]) if b else 0,
                    sessions=b["sessions"] if b else 0,
                    practice_minutes=(b["seconds"] // 60) if b else 0,
                )
            )
        return out

    @staticmethod
    async def get_trends(
        user: User,
        db: AsyncSession,
        range_days: int = 30,
    ) -> CodingTrendsResponse:
        events, lc_problems, convs = await CodingInsightsService._load_user_records(
            user.id, db, range_days=range_days
        )
        now = datetime.now(timezone.utc).date()
        weeks = max(1, min(12, range_days // 7 or 1))
        trends: List[TrendPointItem] = []

        for w in range(weeks - 1, -1, -1):
            end_d = now - timedelta(days=w * 7)
            start_d = end_d - timedelta(days=6)
            w_events = [
                ev
                for ev in events
                if _ensure_utc(ev.created_at)
                and start_d <= _ensure_utc(ev.created_at).date() <= end_d
            ]
            w_lc = [
                lc
                for lc in lc_problems
                if _ensure_utc(lc.last_solved_at or lc.created_at)
                and start_d <= _ensure_utc(lc.last_solved_at or lc.created_at).date() <= end_d
            ]
            pmap = CodingInsightsService._aggregate_problem_states(w_events, w_lc)
            att = len(pmap)
            sol = sum(1 for p in pmap.values() if p["solved"])
            rate = round((sol / att) * 100.0, 1) if att > 0 else 0.0
            total_att = sum(p["attempts"] for p in pmap.values())
            ratio = round(total_att / sol, 2) if sol > 0 else None
            trends.append(
                TrendPointItem(
                    period_label=f"{start_d.strftime('%b %d')}–{end_d.strftime('%b %d')}",
                    attempted=att,
                    solved=sol,
                    success_rate=rate,
                    attempt_to_success_ratio=ratio,
                )
            )

        interview_total = 0
        interview_passes = 0
        for c in convs:
            if c.track != "codelab_interview":
                continue
            interview_total += 1
            for m in c.messages:
                if m.depth == "interview_config" and m.structured_plan:
                    try:
                        cfg = json.loads(m.structured_plan)
                        if (cfg.get("evaluation") or {}).get("code_correctness_grounded"):
                            interview_passes += 1
                    except Exception:
                        pass

        durations = [
            ev.duration_seconds
            for ev in events
            if ev.duration_seconds is not None and ev.duration_seconds > 0 and ev.outcome in ("solved", "passed")
        ]
        avg_sec = int(sum(durations) / len(durations)) if durations else None

        return CodingTrendsResponse(
            trends=trends,
            interview_sessions_total=interview_total,
            interview_grounded_passes=interview_passes,
            avg_solving_seconds=avg_sec,
        )

    @staticmethod
    async def get_paginated_activity(
        user: User,
        db: AsyncSession,
        page: int = 1,
        page_size: int = 20,
    ) -> PaginatedActivityResponse:
        total_stmt = select(func.count(CodingActivityEvent.id)).where(
            CodingActivityEvent.user_id == user.id
        )
        total = int((await db.execute(total_stmt)).scalar() or 0)

        stmt = (
            select(CodingActivityEvent)
            .where(CodingActivityEvent.user_id == user.id)
            .order_by(CodingActivityEvent.created_at.desc(), CodingActivityEvent.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        rows = (await db.execute(stmt)).scalars().all()
        items = [
            CodingActivityItem(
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
            for ev in rows
        ]
        return PaginatedActivityResponse(total=total, page=page, page_size=page_size, items=items)

    @staticmethod
    async def detect_weaknesses(
        user: User,
        db: AsyncSession,
    ) -> List[WeaknessItem]:
        events, lc_problems, convs = await CodingInsightsService._load_user_records(
            user.id, db, range_days=90
        )
        prob_map = CodingInsightsService._aggregate_problem_states(events, lc_problems)
        weaknesses: List[WeaknessItem] = []

        # Topic weaknesses (require >= MIN_WEAKNESS_SAMPLE problems)
        topic_buckets: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for p in prob_map.values():
            topic_buckets[p["topic"]].append(p)

        for topic, items in topic_buckets.items():
            if len(items) < MIN_WEAKNESS_SAMPLE:
                continue
            solved = sum(1 for x in items if x["solved"])
            abandoned = sum(1 for x in items if x["abandoned"])
            rate = (solved / len(items)) * 100.0
            if rate < 50.0 or abandoned >= 2:
                weaknesses.append(
                    WeaknessItem(
                        area=topic,
                        weakness_type="observed",
                        confidence="high" if len(items) >= 4 else "medium",
                        reason=(
                            f"Low success rate ({rate:.0f}% across {len(items)} problems"
                            + (f", {abandoned} abandoned" if abandoned else "")
                            + ")."
                        ),
                        evidence_count=len(items),
                    )
                )

        # Difficulty drop-off
        for diff in ("Medium", "Hard"):
            d_items = [p for p in prob_map.values() if (p["difficulty"] or "").lower() == diff.lower()]
            if len(d_items) >= MIN_WEAKNESS_SAMPLE:
                rate = (sum(1 for x in d_items if x["solved"]) / len(d_items)) * 100.0
                if rate < 45.0:
                    weaknesses.append(
                        WeaknessItem(
                            area=f"{diff} Difficulty",
                            weakness_type="observed",
                            confidence="medium",
                            reason=f"Success rate drops to {rate:.0f}% on {diff} problems ({len(d_items)} attempted).",
                            evidence_count=len(d_items),
                        )
                    )

        # Excessive hint dependency (require >= 3 hint messages & low solve count)
        hint_msgs = sum(
            1
            for c in convs
            if c.track == "codelab_hint"
            for m in c.messages
            if m.role == "assistant"
        )
        if hint_msgs >= 4 and len(prob_map) >= 2:
            weaknesses.append(
                WeaknessItem(
                    area="Independent Problem Solving",
                    weakness_type="possible",
                    confidence="low",
                    reason=f"Requested {hint_msgs} AI hints across recent sessions; try solving Level 1-2 independently first.",
                    evidence_count=hint_msgs,
                )
            )

        return weaknesses

    @staticmethod
    async def analyze_recurring_mistakes(
        user: User,
        db: AsyncSession,
    ) -> List[RecurringMistakeItem]:
        events, _, _ = await CodingInsightsService._load_user_records(
            user.id, db, range_days=90
        )
        observed_counts: Counter = Counter()
        ai_suggested_counts: Counter = Counter()

        for ev in events:
            label = ev.mistake_tag or ev.error_category
            if not label:
                continue
            if ev.event_type in ("execute", "submit", "test_run", "debug") and ev.outcome in (
                "failed",
                "compilation_error",
                "runtime_error",
                "timeout",
            ):
                observed_counts[label] += 1
            elif ev.event_type in ("review", "debug"):
                ai_suggested_counts[label] += 1

        out: List[RecurringMistakeItem] = []
        for mistake, count in observed_counts.most_common():
            if count >= MIN_RECURRING_MISTAKE_COUNT:
                out.append(
                    RecurringMistakeItem(
                        mistake=mistake,
                        source_type="observed",
                        occurrences=count,
                        description=f"Observed {count} times in actual execution/debug failure logs.",
                    )
                )

        for mistake, count in ai_suggested_counts.most_common():
            if mistake not in observed_counts or observed_counts[mistake] < MIN_RECURRING_MISTAKE_COUNT:
                out.append(
                    RecurringMistakeItem(
                        mistake=mistake,
                        source_type="ai_suggested",
                        occurrences=count,
                        description=f"Flagged {count} time(s) during AI code review/static debugging (not yet confirmed as recurring execution failure).",
                    )
                )

        return out

    @staticmethod
    async def generate_recommendations(
        user: User,
        db: AsyncSession,
    ) -> RecommendationsResponse:
        overview = await CodingInsightsService.get_overview(user, db, range_days=90)
        if not overview.has_activity:
            return RecommendationsResponse(
                insufficient_data=True,
                message="Start solving or running problems in CodeLab so StudyPilot can personalize recommendations from your real activity.",
                recommendations=[],
            )

        weaknesses = await CodingInsightsService.detect_weaknesses(user, db)
        mistakes = await CodingInsightsService.analyze_recurring_mistakes(user, db)
        topics = await CodingInsightsService.get_topic_performance(user, db, range_days=90)

        res_stmt = select(LearningResource).where(LearningResource.user_id == user.id).limit(10)
        user_resources = [r.title for r in (await db.execute(res_stmt)).scalars().all()]

        provider = get_llm_provider()
        if provider.provider_name == "deterministic":
            raise LLMConfigurationError(
                "AI Recommendations require Gemini (set LLM_PROVIDER='gemini' and GEMINI_API_KEY)."
            )

        sys_inst = """You are StudyPilot Learning Coach generating personalized coding practice recommendations.
CRITICAL RULES:
1. Base recommendations ONLY on the supplied user analytics, weaknesses, recurring mistakes, and saved resources.
2. NEVER fabricate YouTube playlists, external URLs, or fake problem links. Only reference resource titles listed in `user_saved_resources` (or empty list if none).
3. Return ONLY valid JSON:
{
  "recommendations": [
    {
      "recommended_topic": "Topic name",
      "reason": "Grounded reason referencing user's actual metrics/mistakes.",
      "suggested_difficulty": "Easy" | "Medium" | "Hard",
      "recommended_problems_count": 2,
      "suggested_resources": ["Exact title from user_saved_resources if relevant"],
      "suggested_task_title": "Short actionable study task title"
    }
  ]
}"""
        context_payload = {
            "overview": {
                "attempted": overview.problems_attempted,
                "solved": overview.problems_solved,
                "success_rate": overview.overall_success_rate,
            },
            "topics": [t.model_dump() for t in topics[:6]],
            "weaknesses": [w.model_dump() for w in weaknesses[:5]],
            "recurring_mistakes": [m.model_dump() for m in mistakes[:5]],
            "user_saved_resources": user_resources,
        }

        llm_resp = await provider.generate_chat_response(
            messages=[{"role": "user", "content": json.dumps(context_payload, indent=2)}],
            system_instruction=sys_inst,
            temperature=0.3,
        )
        data = _strip_json(llm_resp.content)
        recs: List[LearningRecommendationItem] = []
        for item in (data.get("recommendations") or [])[:5]:
            if not isinstance(item, dict):
                continue
            topic = str(item.get("recommended_topic") or "").strip()
            reason = str(item.get("reason") or "").strip()
            task_title = str(item.get("suggested_task_title") or "").strip()
            if not topic or not reason or not task_title:
                continue
            raw_diff = str(item.get("suggested_difficulty") or "Medium").strip().capitalize()
            diff = raw_diff if raw_diff in ("Easy", "Medium", "Hard") else "Medium"
            cnt = int(item.get("recommended_problems_count") or 2)
            cnt = max(1, min(10, cnt))
            # Filter resources strictly to user's actual saved resource titles
            allowed_res = set(user_resources)
            s_res = [r for r in (item.get("suggested_resources") or []) if r in allowed_res]
            recs.append(
                LearningRecommendationItem(
                    recommended_topic=topic[:100],
                    reason=reason,
                    suggested_difficulty=diff,  # type: ignore[arg-type]
                    recommended_problems_count=cnt,
                    suggested_resources=s_res,
                    suggested_task_title=task_title[:200],
                )
            )

        if not recs:
            raise LLMException("AI service returned no valid recommendations.")

        return RecommendationsResponse(insufficient_data=False, recommendations=recs)

    @staticmethod
    async def create_task_from_recommendation(
        req: RecommendationTaskCreateRequest,
        user: User,
        db: AsyncSession,
    ) -> Task:
        task = Task(
            user_id=user.id,
            title=req.title,
            subject=req.subject,
            description=req.description,
            priority=req.priority,
            status="todo",
            completed=False,
            estimated_minutes=req.estimated_minutes,
            due_date=(datetime.now(timezone.utc) + timedelta(days=1)).date().isoformat(),
        )
        db.add(task)
        await db.commit()
        await db.refresh(task)
        return task

    @staticmethod
    async def generate_progress_report(
        req: ProgressReportRequest,
        user: User,
        db: AsyncSession,
    ) -> CodingProgressReportResponse:
        range_days = 7 if req.period == "weekly" else 30

        # Check cache in CoachConversation (valid for 24h unless force_refresh)
        if not req.force_refresh:
            cache_stmt = (
                select(CoachConversation)
                .where(
                    CoachConversation.user_id == user.id,
                    CoachConversation.track == "codelab_report",
                    CoachConversation.title == f"report:{req.period}",
                )
                .options(selectinload(CoachConversation.messages))
                .order_by(CoachConversation.id.desc())
                .limit(1)
            )
            cached_conv = (await db.execute(cache_stmt)).scalar_one_or_none()
            if cached_conv and cached_conv.messages:
                latest_msg = cached_conv.messages[-1]
                ts = _ensure_utc(latest_msg.created_at)
                if ts and (datetime.now(timezone.utc) - ts) < timedelta(hours=24) and latest_msg.structured_plan:
                    try:
                        parsed = json.loads(latest_msg.structured_plan)
                        parsed["cached"] = True
                        parsed["report_id"] = cached_conv.id
                        return CodingProgressReportResponse(**parsed)
                    except Exception:
                        pass

        overview = await CodingInsightsService.get_overview(user, db, range_days=range_days)
        if not overview.has_activity or overview.problems_attempted == 0:
            return CodingProgressReportResponse(
                period=req.period,
                insufficient_data=True,
                overall_summary=(
                    f"Insufficient {req.period} coding activity to generate a meaningful progress report. "
                    "Solve or run at least one problem in CodeLab first."
                ),
                problems_attempted=0,
                problems_solved=0,
                generated_at=datetime.now(timezone.utc).isoformat(),
            )

        topics = await CodingInsightsService.get_topic_performance(user, db, range_days=range_days)
        diffs = await CodingInsightsService.get_difficulty_performance(user, db, range_days=range_days)
        mistakes = await CodingInsightsService.analyze_recurring_mistakes(user, db)
        trends = await CodingInsightsService.get_trends(user, db, range_days=range_days)

        provider = get_llm_provider()
        if provider.provider_name == "deterministic":
            raise LLMConfigurationError(
                "AI Progress Reports require Gemini (set LLM_PROVIDER='gemini' and GEMINI_API_KEY)."
            )

        sys_inst = f"""You are StudyPilot AI Mentor writing a factual {req.period} coding progress report.
Use ONLY the supplied metrics. Never invent historical data.
Return ONLY valid JSON:
{{
  "overall_summary": "Concise summary of the {req.period} coding progress.",
  "strongest_topics": ["Topic 1"],
  "weakest_topics": ["Topic 2"],
  "recently_improved": ["Area 1"],
  "recommended_next_steps": ["Step 1", "Step 2"]
}}"""

        payload = {
            "period": req.period,
            "attempted": overview.problems_attempted,
            "solved": overview.problems_solved,
            "success_rate": overview.overall_success_rate,
            "topics": [t.model_dump() for t in topics],
            "difficulty": [d.model_dump() for d in diffs],
            "recurring_mistakes": [m.mistake for m in mistakes[:5]],
            "interviews_total": trends.interview_sessions_total,
            "interviews_passed": trends.interview_grounded_passes,
        }

        llm_resp = await provider.generate_chat_response(
            messages=[{"role": "user", "content": json.dumps(payload, indent=2)}],
            system_instruction=sys_inst,
            temperature=0.25,
        )
        data = _strip_json(llm_resp.content)
        overall_summary = str(data.get("overall_summary") or "").strip()
        if not overall_summary:
            raise LLMException("AI service returned an incomplete progress report.")

        now_iso = datetime.now(timezone.utc).isoformat()
        report = CodingProgressReportResponse(
            period=req.period,
            insufficient_data=False,
            overall_summary=overall_summary,
            problems_attempted=overview.problems_attempted,
            problems_solved=overview.problems_solved,
            strongest_topics=[str(x) for x in (data.get("strongest_topics") or [])],
            weakest_topics=[str(x) for x in (data.get("weakest_topics") or [])],
            recently_improved=[str(x) for x in (data.get("recently_improved") or [])],
            recurring_mistakes=[m.mistake for m in mistakes[:5]],
            difficulty_summary={d.difficulty: {"attempted": d.attempted, "solved": d.solved, "success_rate": d.success_rate} for d in diffs},
            interview_summary=(
                f"{trends.interview_grounded_passes}/{trends.interview_sessions_total} interview session(s) had execution-verified solutions."
                if trends.interview_sessions_total > 0
                else None
            ),
            recommended_next_steps=[str(x) for x in (data.get("recommended_next_steps") or [])],
            cached=False,
            generated_at=now_iso,
        )

        # Persist in CoachConversation
        conv = CoachConversation(
            user_id=user.id,
            track="codelab_report",
            title=f"report:{req.period}",
        )
        db.add(conv)
        await db.flush()
        msg = CoachMessage(
            conversation_id=conv.id,
            role="assistant",
            content=report.overall_summary,
            depth=req.period,
            structured_plan=json.dumps(report.model_dump()),
        )
        db.add(msg)
        await db.commit()
        report.report_id = conv.id
        return report

    @staticmethod
    async def list_reports(
        user: User,
        db: AsyncSession,
    ) -> List[CodingProgressReportResponse]:
        stmt = (
            select(CoachConversation)
            .where(
                CoachConversation.user_id == user.id,
                CoachConversation.track == "codelab_report",
            )
            .options(selectinload(CoachConversation.messages))
            .order_by(CoachConversation.id.desc())
            .limit(20)
        )
        convs = (await db.execute(stmt)).scalars().all()
        out: List[CodingProgressReportResponse] = []
        for c in convs:
            for m in reversed(c.messages):
                if m.structured_plan:
                    try:
                        parsed = json.loads(m.structured_plan)
                        parsed["report_id"] = c.id
                        parsed["cached"] = True
                        out.append(CodingProgressReportResponse(**parsed))
                        break
                    except Exception:
                        pass
        return out
