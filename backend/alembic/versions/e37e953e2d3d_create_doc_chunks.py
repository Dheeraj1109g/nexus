"""create doc chunks

Revision ID: e37e953e2d3d
Revises: c4f1a9d27b30
Create Date: 2026-12-16 21:48:32.393182

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from pgvector.sqlalchemy import Vector

# revision identifiers, used by Alembic.
revision: str = 'e37e953e2d3d'
down_revision: Union[str, Sequence[str], None] = 'c4f1a9d27b30'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")
    op.create_table(
        "doc_chunks",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("workspace_id", sa.Uuid(), sa.ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False),
        sa.Column("document_id", sa.Uuid(), sa.ForeignKey("documents.id", ondelete="CASCADE"), nullable=False),
        sa.Column("doc_version", sa.Integer(), nullable=False),
        sa.Column("chunk_index", sa.Integer(), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("embedding", Vector(1024), nullable=False),
    )
    op.create_index("ix_doc_chunks_workspace_id", "doc_chunks", ["workspace_id"])
    op.create_index("ix_doc_chunks_document_id", "doc_chunks", ["document_id"])


def downgrade() -> None:
    op.drop_table("doc_chunks")
