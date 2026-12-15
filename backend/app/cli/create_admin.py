"""CLI utility to provision or promote an Administrator account safely."""

import argparse
from getpass import getpass
import sys

from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy import select

from app.core.config import get_settings
from app.core.security import hash_password
from app.db.session import get_session_factory
from app.models.user import User, UserRole
from app.schemas.auth import validate_password_complexity

_EMAIL_ADAPTER = TypeAdapter(EmailStr)


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    """Parse CLI arguments for creating an administrator user."""
    parser = argparse.ArgumentParser(
        description="Create or promote a NexOps AI Administrator account."
    )
    parser.add_argument("--email", required=True, help="Administrator email address.")
    parser.add_argument("--full-name", required=True, help="Administrator full name.")
    parser.add_argument(
        "--password",
        default=None,
        help="Strong password (if omitted, prompts securely).",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    """Create or promote an Administrator account in PostgreSQL."""
    args = parse_args(argv)
    try:
        normalized_email = str(_EMAIL_ADAPTER.validate_python(args.email)).strip().lower()
    except ValidationError as exc:
        print(f"Invalid email address: {exc}", file=sys.stderr)
        return 1

    full_name = " ".join(args.full_name.strip().split())
    if len(full_name) < 2:
        print("Full name must be at least 2 characters.", file=sys.stderr)
        return 1

    settings = get_settings()
    session_factory = get_session_factory()

    with session_factory() as db:
        existing = db.scalar(select(User).where(User.email == normalized_email))
        if existing is not None:
            existing.role = UserRole.ADMINISTRATOR
            existing.is_active = True
            if args.password:
                try:
                    validate_password_complexity(args.password)
                except ValueError as exc:
                    print(f"Invalid password: {exc}", file=sys.stderr)
                    return 1
                existing.hashed_password = hash_password(args.password, settings)
            db.commit()
            print(f"Promoted existing user {existing.email} to Administrator (id={existing.id}).")
            return 0

        password = args.password or getpass("Administrator password: ")
        try:
            validate_password_complexity(password)
        except ValueError as exc:
            print(f"Invalid password: {exc}", file=sys.stderr)
            return 1

        admin = User(
            full_name=full_name,
            email=normalized_email,
            hashed_password=hash_password(password, settings),
            role=UserRole.ADMINISTRATOR,
            is_active=True,
            is_verified=True,
        )
        db.add(admin)
        db.commit()
        db.refresh(admin)
        print(f"Created Administrator {admin.email} (id={admin.id}).")
        return 0


if __name__ == "__main__":
    raise SystemExit(main())
