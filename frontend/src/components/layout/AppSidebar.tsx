"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  CalendarCheck,
  Code2,
  Sparkles,
  TrendingUp,
  Settings,
  X,
  BookMarked,
  Map,
  Timer,
  Terminal,
  Target,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useLayout } from "@/context/LayoutContext";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  isActive: (pathname: string) => boolean;
  badge?: string;
  badgeTone?: "purple" | "cyan";
}

export function AppSidebar() {
  const pathname = usePathname();
  const { user, isAuthenticated } = useAuth();
  const { mobileSidebarOpen, setMobileSidebarOpen } = useLayout();

  const navigationItems: NavItem[] = [
    {
      label: "Home",
      href: "/",
      icon: LayoutDashboard,
      isActive: (path) => path === "/",
    },
    {
      label: "My Plan",
      href: "/plan",
      icon: CalendarCheck,
      isActive: (path) => path.startsWith("/plan"),
    },
    {
      label: "CodeLab",
      href: "/codelab",
      icon: Terminal,
      isActive: (path) => path.startsWith("/codelab"),
      badge: "New",
      badgeTone: "cyan",
    },
    {
      label: "Coding Insights",
      href: "/insights",
      icon: TrendingUp,
      isActive: (path) => path.startsWith("/insights"),
    },
    {
      label: "Practice",
      href: "/leetcode",
      icon: Code2,
      isActive: (path) => path.startsWith("/leetcode"),
    },
    {
      label: "Roadmaps",
      href: "/roadmaps",
      icon: Map,
      isActive: (path) => path.startsWith("/roadmaps"),
    },
    {
      label: "Study Coach",
      href: "/coach",
      icon: Sparkles,
      isActive: (path) => path.startsWith("/coach"),
      badge: "AI",
      badgeTone: "purple",
    },
    {
      label: "Resources",
      href: "/resources",
      icon: BookMarked,
      isActive: (path) => path.startsWith("/resources"),
    },
    {
      label: "My Progress",
      href: "/analytics",
      icon: TrendingUp,
      isActive: (path) => path.startsWith("/analytics"),
    },
  ];

  const workspaceItems: NavItem[] = [
    {
      label: "Focus Sessions",
      href: "/focus",
      icon: Timer,
      isActive: (path) => path.startsWith("/focus"),
    },
    {
      label: "Goals",
      href: "/onboarding",
      icon: Target,
      isActive: (path) => path.startsWith("/onboarding"),
    },
  ];

  const getInitials = (name?: string) => {
    if (!name) return "SP";
    const parts = name.trim().split(" ");
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return name.slice(0, 2).toUpperCase();
  };

  const renderNavLink = (item: NavItem) => {
    const Icon = item.icon;
    const active = item.isActive(pathname);
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={() => setMobileSidebarOpen(false)}
        className={`flex items-center justify-between px-3 py-2 rounded-xl text-[13px] transition-all duration-150 ${
          active
            ? "bg-gradient-to-r from-violet-600 to-indigo-600 text-white font-semibold shadow-sm shadow-violet-600/25"
            : "text-slate-600 dark:text-slate-300/90 hover:bg-slate-100/90 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white font-medium"
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <Icon
            className={`w-4 h-4 flex-shrink-0 ${
              active ? "text-white" : "text-slate-400 dark:text-slate-400"
            }`}
          />
          <span className="truncate">{item.label}</span>
        </div>
        {item.badge && (
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono font-semibold leading-none ${
              active
                ? "bg-white/20 text-white"
                : item.badgeTone === "cyan"
                ? "bg-sky-500/15 text-sky-600 dark:bg-sky-400/15 dark:text-sky-300 border border-sky-500/20"
                : "bg-violet-500/15 text-violet-600 dark:bg-violet-400/20 dark:text-violet-200 border border-violet-500/20"
            }`}
          >
            {item.badge}
          </span>
        )}
      </Link>
    );
  };

  const sidebarContent = (
    <div className="flex flex-col h-full justify-between">
      <div className="flex flex-col flex-1 min-h-0">
        {/* Brand Header */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200/80 dark:border-white/[0.07]">
          <Link
            href="/"
            onClick={() => setMobileSidebarOpen(false)}
            className="flex items-center gap-2.5 group"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-600 via-purple-600 to-indigo-600 text-white flex items-center justify-center font-bold text-sm shadow-md shadow-violet-600/25 tracking-tight group-hover:scale-105 transition-transform">
              SP
            </div>
            <div>
              <span className="font-bold text-[15px] tracking-tight text-slate-900 dark:text-white block leading-tight">
                StudyPilot AI
              </span>
              <span className="block text-[10px] text-slate-400 dark:text-slate-400/90 font-medium mt-0.5">
                Learn · Practice · Plan · Grow
              </span>
            </div>
          </Link>

          {/* Close button on mobile */}
          <button
            onClick={() => setMobileSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:text-slate-400 dark:hover:text-white"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Primary Navigation Links */}
        <div className="overflow-y-auto flex-1 px-3 py-4 space-y-5">
          <div>
            <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500 font-mono">
              Navigation
            </div>
            <nav className="space-y-1">
              {navigationItems.map(renderNavLink)}
            </nav>
          </div>

          <div>
            <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500 font-mono">
              My Workspace
            </div>
            <nav className="space-y-1">
              {workspaceItems.map(renderNavLink)}
            </nav>
          </div>
        </div>
      </div>

      {/* User & Settings Footer */}
      <div className="p-3 border-t border-slate-200/80 dark:border-white/[0.07] bg-slate-50/70 dark:bg-white/[0.02]">
        {isAuthenticated && user ? (
          <div className="flex items-center justify-between p-2 rounded-xl bg-white/80 dark:bg-[#111525]/90 border border-slate-200/70 dark:border-white/[0.07] hover:border-violet-500/30 transition-colors">
            <Link
              href="/onboarding"
              onClick={() => setMobileSidebarOpen(false)}
              className="flex items-center gap-2.5 min-w-0 flex-1"
            >
              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-violet-600/20 to-indigo-600/20 text-violet-700 dark:text-violet-200 flex items-center justify-center text-xs font-bold ring-1 ring-violet-500/30 flex-shrink-0">
                {getInitials(user.full_name)}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {user.full_name}
                </div>
                <div className="text-[10px] text-slate-400 dark:text-slate-400 truncate">
                  {user.target_role || (user.account_type === "student" ? "Student" : "Professional")}
                </div>
              </div>
            </Link>

            <div className="flex items-center gap-0.5">
              <Link
                href="/settings"
                onClick={() => setMobileSidebarOpen(false)}
                title="Settings"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:text-slate-400 dark:hover:text-white transition-colors"
              >
                <Settings className="w-4 h-4" />
              </Link>
            </div>
          </div>
        ) : (
          <Link
            href="/login"
            onClick={() => setMobileSidebarOpen(false)}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:opacity-95 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition-all"
          >
            Sign In / Register
          </Link>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:flex fixed left-0 top-0 h-full w-64 bg-white/95 dark:bg-[#0a0d19]/95 backdrop-blur-xl z-40 flex-col justify-between border-r border-slate-200/80 dark:border-white/[0.07]">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileSidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full bg-white dark:bg-[#0a0d19] shadow-2xl border-r border-slate-200 dark:border-white/10 animate-in slide-in-from-left duration-200">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
}
