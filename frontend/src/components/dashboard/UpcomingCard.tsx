"use client";

import React from "react";
import Link from "next/link";
import { Task, LeetCodeProblem } from "@/lib/api";
import { CalendarClock, Circle } from "lucide-react";

interface UpcomingCardProps {
  tasks: Task[];
  reviewProblems: LeetCodeProblem[];
}

export function UpcomingCard({ tasks, reviewProblems }: UpcomingCardProps) {
  const pendingWithDue = tasks
    .filter((t) => !t.completed && t.due_date)
    .sort((a, b) => new Date(a.due_date!).getTime() - new Date(b.due_date!).getTime());

  const fallbackPending = tasks.filter((t) => !t.completed && !t.due_date);
  const displayTasks = [...pendingWithDue, ...fallbackPending].slice(0, 2);

  const formatDueDate = (iso?: string) => {
    if (!iso) return "Scheduled";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };

  const hasItems = displayTasks.length > 0 || reviewProblems.length > 0;

  return (
    <div className="sp-glass-card rounded-2xl p-5 flex flex-col justify-between lg:h-[224px]">
      <div className="flex items-center justify-between gap-2 mb-3.5">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 flex items-center justify-center">
            <CalendarClock className="w-4 h-4" />
          </div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Upcoming &amp; Deadlines
          </h3>
        </div>
        <Link
          href="/plan"
          className="text-[11px] font-semibold text-violet-600 dark:text-violet-300 hover:underline"
        >
          View Plan
        </Link>
      </div>

      {hasItems ? (
        <div className="space-y-2.5">
          {displayTasks.map((task) => (
            <Link
              key={`task-${task.id}`}
              href="/plan"
              className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.06] hover:border-violet-500/35 transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Circle className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-800 dark:text-white truncate">
                    {task.title}
                  </div>
                  <div className="text-[11px] text-slate-400 dark:text-slate-400 truncate">
                    {formatDueDate(task.due_date)} · {task.estimated_minutes || 30}m
                  </div>
                </div>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/20 font-medium flex-shrink-0 truncate max-w-[100px]">
                {task.subject}
              </span>
            </Link>
          ))}

          {displayTasks.length < 2 &&
            reviewProblems.slice(0, 2 - displayTasks.length).map((prob) => (
              <Link
                key={`prob-${prob.id}`}
                href="/leetcode"
                className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.06] hover:border-violet-500/35 transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Circle className="w-3.5 h-3.5 text-violet-400 flex-shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-800 dark:text-white truncate">
                      #{prob.problem_number} {prob.title}
                    </div>
                    <div className="text-[11px] text-slate-400 dark:text-slate-400 truncate">
                      SRS Review Due · {prob.difficulty}
                    </div>
                  </div>
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded-md bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/20 font-medium flex-shrink-0">
                  Revision
                </span>
              </Link>
            ))}
        </div>
      ) : (
        <div className="h-24 flex flex-col items-center justify-center text-center border border-dashed border-slate-200 dark:border-white/10 rounded-xl px-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No upcoming deadlines or SRS reviews due.
          </p>
        </div>
      )}
    </div>
  );
}
