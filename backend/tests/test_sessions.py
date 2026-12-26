import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.models.task import Task
from app.models.session import StudySession


@pytest.mark.asyncio
async def test_log_focus_session_with_linked_task(
    auth_client: AsyncClient,
    test_user,
    db_session: AsyncSession,
):
    """Logging a completed focus session should increment task actual_minutes without auto-completing it."""
    # 1. Create a task
    task = Task(
        title="Test Tree Traversal",
        subject="DSA",
        estimated_minutes=45,
        actual_minutes=0,
        completed=False,
        status="todo",
        priority="P1",
        user_id=test_user.id,
    )
    db_session.add(task)
    await db_session.commit()
    await db_session.refresh(task)

    # 2. Log a 25-minute completed pomodoro focus session
    resp = await auth_client.post(
        "/api/v1/sessions",
        json={
            "subject": "Test Tree Traversal",
            "duration_minutes": 25,
            "session_type": "pomodoro",
            "task_id": task.id,
            "completed": True,
            "notes": "Finished binary search tree search function",
        },
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["duration_minutes"] == 25
    assert data["session_type"] == "pomodoro"
    assert data["completed"] is True
    assert data["task_id"] == task.id

    # 3. Verify task actual_minutes increased, but completed remains False
    await db_session.refresh(task)
    assert task.actual_minutes == 25
    assert task.completed is False


@pytest.mark.asyncio
async def test_focus_stats_excludes_breaks_and_incomplete(
    auth_client: AsyncClient,
    test_user,
    db_session: AsyncSession,
):
    """Break sessions and incomplete sessions must NOT count toward study minutes."""
    # Get baseline stats before adding break and incomplete sessions
    baseline_resp = await auth_client.get("/api/v1/sessions/stats")
    assert baseline_resp.status_code == 200
    baseline_minutes = baseline_resp.json()["total_minutes_today"]

    # Log a short break (5 mins, completed)
    resp_break = await auth_client.post(
        "/api/v1/sessions",
        json={
            "subject": "Coffee break",
            "duration_minutes": 5,
            "session_type": "short_break",
            "completed": True,
        },
    )
    assert resp_break.status_code == 201

    # Log an incomplete session (30 mins, completed=False)
    resp_inc = await auth_client.post(
        "/api/v1/sessions",
        json={
            "subject": "Interrupted Focus",
            "duration_minutes": 30,
            "session_type": "pomodoro",
            "completed": False,
        },
    )
    assert resp_inc.status_code == 201

    # Check stats
    stats_resp = await auth_client.get("/api/v1/sessions/stats")
    assert stats_resp.status_code == 200
    stats = stats_resp.json()
    # The break (5m) and incomplete (30m) must not be counted in total_minutes_today
    assert stats["total_minutes_today"] == baseline_minutes


@pytest.mark.asyncio
async def test_session_isolation(
    auth_client: AsyncClient,
    auth_client_b: AsyncClient,
):
    """Users should only see their own sessions."""
    # User A logs a session
    await auth_client.post(
        "/api/v1/sessions",
        json={
            "subject": "User A Private Study",
            "duration_minutes": 20,
            "session_type": "pomodoro",
            "completed": True,
        },
    )

    # User B lists sessions
    list_b = await auth_client_b.get("/api/v1/sessions")
    assert list_b.status_code == 200
    sessions_b = list_b.json()
    for s in sessions_b:
        assert s["subject"] != "User A Private Study"


@pytest.mark.asyncio
async def test_all_tasks_completed_counts_toward_streak_and_calendar(client: AsyncClient):
    """Completing all study tasks should mark today active in the streak calendar and increment streak."""
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "streak_task_user@example.com",
            "password": "Password123!",
            "full_name": "Streak User",
            "account_type": "student",
        },
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    t1 = await client.post(
        "/api/v1/tasks",
        json={"title": "Review Graph BFS", "subject": "DSA", "estimated_minutes": 45},
        headers=headers,
    )
    t2 = await client.post(
        "/api/v1/tasks",
        json={"title": "Practice Binary Search", "subject": "DSA", "estimated_minutes": 30},
        headers=headers,
    )
    assert t1.status_code == 201 and t2.status_code == 201
    t1_id, t2_id = t1.json()["id"], t2.json()["id"]

    # Completing only 1 of 2 tasks should NOT activate the all-tasks streak
    p1 = await client.patch(f"/api/v1/tasks/{t1_id}", json={"completed": True}, headers=headers)
    assert p1.status_code == 200

    streak_partial = await client.get("/api/v1/analytics/streak", headers=headers)
    assert streak_partial.status_code == 200
    assert streak_partial.json()["current_streak"] == 0

    # Completing the remaining task activates today's streak & calendar entry
    p2 = await client.patch(f"/api/v1/tasks/{t2_id}", json={"completed": True}, headers=headers)
    assert p2.status_code == 200

    streak_full = await client.get("/api/v1/analytics/streak", headers=headers)
    assert streak_full.status_code == 200
    s_data = streak_full.json()
    assert s_data["current_streak"] >= 1
    today_rec = s_data["daily_records"][-1]
    assert today_rec["is_today"] is True
    assert today_rec["active"] is True
    assert today_rec["hours"] > 0
    assert today_rec["tasks_completed"] == 2

    overview = await client.get("/api/v1/analytics/overview", headers=headers)
    assert overview.status_code == 200
    assert overview.json()["streak_days"] >= 1

    sess_stats = await client.get("/api/v1/sessions/stats", headers=headers)
    assert sess_stats.status_code == 200
    assert sess_stats.json()["current_streak_days"] >= 1


@pytest.mark.asyncio
async def test_task_completion_persists_across_logout_and_login(client: AsyncClient):
    """Completed tasks and progress must remain persisted after logout and re-login."""
    email = "persist_task_user@example.com"
    password = "Password123!"
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": password,
            "full_name": "Persist User",
            "account_type": "student",
        },
    )
    assert reg.status_code == 201
    token1 = reg.json()["access_token"]
    h1 = {"Authorization": f"Bearer {token1}"}

    created = await client.post(
        "/api/v1/tasks",
        json={"title": "Verify DB Persistence", "subject": "Backend", "estimated_minutes": 30},
        headers=h1,
    )
    assert created.status_code == 201
    task_id = created.json()["id"]

    patched = await client.patch(
        f"/api/v1/tasks/{task_id}",
        json={"completed": True, "status": "completed"},
        headers=h1,
    )
    assert patched.status_code == 200
    assert patched.json()["completed"] is True
    assert patched.json()["status"] == "completed"

    # Simulate logout
    logout_res = await client.post("/api/v1/auth/logout", headers=h1)
    assert logout_res.status_code == 200

    # Simulate fresh login
    login_res = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert login_res.status_code == 200
    token2 = login_res.json()["access_token"]
    h2 = {"Authorization": f"Bearer {token2}"}

    tasks_res = await client.get("/api/v1/tasks", headers=h2)
    assert tasks_res.status_code == 200
    tasks = tasks_res.json()
    assert len(tasks) == 1
    assert tasks[0]["id"] == task_id
    assert tasks[0]["completed"] is True
    assert tasks[0]["status"] == "completed"
    assert tasks[0]["completed_at"] is not None

    overview_res = await client.get("/api/v1/analytics/overview", headers=h2)
    assert overview_res.status_code == 200
    ov = overview_res.json()
    assert ov["milestones_completed"] == 1
    assert ov["milestones_total"] == 1
    assert ov["streak_days"] >= 1
