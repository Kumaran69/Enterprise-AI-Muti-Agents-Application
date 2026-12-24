"""indexes for the most common lookups"""
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade():
    op.create_index("ix_tasks_user_id", "tasks", ["user_id"])
    op.create_index("ix_documents_owner_id", "documents", ["owner_id"])
    op.create_index("ix_approvals_status", "approvals", ["status"])


def downgrade():
    op.drop_index("ix_approvals_status", "approvals")
    op.drop_index("ix_documents_owner_id", "documents")
    op.drop_index("ix_tasks_user_id", "tasks")
