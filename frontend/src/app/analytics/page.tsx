"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { AppHeader } from "@/components/layout/AppHeader";
import {
  LineChart,
  Flame,
  Zap,
  Award,
  Target,
  ArrowUpRight,
  CheckCircle2,
  Map,
  CalendarCheck,
  Clock,
} from "lucide-react";
import {
  getOverviewAnalytics,
  getFocusStats,
  getRoadmaps,
  getTasks,
  OverviewData,
  FocusStats,
  Roadmap,
  Task,
} from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useLayout } from "@/context/LayoutContext";

export default function AnalyticsPage() {
  const { user, loading: authLoading } = useAuth();
  const { sidebarOffsetClass } = useLayout();

  const [analytics, setAnalytics] = useState<OverviewData | null>(null);
  const [focus, setFocus] = useState<FocusStats | null>(null);
  const [roadmaps, setRoadmaps] = useState<Roadmap[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const loadData = () => {
    setIsLoading(true);
    Promise.all([
      getOverviewAnalytics(),
      getFocusStats(),
      getRoadmaps(),
      getTasks(),
    ])
      .then(([a, f, rm, t]) => {
        setAnalytics(a);
        setFocus(f);
        setRoadmaps(rm);
        setTasks(t);
      })
      .catch((err) => console.error("Failed to load learning progress:", err))
      .finally(() => setIsLoading(false));
  };

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setAnalytics(null);
      setFocus(null);
      setRoadmaps([]);
      setTasks([]);
      setIsLoading(false);
      return;
    }
    loadData();

    const handleRefresh = () => loadData();
    window.addEventListener("studypilot-data-changed", handleRefresh);
    window.addEventListener("studypilot-user-changed", handleRefresh);
    return () => {
      window.removeEventListener("studypilot-data-changed", handleRefresh);
      window.removeEventListener("studypilot-user-changed", handleRefresh);
    };
  }, [authLoading, user?.id]);

  const dailyQuota = user?.daily_flight_quota_hours || analytics?.daily_flight_quota_hours || 4.0;
  const completedTasks = tasks.filter((t) => t.completed).length;
  const pendingTasks = tasks.filter((t) => !t.completed).length;
  const totalTasks = tasks.length;
  const taskCompletionPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const totalRoadmapTopics = roadmaps.reduce((sum, r) => sum + (r.topics?.length || 0), 0);
  const masteredRoadmapTopics = roadmaps.reduce(
    (sum, r) =>
      sum + (r.topics?.filter((t) => t.status === "mastered" || t.mastery_percentage >= 90).length || 0),
    0
  );
  const roadmapPct =
    totalRoadmapTopics > 0 ? Math.round((masteredRoadmapTopics / totalRoadmapTopics) * 100) : 0;

  const achievements = [
    {
      title: "First Study Task Completed",
      unlocked: completedTasks >= 1,
      detail: `${completedTasks} completed`,
    },
    {
      title: "Focus Session Consistency",
      unlocked: (focus?.total_sessions_today ?? 0) >= 1 || (focus?.weekly_hours ?? 0) > 0,
      detail: `${focus?.weekly_hours ?? 0}h this week`,
    },
    {
      title: "Active Study Streak",
      unlocked: (analytics?.streak_days ?? 0) >= 1,
      detail: `${analytics?.streak_days ?? 0} day streak`,
    },
    {
      title: "Roadmap Milestone Builder",
      unlocked: masteredRoadmapTopics >= 1,
      detail: `${masteredRoadmapTopics} topics mastered`,
    },
  ];

  return (
    <div className="min-h-screen bg-background font-body text-on-surface antialiased">
      <AppSidebar />
      <AppHeader />

      <main className={`${sidebarOffsetClass} pt-16 min-h-screen`}>
        <div className="p-4 sm:p-6 lg:p-8 space-y-6">
          {/* My Progress Sub-Navigation Tabs */}
          <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-slate-200/80 dark:border-white/10 text-xs">
            <span className="px-3 py-1.5 rounded-lg bg-primary text-white font-semibold shadow-2xs">
              My Progress
            </span>
            <Link
              href="/focus"
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 font-medium transition-colors"
            >
              Goals &amp; Focus
            </Link>
            <Link
              href="/roadmaps"
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 font-medium transition-colors"
            >
              Roadmaps
            </Link>
          </div>

          {/* Header */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-primary font-mono text-xs uppercase tracking-wider">
                <LineChart className="w-4 h-4 text-tertiary" />
                Personal Learning Journey
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-on-surface">My Progress</h1>
              <p className="text-xs sm:text-sm text-on-surface-variant max-w-2xl">
                Track your overall study goals, task execution, focus consistency, and roadmap milestones across StudyPilot.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-surface-container font-mono text-xs text-outline border border-outline-variant/15">
                Target: <strong className="text-primary font-semibold">{user?.target_role || "AI Systems Engineer"}</strong>
                {user?.target_date ? ` · ${user.target_date}` : ""}
              </span>
            </div>
          </div>

          {/* Top 4 Learning Journey KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-xl bg-surface-container border border-outline-variant/15 flex flex-col justify-between shadow-sm">
              <div className="flex items-center justify-between text-outline font-mono text-xs">
                <span>OVERALL PACE</span>
                <Target className="w-4 h-4 text-tertiary" />
              </div>
              <div className="my-2">
                <div className="text-3xl font-bold text-on-surface">
                  {isLoading ? "—" : `${analytics?.on_track_percentage ?? 0}%`}
                </div>
              </div>
              <div className="text-xs text-tertiary font-mono flex items-center gap-1">
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>
                  {(analytics?.on_track_percentage ?? 0) > 0
                    ? `On track for ${user?.target_role || "goal"}`
                    : "Log tasks or focus to build pace"}
                </span>
              </div>
            </div>

            <div className="p-5 rounded-xl bg-surface-container border border-outline-variant/15 flex flex-col justify-between shadow-sm">
              <div className="flex items-center justify-between text-outline font-mono text-xs">
                <span>STUDY STREAK</span>
                <Flame className="w-4 h-4 text-secondary" />
              </div>
              <div className="my-2">
                <div className="text-3xl font-bold text-on-surface">
                  {isLoading ? "—" : `${analytics?.streak_days ?? 0} Days`}
                </div>
              </div>
              <div className="text-xs text-secondary font-mono">
                {(analytics?.streak_days ?? 0) > 0
                  ? "Consistent daily study streak"
                  : "Complete a session today to start"}
              </div>
            </div>

            <div className="p-5 rounded-xl bg-surface-container border border-outline-variant/15 flex flex-col justify-between shadow-sm">
              <div className="flex items-center justify-between text-outline font-mono text-xs">
                <span>STUDY TASKS</span>
                <CalendarCheck className="w-4 h-4 text-primary" />
              </div>
              <div className="my-2">
                <div className="text-3xl font-bold text-on-surface">
                  {isLoading ? "—" : `${completedTasks}/${totalTasks}`}
                </div>
              </div>
              <div className="text-xs text-primary font-mono">
                {pendingTasks} pending · {taskCompletionPct}% complete
              </div>
            </div>

            <div className="p-5 rounded-xl bg-surface-container border border-outline-variant/15 flex flex-col justify-between shadow-sm">
              <div className="flex items-center justify-between text-outline font-mono text-xs">
                <span>WEEKLY FOCUS TIME</span>
                <Zap className="w-4 h-4 text-tertiary" />
              </div>
              <div className="my-2">
                <div className="text-3xl font-bold text-on-surface">
                  {isLoading ? "—" : `${focus?.weekly_hours ?? 0.0}h`}
                </div>
              </div>
              <div className="text-xs text-tertiary font-mono">
                {focus?.total_sessions_today ?? 0} sessions today ({focus?.total_minutes_today ?? 0}m)
              </div>
            </div>
          </div>

          {/* Learning Journey Bento Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Study Goals & Task Consistency */}
            <div className="p-6 rounded-xl bg-surface-container border border-outline-variant/15 space-y-5 shadow-sm">
              <div className="flex items-center justify-between pb-2 border-b border-outline-variant/15">
                <h3 className="font-semibold text-sm text-on-surface flex items-center gap-2">
                  <Clock className="w-4 h-4 text-primary" />
                  <span>Study Goals &amp; Daily Consistency</span>
                </h3>
                <Link href="/onboarding" className="font-mono text-xs text-primary hover:underline">
                  Edit Goals
                </Link>
              </div>

              <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/10 flex items-center justify-between">
                <div>
                  <span className="font-mono text-[10px] uppercase text-outline">Today&apos;s Study Hours</span>
                  <div className="text-2xl font-bold text-on-surface">
                    {analytics?.flight_hours_today ?? 0.0}{" "}
                    <span className="text-xs text-outline font-normal">/ {dailyQuota}h daily goal</span>
                  </div>
                </div>
                <div className="text-right">
                  <span className="font-mono text-[10px] uppercase text-outline">Daily Goal</span>
                  <div className="text-2xl font-bold text-tertiary">
                    {analytics?.flight_percentage ?? 0}%
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-on-surface">Task Completion ({completedTasks} done, {pendingTasks} pending)</span>
                  <span className="text-primary font-bold">{taskCompletionPct}%</span>
                </div>
                <div className="h-2 rounded-full bg-surface-container-lowest overflow-hidden">
                  <div
                    className="h-full bg-primary transition-all duration-500"
                    style={{ width: `${taskCompletionPct}%` }}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-on-surface">
                    Learning Milestones ({analytics?.milestones_completed ?? 0} of {analytics?.milestones_total ?? 0})
                  </span>
                  <span className="text-tertiary font-bold">{analytics?.milestones_percentage ?? 0}%</span>
                </div>
                <div className="h-2 rounded-full bg-surface-container-lowest overflow-hidden">
                  <div
                    className="h-full bg-tertiary transition-all duration-500"
                    style={{ width: `${analytics?.milestones_percentage ?? 0}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Roadmap Completion & Achievements */}
            <div className="p-6 rounded-xl bg-surface-container border border-outline-variant/15 space-y-5 shadow-sm">
              <div className="flex items-center justify-between pb-2 border-b border-outline-variant/15">
                <h3 className="font-semibold text-sm text-on-surface flex items-center gap-2">
                  <Map className="w-4 h-4 text-tertiary" />
                  <span>Roadmap Completion</span>
                </h3>
                <span className="font-mono text-xs text-tertiary font-semibold">{roadmapPct}% overall</span>
              </div>

              <div className="space-y-3">
                {roadmaps.length === 0 ? (
                  <p className="text-xs text-outline">Sign in to track your roadmap milestones.</p>
                ) : (
                  roadmaps.map((rm) => {
                    const tCount = rm.topics?.length || 0;
                    const mCount =
                      rm.topics?.filter((t) => t.status === "mastered" || t.mastery_percentage >= 90).length || 0;
                    const pct = tCount > 0 ? Math.round((mCount / tCount) * 100) : 0;
                    return (
                      <div key={rm.id} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-on-surface">{rm.title}</span>
                          <span className="font-mono text-outline">
                            {mCount}/{tCount} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-surface-container-lowest overflow-hidden">
                          <div
                            className="h-full bg-primary transition-all duration-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Personal Achievement Tracking */}
              <div className="pt-2 border-t border-outline-variant/15 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-on-surface">
                  <Award className="w-4 h-4 text-primary" />
                  <span>Personal Achievements</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {achievements.map((ach) => (
                    <div
                      key={ach.title}
                      className={`p-2.5 rounded-xl border text-xs flex items-center gap-2.5 ${
                        ach.unlocked
                          ? "bg-emerald-500/10 border-emerald-500/25 text-on-surface"
                          : "bg-surface-container-lowest border-outline-variant/10 text-outline opacity-75"
                      }`}
                    >
                      <CheckCircle2
                        className={`w-4 h-4 flex-shrink-0 ${
                          ach.unlocked ? "text-emerald-500" : "text-outline"
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="font-semibold truncate text-[11px]">{ach.title}</div>
                        <div className="text-[10px] font-mono opacity-80">{ach.detail}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
