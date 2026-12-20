"use client";

import React, { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { AppHeader } from "@/components/layout/AppHeader";
import { useAuth } from "@/context/AuthContext";
import { useLayout } from "@/context/LayoutContext";
import {
  Network,
  Clock,
  GitBranch,
  Check,
  Sparkles,
  Layers,
  ChevronDown,
  ChevronRight,
  Search,
  BookOpen,
  PlayCircle,
} from "lucide-react";
import { getRoadmaps, updateTopicMastery, Roadmap, RoadmapTopic } from "@/lib/api";

function getRecommendedSlugForRole(role?: string | null): string {
  const r = (role || "").toLowerCase();
  if (r.includes("dsa") || r.includes("algorithm") || r.includes("coding interview")) return "dsa";
  if (r.includes("backend") || r.includes("system design") || r.includes("distributed")) return "system-design";
  if (r.includes("full-stack") || r.includes("fullstack") || r.includes("frontend") || r.includes("web")) {
    return "fullstack-web";
  }
  return "ai-systems";
}

export default function RoadmapsPage() {
  const { user, loading: authLoading } = useAuth();
  const { sidebarOffsetClass } = useLayout();
  const [roadmaps, setRoadmaps] = useState<Roadmap[]>([]);
  const [activeSlug, setActiveSlug] = useState<string>("");
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "not_started" | "in_progress" | "mastered">("all");
  const [collapsedDomains, setCollapsedDomains] = useState<Record<string, boolean>>({});

  const recommendedSlug = useMemo(
    () => getRecommendedSlugForRole(user?.target_role),
    [user?.target_role]
  );

  const loadData = useCallback(async () => {
    if (!user) {
      setRoadmaps([]);
      setIsLoading(false);
      return;
    }
    try {
      setIsLoading(true);
      const data = await getRoadmaps();
      setRoadmaps(data);
      setActiveSlug((prev) => {
        if (prev && data.some((r) => r.slug === prev)) return prev;
        const rec = data.find((r) => r.slug === getRecommendedSlugForRole(user.target_role));
        return rec ? rec.slug : data[0]?.slug || "ai-systems";
      });
    } catch (err) {
      console.error("Failed to load roadmaps:", err);
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading) {
      loadData();
    }
  }, [authLoading, loadData]);

  useEffect(() => {
    const handleSync = () => {
      loadData();
    };
    const handleLogout = () => {
      setRoadmaps([]);
      setActiveSlug("");
      setIsLoading(false);
    };

    window.addEventListener("studypilot-data-changed", handleSync);
    window.addEventListener("studypilot-user-changed", handleSync);
    window.addEventListener("studypilot-logout", handleLogout);
    return () => {
      window.removeEventListener("studypilot-data-changed", handleSync);
      window.removeEventListener("studypilot-user-changed", handleSync);
      window.removeEventListener("studypilot-logout", handleLogout);
    };
  }, [loadData]);

  const activeRoadmap = roadmaps.find((r) => r.slug === activeSlug) || roadmaps[0];

  const handleSetTopicStatus = async (
    topicId: number,
    nextStatus: "not_started" | "in_progress" | "mastered"
  ) => {
    const nextMastery = nextStatus === "mastered" ? 100 : nextStatus === "in_progress" ? 50 : 0;
    try {
      await updateTopicMastery(topicId, { status: nextStatus, mastery_percentage: nextMastery });
      await loadData();
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleTopic = async (topicId: number, currentStatus: string) => {
    const nextStatus = currentStatus === "mastered" ? "in_progress" : "mastered";
    await handleSetTopicStatus(topicId, nextStatus);
  };

  const allTopics = activeRoadmap?.topics || [];
  const totalTopics = allTopics.length;
  const masteredTopics = allTopics.filter((t) => t.status === "mastered" || t.mastery_percentage >= 90).length;
  const inProgressTopics = allTopics.filter((t) => t.status === "in_progress").length;
  const totalEstimatedHours = allTopics.reduce((acc, t) => acc + (t.estimated_hours || 0), 0);
  const progressPct = totalTopics > 0 ? Math.round((masteredTopics / totalTopics) * 100) : 0;

  // Group topics by domain (category) preserving curriculum order
  const domainGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const groups: { domain: string; topics: RoadmapTopic[]; allCount: number; masteredCount: number }[] = [];
    const groupMap = new Map<string, { domain: string; topics: RoadmapTopic[]; allCount: number; masteredCount: number }>();

    for (const topic of allTopics) {
      const domainName = topic.category || "Core";
      let grp = groupMap.get(domainName);
      if (!grp) {
        grp = { domain: domainName, topics: [], allCount: 0, masteredCount: 0 };
        groupMap.set(domainName, grp);
        groups.push(grp);
      }
      grp.allCount += 1;
      const isDone = topic.status === "mastered" || topic.mastery_percentage >= 90;
      if (isDone) grp.masteredCount += 1;

      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "mastered" && isDone) ||
        (statusFilter === "in_progress" && topic.status === "in_progress") ||
        (statusFilter === "not_started" && !isDone && topic.status !== "in_progress");

      const matchesQuery =
        !q ||
        topic.title.toLowerCase().includes(q) ||
        domainName.toLowerCase().includes(q) ||
        (topic.description || "").toLowerCase().includes(q);

      if (matchesStatus && matchesQuery) {
        grp.topics.push(topic);
      }
    }

    return groups.filter((g) => g.topics.length > 0);
  }, [allTopics, searchQuery, statusFilter]);

  return (
    <div className="min-h-screen bg-background font-body text-on-surface antialiased">
      <AppSidebar />
      <AppHeader />

      <main className={`${sidebarOffsetClass} pt-16 min-h-screen`}>
        <div className="p-4 sm:p-6 lg:p-8 space-y-6">
          {/* My Plan Sub-Navigation Tabs */}
          <div className="flex items-center gap-2 pb-2 border-b border-slate-200/80 dark:border-white/10 text-xs">
            <Link
              href="/plan"
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 font-medium transition-colors"
            >
              Daily Study Plan
            </Link>
            <span className="px-3 py-1.5 rounded-lg bg-primary text-white font-semibold shadow-2xs">
              Career Roadmaps
            </span>
          </div>

          {/* Header */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-primary font-mono text-xs uppercase tracking-wider">
                <GitBranch className="w-4 h-4 text-tertiary" />
                Domain-Wise &amp; Topic-Wise Curriculum
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-on-surface">Career &amp; Tech Roadmaps</h1>
              <p className="text-xs sm:text-sm text-on-surface-variant max-w-2xl">
                Structured domain-by-domain and topic-by-topic learning paths aligned with your target role and interview goals.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="px-3 py-1.5 rounded-full bg-surface-container font-mono text-xs text-on-surface-variant border border-outline-variant/15">
                Target Role: <strong className="text-primary font-semibold">{user?.target_role || "AI Systems Engineer"}</strong>
              </span>
            </div>
          </div>

          {/* Roadmap Selection Tabs */}
          <div className="flex items-center gap-3 overflow-x-auto pb-2">
            {roadmaps.map((r) => {
              const isActive = activeRoadmap?.slug === r.slug || activeSlug === r.slug;
              const isRecommended = r.slug === recommendedSlug;
              const rMastered = r.topics?.filter((t) => t.status === "mastered" || t.mastery_percentage >= 90).length || 0;
              return (
                <button
                  key={r.id}
                  onClick={() => {
                    setActiveSlug(r.slug);
                    setCollapsedDomains({});
                  }}
                  className={`px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2.5 border transition-all shadow-xs flex-shrink-0 cursor-pointer ${
                    isActive
                      ? "bg-surface-container-high border-primary text-on-surface ring-1 ring-primary/30"
                      : "bg-surface-container-low border-outline-variant/15 text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
                  }`}
                >
                  <Network className={`w-4 h-4 ${isActive ? "text-primary" : "text-outline"}`} />
                  <span>{r.title}</span>
                  {isRecommended && (
                    <span className="px-1.5 py-0.5 rounded-md bg-primary/15 text-primary text-[10px] font-semibold">
                      For You
                    </span>
                  )}
                  <span className="px-1.5 py-0.2 rounded-full bg-surface-container-lowest font-mono text-[10px] text-outline">
                    {rMastered}/{r.topics?.length ?? 0}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Active Roadmap Container */}
          {activeRoadmap && (
            <div className="rounded-xl bg-surface-container border border-outline-variant/15 p-5 sm:p-6 space-y-6 shadow-sm">
              {/* Roadmap Header Summary */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between pb-5 border-b border-outline-variant/15 gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold text-on-surface tracking-tight">{activeRoadmap.title}</h2>
                    <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary font-mono text-[10px] uppercase font-semibold">
                      {activeRoadmap.category}
                    </span>
                    {activeRoadmap.slug === recommendedSlug && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 font-mono text-[10px] font-semibold flex items-center gap-1">
                        <Sparkles className="w-3 h-3" /> Recommended for Your Role
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-on-surface-variant max-w-2xl">
                    {activeRoadmap.description || "In-depth engineering curriculum designed to build production competence."}
                  </p>
                </div>

                {/* Progress Metric */}
                <div className="flex flex-wrap items-center gap-4 bg-surface-container-lowest px-4 py-3 rounded-xl border border-outline-variant/10">
                  <div className="space-y-0.5">
                    <span className="font-mono text-[10px] uppercase text-outline">Topics Mastered</span>
                    <div className="font-mono text-sm font-bold text-on-surface">
                      {masteredTopics} <span className="text-outline font-normal">/ {totalTopics}</span>
                    </div>
                  </div>
                  <div className="h-8 w-px bg-surface-container-highest" />
                  <div className="space-y-0.5">
                    <span className="font-mono text-[10px] uppercase text-outline">In Progress</span>
                    <div className="font-mono text-sm font-bold text-secondary">{inProgressTopics}</div>
                  </div>
                  <div className="h-8 w-px bg-surface-container-highest" />
                  <div className="space-y-0.5">
                    <span className="font-mono text-[10px] uppercase text-outline">Est. Total</span>
                    <div className="font-mono text-sm font-bold text-on-surface">{Math.round(totalEstimatedHours)}h</div>
                  </div>
                  <div className="h-8 w-px bg-surface-container-highest" />
                  <div className="space-y-1">
                    <div className="flex items-center justify-between font-mono text-xs gap-3">
                      <span className="text-outline">Mastery</span>
                      <span className="text-tertiary font-bold">{progressPct}%</span>
                    </div>
                    <div className="h-1.5 w-28 rounded-full bg-surface-container-high overflow-hidden">
                      <div className="h-full bg-tertiary transition-all" style={{ width: `${progressPct}%` }} />
                    </div>
                  </div>
                </div>
              </div>

              {/* Search & Status Filter Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-3.5 h-3.5 text-outline absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter by domain or topic (e.g., RAG, Graphs, Caching)..."
                    className="w-full h-9 pl-9 pr-3 rounded-xl bg-surface-container-low border border-outline-variant/15 text-xs text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { key: "all", label: "All" },
                      { key: "not_started", label: "Not Started" },
                      { key: "in_progress", label: "In Progress" },
                      { key: "mastered", label: "Mastered" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setStatusFilter(f.key)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                        statusFilter === f.key
                          ? "bg-primary text-white"
                          : "bg-surface-container-low text-on-surface-variant hover:text-on-surface border border-outline-variant/15"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Domain-Wise Grouped Topics */}
              <div className="space-y-4">
                {isLoading ? (
                  <div className="py-12 text-center text-outline font-mono text-xs">
                    Loading domain-wise curriculum...
                  </div>
                ) : domainGroups.length === 0 ? (
                  <div className="py-12 text-center text-outline font-mono text-xs">
                    No matching domains or topics found.
                  </div>
                ) : (
                  domainGroups.map((group, gIdx) => {
                    const isCollapsed = Boolean(collapsedDomains[group.domain]);
                    const domainPct =
                      group.allCount > 0 ? Math.round((group.masteredCount / group.allCount) * 100) : 0;

                    return (
                      <div
                        key={group.domain}
                        className="rounded-xl border border-outline-variant/15 bg-surface-container-low/60 overflow-hidden"
                      >
                        {/* Domain Header */}
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedDomains((prev) => ({
                              ...prev,
                              [group.domain]: !prev[group.domain],
                            }))
                          }
                          className="w-full px-4 py-3.5 bg-surface-container-low hover:bg-surface-container-high/70 flex flex-wrap items-center justify-between gap-3 transition-colors cursor-pointer text-left"
                        >
                          <div className="flex items-center gap-2.5">
                            {isCollapsed ? (
                              <ChevronRight className="w-4 h-4 text-outline" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-primary" />
                            )}
                            <Layers className="w-4 h-4 text-primary" />
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-[10px] uppercase text-outline">
                                  Domain {gIdx + 1}
                                </span>
                                <span className="text-outline text-[10px]">•</span>
                                <h3 className="text-sm font-bold text-on-surface">{group.domain}</h3>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-3">
                            <span className="font-mono text-[11px] text-on-surface-variant">
                              {group.masteredCount}/{group.allCount} mastered
                            </span>
                            <div className="h-1.5 w-20 rounded-full bg-surface-container-highest overflow-hidden hidden sm:block">
                              <div
                                className="h-full bg-tertiary transition-all"
                                style={{ width: `${domainPct}%` }}
                              />
                            </div>
                            <span className="font-mono text-[11px] font-bold text-tertiary w-9 text-right">
                              {domainPct}%
                            </span>
                          </div>
                        </button>

                        {/* Topics inside this Domain */}
                        {!isCollapsed && (
                          <div className="divide-y divide-outline-variant/10">
                            {group.topics.map((topic) => {
                              const isDone = topic.status === "mastered" || topic.mastery_percentage >= 90;
                              const isInProg = topic.status === "in_progress";
                              return (
                                <div
                                  key={topic.id}
                                  onClick={() => handleToggleTopic(topic.id, topic.status)}
                                  className={`p-4 transition-colors cursor-pointer flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                                    isDone
                                      ? "bg-surface-container-lowest/40 hover:bg-surface-container-low"
                                      : "hover:bg-surface-container-high/50"
                                  }`}
                                >
                                  <div className="flex items-start gap-3.5 min-w-0">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleToggleTopic(topic.id, topic.status);
                                      }}
                                      aria-label={`Toggle ${topic.title}`}
                                      className={`mt-0.5 w-5 h-5 rounded-md flex items-center justify-center transition-colors border flex-shrink-0 cursor-pointer ${
                                        isDone
                                          ? "bg-tertiary border-tertiary text-on-tertiary"
                                          : isInProg
                                          ? "border-secondary bg-secondary/15 text-secondary"
                                          : "border-outline text-transparent hover:border-primary"
                                      }`}
                                    >
                                      {isDone ? (
                                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                                      ) : isInProg ? (
                                        <PlayCircle className="w-3.5 h-3.5" />
                                      ) : (
                                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                                      )}
                                    </button>

                                    <div className="space-y-1 min-w-0">
                                      <h4
                                        className={`text-sm font-semibold text-on-surface ${
                                          isDone ? "line-through text-outline" : ""
                                        }`}
                                      >
                                        {topic.title}
                                      </h4>
                                      {topic.description && (
                                        <p className="text-xs text-on-surface-variant max-w-2xl">
                                          {topic.description}
                                        </p>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2.5 self-end md:self-auto flex-shrink-0">
                                    <div className="flex items-center gap-1 font-mono text-xs text-outline">
                                      <Clock className="w-3.5 h-3.5" />
                                      <span>{topic.estimated_hours || 4}h</span>
                                    </div>

                                    {!isDone && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleSetTopicStatus(
                                            topic.id,
                                            isInProg ? "not_started" : "in_progress"
                                          );
                                        }}
                                        className={`px-2.5 py-1 rounded-full font-mono text-[10px] font-medium cursor-pointer transition-colors ${
                                          isInProg
                                            ? "bg-secondary/15 text-secondary border border-secondary/30"
                                            : "bg-surface-container-high text-outline hover:text-on-surface"
                                        }`}
                                      >
                                        {isInProg ? "In Progress" : "Start Topic"}
                                      </button>
                                    )}

                                    {isDone && (
                                      <span className="px-2.5 py-1 rounded-full font-mono text-[10px] font-medium bg-tertiary/15 text-tertiary">
                                        Mastered
                                      </span>
                                    )}

                                    <Link
                                      href={`/coach?prompt=${encodeURIComponent(
                                        `Teach me "${topic.title}" (${group.domain}) with key concepts, intuition, and interview takeaways.`
                                      )}`}
                                      onClick={(e) => e.stopPropagation()}
                                      className="px-2.5 py-1 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary text-[11px] font-semibold flex items-center gap-1 transition-colors"
                                    >
                                      <BookOpen className="w-3 h-3" />
                                      <span>Study</span>
                                    </Link>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
