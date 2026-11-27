"use client";

import React from "react";
import Link from "next/link";
import { Zap, Plus, Upload, Sparkles, Code2 } from "lucide-react";

interface QuickActionsCardProps {
  onAddTask: () => void;
}

export function QuickActionsCard({ onAddTask }: QuickActionsCardProps) {
  return (
    <div className="sp-glass-card rounded-2xl p-5 flex flex-col justify-between lg:h-[224px]">
      <div className="flex items-center gap-2 mb-3.5">
        <div className="w-7 h-7 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-300 flex items-center justify-center">
          <Zap className="w-4 h-4" />
        </div>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          Quick Actions
        </h3>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 gap-2">
        <button
          type="button"
          onClick={onAddTask}
          className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/[0.08] hover:border-violet-500/40 dark:hover:bg-white/[0.08] flex flex-col items-center justify-center gap-1.5 text-center transition-all cursor-pointer group"
        >
          <div className="w-8 h-8 rounded-lg bg-violet-500/15 text-violet-600 dark:text-violet-300 flex items-center justify-center group-hover:scale-105 transition-transform">
            <Plus className="w-4 h-4" />
          </div>
          <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200">
            Add Task
          </span>
        </button>

        <Link
          href="/resources"
          className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/[0.08] hover:border-sky-500/40 dark:hover:bg-white/[0.08] flex flex-col items-center justify-center gap-1.5 text-center transition-all group"
        >
          <div className="w-8 h-8 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-300 flex items-center justify-center group-hover:scale-105 transition-transform">
            <Upload className="w-4 h-4" />
          </div>
          <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200">
            Upload Docs
          </span>
        </Link>

        <Link
          href="/coach"
          className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/[0.08] hover:border-fuchsia-500/40 dark:hover:bg-white/[0.08] flex flex-col items-center justify-center gap-1.5 text-center transition-all group"
        >
          <div className="w-8 h-8 rounded-lg bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-300 flex items-center justify-center group-hover:scale-105 transition-transform">
            <Sparkles className="w-4 h-4" />
          </div>
          <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200">
            AI Coach
          </span>
        </Link>

        <Link
          href="/leetcode"
          className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/[0.08] hover:border-emerald-500/40 dark:hover:bg-white/[0.08] flex flex-col items-center justify-center gap-1.5 text-center transition-all group"
        >
          <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 flex items-center justify-center group-hover:scale-105 transition-transform">
            <Code2 className="w-4 h-4" />
          </div>
          <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200">
            Practice
          </span>
        </Link>
      </div>
    </div>
  );
}
