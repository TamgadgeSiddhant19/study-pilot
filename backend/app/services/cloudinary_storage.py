import hashlib
import logging
import time
from dataclasses import dataclass
from typing import Optional

import httpx
from fastapi import HTTPException, status

from app.core.config import settings

logger = logging.getLogger("studypilot.cloudinary")

MAX_WALLPAPER_SIZE_BYTES = 8 * 1024 * 1024  # 8 MB
ALLOWED_WALLPAPER_MIMES = {"image/jpeg", "image/png", "image/webp"}


@dataclass
class CloudinaryUploadResult:
    secure_url: str
    public_id: str
    mime_type: str
    size_bytes: int


def detect_image_mime(data: bytes) -> Optional[str]:
    """Inspect magic bytes to verify the file is genuinely JPEG, PNG, or WEBP."""
    if len(data) < 12:
        return None
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def _ensure_cloudinary_configured() -> None:
    if (
        not settings.CLOUDINARY_CLOUD_NAME
        or not settings.CLOUDINARY_API_KEY
        or not settings.CLOUDINARY_API_SECRET
        or settings.CLOUDINARY_CLOUD_NAME.startswith("your-")
    ):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Cloudinary image storage is not configured on the server.",
        )


def _sign_cloudinary_params(params: dict[str, str], api_secret: str) -> str:
    """Generate Cloudinary SHA-1 signature for signed upload/destroy requests."""
    sorted_pairs = "&".join(f"{k}={v}" for k, v in sorted(params.items()) if v != "")
    payload = f"{sorted_pairs}{api_secret}"
    return hashlib.sha1(payload.encode("utf-8")).hexdigest()


def _build_optimized_url(secure_url: str) -> str:
    """Inject Cloudinary delivery optimizations (f_auto, q_auto, w_1920, c_limit)."""
    marker = "/image/upload/"
    if marker in secure_url and "/f_auto," not in secure_url:
        return secure_url.replace(marker, f"{marker}f_auto,q_auto,w_1920,c_limit/", 1)
    return secure_url


async def upload_user_wallpaper(
    user_id: int,
    file_bytes: bytes,
    filename: str,
    declared_content_type: Optional[str] = None,
) -> CloudinaryUploadResult:
    """Validate image bytes server-side and upload to user-scoped Cloudinary folder."""
    _ensure_cloudinary_configured()

    if not file_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded image file is empty.",
        )

    if len(file_bytes) > MAX_WALLPAPER_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Wallpaper exceeds the maximum allowed size of 8 MB.",
        )

    detected_mime = detect_image_mime(file_bytes)
    if not detected_mime or detected_mime not in ALLOWED_WALLPAPER_MIMES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported or invalid image file. Please upload a valid JPG, PNG, or WEBP image.",
        )

    if declared_content_type and declared_content_type not in ALLOWED_WALLPAPER_MIMES:
        # Reject clearly non-image declared MIME types unless browser sent octet-stream
        if declared_content_type != "application/octet-stream":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unsupported file type. Only JPG, PNG, and WEBP images are allowed.",
            )

    timestamp = str(int(time.time()))
    folder = f"studypilot/wallpapers/user_{user_id}"
    public_id = f"wallpaper_{user_id}_{timestamp}"

    sign_params = {
        "folder": folder,
        "public_id": public_id,
        "timestamp": timestamp,
    }
    signature = _sign_cloudinary_params(sign_params, settings.CLOUDINARY_API_SECRET)

    upload_url = f"https://api.cloudinary.com/v1_1/{settings.CLOUDINARY_CLOUD_NAME}/image/upload"
    form_data = {
        "api_key": settings.CLOUDINARY_API_KEY,
        "timestamp": timestamp,
        "folder": folder,
        "public_id": public_id,
        "signature": signature,
    }

    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(
                upload_url,
                data=form_data,
                files={"file": (filename or "wallpaper", file_bytes, detected_mime)},
            )
    except httpx.RequestError as exc:
        logger.error("Cloudinary upload network error for user %s: %s", user_id, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to connect to image storage service.",
        ) from exc

    if resp.status_code >= 400:
        logger.error("Cloudinary upload rejected (%s): %s", resp.status_code, resp.text)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Image storage provider rejected the upload.",
        )

    payload = resp.json()
    raw_url = payload.get("secure_url") or payload.get("url")
    stored_public_id = payload.get("public_id")
    if not raw_url or not stored_public_id:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Image storage did not return a valid asset URL.",
        )

    return CloudinaryUploadResult(
        secure_url=_build_optimized_url(raw_url),
        public_id=stored_public_id,
        mime_type=detected_mime,
        size_bytes=len(file_bytes),
    )


async def delete_user_wallpaper(public_id: Optional[str]) -> None:
    """Best-effort deletion of a user's previous Cloudinary wallpaper asset."""
    if not public_id:
        return
    try:
        _ensure_cloudinary_configured()
    except HTTPException:
        return

    timestamp = str(int(time.time()))
    sign_params = {
        "public_id": public_id,
        "timestamp": timestamp,
    }
    signature = _sign_cloudinary_params(sign_params, settings.CLOUDINARY_API_SECRET)
    destroy_url = f"https://api.cloudinary.com/v1_1/{settings.CLOUDINARY_CLOUD_NAME}/image/destroy"

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            await client.post(
                destroy_url,
                data={
                    "public_id": public_id,
                    "api_key": settings.CLOUDINARY_API_KEY,
                    "timestamp": timestamp,
                    "signature": signature,
                },
            )
    except Exception as exc:
        logger.warning("Failed to delete Cloudinary asset %s: %s", public_id, exc)
