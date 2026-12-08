"""Create inspection and complaint tables."""

from alembic import op

from backend.storage import Base
from backend import storage  # noqa: F401 - register ORM tables

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    Base.metadata.create_all(bind=op.get_bind())


def downgrade():
    raise RuntimeError(
        "The baseline migration is intentionally irreversible to prevent accidental data loss."
    )
