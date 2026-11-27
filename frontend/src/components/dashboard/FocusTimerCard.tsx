"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useFocusTimer } from "@/context/FocusTimerContext";
import {
  Play,
  Pause,
  RotateCcw,
  Settings,
  Maximize2,
  Timer,
} from "lucide-react";

type FocusMode = "pomodoro" | "custom" | "deep_work";

export function FocusTimerCard() {
  const {
    sessionType,
    isRunning,
    isPaused,
    remainingSeconds,
    totalSeconds,
    cycleCount,
    linkedTask,
    settings,
    startTimer,
    pauseTimer,
    resumeTimer,
    resetTimer,
    updateSettings,
    formatTime,
  } = useFocusTimer();

  const [mode, setMode] = useState<FocusMode>(
    settings.focusDuration >= 45 ? "deep_work" : settings.focusDuration === 25 ? "pomodoro" : "custom"
  );
  const [customMinutes, setCustomMinutes] = useState<number>(settings.focusDuration || 25);
  const [showCustomInput, setShowCustomInput] = useState(false);

  const handleSelectMode = (nextMode: FocusMode) => {
    setMode(nextMode);
    if (nextMode === "pomodoro") {
      setShowCustomInput(false);
      updateSettings({ focusDuration: 25, shortBreakDuration: 5 });
    } else if (nextMode === "deep_work") {
      setShowCustomInput(false);
      updateSettings({ focusDuration: 50, shortBreakDuration: 10 });
    } else {
      setShowCustomInput(true);
    }
  };

  const applyCustomMinutes = (mins: number) => {
    const clamped = Math.max(5, Math.min(180, mins || 25));
    setCustomMinutes(clamped);
    updateSettings({ focusDuration: clamped });
  };

  const progressPct =
    totalSeconds > 0
      ? Math.max(0, Math.min(100, ((totalSeconds - remainingSeconds) / totalSeconds) * 100))
      : 0;
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (progressPct / 100) * circumference;

  const sessionLabel =
    sessionType === "focus"
      ? "Focus Session"
      : sessionType === "short_break"
      ? "Short Break"
      : "Long Break";

  const nextLabel =
    sessionType === "focus"
      ? cycleCount >= settings.longBreakInterval
        ? `Long Break (${settings.longBreakDuration} min)`
        : `Short Break (${settings.shortBreakDuration} min)`
      : `Focus (${settings.focusDuration} min)`;

  return (
    <div className="sp-glass-card rounded-2xl p-5 sm:p-6 flex flex-col justify-between lg:h-[360px]">
      {/* Top Header */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-300 flex items-center justify-center">
            <Timer className="w-4 h-4" />
          </div>
          <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
            Focus Timer
          </h2>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowCustomInput((v) => !v)}
            title="Adjust duration"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
          <Link
            href="/focus"
            title="Open Focus Sessions"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100/90 dark:bg-white/[0.05] border border-slate-200/60 dark:border-white/[0.06] mb-4">
        {[
          { key: "pomodoro" as const, label: "Pomodoro" },
          { key: "custom" as const, label: "Custom" },
          { key: "deep_work" as const, label: "Deep Work" },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => handleSelectMode(tab.key)}
            className={`py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
              mode === tab.key
                ? "bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-xs"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {showCustomInput && (
        <div className="mb-3 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/[0.08]">
          <span className="text-[11px] text-slate-500 dark:text-slate-300 font-medium">
            Minutes
          </span>
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={5}
              max={180}
              value={customMinutes}
              onChange={(e) => setCustomMinutes(Number(e.target.value))}
              className="w-16 h-7 px-2 rounded-lg bg-white dark:bg-[#0b0f1d] border border-slate-200 dark:border-white/10 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
            />
            <button
              type="button"
              onClick={() => applyCustomMinutes(customMinutes)}
              className="h-7 px-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-semibold cursor-pointer"
            >
              Set
            </button>
          </div>
        </div>
      )}

      {/* Main Circular Ring + Cycle Info */}
      <div className="flex items-center justify-between gap-4 my-1">
        <div className="relative w-32 h-32 flex-shrink-0 flex items-center justify-center">
          <svg className="w-32 h-32 -rotate-90" viewBox="0 0 120 120">
            <defs>
              <linearGradient id="sp-timer-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#a855f7" />
                <stop offset="100%" stopColor="#6366f1" />
              </linearGradient>
            </defs>
            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth="7"
              className="text-slate-200 dark:text-white/[0.08]"
            />
            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke="url(#sp-timer-grad)"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              className="transition-all duration-500"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-2xl font-bold font-mono tracking-tight text-slate-900 dark:text-white">
              {formatTime(remainingSeconds)}
            </span>
            <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
              {sessionLabel}
            </span>
          </div>
        </div>

        {/* Cycle & Controls */}
        <div className="flex-1 min-w-0 space-y-3">
          <div>
            <div className="text-[11px] text-slate-400 dark:text-slate-400">Cycle</div>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-sm font-bold font-mono text-slate-900 dark:text-white">
                {cycleCount} / {settings.longBreakInterval}
              </span>
              <div className="flex items-center gap-1">
                {Array.from({ length: settings.longBreakInterval }).map((_, idx) => (
                  <span
                    key={idx}
                    className={`w-1.5 h-1.5 rounded-full ${
                      idx < cycleCount
                        ? "bg-violet-500"
                        : "bg-slate-200 dark:bg-white/15"
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>

          <div>
            <div className="text-[11px] text-slate-400 dark:text-slate-400">Next</div>
            <div className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
              {nextLabel}
            </div>
          </div>

          {linkedTask && (
            <div className="text-[11px] text-violet-600 dark:text-violet-300 truncate font-medium">
              Task: {linkedTask.title}
            </div>
          )}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="mt-4 flex items-center gap-2">
        {!isRunning ? (
          <button
            type="button"
            onClick={() => startTimer()}
            className="flex-1 h-9 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm shadow-violet-600/25 transition-all cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Start</span>
          </button>
        ) : isPaused ? (
          <button
            type="button"
            onClick={resumeTimer}
            className="flex-1 h-9 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Resume</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={pauseTimer}
            className="flex-1 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
          >
            <Pause className="w-3.5 h-3.5 fill-current" />
            <span>Pause</span>
          </button>
        )}

        <button
          type="button"
          onClick={resetTimer}
          title="Reset Timer"
          className="h-9 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.06] border border-slate-200/80 dark:border-white/10 hover:border-violet-500/40 text-slate-600 dark:text-slate-300 text-xs font-medium flex items-center gap-1 transition-all cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset</span>
        </button>
      </div>
    </div>
  );
}
