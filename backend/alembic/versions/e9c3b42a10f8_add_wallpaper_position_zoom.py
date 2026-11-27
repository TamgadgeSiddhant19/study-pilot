"""add_wallpaper_position_zoom

Revision ID: e9c3b42a10f8
Revises: d4f8a21c90b1
Create Date: 2026-11-27 23:14:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "e9c3b42a10f8"
down_revision: Union[str, Sequence[str], None] = "d4f8a21c90b1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        """
        ALTER TABLE users
        ADD COLUMN IF NOT EXISTS home_wallpaper_pos_x INTEGER NOT NULL DEFAULT 50,
        ADD COLUMN IF NOT EXISTS home_wallpaper_pos_y INTEGER NOT NULL DEFAULT 50,
        ADD COLUMN IF NOT EXISTS home_wallpaper_zoom DOUBLE PRECISION NOT NULL DEFAULT 1.0;
        """
    )


def downgrade() -> None:
    op.execute(
        """
        ALTER TABLE users
        DROP COLUMN IF EXISTS home_wallpaper_zoom,
        DROP COLUMN IF EXISTS home_wallpaper_pos_y,
        DROP COLUMN IF EXISTS home_wallpaper_pos_x;
        """
    )
