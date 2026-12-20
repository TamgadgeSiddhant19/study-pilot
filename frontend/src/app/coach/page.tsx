"use client";

import React, { useEffect, useState, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { AppHeader } from "@/components/layout/AppHeader";
import { useAuth } from "@/context/AuthContext";
import { useLayout } from "@/context/LayoutContext";
import {
  Sparkles,
  Bot,
  Send,
  RotateCcw,
  CheckCircle2,
  Calendar,
  ArrowRight,
  Loader2,
  User,
  Plus,
  FileText,
  BookOpen,
  AlertCircle,
  ExternalLink,
  X,
  Paperclip,
  Upload,
  Copy,
  Check,
  GraduationCap,
  HelpCircle,
  Trash2,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  getCoachConversations,
  sendCoachMessage,
  generateCoachPlan,
  applyCoachPlan,
  resetCoachContext,
  confirmActionProposal,
  rejectActionProposal,
  getDocuments,
  uploadDocument,
  deleteDocument,
  CoachMessage,
  StructuredPlan,
  ActionProposal,
  RAGSource,
  DocumentItem,
} from "@/lib/api";
import { FormattedMessage } from "@/components/coach/FormattedMessage";

const SUGGESTED_PROMPTS = [
  { label: "Plan my week", prompt: "Plan my study schedule for this week based on my target role." },
  { label: "What should I study next?", prompt: "What should I focus on studying next today?" },
  { label: "Help me revise", prompt: "Help me revise key concepts from my recent study topics." },
  { label: "Explain a concept", prompt: "Can you explain dynamic programming memoization with an intuitive analogy?" },
];

function CoachChat() {
  const { user, loading: authLoading } = useAuth();
  const { sidebarOffsetClass } = useLayout();
  const searchParams = useSearchParams();
  const initialPrompt = searchParams.get("prompt");

  const [messages, setMessages] = useState<CoachMessage[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<number | undefined>(undefined);
  const [inputMsg, setInputMsg] = useState("");
  const [sending, setSending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [responsePreference, setResponsePreference] = useState<"balanced" | "concise" | "step_by_step">("balanced");
  const [knowledgeScope, setKnowledgeScope] = useState<"both" | "documents" | "general">("both");
  const [lastError, setLastError] = useState<{ message: string; failedPrompt: string } | null>(null);
  const [selectedCitation, setSelectedCitation] = useState<RAGSource | null>(null);

  // Plan generation modal / confirmation
  const [generatedPlan, setGeneratedPlan] = useState<StructuredPlan | null>(null);
  const [applyingPlan, setApplyingPlan] = useState(false);
  const [planApplied, setPlanApplied] = useState(false);

  // Proposal confirmation state
  const [actionStates, setActionStates] = useState<Record<number, "pending" | "confirming" | "confirmed" | "rejected">>({});
  const [agentStatusIdx, setAgentStatusIdx] = useState(0);

  const handleConfirmProposal = async (proposalId: number) => {
    setActionStates((prev) => ({ ...prev, [proposalId]: "confirming" }));
    try {
      await confirmActionProposal(proposalId);
      setActionStates((prev) => ({ ...prev, [proposalId]: "confirmed" }));
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("task-created"));
        window.dispatchEvent(new CustomEvent("studypilot-data-changed"));
      }
    } catch (err: any) {
      alert(err?.message || "Failed to confirm action proposal");
      setActionStates((prev) => ({ ...prev, [proposalId]: "pending" }));
    }
  };

  const handleRejectProposal = async (proposalId: number) => {
    try {
      await rejectActionProposal(proposalId);
      setActionStates((prev) => ({ ...prev, [proposalId]: "rejected" }));
    } catch (err) {
      console.error("Failed to reject proposal:", err);
    }
  };

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const initialPromptHandledRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  type AttachedDoc = {
    localId: string;
    documentId?: number;
    filename: string;
    fileSize: number;
    status: "processing" | "ready" | "failed";
    error?: string;
  };

  const [attachments, setAttachments] = useState<AttachedDoc[]>([]);

  const AGENT_STATUS_STEPS = attachments.some((a) => a.status === "ready")
    ? [
        "Reading your attached PDF...",
        "Retrieving relevant passages via vector search...",
        "Cross-checking facts & citations...",
        "Synthesizing a clear, grounded answer...",
      ]
    : [
        "Understanding your question...",
        "Checking your study context & progress...",
        "Reasoning through the best approach...",
        "Drafting a clear, structured response...",
      ];

  useEffect(() => {
    if (!sending) {
      setAgentStatusIdx(0);
      return;
    }
    const timer = setInterval(() => {
      setAgentStatusIdx((prev) => (prev + 1) % AGENT_STATUS_STEPS.length);
    }, 1200);
    return () => clearInterval(timer);
  }, [sending]);
  const [libraryDocs, setLibraryDocs] = useState<DocumentItem[]>([]);
  const [showLibraryPicker, setShowLibraryPicker] = useState(false);
  const [isDraggingPdf, setIsDraggingPdf] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<number | null>(null);
  const [expandedSources, setExpandedSources] = useState<Record<number, boolean>>({});

  const handleCopyMessage = async (msgId: number, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(msgId);
      setTimeout(() => setCopiedMsgId((prev) => (prev === msgId ? null : prev)), 1800);
    } catch {}
  };

  const handleDeleteSavedDoc = async (docId: number) => {
    try {
      await deleteDocument(docId);
      setAttachments((prev) => prev.filter((a) => a.documentId !== docId));
      setLibraryDocs((prev) => prev.filter((d) => d.id !== docId));
    } catch (err) {
      console.error("Failed to delete document:", err);
    }
  };

  const formatFileSize = (bytes: number) => {
    if (!bytes || bytes <= 0) return "0 B";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const loadUserDocuments = async () => {
    if (!user) {
      setLibraryDocs([]);
      return;
    }
    try {
      const res = await getDocuments();
      setLibraryDocs(res.documents.filter((d) => d.content_type === "application/pdf" || d.filename.toLowerCase().endsWith(".pdf")).filter((d) => d.processing_status === "ready"));
    } catch {
      setLibraryDocs([]);
    }
  };

  const handlePdfFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    if (!user) {
      setLastError({
        message: "Please sign in to upload PDF study materials.",
        failedPrompt: inputMsg.trim(),
      });
      return;
    }

    const MAX_CLIENT_BYTES = 15 * 1024 * 1024;
    for (const file of files) {
      const localId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const isPdfExt = file.name.toLowerCase().endsWith(".pdf");
      const isPdfMime = !file.type || file.type === "application/pdf" || file.type === "application/octet-stream";

      if (!isPdfExt || !isPdfMime) {
        setAttachments((prev) => [
          ...prev,
          {
            localId,
            filename: file.name,
            fileSize: file.size,
            status: "failed",
            error: "Only PDF (.pdf) files are supported.",
          },
        ]);
        continue;
      }

      if (file.size === 0) {
        setAttachments((prev) => [
          ...prev,
          {
            localId,
            filename: file.name,
            fileSize: file.size,
            status: "failed",
            error: "The selected PDF file is empty.",
          },
        ]);
        continue;
      }

      if (file.size > MAX_CLIENT_BYTES) {
        setAttachments((prev) => [
          ...prev,
          {
            localId,
            filename: file.name,
            fileSize: file.size,
            status: "failed",
            error: "PDF exceeds the 15 MB upload limit.",
          },
        ]);
        continue;
      }

      setAttachments((prev) => [
        ...prev,
        {
          localId,
          filename: file.name,
          fileSize: file.size,
          status: "processing",
        },
      ]);

      try {
        const uploaded = await uploadDocument(file);
        const ready = uploaded.processing_status === "ready";
        setAttachments((prev) =>
          prev.map((item) =>
            item.localId === localId
              ? {
                  ...item,
                  documentId: uploaded.id,
                  filename: uploaded.filename || file.name,
                  fileSize: uploaded.file_size_bytes || file.size,
                  status: ready ? "ready" : "failed",
                  error: ready ? undefined : uploaded.error_message || "PDF processing failed.",
                }
              : item
          )
        );
        if (ready) {
          loadUserDocuments();
        }
      } catch (err: any) {
        setAttachments((prev) =>
          prev.map((item) =>
            item.localId === localId
              ? {
                  ...item,
                  status: "failed",
                  error: err?.message || "Failed to upload PDF.",
                }
              : item
          )
        );
      }
    }
  };

  const handleRemoveAttachment = (localId: string) => {
    setAttachments((prev) => prev.filter((item) => item.localId !== localId));
  };

  const handleToggleLibraryDoc = (doc: DocumentItem) => {
    setAttachments((prev) => {
      const existing = prev.find((item) => item.documentId === doc.id);
      if (existing) {
        return prev.filter((item) => item.documentId !== doc.id);
      }
      return [
        ...prev,
        {
          localId: `lib-${doc.id}`,
          documentId: doc.id,
          filename: doc.filename,
          fileSize: doc.file_size_bytes,
          status: "ready",
        },
      ];
    });
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const loadConversations = async () => {
    setLastError(null);
    setSelectedCitation(null);
    if (!user) {
      setMessages([]);
      setActiveConversationId(undefined);
      setGeneratedPlan(null);
      setPlanApplied(false);
      setActionStates({});
      setLoadingHistory(false);
      return;
    }
    try {
      setLoadingHistory(true);
      const convs = await getCoachConversations();
      if (convs && convs.length > 0) {
        setActiveConversationId(convs[0].id);
        if (convs[0].messages && convs[0].messages.length > 0) {
          setMessages(convs[0].messages);
        } else {
          setMessages([]);
        }
      } else {
        setActiveConversationId(undefined);
        setMessages([]);
      }
    } catch (err) {
      console.error("Failed to load coach messages:", err);
      setMessages([]);
      setActiveConversationId(undefined);
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (!authLoading) {
      loadConversations();
      loadUserDocuments();
    }
  }, [user?.id, authLoading]);

  useEffect(() => {
    const handleAuthChange = () => {
      initialPromptHandledRef.current = null;
      setLastError(null);
      setAttachments([]);
      loadConversations();
      loadUserDocuments();
    };
    const handleLogout = () => {
      initialPromptHandledRef.current = null;
      setLastError(null);
      setMessages([]);
      setActiveConversationId(undefined);
      setGeneratedPlan(null);
      setPlanApplied(false);
      setActionStates({});
      setAttachments([]);
      setLibraryDocs([]);
      setShowLibraryPicker(false);
    };

    window.addEventListener("studypilot-user-changed", handleAuthChange);
    window.addEventListener("studypilot-logout", handleLogout);
    return () => {
      window.removeEventListener("studypilot-user-changed", handleAuthChange);
      window.removeEventListener("studypilot-logout", handleLogout);
    };
  }, [user?.id]);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Handle incoming query param prompt only after auth & history settle for the signed-in user
  useEffect(() => {
    if (
      initialPrompt &&
      !authLoading &&
      !loadingHistory &&
      user &&
      !sending &&
      messages.length === 0 &&
      initialPromptHandledRef.current !== `${user.id}:${initialPrompt}`
    ) {
      initialPromptHandledRef.current = `${user.id}:${initialPrompt}`;
      executeSendMessage(initialPrompt);
    }
  }, [initialPrompt, authLoading, loadingHistory, user?.id, sending, messages.length]);

  const executeSendMessage = async (text: string) => {
    if (!text.trim() || sending) return;
    if (!user) {
      setLastError({
        message: "Please sign in to chat with your personal AI Study Coach.",
        failedPrompt: text.trim(),
      });
      return;
    }

    setInputMsg("");
    setSending(true);
    setLastError(null);

    const optimisticMsg: CoachMessage = {
      id: Date.now(),
      role: "user",
      content: text.trim(),
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticMsg]);

    try {
      const readyDocIds = attachments
        .filter((a) => a.status === "ready" && typeof a.documentId === "number")
        .map((a) => a.documentId as number);

      const assistantMsg = await sendCoachMessage(
        text.trim(),
        activeConversationId,
        responsePreference,
        knowledgeScope,
        readyDocIds.length > 0 ? readyDocIds : undefined
      );
      if (assistantMsg.conversation_id) {
        setActiveConversationId(assistantMsg.conversation_id);
      }
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      console.error("Coach message dispatch error:", err);
      const errMsg = err?.message || "Failed to communicate with the AI Study Coach.";
      setLastError({
        message: errMsg,
        failedPrompt: text.trim(),
      });
      const errorBubble: CoachMessage = {
        id: Date.now() + 1,
        role: "assistant",
        content: `Unable to generate response: ${errMsg}. Please verify that GEMINI_API_KEY is configured in backend/.env.`,
        grounding_source: "Provider Error",
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, errorBubble]);
    } finally {
      setSending(false);
    }
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sending) {
      executeSendMessage(inputMsg);
    }
  };

  const handleRetryLast = () => {
    if (lastError && !sending) {
      executeSendMessage(lastError.failedPrompt);
    }
  };

  const handleResetContext = async () => {
    if (window.confirm("Start a fresh conversation with your Study Coach?")) {
      try {
        await resetCoachContext();
        setMessages([]);
        setActiveConversationId(undefined);
        setLastError(null);
      } catch (err) {
        console.error("Failed to reset:", err);
      }
    }
  };

  // Quick Plan Generator
  const handleQuickGeneratePlan = async () => {
    setSending(true);
    try {
      const plan = await generateCoachPlan({
        learning_goal: user?.target_role || "AI Systems Engineer",
        available_hours_per_day: user?.daily_flight_quota_hours || 4.0,
        deadline_days: 14,
        current_skill_level: "Intermediate",
        completed_topics: [],
      });
      setGeneratedPlan(plan);
      setPlanApplied(false);
    } catch (err) {
      console.error("Failed to generate plan:", err);
    } finally {
      setSending(false);
    }
  };

  const handleApplyPlan = async () => {
    if (!generatedPlan) return;
    setApplyingPlan(true);
    try {
      await applyCoachPlan(generatedPlan);
      setPlanApplied(true);
      // Inform other views to refresh tasks
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("task-created"));
      }
    } catch (err) {
      console.error("Failed to apply plan:", err);
    } finally {
      setApplyingPlan(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-on-surface">
      <AppSidebar />

      <div className={sidebarOffsetClass}>
        <AppHeader />

        <main
          className="pt-20 pb-5 px-4 sm:px-6 max-w-6xl mx-auto flex flex-col h-[100vh] relative"
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!isDraggingPdf) setIsDraggingPdf(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (e.currentTarget === e.target) setIsDraggingPdf(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDraggingPdf(false);
            if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
              handlePdfFiles(e.dataTransfer.files);
            }
          }}
        >
          {isDraggingPdf && (
            <div className="absolute inset-4 z-30 rounded-2xl border-2 border-dashed border-primary bg-primary/10 backdrop-blur-xs flex flex-col items-center justify-center gap-2 pointer-events-none">
              <Upload className="w-8 h-8 text-primary" />
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Drop PDF study materials to attach
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-300">
                Indexed securely into your personal RAG knowledge base
              </p>
            </div>
          )}
          {/* Header + Scope/Mode Bar */}
          <div className="pb-3 border-b border-slate-200/80 dark:border-white/10 flex-shrink-0 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h1 className="text-base font-semibold text-slate-900 dark:text-white leading-tight">
                    AI Study Coach
                  </h1>
                  <p className="text-[11px] text-slate-500 dark:text-outline">
                    Your personalized AI learning & document companion
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {activeConversationId && (
                  <span className="hidden sm:inline-block text-[10px] text-slate-400 dark:text-outline font-mono px-2 py-1 rounded-lg bg-slate-100 dark:bg-white/5">
                    Session #{activeConversationId}
                  </span>
                )}
                <button
                  onClick={handleQuickGeneratePlan}
                  disabled={sending}
                  className="h-8 px-3 rounded-lg bg-indigo-50 dark:bg-primary/20 text-primary text-xs font-semibold hover:bg-indigo-100 dark:hover:bg-primary/30 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Generate Study Plan</span>
                </button>

                {messages.length > 0 && (
                  <button
                    onClick={handleResetContext}
                    title="Clear conversation"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:text-outline dark:hover:text-white transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200/80 dark:border-white/10">
                {(["both", "documents", "general"] as const).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => setKnowledgeScope(sc)}
                    disabled={sending}
                    className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                      knowledgeScope === sc
                        ? "bg-primary text-white shadow-xs"
                        : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    {sc === "both" ? "Docs + AI" : sc === "documents" ? "Docs Only" : "AI Only"}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500 dark:text-outline font-medium hidden sm:inline">
                  Response Mode:
                </span>
                <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200/80 dark:border-white/10">
                  {(["balanced", "step_by_step", "concise"] as const).map((pref) => (
                    <button
                      key={pref}
                      type="button"
                      onClick={() => setResponsePreference(pref)}
                      disabled={sending}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                        responsePreference === pref
                          ? "bg-primary text-white shadow-xs"
                          : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                      }`}
                    >
                      {pref === "balanced" ? "Balanced" : pref === "step_by_step" ? "Step-by-Step" : "Concise"}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Plan Proposal Confirmation Banner */}
          {generatedPlan && (
            <div className="my-3 p-4 rounded-2xl bg-indigo-50/80 dark:bg-primary/10 border border-primary/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in fade-in duration-150">
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  Coach Proposed {generatedPlan.proposed_tasks.length} Study Tasks for {generatedPlan.target_role}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate mt-0.5">
                  {generatedPlan.proposed_tasks.map((t) => t.title).slice(0, 2).join(" • ")}...
                </div>
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                {planApplied ? (
                  <span className="text-xs font-semibold text-emerald-600 flex items-center gap-1">
                    <CheckCircle2 className="w-4 h-4" /> Added to My Plan
                  </span>
                ) : (
                  <>
                    <button
                      onClick={() => setGeneratedPlan(null)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-700 dark:text-slate-400"
                    >
                      Dismiss
                    </button>
                    <button
                      onClick={handleApplyPlan}
                      disabled={applyingPlan}
                      className="h-8 px-3.5 rounded-lg bg-primary hover:bg-primary/95 text-white text-xs font-semibold flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer disabled:opacity-50"
                    >
                      {applyingPlan ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                      <span>Add to My Schedule</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Two-Column Workspace */}
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-5 pt-3">
            {/* Left Column: Chat Stream & Input */}
            <div className="flex-1 min-w-0 flex flex-col min-h-0">
          {/* Conversation Stream */}
          <div className="flex-1 overflow-y-auto py-2 pr-1 space-y-4">
            {loadingHistory ? (
              <div className="h-full flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
              </div>
            ) : messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto py-6">
                <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-primary/20 text-primary flex items-center justify-center mb-3">
                  <Bot className="w-6 h-6" />
                </div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  How can I help you study today?
                </h2>
                <p className="text-xs text-slate-500 dark:text-outline mt-1 mb-6">
                  Ask for recommendations, breakdown of complex topics, or a structured study plan.
                </p>

                {/* Suggested prompts grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full text-left">
                  {SUGGESTED_PROMPTS.map((item) => (
                    <button
                      key={item.label}
                      onClick={() => executeSendMessage(item.prompt)}
                      className="p-3 rounded-xl border border-slate-200/80 dark:border-white/10 hover:border-primary hover:bg-slate-50 dark:hover:bg-white/5 transition-all text-xs cursor-pointer group"
                    >
                      <div className="font-semibold text-slate-900 dark:text-white group-hover:text-primary transition-colors">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-slate-400 dark:text-outline line-clamp-1 mt-0.5">
                        {item.prompt}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => {
                const isUser = msg.role === "user";
                return (
                  <div
                    key={msg.id || idx}
                    className={`flex items-start gap-3 ${isUser ? "justify-end" : "justify-start"}`}
                  >
                    {!isUser && (
                      <div className="w-7 h-7 rounded-lg bg-primary text-white flex items-center justify-center flex-shrink-0 mt-0.5 shadow-2xs">
                        <Bot className="w-4 h-4" />
                      </div>
                    )}

                    <div
                      className={`max-w-[85%] rounded-2xl p-3.5 sm:p-4 text-xs sm:text-sm leading-relaxed shadow-xs ${
                        isUser
                          ? "bg-primary text-white rounded-br-xs"
                          : "bg-white dark:bg-[#181c22] border border-slate-200/80 dark:border-white/10 text-slate-800 dark:text-slate-100 rounded-bl-xs"
                      }`}
                    >
                      {/* Grounding Status Pill + Source Count + Copy */}
                      {!isUser && (
                        <div className="mb-2.5 flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2 flex-wrap">
                            {msg.rag_used && msg.sources && msg.sources.length > 0 && msg.evidence_sufficient !== false ? (
                              <>
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/50">
                                  <BookOpen className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                  <span>Document-Grounded Answer</span>
                                </span>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-white/10">
                                  <FileText className="w-3 h-3 text-primary" />
                                  {msg.sources.length} {msg.sources.length === 1 ? "source" : "sources"}
                                </span>
                              </>
                            ) : msg.evidence_sufficient === false || msg.grounding_source?.includes("Insufficient Evidence") ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800/50">
                                <AlertCircle className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                                <span>Insufficient Evidence in Uploaded Notes</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-white/10">
                                <Sparkles className="w-3 h-3 text-primary" />
                                <span>General Technical Knowledge</span>
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopyMessage(msg.id || idx, msg.content)}
                            title="Copy response"
                            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
                          >
                            {copiedMsgId === (msg.id || idx) ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      )}

                      {isUser ? (
                        <div className="whitespace-pre-wrap">{msg.content}</div>
                      ) : (
                        <FormattedMessage content={msg.content} />
                      )}

                      {/* RAG Source Citations (ChatGPT-style Sources Pill + Expandable Cards) */}
                      {!isUser && msg.sources && msg.sources.length > 0 && (() => {
                        const msgKey = msg.id || idx;
                        const isExpanded = Boolean(expandedSources[msgKey]);
                        const uniqueDocs = Array.from(new Set(msg.sources.map((s) => s.filename)));
                        const docSummary =
                          uniqueDocs.length === 1
                            ? uniqueDocs[0]
                            : `${uniqueDocs[0]} +${uniqueDocs.length - 1} more`;

                        return (
                          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-white/5 space-y-2">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSources((prev) => ({ ...prev, [msgKey]: !prev[msgKey] }))
                              }
                              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200/80 dark:bg-white/[0.06] dark:hover:bg-white/[0.11] border border-slate-200/80 dark:border-white/10 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-all cursor-pointer"
                            >
                              <span className="w-4 h-4 rounded-full bg-rose-500/15 text-rose-500 flex items-center justify-center flex-shrink-0">
                                <FileText className="w-2.5 h-2.5" />
                              </span>
                              <span className="font-semibold">Sources</span>
                              <span className="text-slate-400 dark:text-slate-500">•</span>
                              <span className="truncate max-w-[180px] text-slate-600 dark:text-slate-300">
                                {docSummary}
                              </span>
                              <span className="px-1.5 py-0.2 rounded-full bg-primary/15 text-primary text-[10px] font-semibold">
                                {msg.sources.length}
                              </span>
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                              )}
                            </button>

                            {isExpanded && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5 animate-in fade-in duration-150">
                                {msg.sources.map((src, sIdx) => {
                                  const cleanExcerpt = (src.snippet || "")
                                    .replace(/\s+/g, " ")
                                    .trim()
                                    .slice(0, 72);
                                  return (
                                    <button
                                      key={sIdx}
                                      type="button"
                                      onClick={() => setSelectedCitation(src)}
                                      className="p-2.5 rounded-xl bg-slate-50 hover:bg-indigo-50/70 dark:bg-white/[0.03] dark:hover:bg-primary/15 border border-slate-200/80 dark:border-white/10 hover:border-primary/40 flex items-start gap-2.5 transition-all cursor-pointer text-left group"
                                    >
                                      <span className="w-5 h-5 rounded-md bg-primary/15 text-primary text-[10px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                                        {sIdx + 1}
                                      </span>
                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-center justify-between gap-1.5">
                                          <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 group-hover:text-primary truncate">
                                            {src.filename}
                                          </span>
                                          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-white/10 text-slate-600 dark:text-slate-300 flex-shrink-0">
                                            {src.page_number ? `p.${src.page_number}` : `${Math.round(src.similarity_score * 100)}%`}
                                          </span>
                                        </div>
                                        {cleanExcerpt && (
                                          <p className="text-[10px] text-slate-500 dark:text-outline line-clamp-1 mt-0.5">
                                            {cleanExcerpt}...
                                          </p>
                                        )}
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* Agent Action Proposals (Confirmation Flow) */}
                      {!isUser && msg.proposed_actions && msg.proposed_actions.length > 0 && (
                        <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-white/10 space-y-2">
                          {msg.proposed_actions.map((proposal) => {
                            const state = actionStates[proposal.id] || proposal.status;
                            const isConfirmed = state === "confirmed";
                            const isConfirming = state === "confirming";
                            const isRejected = state === "rejected";

                            return (
                              <div
                                key={proposal.id}
                                className="p-3 rounded-xl bg-slate-50 dark:bg-white/5 border border-primary/20 space-y-2"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                                    <Calendar className="w-3.5 h-3.5 text-primary" />
                                    Proposed Action: {proposal.action_type === "create_tasks" ? "Create Study Tasks" : "Reschedule Task"}
                                  </span>
                                  <span
                                    className={`text-[10px] font-mono px-2 py-0.5 rounded-full ${
                                      isConfirmed
                                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400 font-semibold"
                                        : isRejected
                                        ? "bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-400"
                                        : "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400 font-semibold"
                                    }`}
                                  >
                                    {isConfirmed ? "Confirmed" : isRejected ? "Dismissed" : "Requires Confirmation"}
                                  </span>
                                </div>

                                <p className="text-xs text-slate-600 dark:text-slate-300">
                                  {proposal.summary}
                                </p>

                                {/* Task preview if create_tasks */}
                                {proposal.action_type === "create_tasks" && Array.isArray(proposal.payload) && (
                                  <div className="space-y-1 bg-white dark:bg-[#12161b] p-2 rounded-lg border border-slate-200/50 dark:border-white/5 text-[11px]">
                                    {proposal.payload.map((t: any, tIdx: number) => (
                                      <div key={tIdx} className="flex items-center justify-between text-slate-700 dark:text-slate-200">
                                        <span className="font-medium truncate mr-2">• {t.title}</span>
                                        <div className="flex items-center gap-1.5 flex-shrink-0 text-[10px] text-slate-400 font-mono">
                                          <span className="px-1.5 py-0.2 rounded bg-primary/10 text-primary font-semibold">{t.priority || "P1"}</span>
                                          <span>{t.duration_minutes || 45}m</span>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {/* Action Buttons */}
                                {!isConfirmed && !isRejected && (
                                  <div className="flex flex-wrap items-center gap-2 pt-1">
                                    <button
                                      onClick={() => handleConfirmProposal(proposal.id)}
                                      disabled={isConfirming}
                                      className="h-7 px-3 rounded-lg bg-primary hover:bg-primary/95 text-white text-[11px] font-semibold flex items-center gap-1 shadow-2xs transition-all cursor-pointer disabled:opacity-50"
                                    >
                                      {isConfirming ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                                      <span>Add to My Plan</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setInputMsg(`Modify the proposed plan (${proposal.summary}): `)}
                                      disabled={isConfirming}
                                      className="h-7 px-2.5 rounded-lg bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 text-[11px] font-medium cursor-pointer"
                                    >
                                      Modify
                                    </button>
                                    <button
                                      onClick={() => handleRejectProposal(proposal.id)}
                                      disabled={isConfirming}
                                      className="h-7 px-2.5 rounded-lg text-slate-500 hover:text-slate-700 dark:text-slate-400 text-[11px] font-medium cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                )}

                                {isConfirmed && (
                                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1 pt-0.5">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Tasks committed to your schedule successfully.</span>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {!isUser && msg.grounding_source && (!msg.sources || msg.sources.length === 0) && (
                        <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-white/5 flex items-center gap-1.5 text-[10px] text-slate-400 dark:text-outline font-medium">
                          <Sparkles className="w-3 h-3 text-primary flex-shrink-0" />
                          <span className="truncate">{msg.grounding_source}</span>
                        </div>
                      )}
                    </div>

                    {isUser && (
                      <div className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-300 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <User className="w-4 h-4" />
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {sending && (
              <div className="flex items-start gap-3 animate-in fade-in duration-200">
                <div className="relative w-7 h-7 rounded-lg bg-primary text-white flex items-center justify-center flex-shrink-0 mt-0.5 shadow-sm">
                  <Bot className="w-4 h-4 animate-pulse" />
                  <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-indigo-500" />
                  </span>
                </div>
                <div className="w-full max-w-[78%] rounded-2xl rounded-bl-xs bg-white dark:bg-[#181c22] border border-primary/25 dark:border-primary/30 p-4 shadow-sm space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                      <Sparkles className="w-3.5 h-3.5 text-primary animate-spin" style={{ animationDuration: "3s" }} />
                      <span>{AGENT_STATUS_STEPS[agentStatusIdx]}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce" style={{ animationDelay: "0ms" }} />
                      <span className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce" style={{ animationDelay: "150ms" }} />
                      <span className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce" style={{ animationDelay: "300ms" }} />
                    </div>
                  </div>

                  {/* Step progress bar */}
                  <div className="w-full h-1 rounded-full bg-slate-100 dark:bg-white/5 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-primary via-indigo-400 to-primary transition-all duration-500 rounded-full"
                      style={{ width: `${((agentStatusIdx + 1) / AGENT_STATUS_STEPS.length) * 100}%` }}
                    />
                  </div>

                  {/* Subtle shimmer response preview */}
                  <div className="space-y-1.5 pt-0.5">
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-white/[0.06] animate-pulse w-11/12" />
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-white/[0.06] animate-pulse w-4/5" />
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-white/[0.06] animate-pulse w-2/3" />
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Quick Suggested Prompt Chips (when in chat) */}
          {messages.length > 0 && (
            <div className="flex items-center gap-1.5 py-1.5 overflow-x-auto no-scrollbar flex-shrink-0">
              {SUGGESTED_PROMPTS.map((item) => (
                <button
                  key={item.label}
                  onClick={() => executeSendMessage(item.prompt)}
                  disabled={sending}
                  className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 text-[11px] whitespace-nowrap transition-colors flex-shrink-0 cursor-pointer font-medium disabled:opacity-50"
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}

          {/* Error Banner with Retry */}
          {lastError && (
            <div className="flex items-center justify-between p-2.5 my-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 text-xs text-rose-700 dark:text-rose-300 flex-shrink-0 animate-in fade-in duration-150">
              <span className="truncate pr-2">⚠️ {lastError.message}</span>
              <button
                type="button"
                onClick={handleRetryLast}
                disabled={sending}
                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold text-[11px] flex items-center gap-1 flex-shrink-0 cursor-pointer disabled:opacity-50 transition-colors"
              >
                <RotateCcw className="w-3 h-3" /> Retry
              </button>
            </div>
          )}

          {/* Bottom Bar: Style & Scope Selector + Attachments + Input */}
          <div className="pt-2 border-t border-slate-200/80 dark:border-white/10 flex-shrink-0">
            {/* Attached PDFs Preview Strip */}
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-2">
                {attachments.map((doc) => (
                  <div
                    key={doc.localId}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-[11px] max-w-full ${
                      doc.status === "failed"
                        ? "bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/50 text-rose-700 dark:text-rose-300"
                        : doc.status === "processing"
                        ? "bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/50 text-amber-800 dark:text-amber-300"
                        : "bg-indigo-50 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-800/50 text-indigo-800 dark:text-indigo-200"
                    }`}
                    title={doc.error || doc.filename}
                  >
                    {doc.status === "processing" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin flex-shrink-0" />
                    ) : doc.status === "failed" ? (
                      <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                    ) : (
                      <FileText className="w-3.5 h-3.5 flex-shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold truncate max-w-[180px] sm:max-w-[220px]">
                        {doc.filename}
                      </div>
                      <div className="text-[10px] opacity-80 truncate max-w-[220px]">
                        {formatFileSize(doc.fileSize)} •{" "}
                        {doc.status === "processing"
                          ? "Processing..."
                          : doc.status === "ready"
                          ? "Ready"
                          : doc.error || "Failed"}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveAttachment(doc.localId)}
                      className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer flex-shrink-0"
                      aria-label={`Remove ${doc.filename}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Existing Knowledge Base PDF Picker */}
            {showLibraryPicker && libraryDocs.length > 0 && (
              <div className="mb-2 p-2.5 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Your Uploaded PDFs (click to attach/detach)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowLibraryPicker(false)}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {libraryDocs.map((doc) => {
                    const isAttached = attachments.some((a) => a.documentId === doc.id);
                    return (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => handleToggleLibraryDoc(doc)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-medium border flex items-center gap-1.5 cursor-pointer transition-colors ${
                          isAttached
                            ? "bg-indigo-600 text-white border-indigo-600"
                            : "bg-white dark:bg-surface-container-low text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-primary/50"
                        }`}
                      >
                        <FileText className="w-3 h-3 flex-shrink-0" />
                        <span className="truncate max-w-[160px]">{doc.filename}</span>
                        <span className="opacity-75 text-[10px]">({formatFileSize(doc.file_size_bytes)})</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <form onSubmit={handleSendMessage} className="flex items-center gap-2 p-1.5 rounded-2xl bg-slate-50 dark:bg-surface-container-low border border-slate-200 dark:border-white/15 focus-within:border-primary/60 transition-colors">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,application/pdf"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) {
                    handlePdfFiles(e.target.files);
                    e.target.value = "";
                  }
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={sending}
                title="Attach PDF study materials"
                aria-label="Attach PDF"
                className="h-9 w-9 rounded-xl text-slate-500 dark:text-slate-300 hover:text-primary hover:bg-slate-200/60 dark:hover:bg-white/10 flex items-center justify-center transition-all disabled:opacity-50 cursor-pointer flex-shrink-0"
              >
                <Paperclip className="w-4 h-4" />
              </button>
              <input
                type="text"
                value={inputMsg}
                onChange={(e) => setInputMsg(e.target.value)}
                placeholder="Ask your coach anything or drop a PDF here to chat with it..."
                disabled={sending}
                className="flex-1 h-9 px-2 bg-transparent text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={!inputMsg.trim() || sending || attachments.some((a) => a.status === "processing")}
                className="h-9 px-3.5 rounded-xl bg-primary hover:bg-primary/95 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-all disabled:opacity-50 cursor-pointer flex-shrink-0"
              >
                {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
          </div>
            </div>

            {/* Right Column: Conversation Tools & Current Documents */}
            <aside className="w-full lg:w-72 flex-shrink-0 flex flex-col gap-4 lg:overflow-y-auto">
              {/* Conversation Tools */}
              <div className="rounded-2xl bg-white dark:bg-[#181c22] border border-slate-200/80 dark:border-white/10 p-4 space-y-2.5 shadow-xs">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                  <Sparkles className="w-3.5 h-3.5 text-primary" />
                  <span>Conversation Tools</span>
                </div>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={sending}
                  className="w-full p-3 rounded-xl bg-primary hover:bg-primary/95 text-white flex items-center gap-3 text-left shadow-sm transition-all cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-4 h-4 flex-shrink-0" />
                  <div>
                    <div className="text-xs font-semibold">Upload Documents</div>
                    <div className="text-[10px] text-white/80">PDF (max 15MB)</div>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={sending}
                  onClick={() => executeSendMessage("Summarize the key points from my attached document.")}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] hover:bg-slate-100 dark:hover:bg-white/[0.07] border border-slate-200/80 dark:border-white/10 flex items-center gap-3 text-left transition-all cursor-pointer disabled:opacity-50"
                >
                  <FileText className="w-4 h-4 text-slate-400 flex-shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">Summarize</div>
                    <div className="text-[10px] text-slate-500 dark:text-outline">Get a concise summary</div>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={sending}
                  onClick={() => executeSendMessage("Explain the core concepts in my attached document step by step.")}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] hover:bg-slate-100 dark:hover:bg-white/[0.07] border border-slate-200/80 dark:border-white/10 flex items-center gap-3 text-left transition-all cursor-pointer disabled:opacity-50"
                >
                  <GraduationCap className="w-4 h-4 text-slate-400 flex-shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">Explain Concept</div>
                    <div className="text-[10px] text-slate-500 dark:text-outline">Understand any topic deeply</div>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={sending}
                  onClick={() => executeSendMessage("Generate 5 practice and interview questions based on my attached document.")}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] hover:bg-slate-100 dark:hover:bg-white/[0.07] border border-slate-200/80 dark:border-white/10 flex items-center gap-3 text-left transition-all cursor-pointer disabled:opacity-50"
                >
                  <HelpCircle className="w-4 h-4 text-slate-400 flex-shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">Generate Questions</div>
                    <div className="text-[10px] text-slate-500 dark:text-outline">Create MCQs, interview Qs, etc.</div>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={sending}
                  onClick={handleQuickGeneratePlan}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] hover:bg-slate-100 dark:hover:bg-white/[0.07] border border-slate-200/80 dark:border-white/10 flex items-center gap-3 text-left transition-all cursor-pointer disabled:opacity-50"
                >
                  <Calendar className="w-4 h-4 text-slate-400 flex-shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">Create Study Plan</div>
                    <div className="text-[10px] text-slate-500 dark:text-outline">Personalized plan from your content</div>
                  </div>
                </button>
              </div>

              {/* Current Documents */}
              <div className="rounded-2xl bg-white dark:bg-[#181c22] border border-slate-200/80 dark:border-white/10 p-4 space-y-2.5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">
                    Current Documents ({attachments.length > 0 ? attachments.length : libraryDocs.length})
                  </span>
                </div>

                {attachments.length === 0 && libraryDocs.length === 0 ? (
                  <p className="text-[11px] text-slate-400 dark:text-outline">
                    No PDFs attached yet. Upload or drop a PDF to chat with it.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                    {attachments.map((doc) => (
                      <div
                        key={doc.localId}
                        className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/10 flex items-center gap-2.5"
                      >
                        <div className="w-7 h-7 rounded-lg bg-rose-500/15 text-rose-500 flex items-center justify-center flex-shrink-0">
                          <FileText className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {doc.filename}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-outline truncate">
                            {formatFileSize(doc.fileSize)} •{" "}
                            <span
                              className={
                                doc.status === "ready"
                                  ? "text-emerald-500 font-medium"
                                  : doc.status === "failed"
                                  ? "text-rose-500 font-medium"
                                  : "text-amber-500 font-medium"
                              }
                            >
                              {doc.status === "ready"
                                ? "Processed"
                                : doc.status === "processing"
                                ? "Processing..."
                                : "Failed"}
                            </span>
                          </div>
                        </div>
                        {doc.status === "ready" && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveAttachment(doc.localId)}
                          title="Detach from chat"
                          className="p-1 rounded hover:bg-slate-200/60 dark:hover:bg-white/10 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer flex-shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}

                    {libraryDocs
                      .filter((ld) => !attachments.some((a) => a.documentId === ld.id))
                      .map((doc) => (
                        <div
                          key={doc.id}
                          className="p-2.5 rounded-xl bg-slate-50/60 dark:bg-white/[0.02] border border-slate-200/60 dark:border-white/5 flex items-center gap-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => handleToggleLibraryDoc(doc)}
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
                            title="Click to attach to this chat"
                          >
                            <div className="w-7 h-7 rounded-lg bg-slate-200/70 dark:bg-white/10 text-slate-500 dark:text-slate-300 flex items-center justify-center flex-shrink-0">
                              <FileText className="w-3.5 h-3.5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 group-hover:text-primary truncate">
                                {doc.filename}
                              </div>
                              <div className="text-[10px] text-slate-400 dark:text-outline truncate">
                                {formatFileSize(doc.file_size_bytes)} • Click to attach
                              </div>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSavedDoc(doc.id)}
                            title="Delete PDF from knowledge base"
                            className="p-1 rounded hover:bg-rose-500/10 text-slate-400 hover:text-rose-500 cursor-pointer flex-shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </aside>
          </div>
        </main>
      </div>

      {/* Citation Preview Modal */}
      {selectedCitation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#181c22] border border-slate-200 dark:border-white/10 p-5 sm:p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-white/5 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center flex-shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate max-w-[320px]">
                    {selectedCitation.filename}
                  </h3>
                  <div className="flex items-center gap-2 text-[10px] text-slate-400 font-mono mt-0.5">
                    {selectedCitation.chunk_id && <span>Chunk #{selectedCitation.chunk_id}</span>}
                    {selectedCitation.page_number && <span>• Page {selectedCitation.page_number}</span>}
                    <span>• {Math.round(selectedCitation.similarity_score * 100)}% Match</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCitation(null)}
                className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Section heading if available */}
            {selectedCitation.section && (
              <div className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-white/5 border border-slate-200/60 dark:border-white/5 text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <span className="font-semibold text-primary">Section:</span>
                <span className="truncate">{selectedCitation.section}</span>
              </div>
            )}

            {/* Snippet Quote Callout */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-outline uppercase tracking-wider">
                Supporting Evidence Excerpt
              </span>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#12161b] border border-slate-200/80 dark:border-white/5 text-xs leading-relaxed text-slate-800 dark:text-slate-200 font-mono whitespace-pre-wrap max-h-56 overflow-y-auto">
                &ldquo;{selectedCitation.snippet}&rdquo;
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-white/5">
              <Link
                href="/resources"
                className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
                onClick={() => setSelectedCitation(null)}
              >
                <span>View Full Document in Resources</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => setSelectedCitation(null)}
                className="h-8 px-4 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AICoachPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-background">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      }
    >
      <CoachChat />
    </Suspense>
  );
}
