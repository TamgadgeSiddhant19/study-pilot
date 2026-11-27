"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Code2,
  CalendarDays,
  BarChart3,
  Sparkles,
  ChevronDown,
} from "lucide-react";

interface HeroBannerProps {
  todayFormatted: string;
  accountType?: "student" | "professional";
  greeting: string;
  displayName: string;
  targetRole: string;
  wallpaperUrl?: string | null;
  wallpaperPosX?: number;
  wallpaperPosY?: number;
  wallpaperZoom?: number;
  onStartStudy: () => void;
}

export function HeroBanner({
  todayFormatted,
  accountType,
  greeting,
  displayName,
  targetRole,
  wallpaperUrl,
  wallpaperPosX = 50,
  wallpaperPosY = 50,
  wallpaperZoom = 1,
  onStartStudy,
}: HeroBannerProps) {
  const roleLabel = accountType === "student" ? "Student" : "Working Professional";
  const [wallpaperReady, setWallpaperReady] = useState(false);
  const [wallpaperError, setWallpaperError] = useState(false);

  useEffect(() => {
    setWallpaperReady(false);
    setWallpaperError(false);
    if (!wallpaperUrl) return;

    let cancelled = false;
    const img = new window.Image();
    img.onload = () => {
      if (!cancelled) setWallpaperReady(true);
    };
    img.onerror = () => {
      if (!cancelled) setWallpaperError(true);
    };
    img.src = wallpaperUrl;

    return () => {
      cancelled = true;
    };
  }, [wallpaperUrl]);

  const showCustomWallpaper = Boolean(wallpaperUrl && wallpaperReady && !wallpaperError);

  return (
    <section
      className={`relative overflow-hidden rounded-3xl sp-glass-card p-6 sm:p-7 flex flex-col justify-center ${
        showCustomWallpaper ? "min-h-[240px] sm:min-h-[270px] lg:min-h-[290px]" : ""
      }`}
    >
      {/* Custom User Wallpaper (Home Hero Only) with Adaptive Theme Overlay */}
      {showCustomWallpaper && wallpaperUrl ? (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div
            className="absolute inset-0 bg-cover transition-opacity duration-300"
            style={{
              backgroundImage: `url("${wallpaperUrl}")`,
              backgroundPosition: `${wallpaperPosX}% ${wallpaperPosY}%`,
              transform: `scale(${wallpaperZoom})`,
              transformOrigin: `${wallpaperPosX}% ${wallpaperPosY}%`,
            }}
          />
          {/* Light mode neutral frosted overlay for readability */}
          <div
            className="absolute inset-0 dark:hidden"
            style={{
              background:
                "linear-gradient(105deg, rgba(255,255,255,0.90) 0%, rgba(248,250,252,0.74) 55%, rgba(241,245,249,0.42) 100%)",
            }}
          />
          {/* Dark mode subtle navy/black gradient overlay (35-60% opacity over image) */}
          <div
            className="hidden dark:block absolute inset-0"
            style={{
              background:
                "linear-gradient(105deg, rgba(8,11,22,0.82) 0%, rgba(13,16,32,0.56) 55%, rgba(17,21,37,0.36) 100%)",
            }}
          />
        </div>
      ) : (
        /* Default StudyPilot Hero Visual */
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div className="absolute -top-24 right-10 w-80 h-80 rounded-full bg-violet-600/15 dark:bg-violet-600/20 blur-3xl" />
          <div className="absolute -bottom-24 right-48 w-64 h-64 rounded-full bg-sky-500/10 dark:bg-indigo-500/15 blur-3xl" />

          <svg
            viewBox="0 0 420 220"
            className="hidden md:block absolute right-0 bottom-0 h-full w-[380px] lg:w-[440px] opacity-35 dark:opacity-55 select-none"
            preserveAspectRatio="xMaxYMid slice"
          >
            <defs>
              <linearGradient id="sp-sky" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#6366f1" stopOpacity="0.18" />
                <stop offset="55%" stopColor="#8b5cf6" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#0f172a" stopOpacity="0.05" />
              </linearGradient>
              <linearGradient id="sp-mtn1" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#1e1b4b" stopOpacity="0.15" />
              </linearGradient>
              <linearGradient id="sp-mtn2" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#6366f1" stopOpacity="0.55" />
                <stop offset="100%" stopColor="#0f172a" stopOpacity="0.2" />
              </linearGradient>
            </defs>
            <rect width="420" height="220" fill="url(#sp-sky)" />
            <circle cx="155" cy="48" r="14" fill="#e9d5ff" fillOpacity="0.65" />
            <circle cx="161" cy="44" r="12" fill="#14192b" fillOpacity="0.85" />
            <circle cx="95" cy="34" r="1.4" fill="#e2e8f0" fillOpacity="0.7" />
            <circle cx="215" cy="28" r="1.2" fill="#c4b5fd" fillOpacity="0.8" />
            <circle cx="290" cy="42" r="1.6" fill="#e2e8f0" fillOpacity="0.6" />
            <circle cx="345" cy="26" r="1.2" fill="#a78bfa" fillOpacity="0.7" />
            <path d="M40 220 L150 92 L245 220 Z" fill="url(#sp-mtn1)" />
            <path d="M145 220 L255 68 L375 220 Z" fill="url(#sp-mtn2)" />
            <path d="M255 68 L285 110 L262 104 L248 118 L232 102 Z" fill="#ddd6fe" fillOpacity="0.35" />
            <rect x="240" y="184" width="160" height="36" rx="4" fill="#0f172a" fillOpacity="0.45" />
            <path d="M275 184 L290 156 L338 156 L328 184 Z" fill="#a78bfa" fillOpacity="0.35" />
            <rect x="272" y="182" width="60" height="4" rx="2" fill="#c4b5fd" fillOpacity="0.55" />
          </svg>
        </div>
      )}

      {/* Foreground Content */}
      <div className="relative z-10 max-w-2xl">
        {/* Date & Account Type Pill */}
        <div className="flex flex-wrap items-center gap-2.5 text-xs mb-2.5">
          <span className="font-medium text-slate-600 dark:text-slate-300">
            {todayFormatted}
          </span>
          <Link
            href="/onboarding"
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-white/80 dark:bg-white/[0.1] border border-slate-200/80 dark:border-white/15 text-slate-700 dark:text-slate-100 hover:border-violet-500/40 backdrop-blur-xs transition-colors"
          >
            <span>{roleLabel}</span>
            <ChevronDown className="w-3 h-3 opacity-70" />
          </Link>
        </div>

        {/* Main Greeting */}
        <h1 className="text-2xl sm:text-3xl lg:text-[32px] font-bold tracking-tight text-slate-900 dark:text-white leading-tight drop-shadow-2xs">
          {greeting}, {displayName}{" "}
          <span aria-hidden="true" className="inline-block">
            👋
          </span>
        </h1>

        {/* Goal Line */}
        <p className="mt-1.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
          Keep the momentum! You&apos;re building towards{" "}
          <Link
            href="/onboarding"
            className="font-semibold text-violet-700 dark:text-violet-300 hover:underline"
          >
            {targetRole}
          </Link>
        </p>

        {/* Compact Action Chips */}
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onStartStudy}
            className="h-8 px-3.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm shadow-violet-600/25 transition-all cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Study</span>
          </button>

          <Link
            href="/codelab"
            className="h-8 px-3.5 rounded-xl bg-white/85 dark:bg-white/[0.08] border border-slate-200/80 dark:border-white/15 hover:border-violet-500/40 dark:hover:bg-white/[0.14] text-slate-800 dark:text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 backdrop-blur-xs transition-all"
          >
            <Code2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            <span>Code</span>
          </Link>

          <Link
            href="/plan"
            className="h-8 px-3.5 rounded-xl bg-white/85 dark:bg-white/[0.08] border border-slate-200/80 dark:border-white/15 hover:border-violet-500/40 dark:hover:bg-white/[0.14] text-slate-800 dark:text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 backdrop-blur-xs transition-all"
          >
            <CalendarDays className="w-3.5 h-3.5 text-violet-600 dark:text-violet-300" />
            <span>Plan</span>
          </Link>

          <Link
            href="/analytics"
            className="h-8 px-3.5 rounded-xl bg-white/85 dark:bg-white/[0.08] border border-slate-200/80 dark:border-white/15 hover:border-violet-500/40 dark:hover:bg-white/[0.14] text-slate-800 dark:text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 backdrop-blur-xs transition-all"
          >
            <BarChart3 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Track</span>
          </Link>

          <Link
            href="/coach"
            className="h-8 px-3.5 rounded-xl bg-white/85 dark:bg-white/[0.08] border border-slate-200/80 dark:border-white/15 hover:border-violet-500/40 dark:hover:bg-white/[0.14] text-slate-800 dark:text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 backdrop-blur-xs transition-all"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500 dark:text-violet-300" />
            <span>Get Help</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
