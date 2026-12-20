"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Task } from "@/lib/api";
import {
  CalendarCheck,
  Plus,
  CheckCircle2,
  Circle,
  Play,
  LayoutGrid,
  List,
} from "lucide-react";

interface FocusPlanCardProps {
  tasks: Task[];
  completedCount: number;
  nextTaskId?: number | null;
  onToggleTask: (task: Task) => void;
  onStartFocus: (task: Task) => void;
  onAddTask: () => void;
}

const STICKY_THEMES = [
  {
    card: "bg-gradient-to-br from-amber-100 via-amber-50 to-yellow-100 dark:from-amber-400/20 dark:via-amber-500/15 dark:to-yellow-500/10 border-amber-300/80 dark:border-amber-400/35",
    topStrip: "bg-amber-300/45 dark:bg-amber-300/15",
    fold: "border-t-amber-300/90 dark:border-t-amber-400/40",
    pinHead: "from-rose-400 to-rose-600 shadow-rose-900/40",
    accent: "text-amber-800 dark:text-amber-300",
    tilt: "-rotate-[1.8deg]",
  },
  {
    card: "bg-gradient-to-br from-sky-100 via-sky-50 to-cyan-100 dark:from-sky-400/20 dark:via-sky-500/15 dark:to-cyan-500/10 border-sky-300/80 dark:border-sky-400/35",
    topStrip: "bg-sky-300/45 dark:bg-sky-300/15",
    fold: "border-t-sky-300/90 dark:border-t-sky-400/40",
    pinHead: "from-indigo-400 to-indigo-600 shadow-indigo-900/40",
    accent: "text-sky-800 dark:text-sky-300",
    tilt: "rotate-[1.6deg]",
  },
  {
    card: "bg-gradient-to-br from-emerald-100 via-emerald-50 to-teal-100 dark:from-emerald-400/20 dark:via-emerald-500/15 dark:to-teal-500/10 border-emerald-300/80 dark:border-emerald-400/35",
    topStrip: "bg-emerald-300/45 dark:bg-emerald-300/15",
    fold: "border-t-emerald-300/90 dark:border-t-emerald-400/40",
    pinHead: "from-amber-300 to-amber-500 shadow-amber-900/40",
    accent: "text-emerald-800 dark:text-emerald-300",
    tilt: "-rotate-[1.2deg]",
  },
  {
    card: "bg-gradient-to-br from-violet-100 via-purple-50 to-fuchsia-100 dark:from-violet-400/22 dark:via-purple-500/15 dark:to-fuchsia-500/10 border-violet-300/80 dark:border-violet-400/35",
    topStrip: "bg-violet-300/45 dark:bg-violet-300/15",
    fold: "border-t-violet-300/90 dark:border-t-violet-400/40",
    pinHead: "from-emerald-400 to-emerald-600 shadow-emerald-900/40",
    accent: "text-violet-800 dark:text-violet-300",
    tilt: "rotate-[1.8deg]",
  },
  {
    card: "bg-gradient-to-br from-rose-100 via-pink-50 to-orange-50 dark:from-rose-400/20 dark:via-pink-500/15 dark:to-orange-500/10 border-rose-300/80 dark:border-rose-400/35",
    topStrip: "bg-rose-300/45 dark:bg-rose-300/15",
    fold: "border-t-rose-300/90 dark:border-t-rose-400/40",
    pinHead: "from-sky-400 to-sky-600 shadow-sky-900/40",
    accent: "text-rose-800 dark:text-rose-300",
    tilt: "-rotate-[1.5deg]",
  },
];

