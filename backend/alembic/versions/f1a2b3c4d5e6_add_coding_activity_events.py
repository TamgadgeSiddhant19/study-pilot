"""add_coding_activity_events

Revision ID: f1a2b3c4d5e6
Revises: e9c3b42a10f8
Create Date: 2026-12-17 13:10:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "f1a2b3c4d5e6"
down_revision: Union[str, Sequence[str], None] = "e9c3b42a10f8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None



def upgrade():
    # Create the coding activity events table
    op.execute("""
        CREATE TABLE IF NOT EXISTS coding_activity_events (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            problem_number INTEGER NULL,
            problem_title VARCHAR(200) NULL,
            topic VARCHAR(100) NULL,
            difficulty VARCHAR(20) NULL,
            language VARCHAR(30) NOT NULL DEFAULT 'python',
            event_type VARCHAR(30) NOT NULL,
            outcome VARCHAR(30) NOT NULL DEFAULT 'info',
            error_category VARCHAR(40) NULL,
            mistake_tag VARCHAR(120) NULL,
            duration_seconds INTEGER NULL,
            submission_hash VARCHAR(64) NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
    """)

    # Create indexes separately
    op.execute("""
        CREATE INDEX IF NOT EXISTS ix_coding_activity_events_user_id
        ON coding_activity_events (user_id);
    """)

    op.execute("""
        CREATE INDEX IF NOT EXISTS ix_coding_activity_events_problem_number
        ON coding_activity_events (problem_number);
    """)

    op.execute("""
        CREATE INDEX IF NOT EXISTS ix_coding_activity_events_topic
        ON coding_activity_events (topic);
    """)

    op.execute("""
        CREATE INDEX IF NOT EXISTS ix_coding_activity_events_event_type
        ON coding_activity_events (event_type);
    """)

    op.execute("""
        CREATE INDEX IF NOT EXISTS ix_coding_activity_events_submission_hash
        ON coding_activity_events (submission_hash);
    """)

    op.execute("""
        CREATE INDEX IF NOT EXISTS ix_coding_activity_events_created_at
        ON coding_activity_events (created_at);
    """)

    op.execute("""
        CREATE INDEX IF NOT EXISTS ix_coding_activity_user_created
        ON coding_activity_events (user_id, created_at);
    """)

    op.execute("""
        CREATE INDEX IF NOT EXISTS ix_coding_activity_user_problem
        ON coding_activity_events (user_id, problem_number);
    """)


def downgrade():
    op.execute("DROP TABLE IF EXISTS coding_activity_events;")

