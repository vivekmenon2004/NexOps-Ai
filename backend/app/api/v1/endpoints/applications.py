"""Application, application-user assignment, and nested service endpoints."""

import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.dependencies.auth import get_current_user, require_admin
from app.api.v1.serializers import (
    raise_http_from_domain_error,
    to_assignment_response,
)
from app.db.session import get_db
from app.models.application import ApplicationEnvironment, HealthStatus
from app.models.user import User
from app.schemas.application import (
    ApplicationAssignmentRequest,
    ApplicationAssignmentResponse,
    ApplicationCreateRequest,
    ApplicationHealthUpdateRequest,
    ApplicationListResponse,
    ApplicationResponse,
    ApplicationUpdateRequest,
)
from app.schemas.common import ErrorResponse, MessageResponse
from app.schemas.service import ServiceCreateRequest, ServiceResponse
from app.services import application as app_service
from app.services import authorization as authz_service
from app.services import service_catalog
from app.services.exceptions import ServiceDomainError

router = APIRouter(prefix="/applications", tags=["Applications"])


@router.post(
    "",
    response_model=ApplicationResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new application (Administrator only)",
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_409_CONFLICT: {"model": ErrorResponse},
    },
)
def create_application_endpoint(
    payload: ApplicationCreateRequest,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ApplicationResponse:
    """Register a new managed application (Administrator only)."""
    try:
        app = app_service.create_application(
            db,
            payload=payload,
            current_user=admin_user,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return ApplicationResponse.model_validate(app)


@router.get(
    "",
    response_model=ApplicationListResponse,
    status_code=status.HTTP_200_OK,
    summary="List visible applications",
    description="Administrators see all applications; Developers and Viewers see only assigned applications.",
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
    },
)
def list_applications_endpoint(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    search: str | None = Query(default=None, max_length=120),
    environment: ApplicationEnvironment | None = Query(default=None),
    health_status: HealthStatus | None = Query(default=None),
    is_active: bool | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApplicationListResponse:
    """List applications visible to the authenticated user."""
    items, total, total_pages = app_service.list_applications(
        db,
        current_user=current_user,
        page=page,
        page_size=page_size,
        search=search,
        environment=environment,
        health_status=health_status,
        is_active=is_active,
    )
    return ApplicationListResponse(
        items=[ApplicationResponse.model_validate(item) for item in items],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get(
    "/{application_id}",
    response_model=ApplicationResponse,
    status_code=status.HTTP_200_OK,
    summary="Get application details",
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
    },
)
def get_application_endpoint(
    application_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApplicationResponse:
    """Get application details after checking access permissions."""
    try:
        application = authz_service.get_authorized_application(
            db,
            current_user=current_user,
            application_id=application_id,
            require_write=False,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return ApplicationResponse.model_validate(application)


@router.patch(
    "/{application_id}",
    response_model=ApplicationResponse,
    status_code=status.HTTP_200_OK,
    summary="Update application information",
    description=(
        "Administrators can update all application metadata. Assigned Developers may update "
        "operational description, repository URL, and health status."
    ),
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
        status.HTTP_409_CONFLICT: {"model": ErrorResponse},
    },
)
def update_application_endpoint(
    application_id: uuid.UUID,
    payload: ApplicationUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApplicationResponse:
    """Update permitted application metadata."""
    try:
        application = app_service.update_application(
            db,
            application_id=application_id,
            payload=payload,
            current_user=current_user,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return ApplicationResponse.model_validate(application)


@router.patch(
    "/{application_id}/status",
    response_model=ApplicationResponse,
    status_code=status.HTTP_200_OK,
    summary="Update application manual health status",
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
        status.HTTP_409_CONFLICT: {"model": ErrorResponse},
    },
)
def update_application_status_endpoint(
    application_id: uuid.UUID,
    payload: ApplicationHealthUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApplicationResponse:
    """Update manual health status for an accessible active application."""
    try:
        application = app_service.update_application_health_status(
            db,
            application_id=application_id,
            health_status=payload.health_status,
            current_user=current_user,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return ApplicationResponse.model_validate(application)


@router.delete(
    "/{application_id}",
    response_model=ApplicationResponse,
    status_code=status.HTTP_200_OK,
    summary="Soft-deactivate an application (Administrator only)",
    description="Deactivates the application while preserving associated services and incidents.",
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
    },
)
def deactivate_application_endpoint(
    application_id: uuid.UUID,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ApplicationResponse:
    """Soft-deactivate an application (Administrator only)."""
    try:
        application = app_service.deactivate_application(
            db,
            application_id=application_id,
            current_user=admin_user,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return ApplicationResponse.model_validate(application)


@router.post(
    "/{application_id}/assignments",
    response_model=ApplicationAssignmentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Assign a Developer or Viewer to an application (Administrator only)",
    responses={
        status.HTTP_400_BAD_REQUEST: {"model": ErrorResponse},
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
        status.HTTP_409_CONFLICT: {"model": ErrorResponse},
    },
)
def assign_user_endpoint(
    application_id: uuid.UUID,
    payload: ApplicationAssignmentRequest,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ApplicationAssignmentResponse:
    """Assign an active Developer or Viewer to an application."""
    try:
        assignment = app_service.assign_user_to_application(
            db,
            application_id=application_id,
            user_id=payload.user_id,
            current_user=admin_user,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return to_assignment_response(assignment)


@router.get(
    "/{application_id}/assignments",
    response_model=list[ApplicationAssignmentResponse],
    status_code=status.HTTP_200_OK,
    summary="List users assigned to an application",
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
    },
)
def list_assignments_endpoint(
    application_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ApplicationAssignmentResponse]:
    """List assigned users for an application visible to the caller."""
    try:
        assignments = app_service.list_application_assignments(
            db,
            application_id=application_id,
            current_user=current_user,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return [to_assignment_response(item) for item in assignments]


@router.delete(
    "/{application_id}/assignments/{user_id}",
    response_model=MessageResponse,
    status_code=status.HTTP_200_OK,
    summary="Remove a user assignment from an application (Administrator only)",
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
    },
)
def remove_assignment_endpoint(
    application_id: uuid.UUID,
    user_id: uuid.UUID,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Remove a Developer or Viewer assignment from an application."""
    try:
        app_service.remove_user_from_application(
            db,
            application_id=application_id,
            user_id=user_id,
            current_user=admin_user,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return MessageResponse(message="User assignment removed from application.")


@router.post(
    "/{application_id}/services",
    response_model=ServiceResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a service under an application",
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
        status.HTTP_409_CONFLICT: {"model": ErrorResponse},
    },
)
def create_service_endpoint(
    application_id: uuid.UUID,
    payload: ServiceCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ServiceResponse:
    """Create a service component under an authorized active application."""
    try:
        service = service_catalog.create_service(
            db,
            application_id=application_id,
            payload=payload,
            current_user=current_user,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return ServiceResponse.model_validate(service)


@router.get(
    "/{application_id}/services",
    response_model=list[ServiceResponse],
    status_code=status.HTTP_200_OK,
    summary="List services registered under an application",
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
    },
)
def list_services_endpoint(
    application_id: uuid.UUID,
    include_inactive: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ServiceResponse]:
    """List services under an authorized application."""
    try:
        services = service_catalog.list_application_services(
            db,
            application_id=application_id,
            current_user=current_user,
            include_inactive=include_inactive,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return [ServiceResponse.model_validate(item) for item in services]
