"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { AppHeader } from "@/components/layout/AppHeader";
import { useAuth } from "@/context/AuthContext";
import { useLayout } from "@/context/LayoutContext";
import {
  getCodingOverview,
  getTopicPerformance,
  getDifficultyPerformance,
  getCodingHeatmap,
  getCodingTrends,
  getCodingWeaknesses,
  getRecurringMistakes,
  generateCodingRecommendations,
  createTaskFromRecommendation,
  generateCodingReport,
  listCodingReports,
  CodingOverviewResponse,
  TopicPerformanceItem,
  DifficultyPerformanceItem,
  HeatmapDayItem,
  CodingTrendsResponse,
  WeaknessItem,
  RecurringMistakeItem,
  LearningRecommendationItem,
  CodingProgressReportResponse,
} from "@/lib/api";
import {
  TrendingUp,
  Code2,
  Flame,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  FileText,
  Calendar,
  Loader2,
  Plus,
  Terminal,
  RefreshCw,
} from "lucide-react";

export default function CodingInsightsPage() {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const { sidebarOffsetClass } = useLayout();

  const [rangeDays, setRangeDays] = useState<number>(30);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [overview, setOverview] = useState<CodingOverviewResponse | null>(null);
  const [topics, setTopics] = useState<TopicPerformanceItem[]>([]);
  const [difficulties, setDifficulties] = useState<DifficultyPerformanceItem[]>([]);
  const [heatmap, setHeatmap] = useState<HeatmapDayItem[]>([]);
  const [trends, setTrends] = useState<CodingTrendsResponse | null>(null);
  const [weaknesses, setWeaknesses] = useState<WeaknessItem[]>([]);
  const [mistakes, setMistakes] = useState<RecurringMistakeItem[]>([]);
  const [reports, setReports] = useState<CodingProgressReportResponse[]>([]);

  const [recsLoading, setRecsLoading] = useState<boolean>(false);
  const [recs, setRecs] = useState<LearningRecommendationItem[]>([]);
  const [recsMessage, setRecsMessage] = useState<string | null>(null);
  const [confirmRec, setConfirmRec] = useState<LearningRecommendationItem | null>(null);
  const [taskCreatedMsg, setTaskCreatedMsg] = useState<string | null>(null);

  const [reportPeriod, setReportPeriod] = useState<"weekly" | "monthly">("weekly");
  const [reportLoading, setReportLoading] = useState<boolean>(false);
  const [activeReport, setActiveReport] = useState<CodingProgressReportResponse | null>(null);

  const loadInsights = useCallback(async () => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const [ov, tp, df, hm, tr, wk, mk, rp] = await Promise.all([
        getCodingOverview(rangeDays),
        getTopicPerformance(rangeDays),
        getDifficultyPerformance(rangeDays),
        getCodingHeatmap(Math.max(30, rangeDays)),
        getCodingTrends(rangeDays),
        getCodingWeaknesses(),
        getRecurringMistakes(),
        listCodingReports(),
      ]);
      setOverview(ov);
      setTopics(tp);
      setDifficulties(df);
      setHeatmap(hm);
      setTrends(tr);
      setWeaknesses(wk);
      setMistakes(mk);
      setReports(rp);
      if (rp.length > 0 && !activeReport) {
        setActiveReport(rp[0]);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to load coding insights.");
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, rangeDays]);

  useEffect(() => {
    if (!authLoading) {
      loadInsights();
    }
  }, [authLoading, loadInsights]);

  const handleGenerateRecs = async () => {
    setRecsLoading(true);
    setRecsMessage(null);
    setTaskCreatedMsg(null);
    try {
      const res = await generateCodingRecommendations();
      setRecs(res.recommendations || []);
      if (res.insufficient_data && res.message) {
        setRecsMessage(res.message);
      }
    } catch (err: any) {
      setRecsMessage(err?.message || "Failed to generate AI recommendations.");
    } finally {
      setRecsLoading(false);
    }
  };

  const handleConfirmCreateTask = async () => {
    if (!confirmRec) return;
    try {
      const res = await createTaskFromRecommendation({
        title: confirmRec.suggested_task_title,
        subject: confirmRec.recommended_topic,
        description: confirmRec.reason,
        priority: confirmRec.suggested_difficulty === "Hard" ? "P0" : "P1",
        estimated_minutes: 45,
        confirmed: true,
      });
      setTaskCreatedMsg(`Created study task: "${res.title}"`);
      setConfirmRec(null);
    } catch (err: any) {
      setRecsMessage(err?.message || "Failed to create study task.");
    }
  };

  const handleGenerateReport = async () => {
    setReportLoading(true);
    try {
      const res = await generateCodingReport(reportPeriod, false);
      setActiveReport(res);
      const rp = await listCodingReports();
      setReports(rp);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to generate progress report.");
    } finally {
      setReportLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-background text-on-surface">
      <AppSidebar />
      <div className={`flex-1 flex flex-col min-w-0 ${sidebarOffsetClass}`}>
        <AppHeader />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          {/* Header & Date Range Filter */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
                <TrendingUp className="w-6 h-6 text-primary" />
                <span>Coding Performance &amp; Learning Insights</span>
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                Real-time analytics, weakness detection, and personalized practice intelligence from your CodeLab activity.
              </p>
            </div>

            <div className="flex items-center gap-2">
              {[7, 30, 90].map((d) => (
                <button
                  key={d}
                  onClick={() => setRangeDays(d)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold transition-colors cursor-pointer ${
                    rangeDays === d
                      ? "bg-primary text-white"
                      : "bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                  }`}
                >
                  {d}d
                </button>
              ))}
              <button
                onClick={loadInsights}
                className="p-2 rounded-lg bg-slate-200/70 dark:bg-slate-800 hover:opacity-80 cursor-pointer"
                title="Refresh insights"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>

          {!isAuthenticated && !authLoading && (
            <div className="sp-glass-card rounded-2xl p-6 text-center space-y-2">
              <p className="text-sm font-medium">Sign in to view your personalized Coding Insights.</p>
              <Link href="/login" className="inline-block px-4 py-2 rounded-lg bg-primary text-white text-xs font-semibold">
                Sign In
              </Link>
            </div>
          )}

          {loading && (
            <div className="sp-glass-card rounded-2xl p-12 flex flex-col items-center justify-center gap-3">
              <Loader2 className="w-7 h-7 animate-spin text-primary" />
              <span className="text-xs font-mono text-slate-500">Aggregating coding telemetry...</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs flex items-center justify-between">
              <span>{errorMsg}</span>
              <button onClick={loadInsights} className="px-2.5 py-1 rounded bg-rose-500/20 font-mono cursor-pointer">
                Retry
              </button>
            </div>
          )}

          {!loading && isAuthenticated && overview && !overview.has_activity && (
            <div className="sp-glass-card rounded-2xl p-8 text-center space-y-3">
              <Terminal className="w-10 h-10 text-primary mx-auto opacity-80" />
              <h2 className="text-lg font-bold">No Coding Activity Recorded Yet</h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
                Solve DSA problems, run generated test cases, or complete an AI Interview in CodeLab to unlock real topic mastery, weakness detection, and progress reports.
              </p>
              <Link
                href="/codelab"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-white text-xs font-semibold"
              >
                <Code2 className="w-4 h-4" />
                <span>Open CodeLab</span>
              </Link>
            </div>
          )}

          {!loading && isAuthenticated && overview && overview.has_activity && (
            <div className="space-y-6">
              {/* 1. Overview Cards */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="sp-glass-card rounded-2xl p-4 space-y-1">
                  <span className="text-[11px] font-mono uppercase text-slate-500">Attempted / Solved</span>
                  <div className="text-2xl font-bold font-mono">
                    {overview.problems_solved} <span className="text-sm text-slate-400">/ {overview.problems_attempted}</span>
                  </div>
                  <div className="text-xs text-emerald-500 font-mono">{overview.overall_success_rate}% success rate</div>
                </div>

                <div className="sp-glass-card rounded-2xl p-4 space-y-1">
                  <span className="text-[11px] font-mono uppercase text-slate-500 flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5 text-amber-500" /> Coding Streak
                  </span>
                  <div className="text-2xl font-bold font-mono">{overview.current_streak_days}d</div>
                  <div className="text-xs text-slate-400 font-mono">Longest: {overview.longest_streak_days}d</div>
                </div>

                <div className="sp-glass-card rounded-2xl p-4 space-y-1">
                  <span className="text-[11px] font-mono uppercase text-slate-500">Submissions &amp; Hints</span>
                  <div className="text-2xl font-bold font-mono">{overview.total_submissions}</div>
                  <div className="text-xs text-slate-400 font-mono">
                    {overview.hints_used_count} hints · {overview.debug_sessions_count} debugs
                  </div>
                </div>

                <div className="sp-glass-card rounded-2xl p-4 space-y-1">
                  <span className="text-[11px] font-mono uppercase text-slate-500">Practice Time &amp; Interviews</span>
                  <div className="text-2xl font-bold font-mono">
                    {overview.total_practice_seconds != null
                      ? `${Math.round(overview.total_practice_seconds / 60)}m`
                      : "N/A"}
                  </div>
                  <div className="text-xs text-slate-400 font-mono">{overview.interviews_completed} interviews completed</div>
                </div>
              </div>

              {/* 2. Topic Performance & 3. Difficulty Analysis */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 sp-glass-card rounded-2xl p-5 space-y-4">
                  <h2 className="text-sm font-bold uppercase font-mono tracking-wider">Topic Performance</h2>
                  {topics.length === 0 ? (
                    <p className="text-xs text-slate-500">No topic-tagged problems recorded in this window.</p>
                  ) : (
                    <div className="space-y-3">
                      {topics.map((t) => (
                        <div key={t.topic} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold">{t.topic}</span>
                            <div className="flex items-center gap-2 font-mono text-[11px]">
                              <span>{t.solved}/{t.attempted} ({t.success_rate}%)</span>
                              <span className="px-2 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 uppercase text-[10px]">
                                {t.mastery_status.replace("_", " ")}
                              </span>
                            </div>
                          </div>
                          <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-primary rounded-full"
                              style={{ width: `${Math.min(100, t.success_rate)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="sp-glass-card rounded-2xl p-5 space-y-4">
                  <h2 className="text-sm font-bold uppercase font-mono tracking-wider">Difficulty Analysis</h2>
                  <div className="space-y-3">
                    {difficulties.map((d) => (
                      <div key={d.difficulty} className="p-3 rounded-xl bg-slate-100/80 dark:bg-slate-900/60 space-y-1 text-xs">
                        <div className="flex items-center justify-between font-mono font-bold">
                          <span>{d.difficulty}</span>
                          <span>{d.solved}/{d.attempted} ({d.success_rate}%)</span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">Status: {d.trend}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* 4. Coding Activity Heatmap & 5. Improvement Trends */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="sp-glass-card rounded-2xl p-5 space-y-3">
                  <h2 className="text-sm font-bold uppercase font-mono tracking-wider flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-emerald-500" /> Coding Activity Heatmap
                  </h2>
                  <div className="flex flex-wrap gap-1.5">
                    {heatmap.slice(-60).map((day) => {
                      const level = day.solved > 0 ? 3 : day.attempted > 0 || day.sessions > 0 ? 1 : 0;
                      const bg =
                        level === 3
                          ? "bg-emerald-500"
                          : level === 1
                          ? "bg-emerald-500/40"
                          : "bg-slate-200 dark:bg-slate-800";
                      return (
                        <div
                          key={day.date}
                          title={`${day.date}: ${day.attempted} attempted, ${day.solved} solved, ${day.sessions} events`}
                          className={`w-3.5 h-3.5 rounded-xs ${bg}`}
                        />
                      );
                    })}
                  </div>
                </div>

                <div className="sp-glass-card rounded-2xl p-5 space-y-3">
                  <h2 className="text-sm font-bold uppercase font-mono tracking-wider">Improvement Trends</h2>
                  {trends && (
                    <div className="space-y-2 text-xs">
                      {trends.trends.map((pt, idx) => (
                        <div key={idx} className="flex items-center justify-between font-mono py-1 border-b border-slate-200/50 dark:border-slate-800">
                          <span>{pt.period_label}</span>
                          <span>{pt.solved}/{pt.attempted} solved ({pt.success_rate}%)</span>
                        </div>
                      ))}
                      <div className="text-[11px] text-slate-500 pt-1">
                        Interviews: {trends.interview_grounded_passes}/{trends.interview_sessions_total} execution-verified
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* 6. Weakness Detection & 7. Recurring Mistakes */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="sp-glass-card rounded-2xl p-5 space-y-3">
                  <h2 className="text-sm font-bold uppercase font-mono tracking-wider flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-500" /> Weakness Detection
                  </h2>
                  {weaknesses.length === 0 ? (
                    <p className="text-xs text-slate-500">No statistically significant weaknesses detected yet (requires multiple attempts).</p>
                  ) : (
                    <div className="space-y-2.5">
                      {weaknesses.map((w, i) => (
                        <div key={i} className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs space-y-1">
                          <div className="flex items-center justify-between font-mono font-bold">
                            <span>{w.area}</span>
                            <span className="uppercase text-[10px]">{w.weakness_type} · {w.confidence}</span>
                          </div>
                          <p className="text-slate-600 dark:text-slate-300">{w.reason}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="sp-glass-card rounded-2xl p-5 space-y-3">
                  <h2 className="text-sm font-bold uppercase font-mono tracking-wider">Recurring Mistakes</h2>
                  {mistakes.length === 0 ? (
                    <p className="text-xs text-slate-500">No recurring mistake patterns observed yet.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {mistakes.map((m, i) => (
                        <div key={i} className="p-3 rounded-xl bg-slate-100/80 dark:bg-slate-900/60 text-xs space-y-1">
                          <div className="flex items-center justify-between font-mono font-bold">
                            <span>{m.mistake}</span>
                            <span className="uppercase text-[10px]">{m.source_type} ({m.occurrences}x)</span>
                          </div>
                          <p className="text-slate-500 dark:text-slate-400">{m.description}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* 8. Personalized AI Recommendations (with explicit task confirmation) */}
              <div className="sp-glass-card rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h2 className="text-sm font-bold uppercase font-mono tracking-wider flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-violet-500" /> Personalized AI Learning Recommendations
                  </h2>
                  <button
                    onClick={handleGenerateRecs}
                    disabled={recsLoading}
                    className="px-3.5 py-1.5 rounded-lg bg-primary text-white text-xs font-mono font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {recsLoading ? "Generating..." : "Get AI Recommendations"}
                  </button>
                </div>

                {taskCreatedMsg && (
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{taskCreatedMsg}</span>
                  </div>
                )}

                {recsMessage && <p className="text-xs text-slate-500">{recsMessage}</p>}

                {confirmRec && (
                  <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs space-y-2">
                    <p className="font-semibold">
                      Confirm adding study task: &quot;{confirmRec.suggested_task_title}&quot; ({confirmRec.recommended_topic})?
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={handleConfirmCreateTask}
                        className="px-3 py-1 rounded bg-emerald-600 text-white font-mono text-[11px] cursor-pointer"
                      >
                        Confirm &amp; Create Task
                      </button>
                      <button
                        onClick={() => setConfirmRec(null)}
                        className="px-3 py-1 rounded bg-slate-700 text-white font-mono text-[11px] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {recs.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {recs.map((r, i) => (
                      <div key={i} className="p-4 rounded-xl bg-slate-100/80 dark:bg-slate-900/60 space-y-2 text-xs">
                        <div className="flex items-center justify-between font-mono font-bold">
                          <span>{r.recommended_topic}</span>
                          <span>{r.suggested_difficulty} · {r.recommended_problems_count} problems</span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300">{r.reason}</p>
                        {r.suggested_resources.length > 0 && (
                          <div className="text-[11px] text-slate-500">
                            Saved Resources: {r.suggested_resources.join(", ")}
                          </div>
                        )}
                        <button
                          onClick={() => setConfirmRec(r)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-primary/15 text-primary font-mono text-[11px] font-semibold cursor-pointer"
                        >
                          <Plus className="w-3 h-3" /> Add Study Task
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 9. Weekly / Monthly AI Progress Report */}
              <div className="sp-glass-card rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h2 className="text-sm font-bold uppercase font-mono tracking-wider flex items-center gap-2">
                    <FileText className="w-4 h-4 text-sky-500" /> AI Coding Progress Report
                  </h2>
                  <div className="flex items-center gap-2">
                    <select
                      value={reportPeriod}
                      onChange={(e) => setReportPeriod(e.target.value as "weekly" | "monthly")}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-200/70 dark:bg-slate-800 text-xs font-mono"
                    >
                      <option value="weekly">Weekly</option>
                      <option value="monthly">Monthly</option>
                    </select>
                    <button
                      onClick={handleGenerateReport}
                      disabled={reportLoading}
                      className="px-3.5 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-mono font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {reportLoading ? "Generating..." : "Generate Report"}
                    </button>
                  </div>
                </div>

                {activeReport && (
                  <div className="p-4 rounded-xl bg-slate-100/80 dark:bg-slate-900/60 space-y-2 text-xs">
                    <div className="flex items-center justify-between font-mono text-[11px] text-slate-500">
                      <span className="uppercase font-bold text-sky-500">{activeReport.period} Report</span>
                      <span>{activeReport.cached ? "Cached" : "Fresh"} · {activeReport.problems_solved}/{activeReport.problems_attempted} solved</span>
                    </div>
                    <p className="text-sm font-medium">{activeReport.overall_summary}</p>
                    {activeReport.recommended_next_steps.length > 0 && (
                      <ul className="list-disc list-inside text-slate-600 dark:text-slate-300">
                        {activeReport.recommended_next_steps.map((s, idx) => <li key={idx}>{s}</li>)}
                      </ul>
                    )}
                  </div>
                )}

                {reports.length > 1 && (
                  <div className="flex items-center gap-2 flex-wrap text-[11px] font-mono">
                    <span className="text-slate-500">History:</span>
                    {reports.slice(0, 5).map((r, i) => (
                      <button
                        key={i}
                        onClick={() => setActiveReport(r)}
                        className="px-2 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 cursor-pointer"
                      >
                        {r.period} ({r.problems_solved}/{r.problems_attempted})
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
