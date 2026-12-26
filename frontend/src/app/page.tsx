"use client";

import React, { useEffect, useState, useMemo, useRef } from "react";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { AppHeader } from "@/components/layout/AppHeader";
import { useAuth } from "@/context/AuthContext";
import { useLayout } from "@/context/LayoutContext";
import { useFocusTimer } from "@/context/FocusTimerContext";
import {
  getOverviewAnalytics,
  getTasks,
  updateTask,
  getRoadmaps,
  getLeetCodeProblems,
  getStreakData,
  OverviewData,
  Task,
  Roadmap,
  LeetCodeProblem,
  StreakData,
} from "@/lib/api";
import { HeroBanner } from "@/components/dashboard/HeroBanner";
import { DashboardMetricCard } from "@/components/dashboard/DashboardMetricCard";
import { FocusPlanCard } from "@/components/dashboard/FocusPlanCard";
import { FocusTimerCard } from "@/components/dashboard/FocusTimerCard";
import { StudyCoachCard } from "@/components/dashboard/StudyCoachCard";
import { ContinueLearningCard } from "@/components/dashboard/ContinueLearningCard";
import { CodeLabCard } from "@/components/dashboard/CodeLabCard";
import { WeeklyActivityCard } from "@/components/dashboard/WeeklyActivityCard";
import { UpcomingCard } from "@/components/dashboard/UpcomingCard";
import { QuickActionsCard } from "@/components/dashboard/QuickActionsCard";
import { Clock, Flame, CheckCircle2, Target } from "lucide-react";

