"""Health check service functions."""

import logging

from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

logger = logging.getLogger("nexops.health")


def check_database_connectivity(db: Session) -> bool:
    """Verify PostgreSQL connectivity using a lightweight SELECT 1 query."""
    try:
        db.execute(text("SELECT 1"))
        return True
    except SQLAlchemyError:
        logger.exception("Database readiness check failed.")
        return False
