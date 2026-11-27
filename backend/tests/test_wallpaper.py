import io
import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token, hash_password
from app.models.user import User
from app.services.cloudinary_storage import (
    CloudinaryUploadResult,
    detect_image_mime,
    MAX_WALLPAPER_SIZE_BYTES,
)

# Minimal valid magic-byte payloads
VALID_JPEG_BYTES = b"\xff\xd8\xff\xe0" + b"\x00" * 64
VALID_PNG_BYTES = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
VALID_WEBP_BYTES = b"RIFF\x24\x00\x00\x00WEBP" + b"\x00" * 64


def test_detect_image_mime_validates_magic_bytes():
    assert detect_image_mime(VALID_JPEG_BYTES) == "image/jpeg"
    assert detect_image_mime(VALID_PNG_BYTES) == "image/png"
    assert detect_image_mime(VALID_WEBP_BYTES) == "image/webp"
    assert detect_image_mime(b"<html>not an image</html>") is None
    assert detect_image_mime(b"MZ\x90\x00" + b"\x00" * 32) is None
    assert detect_image_mime(b"short") is None


@pytest.mark.asyncio
async def test_wallpaper_requires_authentication(client: AsyncClient):
    res_post = await client.post(
        "/api/v1/users/me/wallpaper",
        files={"file": ("bg.jpg", io.BytesIO(VALID_JPEG_BYTES), "image/jpeg")},
    )
    assert res_post.status_code == 401

    res_del = await client.delete("/api/v1/users/me/wallpaper")
    assert res_del.status_code == 401


@pytest.mark.asyncio
async def test_wallpaper_rejects_invalid_content_and_oversized(
    client: AsyncClient, db_session: AsyncSession
):
    user = User(
        email="valuser@studypilot.ai",
        password_hash=hash_password("StrongPassword123!"),
        full_name="Val User",
        account_type="student",
        is_active=True,
    )
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)

    token = create_access_token({"sub": str(user.id), "email": user.email})
    headers = {"Authorization": f"Bearer {token}"}

    # Spoofed extension (.jpg) with non-image bytes
    res_bad = await client.post(
        "/api/v1/users/me/wallpaper",
        headers=headers,
        files={"file": ("evil.jpg", io.BytesIO(b"#!/bin/sh\nrm -rf /"), "image/jpeg")},
    )
    assert res_bad.status_code == 400

    # Oversized (> 8 MB)
    oversized = b"\xff\xd8\xff\xe0" + b"\x00" * (MAX_WALLPAPER_SIZE_BYTES + 10)
    res_big = await client.post(
        "/api/v1/users/me/wallpaper",
        headers=headers,
        files={"file": ("huge.jpg", io.BytesIO(oversized), "image/jpeg")},
    )
    assert res_big.status_code == 413


@pytest.mark.asyncio
async def test_wallpaper_user_isolation_and_persistence(
    client: AsyncClient, db_session: AsyncSession, monkeypatch
):
    user_a = User(
        email="usera_wp@studypilot.ai",
        password_hash=hash_password("StrongPassword123!"),
        full_name="User A",
        account_type="student",
        is_active=True,
    )
    user_b = User(
        email="userb_wp@studypilot.ai",
        password_hash=hash_password("StrongPassword123!"),
        full_name="User B",
        account_type="professional",
        is_active=True,
    )
    db_session.add_all([user_a, user_b])
    await db_session.commit()
    await db_session.refresh(user_a)
    await db_session.refresh(user_b)

    headers_a = {"Authorization": f"Bearer {create_access_token({'sub': str(user_a.id), 'email': user_a.email})}"}
    headers_b = {"Authorization": f"Bearer {create_access_token({'sub': str(user_b.id), 'email': user_b.email})}"}

    deleted_ids: list[str] = []

    async def fake_upload(user_id: int, file_bytes: bytes, filename: str, declared_content_type=None):
        return CloudinaryUploadResult(
            secure_url=f"https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_1920,c_limit/studypilot/wallpapers/user_{user_id}/{filename}",
            public_id=f"studypilot/wallpapers/user_{user_id}/wp_{filename}",
            mime_type="image/jpeg",
            size_bytes=len(file_bytes),
        )

    async def fake_delete(public_id: str | None):
        if public_id:
            deleted_ids.append(public_id)

    monkeypatch.setattr("app.api.v1.users.upload_user_wallpaper", fake_upload)
    monkeypatch.setattr("app.api.v1.users.delete_user_wallpaper", fake_delete)

    # 1. User A uploads mountain.jpg
    res_a = await client.post(
        "/api/v1/users/me/wallpaper",
        headers=headers_a,
        files={"file": ("mountain.jpg", io.BytesIO(VALID_JPEG_BYTES), "image/jpeg")},
    )
    assert res_a.status_code == 200
    assert "mountain.jpg" in res_a.json()["home_wallpaper_url"]

    # 2. User B checks /auth/me -> must NOT see User A's wallpaper
    me_b = await client.get("/api/v1/auth/me", headers=headers_b)
    assert me_b.status_code == 200
    assert me_b.json()["home_wallpaper_url"] is None

    # 3. User B uploads space.png
    res_b = await client.post(
        "/api/v1/users/me/wallpaper",
        headers=headers_b,
        files={"file": ("space.png", io.BytesIO(VALID_PNG_BYTES), "image/png")},
    )
    assert res_b.status_code == 200
    assert "space.png" in res_b.json()["home_wallpaper_url"]

    # 4. User A still sees mountain.jpg
    me_a = await client.get("/api/v1/auth/me", headers=headers_a)
    assert me_a.status_code == 200
    assert "mountain.jpg" in me_a.json()["home_wallpaper_url"]

    # 5. User A removes wallpaper -> User A cleared, User B untouched
    del_a = await client.delete("/api/v1/users/me/wallpaper", headers=headers_a)
    assert del_a.status_code == 200
    assert del_a.json()["home_wallpaper_url"] is None
    assert f"studypilot/wallpapers/user_{user_a.id}/wp_mountain.jpg" in deleted_ids

    me_b_after = await client.get("/api/v1/auth/me", headers=headers_b)
    assert "space.png" in me_b_after.json()["home_wallpaper_url"]
