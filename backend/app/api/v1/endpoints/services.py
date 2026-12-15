"""Direct service management endpoints."""

import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.dependencies.auth import get_current_user
from app.api.v1.serializers import raise_http_from_domain_error
from app.db.session import get_db
from app.models.user import User
from app.schemas.common import ErrorResponse
from app.schemas.service import ServiceResponse, ServiceUpdateRequest
from app.services import service_catalog
from app.services.exceptions import ServiceDomainError

router = APIRouter(prefix="/services", tags=["Services"])


@router.get(
    "/{service_id}",
    response_model=ServiceResponse,
    status_code=status.HTTP_200_OK,
    summary="Get service details",
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
    },
)
def get_service_endpoint(
    service_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ServiceResponse:
    """Retrieve a service after checking parent application access."""
    try:
        service = service_catalog.get_service(
            db,
            service_id=service_id,
            current_user=current_user,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return ServiceResponse.model_validate(service)


@router.patch(
    "/{service_id}",
    response_model=ServiceResponse,
    status_code=status.HTTP_200_OK,
    summary="Update service details or manual health status",
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
        status.HTTP_409_CONFLICT: {"model": ErrorResponse},
    },
)
def update_service_endpoint(
    service_id: uuid.UUID,
    payload: ServiceUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ServiceResponse:
    """Update a service after verifying parent application write access."""
    try:
        service = service_catalog.update_service(
            db,
            service_id=service_id,
            payload=payload,
            current_user=current_user,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return ServiceResponse.model_validate(service)


@router.delete(
    "/{service_id}",
    response_model=ServiceResponse,
    status_code=status.HTTP_200_OK,
    summary="Soft-deactivate a service",
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
    },
)
def deactivate_service_endpoint(
    service_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ServiceResponse:
    """Soft-deactivate a service while keeping existing incident references intact."""
    try:
        service = service_catalog.deactivate_service(
            db,
            service_id=service_id,
            current_user=current_user,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return ServiceResponse.model_validate(service)
