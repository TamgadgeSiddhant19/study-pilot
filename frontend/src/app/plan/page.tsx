"use client";

import React, { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { AppHeader } from "@/components/layout/AppHeader";
import { useLayout } from "@/context/LayoutContext";
import { useAuth } from "@/context/AuthContext";
import {
  getTasks,
  createTask,
  updateTask,
  deleteTask,
  carryForwardTasks,
  Task,
} from "@/lib/api";
import {
  Plus,
  CheckCircle2,
  Circle,
  Clock,
  Trash2,
  Calendar,
  ArrowRight,
  RotateCw,
  Sparkles,
  Map,
  Filter,
  Check,
  Loader2,
  LayoutGrid,
  List,
} from "lucide-react";

const PLAN_STICKY_THEMES = [
  {
    card: "bg-gradient-to-br from-amber-100 via-amber-50 to-yellow-100 dark:from-amber-400/20 dark:via-amber-500/15 dark:to-yellow-500/10 border-amber-300/80 dark:border-amber-400/35",
    topStrip: "bg-amber-300/45 dark:bg-amber-300/15",
    fold: "border-t-amber-300/90 dark:border-t-amber-400/40",
    pinHead: "from-rose-400 to-rose-600 shadow-rose-900/40",
    accent: "text-amber-800 dark:text-amber-300",
    tilt: "-rotate-[1.6deg]",
  },
  {
    card: "bg-gradient-to-br from-sky-100 via-sky-50 to-cyan-100 dark:from-sky-400/20 dark:via-sky-500/15 dark:to-cyan-500/10 border-sky-300/80 dark:border-sky-400/35",
    topStrip: "bg-sky-300/45 dark:bg-sky-300/15",
    fold: "border-t-sky-300/90 dark:border-t-sky-400/40",
    pinHead: "from-indigo-400 to-indigo-600 shadow-indigo-900/40",
    accent: "text-sky-800 dark:text-sky-300",
    tilt: "rotate-[1.5deg]",
  },
  {
    card: "bg-gradient-to-br from-emerald-100 via-emerald-50 to-teal-100 dark:from-emerald-400/20 dark:via-emerald-500/15 dark:to-teal-500/10 border-emerald-300/80 dark:border-emerald-400/35",
    topStrip: "bg-emerald-300/45 dark:bg-emerald-300/15",
    fold: "border-t-emerald-300/90 dark:border-t-emerald-400/40",
    pinHead: "from-amber-300 to-amber-500 shadow-amber-900/40",
    accent: "text-emerald-800 dark:text-emerald-300",
    tilt: "-rotate-[1.1deg]",
  },
  {
    card: "bg-gradient-to-br from-violet-100 via-purple-50 to-fuchsia-100 dark:from-violet-400/22 dark:via-purple-500/15 dark:to-fuchsia-500/10 border-violet-300/80 dark:border-violet-400/35",
    topStrip: "bg-violet-300/45 dark:bg-violet-300/15",
    fold: "border-t-violet-300/90 dark:border-t-violet-400/40",
    pinHead: "from-emerald-400 to-emerald-600 shadow-emerald-900/40",
    accent: "text-violet-800 dark:text-violet-300",
    tilt: "rotate-[1.6deg]",
  },
  {
    card: "bg-gradient-to-br from-rose-100 via-pink-50 to-orange-50 dark:from-rose-400/20 dark:via-pink-500/15 dark:to-orange-500/10 border-rose-300/80 dark:border-rose-400/35",
    topStrip: "bg-rose-300/45 dark:bg-rose-300/15",
    fold: "border-t-rose-300/90 dark:border-t-rose-400/40",
    pinHead: "from-sky-400 to-sky-600 shadow-sky-900/40",
    accent: "text-rose-800 dark:text-rose-300",
    tilt: "-rotate-[1.3deg]",
  },
];

export default function StudyPlanPage() {
  const { user, loading: authLoading } = useAuth();
  const { openQuickTask, sidebarOffsetClass } = useLayout();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [quickTitle, setQuickTitle] = useState("");
  const [quickSubject, setQuickSubject] = useState("General");
  const [filterStatus, setFilterStatus] = useState<"all" | "todo" | "completed">("all");
  const [viewMode, setViewMode] = useState<"pins" | "list">("pins");
  const [isCarrying, setIsCarrying] = useState(false);
  const [addingTask, setAddingTask] = useState(false);

  const loadTasks = async () => {
    try {
      const data = await getTasks();
      setTasks(data);
    } catch (err) {
      console.error("Failed to load tasks:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setTasks([]);
      setLoading(false);
      return;
    }
    loadTasks();
    const handleDataChanged = () => loadTasks();
    window.addEventListener("task-created", handleDataChanged);
    window.addEventListener("studypilot-data-changed", handleDataChanged);
    window.addEventListener("studypilot-user-changed", handleDataChanged);
    return () => {
      window.removeEventListener("task-created", handleDataChanged);
      window.removeEventListener("studypilot-data-changed", handleDataChanged);
      window.removeEventListener("studypilot-user-changed", handleDataChanged);
    };
  }, [authLoading, user?.id]);

  // Quick inline add task
  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim() || addingTask) return;

    setAddingTask(true);
    try {
      const created = await createTask({
        title: quickTitle.trim(),
        subject: quickSubject,
        priority: "P1",
        estimated_minutes: 30,
        status: "todo",
        completed: false,
      });
      setTasks((prev) => [created, ...prev]);
      setQuickTitle("");
    } catch (err) {
      console.error("Failed to add task:", err);
    } finally {
      setAddingTask(false);
    }
  };

  // Immediate toggle task completion
  const handleToggleTask = async (task: Task) => {
    const previousTasks = tasks;
    const newCompleted = !task.completed;
    const newStatus: Task["status"] = newCompleted ? "completed" : "todo";
    const updatedTasks = tasks.map((t) =>
      t.id === task.id ? { ...t, completed: newCompleted, status: newStatus } : t
    );
    const allCompletedNow =
      newCompleted && updatedTasks.length > 0 && updatedTasks.every((t) => t.completed);

    // Optimistic update
    setTasks(updatedTasks);

    try {
      const savedTask = await updateTask(task.id, {
        completed: newCompleted,
        status: newStatus,
        completed_at: newCompleted ? new Date().toISOString() : undefined,
      });
      setTasks((prev) => prev.map((t) => (t.id === savedTask.id ? savedTask : t)));
      if (allCompletedNow && typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("studypilot-streak-celebration"));
      }
    } catch (err) {
      setTasks(previousTasks);
      console.error("Failed to toggle task:", err);
    }
  };

  // Delete task
  const handleDeleteTask = async (taskId: number) => {
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    try {
      await deleteTask(taskId);
    } catch (err) {
      console.error("Failed to delete task:", err);
      loadTasks();
    }
  };

  // Reschedule / Carry forward unfinished tasks
  const handleCarryForward = async () => {
    setIsCarrying(true);
    try {
      const forwarded = await carryForwardTasks();
      setTasks(forwarded);
    } catch (err) {
      console.error("Failed to carry forward tasks:", err);
    } finally {
      setIsCarrying(false);
    }
  };

  // Filter tasks
  const filteredTasks = useMemo(() => {
    if (filterStatus === "todo") return tasks.filter((t) => !t.completed);
    if (filterStatus === "completed") return tasks.filter((t) => t.completed);
    return tasks;
  }, [tasks, filterStatus]);

  const todoTasks = useMemo(() => tasks.filter((t) => !t.completed), [tasks]);
  const completedTasks = useMemo(() => tasks.filter((t) => t.completed), [tasks]);

  return (
    <div className="min-h-screen bg-background text-on-surface">
      <AppSidebar />

      <div className={sidebarOffsetClass}>
        <AppHeader />

        <main className="pt-20 pb-16 px-4 sm:px-8 max-w-4xl mx-auto space-y-6 animate-in fade-in duration-200">
          {/* Header & Section Navigation */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-white/10">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                My Study Plan
              </h1>
              <p className="text-xs text-slate-500 dark:text-outline mt-0.5">
                Manage your daily goals and study schedule with ease.
              </p>
            </div>

            {/* Secondary navigation to Roadmaps & Goals */}
            <div className="flex items-center gap-2">
              <Link
                href="/onboarding"
                className="h-9 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-primary" />
                <span>Goals</span>
              </Link>
              <Link
                href="/roadmaps"
                className="h-9 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Map className="w-3.5 h-3.5 text-primary" />
                <span>Roadmaps</span>
              </Link>

              {todoTasks.length > 0 && (
                <button
                  onClick={handleCarryForward}
                  disabled={isCarrying}
                  title="Reschedule overdue tasks to today"
                  className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RotateCw className={`w-3.5 h-3.5 ${isCarrying ? "animate-spin" : ""}`} />
                  <span className="hidden sm:inline">Carry Forward</span>
                </button>
              )}
            </div>
          </div>

          {/* Effortless Inline Task Creator */}
          <div className="bg-white dark:bg-[#181c22] border border-slate-200/80 dark:border-white/10 rounded-2xl p-3.5 sm:p-4 shadow-xs">
            <form onSubmit={handleQuickAdd} className="flex flex-col sm:flex-row items-center gap-2.5">
              <input
                type="text"
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder="What do you need to study next? (e.g. Dynamic Programming on Trees)"
                className="w-full h-10 px-3.5 rounded-xl bg-slate-50 dark:bg-surface-container-low border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-primary focus:bg-white dark:focus:bg-[#181c22] transition-all"
              />

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <select
                  value={quickSubject}
                  onChange={(e) => setQuickSubject(e.target.value)}
                  className="h-10 px-3 rounded-xl bg-slate-50 dark:bg-surface-container-low border border-slate-200 dark:border-white/10 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option value="General">General</option>
                  <option value="DSA">DSA</option>
                  <option value="System Design">System Design</option>
                  <option value="Backend">Backend</option>
                  <option value="AI / ML">AI / ML</option>
                </select>

                <button
                  type="submit"
                  disabled={!quickTitle.trim() || addingTask}
                  className="h-10 px-4 rounded-xl bg-primary hover:bg-primary/95 text-white text-xs font-semibold flex items-center justify-center gap-1 shadow-sm transition-all disabled:opacity-50 flex-shrink-0 cursor-pointer"
                >
                  {addingTask ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>Add</span>
                </button>
              </div>
            </form>
          </div>

          {/* Filter Pills */}
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-1.5">
              {(["all", "todo", "completed"] as const).map((status) => (
                <button
                  key={status}
                  onClick={() => setFilterStatus(status)}
                  className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
                    filterStatus === status
                      ? "bg-primary text-white shadow-2xs font-semibold"
                      : "bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {status === "all" ? `All (${tasks.length})` : status === "todo" ? `To Do (${todoTasks.length})` : `Completed (${completedTasks.length})`}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3">
              <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-white/[0.05] border border-slate-200/80 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setViewMode("pins")}
                  title="Pinboard Sticky Notes"
                  className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                    viewMode === "pins"
                      ? "bg-primary text-white"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  title="List View"
                  className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                    viewMode === "list"
                      ? "bg-primary text-white"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                onClick={openQuickTask}
                className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Detailed task form</span>
              </button>
            </div>
          </div>

          {/* Task Pinboard / List */}
          {loading ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
            </div>
          ) : filteredTasks.length > 0 ? (
            viewMode === "pins" ? (
              <div
                className="rounded-2xl p-4 sm:p-5 border border-amber-900/10 dark:border-white/[0.07] bg-amber-50/40 dark:bg-[#0b0f1d]/80 shadow-inner"
                style={{
                  backgroundImage:
                    "radial-gradient(rgba(148, 163, 184, 0.16) 1px, transparent 1px)",
                  backgroundSize: "16px 16px",
                }}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredTasks.map((task, idx) => {
                    const theme = PLAN_STICKY_THEMES[idx % PLAN_STICKY_THEMES.length];
                    return (
                      <div
                        key={task.id}
                        style={{ animationDelay: `${Math.min(idx * 45, 270)}ms` }}
                        className={`group relative rounded-md rounded-br-none border px-3.5 pt-4.5 pb-3.5 transition-all duration-300 ease-out origin-top flex flex-col justify-between min-h-[124px] animate-in fade-in zoom-in-95 ${
                          task.completed
                            ? "bg-slate-100/80 dark:bg-white/[0.04] border-slate-300/60 dark:border-white/10 opacity-60 scale-[0.98]"
                            : `${theme.card} ${theme.tilt} shadow-[0_6px_14px_-4px_rgba(0,0,0,0.28)] hover:rotate-0 hover:-translate-y-1.5 hover:scale-[1.03] hover:z-20 hover:shadow-[0_14px_24px_-6px_rgba(0,0,0,0.42)] active:scale-[0.99]`
                        }`}
                      >
                        {!task.completed && (
                          <div
                            className={`absolute inset-x-0 top-0 h-2 rounded-t-[5px] ${theme.topStrip} pointer-events-none`}
                          />
                        )}

                        {/* 3D Glossy Pushpin */}
                        <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 flex flex-col items-center pointer-events-none z-10 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:scale-110">
                          <span
                            className={`relative w-4 h-4 rounded-full bg-gradient-to-br shadow-md ring-2 ring-white/50 dark:ring-white/20 ${
                              task.completed
                                ? "from-slate-400 to-slate-500"
                                : theme.pinHead
                            }`}
                          >
                            <span className="absolute top-0.5 left-1 w-1.5 h-1 rounded-full bg-white/75" />
                          </span>
                          <span className="w-2.5 h-1 rounded-full bg-black/25 dark:bg-black/50 blur-[1px] -mt-0.5" />
                        </div>

                        {/* Folded Paper Corner */}
                        {!task.completed && (
                          <span
                            className={`pointer-events-none absolute bottom-0 right-0 w-0 h-0 border-t-[10px] border-r-[10px] border-r-transparent ${theme.fold} drop-shadow-xs`}
                          />
                        )}

                        <div className="flex items-start gap-2.5">
                          <button
                            type="button"
                            onClick={() => handleToggleTask(task)}
                            className="mt-0.5 flex-shrink-0 cursor-pointer text-slate-500 dark:text-slate-300 hover:text-primary transition-transform active:scale-90"
                            aria-label={task.completed ? "Mark incomplete" : "Mark complete"}
                          >
                            {task.completed ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-500 fill-emerald-500/15" />
                            ) : (
                              <Circle className="w-4 h-4 text-slate-500/70 dark:text-slate-200/70 hover:text-violet-500" />
                            )}
                          </button>

                          <p
                            className={`text-xs sm:text-[13px] font-semibold leading-snug line-clamp-2 flex-1 ${
                              task.completed
                                ? "text-slate-400 dark:text-outline line-through"
                                : "text-slate-900 dark:text-white"
                            }`}
                          >
                            {task.title}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-2 mt-3 pt-2 border-t border-black/10 dark:border-white/10 pr-2">
                          <div className="flex items-center gap-1.5 min-w-0 text-[10px]">
                            <span
                              className={`font-semibold truncate ${
                                task.completed ? "text-slate-400" : theme.accent
                              }`}
                            >
                              {task.subject}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="font-mono text-slate-600 dark:text-slate-300">
                              {task.estimated_minutes || 30}m
                            </span>
                            {task.priority === "P0" && !task.completed && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded-md bg-rose-500/20 text-rose-700 dark:text-rose-300 font-semibold leading-none">
                                P0
                              </span>
                            )}
                          </div>

                          <button
                            onClick={() => handleDeleteTask(task.id)}
                            title="Delete Task"
                            className="p-1 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition-all cursor-pointer flex-shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
            <div className="space-y-2.5">
              {filteredTasks.map((task) => (
                <div
                  key={task.id}
                  className={`group flex items-start justify-between p-3.5 rounded-xl border transition-all ${
                    task.completed
                      ? "bg-slate-50/70 dark:bg-white/[0.02] border-slate-100 dark:border-white/5 opacity-70"
                      : "bg-white dark:bg-[#181c22] border-slate-200/80 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20 shadow-xs"
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => handleToggleTask(task)}
                      className="mt-0.5 flex-shrink-0 cursor-pointer text-slate-400 hover:text-primary transition-colors"
                      aria-label={task.completed ? "Mark incomplete" : "Mark complete"}
                    >
                      {task.completed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 fill-emerald-100 dark:fill-emerald-950" />
                      ) : (
                        <Circle className="w-4 h-4 text-slate-300 hover:text-primary dark:text-outline" />
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-xs sm:text-sm font-medium ${
                          task.completed
                            ? "text-slate-400 dark:text-outline line-through"
                            : "text-slate-900 dark:text-white"
                        }`}
                      >
                        {task.title}
                      </p>
                      <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-400 dark:text-outline">
                        <span className="font-medium text-slate-600 dark:text-slate-300">
                          {task.subject}
                        </span>
                        <span>•</span>
                        <span>{task.estimated_minutes || 30} mins</span>
                        {task.priority === "P0" && (
                          <>
                            <span>•</span>
                            <span className="text-rose-600 font-semibold">P0 High</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={() => handleDeleteTask(task.id)}
                      title="Delete Task"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            )
          ) : (
            <div className="py-12 px-6 text-center bg-white dark:bg-[#181c22] border border-dashed border-slate-200 dark:border-white/10 rounded-2xl">
              <div className="w-10 h-10 mx-auto rounded-full bg-indigo-50 dark:bg-primary/20 text-primary flex items-center justify-center mb-3">
                <Calendar className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                No tasks found
              </h3>
              <p className="text-xs text-slate-500 dark:text-outline mt-1 max-w-sm mx-auto">
                {filterStatus === "completed"
                  ? "You haven't completed any tasks in this filter yet."
                  : "Your study schedule is currently empty. Add your first study task to get started."}
              </p>
              <div className="mt-4 flex items-center justify-center gap-2.5">
                <button
                  onClick={openQuickTask}
                  className="px-4 py-2 rounded-xl bg-primary text-white text-xs font-semibold hover:bg-primary/95 transition-all shadow-xs cursor-pointer"
                >
                  + Add Study Task
                </button>
                <Link
                  href="/coach?prompt=Help%20me%20plan%20my%20study%20schedule"
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-white/15 transition-all"
                >
                  Ask AI Coach
                </Link>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
