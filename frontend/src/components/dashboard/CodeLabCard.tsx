"use client";

import React from "react";
import Link from "next/link";
import { Terminal, ArrowRight, Code2 } from "lucide-react";

interface CodeLabCardProps {
  totalSolved: number;
  attemptedCount: number;
  streakDays: number;
}

export function CodeLabCard({
  totalSolved,
  attemptedCount,
  streakDays,
}: CodeLabCardProps) {
  return (
    <div className="sp-glass-card sp-glass-card-hover rounded-2xl p-5 flex flex-col justify-between gap-4 lg:h-[144px]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-sky-500 dark:text-sky-400 flex-shrink-0" />
            <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
              CodeLab · Practice &amp; Solve
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Solve DSA, run code, and track progress
          </p>
        </div>

        <div className="hidden sm:flex w-12 h-10 rounded-xl bg-gradient-to-br from-violet-500/15 to-sky-500/15 border border-violet-500/20 items-center justify-center flex-shrink-0">
          <Code2 className="w-5 h-5 text-violet-600 dark:text-violet-300" />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 font-mono">
            Solved <strong className="font-bold">{totalSolved}</strong>
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-sky-500/10 border border-sky-500/20 text-[11px] font-medium text-sky-700 dark:text-sky-300 font-mono">
            Attempted <strong className="font-bold">{attemptedCount}</strong>
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[11px] font-medium text-amber-700 dark:text-amber-300 font-mono">
            Streak <strong className="font-bold">{streakDays}d</strong>
          </span>
        </div>

        <Link
          href="/codelab"
          className="text-xs font-semibold text-violet-600 dark:text-violet-300 hover:text-violet-500 inline-flex items-center gap-1 transition-colors flex-shrink-0"
        >
          <span>Open CodeLab</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  );
}
