"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { Task } from "@/lib/api";
import {
  CalendarCheck,
  Plus,
  CheckCircle2,
  Circle,
  Play,
} from "lucide-react";

interface FocusPlanCardProps {
  tasks: Task[];
  completedCount: number;
  nextTaskId?: number | null;
  onToggleTask: (task: Task) => void;
  onStartFocus: (task: Task) => void;
  onAddTask: () => void;
}

export function FocusPlanCard({
  tasks,
  completedCount,
  nextTaskId,
  onToggleTask,
  onStartFocus,
  onAddTask,
}: FocusPlanCardProps) {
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
      <div className="flex items-center justify-between gap-3 mb-4 flex-shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-300 flex items-center justify-center flex-shrink-0">
            <CalendarCheck className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
              Today&apos;s Focus Plan
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {tasks.length} {tasks.length === 1 ? "task" : "tasks"} · {totalHoursLabel} · {completedCount} completed
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onAddTask}
          className="h-8 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.06] border border-slate-200/80 dark:border-white/10 hover:border-violet-500/40 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 transition-all cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
          <span>Add Task</span>
        </button>
      </div>

      {orderedTasks.length > 0 ? (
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
