from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, Index
from sqlalchemy.orm import relationship
from app.core.database import Base


class CodingActivityEvent(Base):
    """
    Tracks real user-scoped CodeLab activity (executions, submissions, test runs,
    debugger sessions, hints, reviews, and interviews) for accurate Coding Insights.
    """
    __tablename__ = "coding_activity_events"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    problem_number = Column(Integer, nullable=True, index=True)
    problem_title = Column(String(200), nullable=True)
    topic = Column(String(100), nullable=True, index=True)
    difficulty = Column(String(20), nullable=True)  # Easy, Medium, Hard
    language = Column(String(30), nullable=False, default="python")
    event_type = Column(String(30), nullable=False, index=True)  # execute, submit, test_run, debug, hint, complexity, review, interview
    outcome = Column(String(30), nullable=False, default="info")  # solved, passed, failed, compilation_error, runtime_error, timeout, partial, abandoned, info
    error_category = Column(String(40), nullable=True)
    mistake_tag = Column(String(120), nullable=True)
    duration_seconds = Column(Integer, nullable=True)
    submission_hash = Column(String(64), nullable=True, index=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), index=True)

    user = relationship("User", backref="coding_activity_events")

    __table_args__ = (
        Index("ix_coding_activity_user_created", "user_id", "created_at"),
        Index("ix_coding_activity_user_problem", "user_id", "problem_number"),
    )
