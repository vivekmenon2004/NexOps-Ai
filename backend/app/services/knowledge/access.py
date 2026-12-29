"""Document access rules, derived from roles and application assignments.

- Administrators can read and manage every document.
- Developers and Viewers can read documents of applications assigned to them. They can read
  organization-wide documents once they are assigned to at least one application; accounts
  that only registered see nothing.
- Developers can manage only documents they uploaded to an application still assigned to them.
"""

import uuid

from sqlalchemy import ColumnElement, and_, or_, select, true
from sqlalchemy.orm import Session, joinedload

from app.models.application import ApplicationUser
from app.models.knowledge import KnowledgeDocument
from app.models.user import User, UserRole
from app.services.exceptions import AccessDeniedError, ResourceNotFoundError


def readable_documents(current_user: User) -> ColumnElement[bool]:
    """SQL condition selecting the documents a user may read.

    Every query that returns documents or chunks must include this condition.
    """
    if current_user.role == UserRole.ADMINISTRATOR:
        return true()
    assigned = select(ApplicationUser.application_id).where(
        ApplicationUser.user_id == current_user.id
    )
    return or_(
        KnowledgeDocument.application_id.in_(assigned),
        and_(KnowledgeDocument.application_id.is_(None), assigned.exists()),
    )


def can_manage_document(current_user: User, document: KnowledgeDocument) -> bool:
    """Whether a user may change or delete a document they can already read."""
    if current_user.role == UserRole.ADMINISTRATOR:
        return True
    return (
        current_user.role == UserRole.DEVELOPER
        and document.uploaded_by == current_user.id
        and document.application_id is not None
    )


def get_authorized_document(
    db: Session,
    *,
    current_user: User,
    document_id: uuid.UUID,
    require_manage: bool = False,
) -> KnowledgeDocument:
    """Load a document after verifying read or manage access."""
    document = db.scalar(
        select(KnowledgeDocument)
        .options(
            joinedload(KnowledgeDocument.application),
            joinedload(KnowledgeDocument.uploader),
        )
        .where(KnowledgeDocument.id == document_id, readable_documents(current_user))
    )
    if document is None:
        if db.get(KnowledgeDocument, document_id) is None:
            raise ResourceNotFoundError("Document not found.")
        raise AccessDeniedError("You do not have access to this document.")
    if require_manage and not can_manage_document(current_user, document):
        raise AccessDeniedError("You do not have permission to manage this document.")
    return document
