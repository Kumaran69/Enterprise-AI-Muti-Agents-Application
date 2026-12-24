"""task queue bookkeeping"""
import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("tasks", sa.Column("attempt", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("tasks", sa.Column("claimed", sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade():
    with op.batch_alter_table("tasks") as b:
        b.drop_column("claimed")
        b.drop_column("attempt")
