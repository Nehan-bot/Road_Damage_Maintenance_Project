"""Scope inspection and complaint records to their Firebase owner."""

from alembic import op
import sqlalchemy as sa


revision = "0002_user_scoped_history"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    for table_name in ("inspections", "complaints"):
        columns = {column["name"] for column in inspector.get_columns(table_name)}
        if "owner_uid" not in columns:
            op.add_column(table_name, sa.Column("owner_uid", sa.String(length=128), nullable=True))
        indexes = {index["name"] for index in sa.inspect(bind).get_indexes(table_name)}
        index_name = f"ix_{table_name}_owner_uid"
        if index_name not in indexes:
            op.create_index(index_name, table_name, ["owner_uid"])


def downgrade():
    raise RuntimeError("Ownership data must not be removed by a schema downgrade.")
