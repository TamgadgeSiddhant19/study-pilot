import base64
import pytest
from httpx import AsyncClient

from app.api.v1.auth import auth_rate_limiter
from app.core.config import Settings
from app.core.database import Base
from app.services.judge0 import MAX_DECODED_OUTPUT_CHARS, _b64_decode


@pytest.mark.asyncio
async def test_security_headers_present_on_health_endpoint(client: AsyncClient):
    resp = await client.get("/health")
    assert resp.status_code == 200
    assert resp.headers.get("x-content-type-options") == "nosniff"
    assert resp.headers.get("x-frame-options") == "DENY"
    assert resp.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
    assert "permissions-policy" in resp.headers


def test_production_settings_validation_rejects_default_secret():
    prod = Settings(ENVIRONMENT="production", DEBUG=False)
    with pytest.raises(RuntimeError, match="SECRET_KEY"):
        prod.validate_security_settings()


def test_judge0_output_truncation_prevents_unbounded_memory():
    huge = "A" * (MAX_DECODED_OUTPUT_CHARS + 5000)
    encoded = base64.b64encode(huge.encode("utf-8")).decode("ascii")
    decoded = _b64_decode(encoded)
    assert decoded is not None
    assert len(decoded) < len(huge)
    assert "truncated at 64KB" in decoded


def test_coding_activity_table_registered_in_metadata():
    assert "coding_activity_events" in Base.metadata.tables


def test_auth_rate_limiter_enforces_limit_and_resets():
    auth_rate_limiter.reset_for("test_ip")
    for _ in range(auth_rate_limiter.max_requests):
        auth_rate_limiter.check_rate_limit("test_ip")
    from fastapi import HTTPException
    with pytest.raises(HTTPException) as exc_info:
        auth_rate_limiter.check_rate_limit("test_ip")
    assert exc_info.value.status_code == 429
    auth_rate_limiter.reset_for("test_ip")
