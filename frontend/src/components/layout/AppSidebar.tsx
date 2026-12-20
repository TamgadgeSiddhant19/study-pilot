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
  Terminal,
  Target,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useLayout } from "@/context/LayoutContext";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  isActive: (pathname: string) => boolean;
}

export function AppSidebar() {
  const pathname = usePathname();
  const { user, isAuthenticated } = useAuth();
  const {
    mobileSidebarOpen,
    setMobileSidebarOpen,
    sidebarCollapsed,
    toggleSidebarCollapsed,
  } = useLayout();

  const mainMenuItems: NavItem[] = [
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
      isActive: (path) => path.startsWith("/codelab") || path.startsWith("/leetcode"),
    },
    {
      label: "Coding Insights",
      href: "/insights",
      icon: Code2,
      isActive: (path) => path.startsWith("/insights"),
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
      label: "Goals & Focus",
      href: "/focus",
      icon: Target,
      isActive: (path) => path.startsWith("/focus") || path.startsWith("/onboarding"),
    },
  ];

  const getInitials = (name?: string) => {
    if (!name) return "SP";
    const parts = name.trim().split(" ");
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return name.slice(0, 2).toUpperCase();
  };

  const renderNavLink = (item: NavItem, isMobile = false) => {
    const Icon = item.icon;
    const active = item.isActive(pathname);
    const collapsed = !isMobile && sidebarCollapsed;

    return (
      <Link
        key={item.href}
        href={item.href}
        title={collapsed ? item.label : undefined}
        onClick={() => setMobileSidebarOpen(false)}
        className={`group relative flex items-center ${
          collapsed ? "justify-center px-2 py-2.5" : "justify-start gap-3 px-3 py-2"
        } rounded-xl text-[13px] transition-all duration-150 ${
          active
            ? "bg-gradient-to-r from-violet-600 to-indigo-600 text-white font-semibold shadow-sm shadow-violet-600/25"
            : "text-slate-600 dark:text-slate-300/90 hover:bg-slate-100/90 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white font-medium"
        }`}
      >
        <Icon
          className={`w-4 h-4 flex-shrink-0 ${
            active ? "text-white" : "text-slate-400 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-white"
          }`}
        />
        {!collapsed && <span className="truncate">{item.label}</span>}

        {collapsed && (
          <span
            role="tooltip"
            className="pointer-events-none absolute left-full ml-3 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-[#171c2e] text-white text-[11px] font-medium whitespace-nowrap opacity-0 translate-x-[-4px] group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150 shadow-lg border border-white/10 z-50"
          >
            {item.label}
          </span>
        )}
      </Link>
    );
  };

  const renderSidebarBody = (isMobile: boolean) => {
    const collapsed = !isMobile && sidebarCollapsed;

    return (
      <div className="flex flex-col h-full justify-between">
        <div className="flex flex-col flex-1 min-h-0">
          {/* Brand Header + Collapse Toggle */}
          <div
            className={`h-16 flex items-center border-b border-slate-200/80 dark:border-white/[0.07] ${
              collapsed ? "justify-center px-2" : "justify-between px-4"
            }`}
          >
            {!collapsed && (
              <Link
                href="/"
                onClick={() => setMobileSidebarOpen(false)}
                className="flex items-center gap-2.5 group min-w-0"
              >
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-600 via-purple-600 to-indigo-600 text-white flex items-center justify-center font-bold text-sm shadow-md shadow-violet-600/25 tracking-tight group-hover:scale-105 transition-transform flex-shrink-0">
                  SP
                </div>
                <div className="min-w-0">
                  <span className="font-bold text-[15px] tracking-tight text-slate-900 dark:text-white block leading-tight truncate">
                    StudyPilot AI
                  </span>
                  <span className="block text-[10px] text-slate-400 dark:text-slate-400/90 font-medium mt-0.5 truncate">
                    Learn · Practice · Plan · Grow
                  </span>
                </div>
              </Link>
            )}

            {collapsed && (
              <button
                type="button"
                onClick={toggleSidebarCollapsed}
                title="Expand sidebar"
                aria-label="Expand sidebar"
                className="hidden lg:flex w-10 h-10 rounded-xl bg-gradient-to-br from-violet-600 via-purple-600 to-indigo-600 text-white items-center justify-center font-bold text-sm shadow-md shadow-violet-600/25 hover:scale-105 transition-transform cursor-pointer group relative"
              >
                <PanelLeftOpen className="w-4 h-4" />
                <span
                  role="tooltip"
                  className="pointer-events-none absolute left-full ml-3 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-[#171c2e] text-white text-[11px] font-medium whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity shadow-lg border border-white/10 z-50"
                >
                  Expand sidebar
                </span>
              </button>
            )}

            {!collapsed && !isMobile && (
              <button
                type="button"
                onClick={toggleSidebarCollapsed}
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
                className="hidden lg:flex p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            )}

            {isMobile && (
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(false)}
                className="lg:hidden p-2 rounded-lg text-slate-400 hover:text-slate-600 dark:text-slate-400 dark:hover:text-white"
                aria-label="Close sidebar"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Primary Navigation Links */}
          <div className={`overflow-y-auto overflow-x-visible flex-1 py-4 space-y-5 ${collapsed ? "px-2" : "px-3"}`}>
            <div>
              {!collapsed ? (
                <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500 font-mono">
                  Main Menu
                </div>
              ) : (
                <div className="mx-auto w-6 h-px bg-slate-200 dark:bg-white/10 mb-2" />
              )}
              <nav className="space-y-1">
                {mainMenuItems.map((item) => renderNavLink(item, isMobile))}
              </nav>
            </div>

            <div>
              {!collapsed ? (
                <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500 font-mono">
                  Your Workspace
                </div>
              ) : (
                <div className="mx-auto w-6 h-px bg-slate-200 dark:bg-white/10 mb-2" />
              )}
              <nav className="space-y-1">
                {workspaceItems.map((item) => renderNavLink(item, isMobile))}
              </nav>
            </div>
          </div>
        </div>

        {/* User & Settings Footer */}
        <div
          className={`border-t border-slate-200/80 dark:border-white/[0.07] bg-slate-50/70 dark:bg-white/[0.02] ${
            collapsed ? "p-2" : "p-3"
          }`}
        >
          {isAuthenticated && user ? (
            collapsed ? (
              <div className="flex flex-col items-center gap-2">
                <Link
                  href="/onboarding"
                  title={`${user.full_name} — Profile & Goals`}
                  className="w-9 h-9 rounded-full bg-gradient-to-br from-violet-600/20 to-indigo-600/20 text-violet-700 dark:text-violet-200 flex items-center justify-center text-xs font-bold ring-1 ring-violet-500/30 hover:ring-violet-400 transition-all"
                >
                  {getInitials(user.full_name)}
                </Link>
                <Link
                  href="/settings"
                  title="Settings"
                  className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/[0.06] transition-colors"
                >
                  <Settings className="w-4 h-4" />
                </Link>
              </div>
            ) : (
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

                <Link
                  href="/settings"
                  onClick={() => setMobileSidebarOpen(false)}
                  title="Settings"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:text-slate-400 dark:hover:text-white transition-colors"
                >
                  <Settings className="w-4 h-4" />
                </Link>
              </div>
            )
          ) : (
            <Link
              href="/login"
              onClick={() => setMobileSidebarOpen(false)}
              title={collapsed ? "Sign In / Register" : undefined}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:opacity-95 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition-all"
            >
              {collapsed ? "In" : "Sign In / Register"}
            </Link>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside
        className={`hidden lg:flex fixed left-0 top-0 h-full ${
          sidebarCollapsed ? "w-[76px]" : "w-64"
        } bg-white/95 dark:bg-[#0a0d19]/95 backdrop-blur-xl z-40 flex-col justify-between border-r border-slate-200/80 dark:border-white/[0.07] transition-all duration-200 ease-in-out`}
      >
        {renderSidebarBody(false)}
      </aside>

      {/* Mobile & Tablet Slide-In Drawer */}
      {mobileSidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full bg-white dark:bg-[#0a0d19] shadow-2xl border-r border-slate-200 dark:border-white/10 animate-in slide-in-from-left duration-200">
            {renderSidebarBody(true)}
          </div>
        </div>
      )}
    </>
  );
}
