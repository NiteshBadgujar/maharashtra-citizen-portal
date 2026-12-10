"""add password login and address proof storage"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "4f71b2c98a10"
down_revision: Union[str, None] = "dd93a8a9af4e"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("password_hash", sa.String(length=255), nullable=True))
    op.add_column("users", sa.Column("proof_of_address_path", sa.String(length=500), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "proof_of_address_path")
    op.drop_column("users", "password_hash")