"""add_user_home_wallpaper

Revision ID: d4f8a21c90b1
Revises: c18e47a91d22
Create Date: 2026-11-27 22:50:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "d4f8a21c90b1"
down_revision: Union[str, Sequence[str], None] = "c18e47a91d22"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        """
        ALTER TABLE users
        ADD COLUMN IF NOT EXISTS home_wallpaper_url VARCHAR(1024),
        ADD COLUMN IF NOT EXISTS home_wallpaper_public_id VARCHAR(255),
        ADD COLUMN IF NOT EXISTS home_wallpaper_filename VARCHAR(255),
        ADD COLUMN IF NOT EXISTS home_wallpaper_mime_type VARCHAR(100),
        ADD COLUMN IF NOT EXISTS home_wallpaper_size_bytes INTEGER,
        ADD COLUMN IF NOT EXISTS home_wallpaper_updated_at TIMESTAMP WITH TIME ZONE;
        """
    )


def downgrade() -> None:
    op.execute(
        """
        ALTER TABLE users
        DROP COLUMN IF EXISTS home_wallpaper_updated_at,
        DROP COLUMN IF EXISTS home_wallpaper_size_bytes,
        DROP COLUMN IF EXISTS home_wallpaper_mime_type,
        DROP COLUMN IF EXISTS home_wallpaper_filename,
        DROP COLUMN IF EXISTS home_wallpaper_public_id,
        DROP COLUMN IF EXISTS home_wallpaper_url;
        """
    )