export function FocusPlanCard({
  tasks,
  completedCount,
  nextTaskId,
  onToggleTask,
  onStartFocus,
  onAddTask,
}: FocusPlanCardProps) {
  const [viewMode, setViewMode] = useState<"pins" | "list">("pins");

  const orderedTasks = useMemo(() => {
    return [...tasks].sort((a, b) => {
      if (a.created_at && b.created_at) {
        const diff = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        if (diff !== 0) return diff;
      }
      return a.id - b.id;
    });
  }, [tasks]);

  const totalMinutes = orderedTasks.reduce((sum, t) => sum + (t.estimated_minutes || 30), 0);
  const totalHoursLabel =
    totalMinutes >= 60
      ? `~${(totalMinutes / 60).toFixed(1)} hours`
      : `${totalMinutes}m`;

  return (
    <div className="sp-glass-card rounded-2xl p-5 sm:p-6 h-[360px] flex flex-col">
      <div className="flex items-center justify-between gap-2 mb-3 flex-shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-300 flex items-center justify-center flex-shrink-0">
            <CalendarCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
              Today&apos;s Focus Plan
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {tasks.length} {tasks.length === 1 ? "task" : "tasks"} · {totalHoursLabel} · {completedCount} completed
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-white/[0.05] border border-slate-200/80 dark:border-white/10">
            <button
              type="button"
              onClick={() => setViewMode("pins")}
              title="Pinboard Sticky Notes"
              className={`p-1 rounded-md transition-colors cursor-pointer ${
                viewMode === "pins"
                  ? "bg-violet-600 text-white"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              title="List View"
              className={`p-1 rounded-md transition-colors cursor-pointer ${
                viewMode === "list"
                  ? "bg-violet-600 text-white"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onAddTask}
            className="h-8 px-2.5 sm:px-3 rounded-xl bg-slate-100 dark:bg-white/[0.06] border border-slate-200/80 dark:border-white/10 hover:border-violet-500/40 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
            <span className="hidden sm:inline">Add Task</span>
          </button>
        </div>
      </div>

      {orderedTasks.length > 0 ? (
        viewMode === "pins" ? (
          <div
            className="flex-1 min-h-0 overflow-y-auto rounded-xl p-3 pt-4 border border-amber-900/10 dark:border-white/[0.07] bg-amber-50/40 dark:bg-[#0b0f1d]/80 shadow-inner"
            style={{
              backgroundImage:
                "radial-gradient(rgba(148, 163, 184, 0.16) 1px, transparent 1px)",
              backgroundSize: "14px 14px",
            }}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pb-1">
              {orderedTasks.map((task, idx) => {
                const isNext = !task.completed && task.id === nextTaskId;
                const theme = STICKY_THEMES[idx % STICKY_THEMES.length];

                return (
                  <div
                    key={task.id}
                    style={{ animationDelay: `${Math.min(idx * 50, 300)}ms` }}
                    className={`group relative rounded-md rounded-br-none border px-3 pt-4 pb-3 transition-all duration-300 ease-out origin-top flex flex-col justify-between min-h-[112px] animate-in fade-in zoom-in-95 ${
                      task.completed
                        ? "bg-slate-100/80 dark:bg-white/[0.04] border-slate-300/60 dark:border-white/10 opacity-60 scale-[0.98]"
                        : `${theme.card} ${theme.tilt} shadow-[0_6px_14px_-4px_rgba(0,0,0,0.28)] hover:rotate-0 hover:-translate-y-1.5 hover:scale-[1.03] hover:z-20 hover:shadow-[0_14px_24px_-6px_rgba(0,0,0,0.42)] active:scale-[0.99]`
                    }`}
                  >
                    {/* Adhesive Top Strip */}
                    {!task.completed && (
                      <div
                        className={`absolute inset-x-0 top-0 h-2 rounded-t-[5px] ${theme.topStrip} pointer-events-none`}
                      />
                    )}

                    {/* 3D Glossy Pushpin + Needle Shadow */}
                    <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 flex flex-col items-center pointer-events-none z-10 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:scale-110">
                      <span
                        className={`relative w-4 h-4 rounded-full bg-gradient-to-br shadow-md ring-2 ring-white/50 dark:ring-white/20 ${
                          task.completed
                            ? "from-slate-400 to-slate-500"
                            : theme.pinHead
                        }`}
                      >
                        <span className="absolute top-0.5 left-1 w-1.5 h-1 rounded-full bg-white/75" />
                      </span>
                      <span className="w-2.5 h-1 rounded-full bg-black/25 dark:bg-black/50 blur-[1px] -mt-0.5" />
                    </div>

                    {/* Folded Paper Corner (bottom-right) */}
                    {!task.completed && (
                      <span
                        className={`pointer-events-none absolute bottom-0 right-0 w-0 h-0 border-t-[10px] border-r-[10px] border-r-transparent ${theme.fold} drop-shadow-xs`}
                      />
                    )}

                    {/* Sticky Note Content */}
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => onToggleTask(task)}
                        className="flex-shrink-0 mt-0.5 cursor-pointer text-slate-500 dark:text-slate-300 hover:text-violet-600 transition-transform active:scale-90"
                        aria-label={task.completed ? "Mark incomplete" : "Mark complete"}
                      >
                        {task.completed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 fill-emerald-500/15" />
                        ) : (
                          <Circle className="w-4 h-4 text-slate-500/70 dark:text-slate-200/70 hover:text-violet-500" />
                        )}
                      </button>

                      <p
                        className={`text-xs font-semibold leading-snug line-clamp-2 flex-1 ${
                          task.completed
                            ? "text-slate-400 dark:text-slate-500 line-through"
                            : "text-slate-900 dark:text-white"
                        }`}
                      >
                        {task.title}
                      </p>
                    </div>

                    {/* Bottom Meta & Focus Action */}
                    <div className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-black/10 dark:border-white/10 pr-2">
                      <div className="flex items-center gap-1.5 min-w-0 text-[10px]">
                        <span
                          className={`font-semibold truncate ${
                            task.completed ? "text-slate-400" : theme.accent
                          }`}
                        >
                          {task.subject}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono text-slate-600 dark:text-slate-300">
                          {task.estimated_minutes || 30}m
                        </span>
                      </div>

                      <div className="flex items-center gap-1 flex-shrink-0">
                        {isNext && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 font-semibold leading-none">
                            Next
                          </span>
                        )}
                        {task.priority === "P0" && !task.completed && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded-md bg-rose-500/20 text-rose-700 dark:text-rose-300 font-semibold leading-none">
                            P0
                          </span>
                        )}
                        {!task.completed && (
                          <button
                            type="button"
                            onClick={() => onStartFocus(task)}
                            title="Start Focus Session"
                            className="h-6 px-2 rounded-md bg-black/10 hover:bg-violet-600 hover:text-white dark:bg-white/15 dark:hover:bg-violet-600 text-slate-800 dark:text-white text-[10px] font-semibold flex items-center gap-1 transition-all cursor-pointer"
                          >
                            <Play className="w-2.5 h-2.5 fill-current" />
                            <span>Focus</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-1">
            {orderedTasks.map((task) => {
              const isNext = !task.completed && task.id === nextTaskId;
              return (
                <div
                  key={task.id}
                  className={`group flex items-center justify-between gap-3 p-3 rounded-xl border transition-all ${
                    task.completed
                      ? "bg-slate-50/70 dark:bg-white/[0.02] border-slate-200/60 dark:border-white/[0.05] opacity-75"
                      : isNext
                      ? "bg-violet-50/40 dark:bg-violet-500/[0.07] border-violet-200/80 dark:border-violet-500/25"
                      : "bg-white/70 dark:bg-[#111525]/75 border-slate-200/80 dark:border-white/[0.07] hover:border-violet-400/40 dark:hover:border-violet-500/30"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onToggleTask(task)}
                      className="flex-shrink-0 cursor-pointer text-slate-400 hover:text-violet-500 transition-colors"
                      aria-label={task.completed ? "Mark incomplete" : "Mark complete"}
                    >
                      {task.completed ? (
                        <CheckCircle2 className="w-4.5 h-4.5 text-emerald-500 fill-emerald-500/15" />
                      ) : (
                        <Circle className="w-4.5 h-4.5 text-slate-300 dark:text-slate-500 hover:text-violet-400" />
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p
                          className={`text-xs sm:text-[13px] font-medium truncate ${
                            task.completed
                              ? "text-slate-400 dark:text-slate-500 line-through"
                              : "text-slate-900 dark:text-white"
                          }`}
                        >
                          {task.title}
                        </p>
                        {isNext && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 font-semibold leading-none">
                            Next Action
                          </span>
                        )}
                        {task.priority === "P0" && !task.completed && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-rose-500/15 text-rose-600 dark:text-rose-300 font-semibold leading-none">
                            P0
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-400 dark:text-slate-400">
                        <span className="truncate">{task.subject}</span>
                        <span>·</span>
                        <span className="font-mono">{task.estimated_minutes || 30}m</span>
                      </div>
                    </div>
                  </div>

                  {!task.completed && (
                    <button
                      type="button"
                      onClick={() => onStartFocus(task)}
                      title="Start Focus Session"
                      className="h-7 px-2.5 rounded-lg bg-slate-100 hover:bg-violet-600 hover:text-white dark:bg-white/[0.08] dark:hover:bg-violet-600 text-slate-700 dark:text-slate-200 text-[11px] font-semibold flex items-center gap-1 transition-all opacity-100 sm:opacity-0 sm:group-hover:opacity-100 flex-shrink-0 cursor-pointer"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span className="hidden sm:inline">Focus</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div className="py-8 text-center border border-dashed border-slate-200 dark:border-white/10 rounded-xl">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No study tasks scheduled for today yet.
          </p>
          <div className="mt-3 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={onAddTask}
              className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-semibold hover:opacity-95 transition-all shadow-xs cursor-pointer"
            >
              + Add a Task
            </button>
            <Link
              href="/coach?prompt=Plan%20my%20study%20day"
              className="px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-white/[0.07] text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-white/[0.12] transition-all"
            >
              Ask AI Coach
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
