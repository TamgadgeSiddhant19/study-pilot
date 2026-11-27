"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  Image as ImageIcon,
  Upload,
  Trash2,
  Check,
  X,
  Loader2,
  AlertCircle,
  Sparkles,
  ZoomIn,
  Move,
  RotateCcw,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  uploadHomeWallpaper,
  updateHomeWallpaperTransform,
  removeHomeWallpaper,
} from "@/lib/api";

const MAX_FILE_SIZE_BYTES = 8 * 1024 * 1024; // 8 MB
const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function HomeWallpaperSettings() {
  const { user, isAuthenticated, refreshUser } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragContainerRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    origPosX: number;
    origPosY: number;
  }>({ dragging: false, startX: 0, startY: 0, origPosX: 50, origPosY: 50 });

  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [posX, setPosX] = useState<number>(user?.home_wallpaper_pos_x ?? 50);
  const [posY, setPosY] = useState<number>(user?.home_wallpaper_pos_y ?? 50);
  const [zoom, setZoom] = useState<number>(user?.home_wallpaper_zoom ?? 1.0);

  const [isUploading, setIsUploading] = useState(false);
  const [isSavingTransform, setIsSavingTransform] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [imageLoadFailed, setImageLoadFailed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Sync saved position/zoom when user loads or updates (unless previewing a new file)
  useEffect(() => {
    if (!previewUrl && user) {
      setPosX(user.home_wallpaper_pos_x ?? 50);
      setPosY(user.home_wallpaper_pos_y ?? 50);
      setZoom(user.home_wallpaper_zoom ?? 1.0);
    }
  }, [user?.home_wallpaper_pos_x, user?.home_wallpaper_pos_y, user?.home_wallpaper_zoom, previewUrl, user]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    setImageLoadFailed(false);
  }, [user?.home_wallpaper_url]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setErrorMsg(null);
    setConfirmRemove(false);

    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      setErrorMsg("Unsupported file type. Please select a JPG, PNG, or WEBP image.");
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setErrorMsg("Image is too large. Maximum allowed size is 8 MB.");
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const probe = new window.Image();
    probe.onload = () => {
      if (probe.naturalWidth < 400 || probe.naturalHeight < 160) {
        URL.revokeObjectURL(objectUrl);
        setErrorMsg("Image dimensions are too small. Please choose an image at least 400×160 px.");
        return;
      }
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPendingFile(file);
      setPreviewUrl(objectUrl);
      setPosX(50);
      setPosY(50);
      setZoom(1.0);
    };
    probe.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setErrorMsg("The selected file could not be decoded as a valid image.");
    };
    probe.src = objectUrl;
  };

  const handleCancelPreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPendingFile(null);
    setPreviewUrl(null);
    setErrorMsg(null);
    setPosX(user?.home_wallpaper_pos_x ?? 50);
    setPosY(user?.home_wallpaper_pos_y ?? 50);
    setZoom(user?.home_wallpaper_zoom ?? 1.0);
  };

  const handleConfirmUpload = async () => {
    if (!pendingFile) return;
    setIsUploading(true);
    setErrorMsg(null);
    try {
      await uploadHomeWallpaper(pendingFile, { pos_x: posX, pos_y: posY, zoom });
      await refreshUser();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPendingFile(null);
      setPreviewUrl(null);
      showToast("Home wallpaper updated.");
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to upload wallpaper.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleSaveTransform = async () => {
    setIsSavingTransform(true);
    setErrorMsg(null);
    try {
      await updateHomeWallpaperTransform({
        pos_x: Math.round(posX),
        pos_y: Math.round(posY),
        zoom: Number(zoom.toFixed(2)),
      });
      await refreshUser();
      showToast("Wallpaper adjustment saved.");
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save wallpaper adjustment.");
    } finally {
      setIsSavingTransform(false);
    }
  };

  const handleConfirmRemove = async () => {
    setIsRemoving(true);
    setErrorMsg(null);
    try {
      await removeHomeWallpaper();
      await refreshUser();
      setConfirmRemove(false);
      setPosX(50);
      setPosY(50);
      setZoom(1.0);
      showToast("Restored default StudyPilot theme.");
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to remove wallpaper.");
    } finally {
      setIsRemoving(false);
    }
  };

  const handleResetTransform = () => {
    setPosX(50);
    setPosY(50);
    setZoom(1.0);
  };

  // Drag-to-pan handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Ignore clicks on buttons inside the overlay
    if ((e.target as HTMLElement).closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStateRef.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      origPosX: posX,
      origPosY: posY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.dragging) return;
    const rect = dragContainerRef.current?.getBoundingClientRect();
    const width = rect?.width || 400;
    const height = rect?.height || 180;
    const dx = e.clientX - dragStateRef.current.startX;
    const dy = e.clientY - dragStateRef.current.startY;
    // Moving mouse right shifts focal point left (natural image drag)
    const nextX = Math.max(0, Math.min(100, Math.round(dragStateRef.current.origPosX - (dx / width) * 100)));
    const nextY = Math.max(0, Math.min(100, Math.round(dragStateRef.current.origPosY - (dy / height) * 100)));
    setPosX(nextX);
    setPosY(nextY);
  };

  const handlePointerUp = () => {
    dragStateRef.current.dragging = false;
    setIsDragging(false);
  };

  const activeWallpaperUrl = user?.home_wallpaper_url || null;
  const hasCustomWallpaper = Boolean(activeWallpaperUrl && !imageLoadFailed);
  const displayUrl = previewUrl || (hasCustomWallpaper ? activeWallpaperUrl : null);

  const transformChanged =
    !previewUrl &&
    hasCustomWallpaper &&
    (Math.round(posX) !== (user?.home_wallpaper_pos_x ?? 50) ||
      Math.round(posY) !== (user?.home_wallpaper_pos_y ?? 50) ||
      Number(zoom.toFixed(2)) !== Number((user?.home_wallpaper_zoom ?? 1.0).toFixed(2)));

  return (
    <div className="pt-5 border-t border-outline-variant/15 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-primary" />
            <span className="text-sm font-semibold text-on-surface">Home Wallpaper</span>
          </div>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Personalize your StudyPilot Home hero area. Shown on the Home dashboard only.
          </p>
        </div>

        {/* Mode indicator pills */}
        <div className="inline-flex items-center p-1 rounded-xl bg-surface-container-high border border-outline-variant/20 self-start sm:self-auto">
          <span
            className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
              !hasCustomWallpaper && !previewUrl
                ? "bg-primary text-on-primary shadow-xs"
                : "text-on-surface-variant"
            }`}
          >
            Default
          </span>
          <span
            className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
              hasCustomWallpaper || previewUrl
                ? "bg-primary text-on-primary shadow-xs"
                : "text-on-surface-variant"
            }`}
          >
            Custom
          </span>
        </div>
      </div>

      {/* Feedback messages */}
      {toastMsg && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <Check className="w-4 h-4 flex-shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Preview Box (matches Home Hero aspect ratio & supports drag-to-pan) */}
      <div className="rounded-2xl border border-outline-variant/20 bg-surface-container-low overflow-hidden">
        {displayUrl ? (
          <div
            ref={dragContainerRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className={`relative h-48 sm:h-52 w-full overflow-hidden select-none touch-none ${
              isDragging ? "cursor-grabbing" : "cursor-grab"
            }`}
          >
            <div
              className="absolute inset-0 bg-cover transition-[background-position] duration-75"
              style={{
                backgroundImage: `url("${displayUrl}")`,
                backgroundPosition: `${posX}% ${posY}%`,
                transform: `scale(${zoom})`,
                transformOrigin: `${posX}% ${posY}%`,
              }}
            />
            {!previewUrl && (
              <img
                src={displayUrl}
                alt=""
                onError={() => setImageLoadFailed(true)}
                className="hidden"
              />
            )}

            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent flex items-end justify-between p-4 pointer-events-none">
              <div className="text-white">
                <div className="flex items-center gap-2">
                  <span
                    className={`text-[10px] uppercase tracking-wider font-mono px-2 py-0.5 rounded-full ${
                      previewUrl ? "bg-violet-600/85" : "bg-emerald-500/85"
                    }`}
                  >
                    {previewUrl ? "Preview (Not Saved)" : "Active Wallpaper"}
                  </span>
                  <span className="text-[10px] text-slate-200/90 hidden sm:inline-flex items-center gap-1">
                    <Move className="w-3 h-3" /> Drag image or use sliders below
                  </span>
                </div>
                <p className="text-xs font-medium mt-1 truncate max-w-xs">
                  {pendingFile?.name || user?.home_wallpaper_filename}
                </p>
              </div>

              {previewUrl && (
                <div className="flex items-center gap-2 pointer-events-auto">
                  <button
                    type="button"
                    onClick={handleCancelPreview}
                    disabled={isUploading}
                    className="h-8 px-3 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold backdrop-blur-md flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmUpload}
                    disabled={isUploading}
                    className="h-8 px-3.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60"
                  >
                    {isUploading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Check className="w-3.5 h-3.5" />
                    )}
                    <span>{isUploading ? "Uploading..." : "Use Wallpaper"}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="h-32 px-4 flex flex-col items-center justify-center text-center gap-1.5">
            <Sparkles className="w-5 h-5 text-primary/80" />
            <p className="text-xs font-medium text-on-surface">
              Using the default StudyPilot theme.
            </p>
            <p className="text-[11px] text-on-surface-variant">
              Upload a JPG, PNG, or WEBP image (max 8 MB) to customize your Home hero.
            </p>
          </div>
        )}

        {/* Adjust & Zoom Controls Bar */}
        {displayUrl && (
          <div className="p-3.5 sm:px-4 border-t border-outline-variant/15 bg-surface-container flex flex-col gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {/* Zoom Slider */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-on-surface flex items-center gap-1">
                    <ZoomIn className="w-3.5 h-3.5 text-primary" />
                    Zoom
                  </span>
                  <span className="font-mono text-on-surface-variant">
                    {Math.round(zoom * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={2}
                  step={0.05}
                  value={zoom}
                  onChange={(e) => setZoom(parseFloat(e.target.value))}
                  className="w-full accent-violet-600 cursor-pointer h-1.5"
                />
              </div>

              {/* Horizontal Focus (X) */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-on-surface">Horizontal Position</span>
                  <span className="font-mono text-on-surface-variant">{posX}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={posX}
                  onChange={(e) => setPosX(Number(e.target.value))}
                  className="w-full accent-violet-600 cursor-pointer h-1.5"
                />
              </div>

              {/* Vertical Focus (Y) */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-on-surface">Vertical Position</span>
                  <span className="font-mono text-on-surface-variant">{posY}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={posY}
                  onChange={(e) => setPosY(Number(e.target.value))}
                  className="w-full accent-violet-600 cursor-pointer h-1.5"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleResetTransform}
                className="h-7 px-2.5 rounded-lg bg-surface-container-high hover:bg-surface-bright text-on-surface-variant hover:text-on-surface text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Position &amp; Zoom</span>
              </button>

              {transformChanged && (
                <button
                  type="button"
                  onClick={handleSaveTransform}
                  disabled={isSavingTransform}
                  className="h-7 px-3 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 shadow-xs transition-all cursor-pointer disabled:opacity-60"
                >
                  {isSavingTransform ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Check className="w-3 h-3" />
                  )}
                  <span>{isSavingTransform ? "Saving..." : "Save Adjustment"}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Action Buttons */}
      {isAuthenticated ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileSelect}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading || isRemoving}
              className="h-9 px-3.5 rounded-xl bg-primary text-on-primary text-xs font-semibold flex items-center gap-1.5 hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{hasCustomWallpaper ? "Upload New" : "Upload Wallpaper"}</span>
            </button>

            {hasCustomWallpaper && !confirmRemove && (
              <button
                type="button"
                onClick={() => setConfirmRemove(true)}
                disabled={isUploading || isRemoving}
                className="h-9 px-3.5 rounded-xl bg-surface-container-high border border-outline-variant/20 hover:border-rose-500/40 hover:text-rose-500 text-on-surface text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove Wallpaper</span>
              </button>
            )}
          </div>

          {confirmRemove && (
            <div className="flex items-center gap-2 p-2 rounded-xl bg-rose-500/10 border border-rose-500/25">
              <span className="text-xs text-rose-700 dark:text-rose-300 font-medium px-1">
                Restore default hero?
              </span>
              <button
                type="button"
                onClick={() => setConfirmRemove(false)}
                disabled={isRemoving}
                className="h-7 px-2.5 rounded-lg bg-surface-container text-on-surface text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRemove}
                disabled={isRemoving}
                className="h-7 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-60"
              >
                {isRemoving && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>Confirm</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <p className="text-xs text-on-surface-variant">
          Sign in to upload and save a personal Home wallpaper.
        </p>
      )}
    </div>
  );
}
