"""Tests for secure incident log uploads and downloads."""

from collections.abc import Callable
from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.models.application import Application
from app.models.user import User, UserRole


def _create_incident(
    client: TestClient,
    headers: dict[str, str],
    application: Application,
) -> str:
    resp = client.post(
        "/api/v1/incidents",
        headers=headers,
        json={
            "title": "Service crash during log test",
            "description": "Testing log attachments and security rules.",
            "application_id": str(application.id),
            "category": "Application",
            "severity": "High",
        },
    )
    assert resp.status_code == 201
    return str(resp.json()["id"])


def test_valid_log_and_txt_upload_and_authorized_download(
    client: TestClient,
    user_factory: Callable[..., User],
    application_factory: Callable[..., Application],
    auth_headers_for: Callable[[User], dict[str, str]],
    test_settings: Settings,
) -> None:
    """Authorized Developer/Admin can upload .log/.txt files; storage paths remain hidden."""
    admin = user_factory(email="admin@example.com", role=UserRole.ADMINISTRATOR)
    dev = user_factory(email="dev@example.com", role=UserRole.DEVELOPER)
    viewer = user_factory(email="viewer@example.com", role=UserRole.VIEWER)
    unassigned_dev = user_factory(email="other-dev@example.com", role=UserRole.DEVELOPER)

    app = application_factory(created_by=admin, assigned_users=[dev, viewer])
    incident_id = _create_incident(client, auth_headers_for(dev), app)

    log_bytes = b"2026-12-15T08:00:00Z ERROR Connection timeout to db:5432\n"
    txt_bytes = b"Stack trace line 1\nStack trace line 2\n"

    up1 = client.post(
        f"/api/v1/incidents/{incident_id}/logs",
        headers=auth_headers_for(dev),
        files={"file": ("app-error.log", log_bytes, "text/plain")},
    )
    assert up1.status_code == 201
    up1_data = up1.json()
    assert up1_data["original_filename"] == "app-error.log"
    assert up1_data["file_size"] == len(log_bytes)
    assert "storage_path" not in up1_data
    assert "stored_filename" not in up1_data

    up2 = client.post(
        f"/api/v1/incidents/{incident_id}/logs",
        headers=auth_headers_for(admin),
        files={"file": ("trace.txt", txt_bytes, "text/plain")},
    )
    assert up2.status_code == 201

    # Verify stored files exist inside configured storage dir under UUID filenames
    stored_files = list((Path(test_settings.incident_log_storage_dir) / incident_id).iterdir())
    assert len(stored_files) == 2

    # Authorized viewer can list and download permitted log
    list_resp = client.get(
        f"/api/v1/incidents/{incident_id}/logs",
        headers=auth_headers_for(viewer),
    )
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 2

    dl_resp = client.get(
        f"/api/v1/logs/{up1_data['id']}/download",
        headers=auth_headers_for(viewer),
    )
    assert dl_resp.status_code == 200
    assert dl_resp.content == log_bytes
    assert dl_resp.headers.get("x-content-type-options") == "nosniff"

    # Unassigned developer cannot download or list
    assert (
        client.get(
            f"/api/v1/logs/{up1_data['id']}/download",
            headers=auth_headers_for(unassigned_dev),
        ).status_code
        == 403
    )


def test_log_upload_security_rejects_oversized_invalid_unsafe_and_unauthorized(
    client: TestClient,
    user_factory: Callable[..., User],
    application_factory: Callable[..., Application],
    auth_headers_for: Callable[[User], dict[str, str]],
) -> None:
    """Reject >5MB uploads, invalid extensions, binary payloads, traversal filenames, and unauthorized users."""
    admin = user_factory(email="admin@example.com", role=UserRole.ADMINISTRATOR)
    dev = user_factory(email="dev@example.com", role=UserRole.DEVELOPER)
    viewer = user_factory(email="viewer@example.com", role=UserRole.VIEWER)
    unassigned_dev = user_factory(email="other-dev@example.com", role=UserRole.DEVELOPER)

    app = application_factory(created_by=admin, assigned_users=[dev, viewer])
    incident_id = _create_incident(client, auth_headers_for(dev), app)

    # Viewer and unassigned dev cannot upload
    assert (
        client.post(
            f"/api/v1/incidents/{incident_id}/logs",
            headers=auth_headers_for(viewer),
            files={"file": ("viewer.log", b"log line\n", "text/plain")},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/incidents/{incident_id}/logs",
            headers=auth_headers_for(unassigned_dev),
            files={"file": ("other.log", b"log line\n", "text/plain")},
        ).status_code
        == 403
    )

    # Disallowed extension
    assert (
        client.post(
            f"/api/v1/incidents/{incident_id}/logs",
            headers=auth_headers_for(dev),
            files={"file": ("payload.sh", b"#!/bin/sh\necho hi\n", "text/plain")},
        ).status_code
        == 400
    )

    # Path traversal filename
    assert (
        client.post(
            f"/api/v1/incidents/{incident_id}/logs",
            headers=auth_headers_for(dev),
            files={"file": ("../../etc/passwd.log", b"some log text\n", "text/plain")},
        ).status_code
        == 400
    )

    # Binary ELF payload disguised as .log
    assert (
        client.post(
            f"/api/v1/incidents/{incident_id}/logs",
            headers=auth_headers_for(dev),
            files={"file": ("fake.log", b"\x7fELF\x02\x01\x01\x00binary", "text/plain")},
        ).status_code
        == 400
    )

    # Exceeding 5 MB limit (5 * 1024 * 1024 + 1 bytes)
    oversized = b"A" * (5 * 1024 * 1024 + 1)
    assert (
        client.post(
            f"/api/v1/incidents/{incident_id}/logs",
            headers=auth_headers_for(dev),
            files={"file": ("huge.log", oversized, "text/plain")},
        ).status_code
        == 413
    )
