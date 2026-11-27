"use client";

import React from "react";
import Link from "next/link";
import { Roadmap } from "@/lib/api";
import { Play, ArrowRight, Map } from "lucide-react";

interface ContinueLearningCardProps {
  roadmap?: Roadmap | null;
}

export function ContinueLearningCard({ roadmap }: ContinueLearningCardProps) {
  if (!roadmap) {
    return (
      <div className="sp-glass-card rounded-2xl p-5 flex items-center justify-between gap-4 lg:h-[144px]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-300 flex items-center justify-center flex-shrink-0">
            <Map className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Continue Learning
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
              No active roadmap yet. Choose a learning path to track mastery.
            </p>
          </div>
        </div>
        <Link
          href="/roadmaps"
          className="h-9 px-4 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-semibold flex items-center gap-1.5 flex-shrink-0"
        >
          <span>Explore</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    );
  }

  const topics = roadmap.topics || [];
  const topicCount = topics.length;
  const pct =
    topicCount > 0
      ? Math.round(
          topics.reduce((sum, t) => sum + (t.mastery_percentage ?? 0), 0) / topicCount
        )
      : 0;

  return (
    <div className="relative overflow-hidden sp-glass-card sp-glass-card-hover rounded-2xl p-5 lg:h-[144px] flex flex-col justify-center">
      {/* Subtle decorative summit accent */}
      <div aria-hidden="true" className="pointer-events-none absolute right-0 top-0 bottom-0 w-44 overflow-hidden opacity-35 dark:opacity-50">
        <div className="absolute -right-8 -top-8 w-36 h-36 rounded-full bg-violet-500/20 blur-2xl" />
        <svg viewBox="0 0 180 120" className="h-full w-full" preserveAspectRatio="xMaxYMax slice">
          <path d="M20 120 L95 32 L170 120 Z" fill="#8b5cf6" fillOpacity="0.22" />
          <path d="M70 120 L135 45 L185 120 Z" fill="#6366f1" fillOpacity="0.28" />
          <line x1="95" y1="18" x2="95" y2="34" stroke="#f59e0b" strokeWidth="2" />
          <path d="M95 18 L112 23 L95 28 Z" fill="#f59e0b" fillOpacity="0.85" />
        </svg>
      </div>

      <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-violet-600 dark:text-violet-300 mb-2">
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Continue Learning</span>
          </div>

          <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
            {roadmap.title}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {roadmap.category} · {topicCount} key {topicCount === 1 ? "topic" : "topics"}
          </p>

          <div className="mt-3.5 flex items-center gap-3">
            <div className="flex-1 bg-slate-100 dark:bg-white/[0.08] rounded-full h-1.5 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500 transition-all duration-500"
                style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
              />
            </div>
            <span className="text-xs font-bold font-mono text-slate-700 dark:text-slate-200">
              {pct}%
            </span>
          </div>
        </div>

        <Link
          href="/roadmaps"
          className="h-9 px-4 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-sm shadow-violet-600/25 transition-all flex-shrink-0"
        >
          <span>Continue</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  );
}
