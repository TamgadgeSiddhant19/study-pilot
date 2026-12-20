"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Menu,
  Search,
  Plus,
  Moon,
  Sun,
  LogOut,
  User as UserIcon,
  Settings,
} from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import { useAuth } from "@/context/AuthContext";
import { useLayout } from "@/context/LayoutContext";
import { StreakCalendarPopover } from "@/components/layout/StreakCalendarPopover";
import { FocusTimerControl } from "@/components/timer/FocusTimerControl";

interface AppHeaderProps {
  title?: string;
  onAddTaskClick?: () => void;
  onLogSolvedClick?: () => void;
}

export function AppHeader({ title, onAddTaskClick }: AppHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const { user, logout, isAuthenticated } = useAuth();
  const { toggleMobileSidebar, openQuickTask, sidebarCollapsed } = useLayout();
  const [searchVal, setSearchVal] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Derive readable title if not passed (visible on mobile / subpages)
  const getPageTitle = () => {
    if (title) return title;
    if (pathname === "/") return "Dashboard";
    if (pathname.startsWith("/plan")) return "My Study Plan";
    if (pathname.startsWith("/roadmaps")) return "Roadmaps";
    if (pathname.startsWith("/leetcode")) return "Practice";
    if (pathname.startsWith("/codelab")) return "CodeLab";
    if (pathname.startsWith("/resources")) return "Resources";
    if (pathname.startsWith("/coach")) return "AI Study Coach";
    if (pathname.startsWith("/insights")) return "Coding Insights";
    if (pathname.startsWith("/analytics")) return "My Progress";
    if (pathname.startsWith("/focus")) return "Goals & Focus";
    if (pathname.startsWith("/settings")) return "Settings";
    if (pathname.startsWith("/onboarding")) return "Goals & Focus";
    return "Dashboard";
  };

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchVal.trim();
    if (!q) return;
    router.push(`/coach?prompt=${encodeURIComponent(q)}`);
    setSearchVal("");
    searchInputRef.current?.blur();
  };

  const getInitials = (name?: string) => {
    if (!name) return "SP";
    const parts = name.trim().split(" ");
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return name.slice(0, 2).toUpperCase();
  };

  return (
    <header
      className={`fixed top-0 left-0 ${
        sidebarCollapsed ? "lg:left-[76px]" : "lg:left-64"
      } right-0 h-16 bg-white/85 dark:bg-[#080b16]/85 backdrop-blur-xl z-30 flex items-center justify-between gap-3 px-4 sm:px-6 lg:px-8 border-b border-slate-200/80 dark:border-white/[0.07] transition-all duration-200 ease-in-out`}
    >
      {/* Left: Mobile hamburger + Search */}
      <div className="flex items-center gap-3 flex-1 min-w-0">
        <button
          onClick={toggleMobileSidebar}
          className="lg:hidden p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors flex-shrink-0"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Mobile page title */}
        <span className="md:hidden text-sm font-semibold text-slate-900 dark:text-white truncate">
          {getPageTitle()}
        </span>

        {/* Search input */}
        <form onSubmit={handleSearchSubmit} className="hidden md:flex flex-1 max-w-md">
          <div className="relative w-full flex items-center">
            <Search className="absolute left-3.5 w-3.5 h-3.5 text-slate-400 dark:text-slate-400 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              placeholder="Search topics, problems, notes or ask StudyPilot..."
              value={searchVal}
              onChange={(e) => setSearchVal(e.target.value)}
              className="w-full h-9 pl-9 pr-14 rounded-xl bg-slate-100/80 dark:bg-[#111525]/90 border border-slate-200/90 dark:border-white/[0.08] text-xs text-slate-800 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-violet-500/60 focus:border-violet-500/50 focus:bg-white dark:focus:bg-[#14192b] transition-all"
            />
            <kbd className="absolute right-2.5 px-1.5 py-0.5 rounded-md text-[10px] bg-white dark:bg-white/[0.07] border border-slate-200/80 dark:border-white/10 text-slate-500 dark:text-slate-400 font-mono">
              Ctrl K
            </kbd>
          </div>
        </form>
      </div>

      {/* Right: Actions */}
      <div className="flex items-center gap-2 flex-shrink-0">
        {/* Global Focus Timer Control */}
        <FocusTimerControl />

        {/* Quick Add Task button */}
        <button
          onClick={onAddTaskClick || openQuickTask}
          className="h-9 px-3.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm shadow-violet-600/25 transition-all cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Add Task</span>
        </button>

        {/* Theme Toggle */}
        <button
          onClick={toggleTheme}
          aria-label="Toggle theme"
          title={`Switch to ${theme === "dark" ? "Light" : "Dark"} mode`}
          className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-300 bg-slate-100/80 dark:bg-[#111525]/90 border border-slate-200/80 dark:border-white/[0.07] hover:bg-slate-200/70 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
        >
          {theme === "dark" ? (
            <Sun className="w-4 h-4 text-amber-400" />
          ) : (
            <Moon className="w-4 h-4 text-slate-600" />
          )}
        </button>

        {/* Active Study Streak / Notifications Popover */}
        <StreakCalendarPopover />

        {/* User Menu */}
        {isAuthenticated && user ? (
          <div className="relative pl-0.5" ref={menuRef}>
            <button
              onClick={() => setMenuOpen(!menuOpen)}
              className="w-9 h-9 rounded-full bg-gradient-to-br from-violet-600/20 to-indigo-600/20 text-violet-700 dark:text-violet-200 flex items-center justify-center text-xs font-bold ring-1 ring-slate-200 dark:ring-violet-500/30 hover:ring-violet-500 cursor-pointer transition-all"
              title={user.full_name || user.email}
            >
              {getInitials(user.full_name)}
            </button>

            {menuOpen && (
              <div className="absolute right-0 mt-2 w-56 rounded-2xl bg-white dark:bg-[#14192b] border border-slate-200 dark:border-white/10 shadow-2xl py-1.5 z-50 animate-in fade-in slide-in-from-top-1 duration-150">
                <div className="px-3.5 py-2 border-b border-slate-100 dark:border-white/10">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {user.full_name}
                  </div>
                  <div className="text-[11px] text-slate-400 dark:text-slate-400 truncate">
                    {user.email}
                  </div>
                </div>

                <div className="py-1">
                  <Link
                    href="/onboarding"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2 px-3.5 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
                  >
                    <UserIcon className="w-3.5 h-3.5 text-slate-400" />
                    <span>Learning Profile</span>
                  </Link>

                  <Link
                    href="/settings"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2 px-3.5 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
                  >
                    <Settings className="w-3.5 h-3.5 text-slate-400" />
                    <span>Preferences & Goals</span>
                  </Link>

                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      logout();
                    }}
                    className="w-full flex items-center gap-2 px-3.5 py-2 text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors text-left cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <Link
            href="/login"
            className="h-9 px-3.5 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-800 dark:text-white text-xs font-semibold flex items-center transition-all"
          >
            Sign In
          </Link>
        )}
      </div>
    </header>
  );
}
