"""Domain exceptions shared across Phase 3 services and mapped to HTTP status codes."""


class ServiceDomainError(Exception):
    """Base domain error for service-layer operations."""


class ResourceNotFoundError(ServiceDomainError):
    """Raised when a requested entity does not exist."""


class AccessDeniedError(ServiceDomainError):
    """Raised when the authenticated user lacks object-level permission."""


class ConflictStateError(ServiceDomainError):
    """Raised on duplicate entities or invalid lifecycle/state conflicts."""


class BadRequestError(ServiceDomainError):
    """Raised when semantically invalid parameters or business inputs are provided."""


class PayloadTooLargeError(ServiceDomainError):
    """Raised when an uploaded file exceeds the allowed byte limit."""


class ServiceUnavailableError(ServiceDomainError):
    """Raised when a required external service is not configured or not responding."""