export default function HomePage() {
  const { user, loading: authLoading } = useAuth();
  const { openQuickTask, sidebarOffsetClass } = useLayout();
  const { startTimer, setIsPopoverOpen } = useFocusTimer();

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [roadmaps, setRoadmaps] = useState<Roadmap[]>([]);
  const [reviewProblems, setReviewProblems] = useState<LeetCodeProblem[]>([]);
  const [allProblems, setAllProblems] = useState<LeetCodeProblem[]>([]);
  const [streakData, setStreakData] = useState<StreakData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const skipNextSyncRef = useRef(false);

  // Greeting & Date state (set on client to avoid prerender hydration mismatch)
  const [greeting, setGreeting] = useState("Welcome");
  const [todayFormatted, setTodayFormatted] = useState("Today's Focus");

  useEffect(() => {
    const hour = new Date().getHours();
    if (hour < 12) setGreeting("Good morning");
    else if (hour < 17) setGreeting("Good afternoon");
    else setGreeting("Good evening");

    setTodayFormatted(
      new Date().toLocaleDateString("en-US", {
        weekday: "long",
        month: "short",
        day: "numeric",
      })
    );
  }, []);

  const loadData = async () => {
    try {
      setLoadError(null);
      const [
        overviewRes,
        taskRes,
        roadmapRes,
        dueLeetRes,
        allLeetRes,
        streakRes,
      ] = await Promise.allSettled([
        getOverviewAnalytics(),
        getTasks(),
        getRoadmaps(),
        getLeetCodeProblems(true),
        getLeetCodeProblems(false),
        getStreakData(),
      ]);

      if (overviewRes.status === "fulfilled") setOverview(overviewRes.value);
      if (taskRes.status === "fulfilled") setTasks(taskRes.value);
      if (roadmapRes.status === "fulfilled") setRoadmaps(roadmapRes.value);
      if (dueLeetRes.status === "fulfilled") setReviewProblems(dueLeetRes.value.slice(0, 3));
      if (allLeetRes.status === "fulfilled") setAllProblems(allLeetRes.value);
      if (streakRes.status === "fulfilled") setStreakData(streakRes.value);

      const allFailed =
        overviewRes.status === "rejected" &&
        taskRes.status === "rejected" &&
        roadmapRes.status === "rejected";
      if (allFailed) {
        setLoadError("Unable to connect to StudyPilot backend. Please check that the API server is running.");
      }
    } catch (err: unknown) {
      console.error("Failed to load dashboard data:", err);
      setLoadError(err instanceof Error ? err.message : "Unable to retrieve dashboard metrics.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setOverview(null);
      setTasks([]);
      setRoadmaps([]);
      setReviewProblems([]);
      setAllProblems([]);
      setStreakData(null);
      setLoading(false);
      return;
    }

    loadData();

    const handleDataChanged = () => {
      if (skipNextSyncRef.current) {
        skipNextSyncRef.current = false;
        return;
      }
      loadData();
    };
    window.addEventListener("task-created", handleDataChanged);
    window.addEventListener("studypilot-data-changed", handleDataChanged);
    window.addEventListener("studypilot-user-changed", handleDataChanged);
    return () => {
      window.removeEventListener("task-created", handleDataChanged);
      window.removeEventListener("studypilot-data-changed", handleDataChanged);
      window.removeEventListener("studypilot-user-changed", handleDataChanged);
    };
  }, [authLoading, user?.id]);

  const nextTask = useMemo(() => tasks.find((t) => !t.completed) || null, [tasks]);
  const completedCount = useMemo(() => tasks.filter((t) => t.completed).length, [tasks]);

  const handleToggleTask = async (task: Task) => {
    const previousTasks = tasks;
    const newCompleted = !task.completed;
    const newStatus: Task["status"] = newCompleted ? "completed" : "todo";
    const updatedTasks = tasks.map((t) =>
      t.id === task.id ? { ...t, completed: newCompleted, status: newStatus } : t
    );
    const allCompletedNow =
      newCompleted && updatedTasks.length > 0 && updatedTasks.every((t) => t.completed);

    setTasks(updatedTasks);

    try {
      skipNextSyncRef.current = true;
      const savedTask = await updateTask(task.id, {
        completed: newCompleted,
        status: newStatus,
        completed_at: newCompleted ? new Date().toISOString() : undefined,
      });
      setTasks((prev) => prev.map((t) => (t.id === savedTask.id ? savedTask : t)));
      const [updatedOverview, updatedStreak] = await Promise.all([
        getOverviewAnalytics().catch(() => null),
        allCompletedNow ? getStreakData().catch(() => null) : Promise.resolve(null),
      ]);
      if (updatedOverview) setOverview(updatedOverview);
      if (updatedStreak) setStreakData(updatedStreak);
      if (allCompletedNow && typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("studypilot-streak-celebration"));
      }
    } catch (err) {
      skipNextSyncRef.current = false;
      setTasks(previousTasks);
      setLoadError(
        err instanceof Error
          ? `Could not save task status: ${err.message}`
          : "Could not save task status. Please try again."
      );
      console.error("Failed to update task:", err);
    }
  };

  const handleStartFocus = (task?: Task | null) => {
    const targetTask = task || nextTask;
    if (targetTask) {
      startTimer(
        {
          id: targetTask.id,
          title: targetTask.title,
          subject: targetTask.subject,
          estimated_minutes: targetTask.estimated_minutes,
        },
        targetTask.estimated_minutes || 25
      );
    } else {
      startTimer(null, 25);
    }
    setIsPopoverOpen(true);
  };

  const displayName = user?.full_name?.split(" ")[0] || overview?.candidate_name?.split(" ")[0] || "there";
  const targetRole = user?.target_role || overview?.target_role || "Set your target role";

  const flightHours = overview?.flight_hours_today ?? 0;
  const quotaHours = user?.daily_flight_quota_hours || overview?.daily_flight_quota_hours || 4.0;
  const flightPct =
    overview?.flight_percentage !== undefined
      ? Math.round(overview.flight_percentage)
      : Math.min(100, Math.round((flightHours / quotaHours) * 100));

  const streakDays = overview?.streak_days ?? streakData?.current_streak ?? 0;
  const nextMilestone =
    streakData?.next_milestone ??
    (streakDays < 7 ? 7 : streakDays < 14 ? 14 : streakDays < 30 ? 30 : (Math.floor(streakDays / 30) + 1) * 30);

  const taskPct = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

  // Goal progress: use real roadmap / milestone percentage if available, else on_track_percentage
  const activeRoadmap = roadmaps[0] || null;
  const roadmapTopics = activeRoadmap?.topics || [];
  const roadmapPct =
    roadmapTopics.length > 0
      ? Math.round(
          roadmapTopics.reduce((sum, t) => sum + (t.mastery_percentage ?? 0), 0) / roadmapTopics.length
        )
      : null;
  const goalPct = Math.min(
    100,
    Math.max(
      0,
      Math.round(
        roadmapPct !== null
          ? roadmapPct
          : overview?.milestones_percentage ?? overview?.on_track_percentage ?? 0
      )
    )
  );

  const totalSolved = overview?.leetcode?.total_solved ?? 0;
  const attemptedCount = allProblems.length;

  // Mini 7-day streak dots from real streakData
  const last7Records = streakData?.daily_records?.slice(-7) || [];

  // Circular gauge math for Goal Progress card
  const goalRadius = 18;
  const goalCircumference = 2 * Math.PI * goalRadius;
  const goalDashOffset = goalCircumference - (goalPct / 100) * goalCircumference;

  if (authLoading || (loading && !overview && user)) {
    return (
      <div className="min-h-screen sp-workspace-bg text-on-surface">
        <AppSidebar />
        <div className={sidebarOffsetClass}>
          <AppHeader />
          <main className="pt-22 pb-16 px-4 sm:px-6 lg:px-8 max-w-[1440px] mx-auto space-y-6">
            {/* Loading Skeleton */}
            <div className="h-44 rounded-3xl sp-glass-card animate-pulse" />
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-32 rounded-2xl sp-glass-card animate-pulse" />
              ))}
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-5 h-72 rounded-2xl sp-glass-card animate-pulse" />
              <div className="lg:col-span-4 h-72 rounded-2xl sp-glass-card animate-pulse" />
              <div className="lg:col-span-3 h-72 rounded-2xl sp-glass-card animate-pulse" />
            </div>
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen sp-workspace-bg text-on-surface">
      <AppSidebar />

      <div className={sidebarOffsetClass}>
        <AppHeader />

        <main className="pt-22 pb-14 px-4 sm:px-6 lg:px-8 max-w-[1440px] mx-auto space-y-5 animate-in fade-in duration-200">
          {loadError && (
            <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/40 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-4">
              <span>{loadError}</span>
              <button
                type="button"
                onClick={loadData}
                className="px-3 py-1.5 rounded-xl bg-rose-600 text-white font-semibold hover:bg-rose-700 transition-colors cursor-pointer flex-shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {/* 1. Hero Section */}
          <HeroBanner
            todayFormatted={todayFormatted}
            accountType={user?.account_type}
            greeting={greeting}
            displayName={displayName}
            targetRole={targetRole}
            wallpaperUrl={user?.home_wallpaper_url}
            wallpaperPosX={user?.home_wallpaper_pos_x}
            wallpaperPosY={user?.home_wallpaper_pos_y}
            wallpaperZoom={user?.home_wallpaper_zoom}
            onStartStudy={() => handleStartFocus(nextTask)}
          />

          {/* 2. Top Metric Row (4 compact cards) */}
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {/* Today's Study Time */}
            <DashboardMetricCard
              title="Today's Study Time"
              accentTone="violet"
              icon={<Clock className="w-4 h-4" />}
              iconBgClass="bg-violet-500/15 text-violet-600 dark:text-violet-300"
              badgeText={`${flightPct}%`}
              badgeClass="text-violet-600 dark:text-violet-300"
              primaryValue={`${flightHours.toFixed(1)}h`}
              secondaryValue={`/ ${quotaHours}h`}
              progressPct={flightPct}
              progressBarClass="bg-gradient-to-r from-violet-500 to-fuchsia-500"
              footer={
                flightHours === 0 ? "Start your first session" : "Daily focus target"
              }
            />

            {/* Study Streak */}
            <DashboardMetricCard
              title="Study Streak"
              accentTone="amber"
              icon={<Flame className="w-4 h-4" />}
              iconBgClass="bg-amber-500/15 text-amber-600 dark:text-amber-400"
              primaryValue={streakDays}
              secondaryValue={streakDays === 1 ? "day" : "days"}
              footer={
                streakDays > 0
                  ? `Next milestone: ${nextMilestone} days`
                  : "Start your first session"
              }
              rightVisual={
                <div className="flex flex-col items-end gap-1.5">
                  <div className="grid grid-cols-7 gap-1">
                    {(last7Records.length > 0 ? last7Records : Array.from({ length: 7 }, () => undefined)).map(
                      (rec, idx: number) => (
                        <span
                          key={rec?.date || idx}
                          className={`w-2 h-2 rounded-xs ${
                            rec?.active
                              ? "bg-emerald-500"
                              : "bg-slate-200 dark:bg-white/[0.1]"
                          }`}
                        />
                      )
                    )}
                  </div>
                  <span
                    className={`text-[10px] font-semibold font-mono ${
                      streakDays > 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-slate-400 dark:text-slate-500"
                    }`}
                  >
                    {streakDays > 0 ? "Active" : "0d"}
                  </span>
                </div>
              }
            />

            {/* Tasks Completed */}
            <DashboardMetricCard
              title="Tasks Completed"
              accentTone="emerald"
              icon={<CheckCircle2 className="w-4 h-4" />}
              iconBgClass="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
              badgeText={`${taskPct}%`}
              badgeClass="text-emerald-600 dark:text-emerald-400"
              primaryValue={completedCount}
              secondaryValue={`/ ${tasks.length} today`}
              progressPct={taskPct}
              progressBarClass="bg-gradient-to-r from-emerald-500 to-teal-400"
              footer={
                tasks.length === 0 ? "Add a task to get started" : `${tasks.length - completedCount} remaining`
              }
            />

            {/* Goal Progress */}
            <DashboardMetricCard
              title="Goal Progress"
              accentTone="indigo"
              icon={<Target className="w-4 h-4" />}
              iconBgClass="bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-300"
              primaryValue={`${goalPct}%`}
              footer={targetRole}
              rightVisual={
                <svg className="w-12 h-12 -rotate-90" viewBox="0 0 48 48">
                  <circle
                    cx="24"
                    cy="24"
                    r={goalRadius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="4.5"
                    className="text-slate-200 dark:text-white/[0.08]"
                  />
                  <circle
                    cx="24"
                    cy="24"
                    r={goalRadius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    strokeDasharray={goalCircumference}
                    strokeDashoffset={goalDashOffset}
                    className="text-emerald-500 dark:text-emerald-400 transition-all duration-500"
                  />
                </svg>
              }
            />
          </section>

          {/* 3. Main Content Grid: Row 1 (Focus Plan | Focus Timer | AI Study Coach) */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <div className="lg:col-span-7 xl:col-span-5">
              <FocusPlanCard
                tasks={tasks}
                completedCount={completedCount}
                nextTaskId={nextTask?.id}
                onToggleTask={handleToggleTask}
                onStartFocus={handleStartFocus}
                onAddTask={openQuickTask}
              />
            </div>

            <div className="lg:col-span-5 xl:col-span-4">
              <FocusTimerCard />
            </div>

            <div className="lg:col-span-12 xl:col-span-3">
              <StudyCoachCard />
            </div>
          </section>

          {/* 4. Main Content Grid: Row 2 (Continue Learning | CodeLab) */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <div className="lg:col-span-6">
              <ContinueLearningCard roadmap={activeRoadmap} />
            </div>

            <div className="lg:col-span-6">
              <CodeLabCard
                totalSolved={totalSolved}
                attemptedCount={attemptedCount}
                streakDays={streakDays}
              />
            </div>
          </section>

          {/* 5. Main Content Grid: Row 3 (Weekly Activity | Upcoming & Deadlines | Quick Actions) */}
          <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-5 items-stretch">
            <div className="xl:col-span-4">
              <WeeklyActivityCard dailyRecords={streakData?.daily_records} />
            </div>

            <div className="xl:col-span-5">
              <UpcomingCard tasks={tasks} reviewProblems={reviewProblems} />
            </div>

            <div className="md:col-span-2 xl:col-span-3">
              <QuickActionsCard onAddTask={openQuickTask} />
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
