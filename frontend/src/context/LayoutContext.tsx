"use client";

import React, { createContext, useContext, useState, useCallback, useEffect } from "react";

const SIDEBAR_STORAGE_KEY = "studypilot_sidebar_collapsed";

interface LayoutContextType {
  mobileSidebarOpen: boolean;
  setMobileSidebarOpen: (open: boolean) => void;
  toggleMobileSidebar: () => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebarCollapsed: () => void;
  sidebarOffsetClass: string;
  quickTaskModalOpen: boolean;
  setQuickTaskModalOpen: (open: boolean) => void;
  openQuickTask: () => void;
  closeQuickTask: () => void;
}

const LayoutContext = createContext<LayoutContextType | undefined>(undefined);

export function LayoutProvider({ children }: { children: React.ReactNode }) {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsedState] = useState(false);
  const [quickTaskModalOpen, setQuickTaskModalOpen] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved === "true") {
        setSidebarCollapsedState(true);
      }
    } catch {
      // Ignore storage errors in restricted environments
    }
  }, []);

  const setSidebarCollapsed = useCallback((collapsed: boolean) => {
    setSidebarCollapsedState(collapsed);
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsedState((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const toggleMobileSidebar = useCallback(() => {
    setMobileSidebarOpen((prev) => !prev);
  }, []);

  const openQuickTask = useCallback(() => {
    setQuickTaskModalOpen(true);
  }, []);

  const closeQuickTask = useCallback(() => {
    setQuickTaskModalOpen(false);
  }, []);

  const sidebarOffsetClass = sidebarCollapsed
    ? "lg:pl-[76px] pl-0 transition-all duration-200 ease-in-out"
    : "lg:pl-64 pl-0 transition-all duration-200 ease-in-out";

  return (
    <LayoutContext.Provider
      value={{
        mobileSidebarOpen,
        setMobileSidebarOpen,
        toggleMobileSidebar,
        sidebarCollapsed,
        setSidebarCollapsed,
        toggleSidebarCollapsed,
        sidebarOffsetClass,
        quickTaskModalOpen,
        setQuickTaskModalOpen,
        openQuickTask,
        closeQuickTask,
      }}
    >
      {children}
    </LayoutContext.Provider>
  );
}

export function useLayout() {
  const context = useContext(LayoutContext);
  if (!context) {
    throw new Error("useLayout must be used within a LayoutProvider");
  }
  return context;
}
