from datetime import datetime, timezone
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.api.deps import get_current_user
from app.models.user import User
from app.schemas.user import UserResponse, UserUpdate, WallpaperTransformUpdate
from app.services.cloudinary_storage import (
    upload_user_wallpaper,
    delete_user_wallpaper,
)

router = APIRouter(prefix="/users", tags=["Users"])


@router.get("/me", response_model=UserResponse)
async def get_current_user_profile(
    current_user: User = Depends(get_current_user),
):
    """Retrieve profile for the authenticated user."""
    resp = UserResponse.model_validate(current_user)
    resp.name = current_user.full_name
    return resp


@router.patch("/me", response_model=UserResponse)
async def update_current_user_profile(
    user_in: UserUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update profile details for the authenticated user."""
    update_data = user_in.model_dump(exclude_unset=True)
    if "name" in update_data and "full_name" not in update_data:
        update_data["full_name"] = update_data.pop("name")

    for field, val in update_data.items():
        if hasattr(current_user, field):
            setattr(current_user, field, val)

    await db.commit()
    await db.refresh(current_user)

    resp = UserResponse.model_validate(current_user)
    resp.name = current_user.full_name
    return resp


@router.post("/me/wallpaper", response_model=UserResponse, status_code=status.HTTP_200_OK)
async def upload_home_wallpaper(
    file: UploadFile = File(...),
    pos_x: int = Form(50),
    pos_y: int = Form(50),
    zoom: float = Form(1.0),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Upload and bind a custom Home dashboard wallpaper to the authenticated user."""
    clamped_x = max(0, min(100, pos_x))
    clamped_y = max(0, min(100, pos_y))
    clamped_zoom = max(1.0, min(2.0, round(zoom, 2)))

    file_bytes = await file.read()
    previous_public_id = current_user.home_wallpaper_public_id

    result = await upload_user_wallpaper(
        user_id=current_user.id,
        file_bytes=file_bytes,
        filename=file.filename or "wallpaper",
        declared_content_type=file.content_type,
    )

    current_user.home_wallpaper_url = result.secure_url
    current_user.home_wallpaper_public_id = result.public_id
    current_user.home_wallpaper_filename = (file.filename or "wallpaper")[:255]
    current_user.home_wallpaper_mime_type = result.mime_type
    current_user.home_wallpaper_size_bytes = result.size_bytes
    current_user.home_wallpaper_pos_x = clamped_x
    current_user.home_wallpaper_pos_y = clamped_y
    current_user.home_wallpaper_zoom = clamped_zoom
    current_user.home_wallpaper_updated_at = datetime.now(timezone.utc)

    await db.commit()
    await db.refresh(current_user)

    # Clean up previous Cloudinary asset after DB commit succeeds
    if previous_public_id and previous_public_id != result.public_id:
        await delete_user_wallpaper(previous_public_id)

    resp = UserResponse.model_validate(current_user)
    resp.name = current_user.full_name
    return resp


@router.patch("/me/wallpaper", response_model=UserResponse, status_code=status.HTTP_200_OK)
async def update_home_wallpaper_transform(
    transform: WallpaperTransformUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update focal position and zoom for the authenticated user's active wallpaper."""
    if not current_user.home_wallpaper_url:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No custom wallpaper is currently set.",
        )

    current_user.home_wallpaper_pos_x = transform.pos_x
    current_user.home_wallpaper_pos_y = transform.pos_y
    current_user.home_wallpaper_zoom = round(transform.zoom, 2)
    current_user.home_wallpaper_updated_at = datetime.now(timezone.utc)

    await db.commit()
    await db.refresh(current_user)

    resp = UserResponse.model_validate(current_user)
    resp.name = current_user.full_name
    return resp


@router.delete("/me/wallpaper", response_model=UserResponse, status_code=status.HTTP_200_OK)
async def remove_home_wallpaper(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Remove the authenticated user's custom Home dashboard wallpaper."""
    previous_public_id = current_user.home_wallpaper_public_id

    current_user.home_wallpaper_url = None
    current_user.home_wallpaper_public_id = None
    current_user.home_wallpaper_filename = None
    current_user.home_wallpaper_mime_type = None
    current_user.home_wallpaper_size_bytes = None
    current_user.home_wallpaper_pos_x = 50
    current_user.home_wallpaper_pos_y = 50
    current_user.home_wallpaper_zoom = 1.0
    current_user.home_wallpaper_updated_at = datetime.now(timezone.utc)

    await db.commit()
    await db.refresh(current_user)

    if previous_public_id:
        await delete_user_wallpaper(previous_public_id)

    resp = UserResponse.model_validate(current_user)
    resp.name = current_user.full_name
    return resp
