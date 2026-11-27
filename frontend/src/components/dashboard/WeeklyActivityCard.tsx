"use client";

import React from "react";
import Link from "next/link";
import { DailyStreakRecord } from "@/lib/api";
import { BarChart3 } from "lucide-react";

interface WeeklyActivityCardProps {
  dailyRecords?: DailyStreakRecord[];
}

export function WeeklyActivityCard({ dailyRecords }: WeeklyActivityCardProps) {
  const last7 = (dailyRecords && dailyRecords.length > 0 ? dailyRecords.slice(-7) : []);
  const prev7 = (dailyRecords && dailyRecords.length >= 14 ? dailyRecords.slice(-14, -7) : []);

  const totalWeekHours = last7.reduce((sum, d) => sum + (d.hours || 0), 0);
  const prevWeekHours = prev7.reduce((sum, d) => sum + (d.hours || 0), 0);

  let deltaLabel: string | null = null;
  let deltaPositive = true;
  if (prevWeekHours > 0) {
    const pct = Math.round(((totalWeekHours - prevWeekHours) / prevWeekHours) * 100);
    deltaPositive = pct >= 0;
    deltaLabel = `${pct >= 0 ? "+" : ""}${pct}% vs last week`;
  }

  const maxHours = Math.max(1, ...last7.map((d) => d.hours || 0));
  const hasAnyHours = totalWeekHours > 0;

  return (
    <div className="sp-glass-card rounded-2xl p-5 flex flex-col justify-between lg:h-[224px]">
      <div className="flex items-start justify-between gap-2 mb-4">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-violet-500/15 text-violet-600 dark:text-violet-300 flex items-center justify-center">
            <BarChart3 className="w-4 h-4" />
          </div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Weekly Activity
          </h3>
        </div>

        <div className="text-right">
          <div className="text-sm font-bold font-mono text-slate-900 dark:text-white">
            {totalWeekHours.toFixed(1)} h
          </div>
          {deltaLabel ? (
            <div
              className={`text-[10px] font-semibold font-mono ${
                deltaPositive
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-amber-600 dark:text-amber-400"
              }`}
            >
              {deltaLabel}
            </div>
          ) : (
            <div className="text-[10px] text-slate-400 dark:text-slate-400">
              Last 7 days
            </div>
          )}
        </div>
      </div>

      {last7.length > 0 && hasAnyHours ? (
        <div className="grid grid-cols-7 gap-2 items-end h-28 pt-2">
          {last7.map((rec) => {
            const heightPct = Math.max(12, Math.round(((rec.hours || 0) / maxHours) * 100));
            const isActiveDay = rec.hours > 0;
            return (
              <div
                key={rec.date}
                title={`${rec.day_name} (${rec.date}): ${rec.hours.toFixed(1)}h`}
                className="flex flex-col items-center gap-1.5 h-full justify-end"
              >
                <div className="w-full flex-1 flex items-end justify-center">
                  <div
                    className={`w-full max-w-[22px] rounded-t-md transition-all duration-300 ${
                      rec.is_today
                        ? "bg-gradient-to-t from-violet-600 to-fuchsia-400 shadow-sm shadow-violet-500/30"
                        : isActiveDay
                        ? "bg-gradient-to-t from-violet-600/75 to-indigo-400/80"
                        : "bg-slate-200/80 dark:bg-white/[0.06]"
                    }`}
                    style={{ height: `${isActiveDay ? heightPct : 10}%` }}
                  />
                </div>
                <span
                  className={`text-[10px] font-medium ${
                    rec.is_today
                      ? "text-violet-600 dark:text-violet-300 font-bold"
                      : "text-slate-400 dark:text-slate-400"
                  }`}
                >
                  {rec.day_name.slice(0, 3)}
                </span>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="h-28 flex flex-col items-center justify-center text-center border border-dashed border-slate-200 dark:border-white/10 rounded-xl px-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No focus hours logged this week yet.
          </p>
          <Link
            href="/focus"
            className="mt-1.5 text-[11px] font-semibold text-violet-600 dark:text-violet-300 hover:underline"
          >
            Start your first session →
          </Link>
        </div>
      )}
    </div>
  );
}
