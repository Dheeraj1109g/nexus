"""create attachments

Revision ID: c4f1a9d27b30
Revises: d0d9497b0129
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "c4f1a9d27b30"
down_revision: Union[str, Sequence[str], None] = "d0d9497b0129"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "attachments",
        sa.Column("message_id", sa.Uuid(), nullable=False),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("data", sa.LargeBinary(), nullable=False),
        sa.ForeignKeyConstraint(["message_id"], ["messages.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("message_id"),
    )


def downgrade() -> None:
    op.drop_table("attachments")
