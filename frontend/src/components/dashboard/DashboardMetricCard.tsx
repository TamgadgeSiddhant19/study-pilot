"use client";

import React from "react";

interface DashboardMetricCardProps {
  title: string;
  icon: React.ReactNode;
  iconBgClass?: string;
  accentTone?: "violet" | "amber" | "emerald" | "indigo";
  badgeText?: string;
  badgeClass?: string;
  primaryValue: React.ReactNode;
  secondaryValue?: React.ReactNode;
  progressPct?: number;
  progressBarClass?: string;
  footer?: React.ReactNode;
  rightVisual?: React.ReactNode;
}

const ACCENT_BORDER_CLASS: Record<NonNullable<DashboardMetricCardProps["accentTone"]>, string> = {
  violet: "sp-border-violet",
  amber: "sp-border-amber",
  emerald: "sp-border-emerald",
  indigo: "sp-border-indigo",
};

export function DashboardMetricCard({
  title,
  icon,
  iconBgClass = "bg-violet-500/15 text-violet-600 dark:text-violet-300",
  accentTone = "violet",
  badgeText,
  badgeClass = "text-violet-600 dark:text-violet-300",
  primaryValue,
  secondaryValue,
  progressPct,
  progressBarClass = "bg-gradient-to-r from-violet-500 to-fuchsia-500",
  footer,
  rightVisual,
}: DashboardMetricCardProps) {
  return (
    <div className={`sp-glass-card sp-glass-card-hover ${ACCENT_BORDER_CLASS[accentTone]} rounded-2xl p-4 sm:p-5 flex flex-col justify-between h-[132px]`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 ${iconBgClass}`}
          >
            {icon}
          </div>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-300 truncate">
            {title}
          </span>
        </div>

        {badgeText && (
          <span className={`text-xs font-semibold font-mono flex-shrink-0 ${badgeClass}`}>
            {badgeText}
          </span>
        )}
      </div>

      <div className="mt-3 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white font-mono">
              {primaryValue}
            </span>
            {secondaryValue && (
              <span className="text-xs text-slate-400 dark:text-slate-400 truncate">
                {secondaryValue}
              </span>
            )}
          </div>
          {footer && (
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {footer}
            </div>
          )}
        </div>

        {rightVisual && <div className="flex-shrink-0">{rightVisual}</div>}
      </div>

      {typeof progressPct === "number" && (
        <div className="w-full bg-slate-100 dark:bg-white/[0.08] rounded-full h-1.5 mt-3 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${progressBarClass}`}
            style={{ width: `${Math.min(100, Math.max(0, progressPct))}%` }}
          />
        </div>
      )}
    </div>
  );
}
