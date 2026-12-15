"""Administrator user management service functions."""

import logging
import math
import uuid

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.user import User, UserRole

logger = logging.getLogger("nexops.users")


class UserNotFoundError(Exception):
    """Raised when a requested user account does not exist."""


class LastAdminProtectionError(Exception):
    """Raised when an operation would remove the last active administrator."""


def list_users(
    db: Session,
    *,
    page: int = 1,
    page_size: int = 20,
    search: str | None = None,
    role: UserRole | None = None,
) -> tuple[list[User], int, int]:
    """Return a paginated list of users along with total count and page count."""
    filters = []
    if search:
        pattern = f"%{search.strip()}%"
        filters.append(or_(User.full_name.ilike(pattern), User.email.ilike(pattern)))
    if role is not None:
        filters.append(User.role == role)

    count_stmt = select(func.count(User.id))
    query_stmt = select(User)
    if filters:
        count_stmt = count_stmt.where(*filters)
        query_stmt = query_stmt.where(*filters)

    total = int(db.scalar(count_stmt) or 0)
    total_pages = math.ceil(total / page_size) if total > 0 else 0

    users = list(
        db.scalars(
            query_stmt.order_by(User.created_at.desc(), User.id.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )
    return users, total, total_pages


def get_user_by_id(db: Session, user_id: uuid.UUID) -> User:
    """Retrieve a user by UUID or raise UserNotFoundError."""
    user = db.get(User, user_id)
    if user is None:
        raise UserNotFoundError("User not found.")
    return user


def _ensure_not_last_active_admin(db: Session, target_user: User) -> None:
    """Verify at least one other active administrator remains before demoting/deactivating."""
    if target_user.role != UserRole.ADMINISTRATOR or not target_user.is_active:
        return

    active_admin_ids = list(
        db.scalars(
            select(User.id)
            .where(
                User.role == UserRole.ADMINISTRATOR,
                User.is_active.is_(True),
            )
            .with_for_update()
        ).all()
    )
    if len(active_admin_ids) <= 1 and target_user.id in active_admin_ids:
        raise LastAdminProtectionError(
            "Cannot remove or deactivate the last active administrator."
        )


def update_user_role(
    db: Session,
    *,
    user_id: uuid.UUID,
    new_role: UserRole,
    actor_id: uuid.UUID,
) -> User:
    """Change a user's RBAC role while protecting the last active administrator."""
    target_user = get_user_by_id(db, user_id)
    if target_user.role == new_role:
        return target_user

    if (
        target_user.role == UserRole.ADMINISTRATOR
        and target_user.is_active
        and new_role != UserRole.ADMINISTRATOR
    ):
        _ensure_not_last_active_admin(db, target_user)

    previous_role = target_user.role
    target_user.role = new_role
    db.commit()
    db.refresh(target_user)
    logger.info(
        "Updated user role target_id=%s from=%s to=%s by actor_id=%s",
        target_user.id,
        previous_role.value,
        new_role.value,
        actor_id,
    )
    return target_user


def update_user_status(
    db: Session,
    *,
    user_id: uuid.UUID,
    is_active: bool,
    actor_id: uuid.UUID,
) -> User:
    """Activate or deactivate a user account while protecting the last active administrator."""
    target_user = get_user_by_id(db, user_id)
    if target_user.is_active == is_active:
        return target_user

    if not is_active and target_user.role == UserRole.ADMINISTRATOR and target_user.is_active:
        _ensure_not_last_active_admin(db, target_user)

    target_user.is_active = is_active
    db.commit()
    db.refresh(target_user)
    logger.info(
        "Updated user status target_id=%s is_active=%s by actor_id=%s",
        target_user.id,
        is_active,
        actor_id,
    )
    return target_user
