"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Sparkles,
  CalendarDays,
  BookOpen,
  BarChart3,
  Code2,
  Send,
} from "lucide-react";

const SUGGESTED_PROMPTS = [
  {
    label: "Plan my week",
    prompt: "Plan my study week based on my current goals and tasks",
    icon: CalendarDays,
    iconClass: "text-violet-500 dark:text-violet-400",
  },
  {
    label: "Explain a concept",
    prompt: "Explain a core concept from my active study roadmap step by step",
    icon: BookOpen,
    iconClass: "text-sky-500 dark:text-sky-400",
  },
  {
    label: "Review my progress",
    prompt: "Review my current study progress and suggest what to focus on next",
    icon: BarChart3,
    iconClass: "text-emerald-500 dark:text-emerald-400",
  },
  {
    label: "Give me a coding problem",
    prompt: "Recommend a DSA coding problem based on my practice history",
    icon: Code2,
    iconClass: "text-amber-500 dark:text-amber-400",
  },
];

export function StudyCoachCard() {
  const router = useRouter();
  const [question, setQuestion] = useState("");

  const handleAsk = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed) {
      router.push("/coach");
      return;
    }
    router.push(`/coach?prompt=${encodeURIComponent(trimmed)}`);
  };

  return (
    <div className="sp-glass-card rounded-2xl p-5 sm:p-6 flex flex-col justify-between lg:h-[360px]">
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-300 flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
              AI Study Coach
            </h2>
          </div>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 font-mono font-semibold">
            AI
          </span>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-300 mb-3.5">
          What would you like to do today?
        </p>

        <div className="space-y-2">
          {SUGGESTED_PROMPTS.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.label}
                href={`/coach?prompt=${encodeURIComponent(item.prompt)}`}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50/90 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/[0.08] hover:border-violet-500/40 dark:hover:bg-white/[0.08] text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-2.5 transition-all"
              >
                <Icon className={`w-3.5 h-3.5 flex-shrink-0 ${item.iconClass}`} />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Ask StudyPilot input */}
      <form onSubmit={handleAsk} className="mt-4 pt-3 border-t border-slate-200/70 dark:border-white/[0.07]">
        <div className="relative flex items-center">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask StudyPilot..."
            className="w-full h-10 pl-3.5 pr-11 rounded-xl bg-slate-100/80 dark:bg-[#0b0f1d] border border-slate-200/80 dark:border-white/[0.1] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-violet-500 transition-all"
          />
          <button
            type="submit"
            aria-label="Ask StudyPilot"
            className="absolute right-1.5 w-7 h-7 rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white flex items-center justify-center shadow-xs transition-all cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      </form>
    </div>
  );
}
