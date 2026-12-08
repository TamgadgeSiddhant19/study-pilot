"use client";

import React, { useState, useEffect, useRef, useCallback, Suspense, useMemo } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { AppHeader } from "@/components/layout/AppHeader";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import {
  executeCode,
  explainCode,
  debugCode,
  analyzeComplexity,
  requestCodeHint,
  getCodeHintSession,
  resetCodeHintSession,
  generateTestCases,
  getGeneratedTests,
  runGeneratedTests,
  reviewCode,
  startInterview,
  listInterviews,
  getInterview,
  respondInterview,
  submitInterviewCode,
  endInterview,
  recordCodingActivity,
  toggleLeetCodeProblem,
  CodeExecutionResponse,
  CodeExplainResponse,
  CodeDebugResponse,
  CodeComplexityResponse,
  CodeHintHistoryItem,
  GeneratedTestCase,
  TestRunResponse,
  CodeReviewResponse,
  InterviewType,
  InterviewDifficulty,
  InterviewStyle,
  InterviewSessionResponse,
  InterviewListItem,
} from "@/lib/api";
import {
  ALL_SHEET_PROBLEMS,
  SheetProblem,
  DSASheetId,
} from "@/data/dsaSheets";
import {
  getProblemFullDetails,
  ProblemFullDetails,
} from "@/data/problemDetails";
import {
  Play,
  RotateCcw,
  Terminal,
  Code2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  Cpu,
  Layers,
  Copy,
  Check,
  Loader2,
  ExternalLink,
  Sparkles,
  BookOpen,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ArrowLeft,
  FileText,
  Bookmark,
  Star,
  Send,
  HelpCircle,
  CheckCheck,
  Bug,
} from "lucide-react";

// Dynamically import Monaco Editor to ensure SSR safety
const Editor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => (
    <div className="h-full min-h-[400px] flex flex-col items-center justify-center bg-slate-900 text-slate-400 gap-3">
      <Loader2 className="w-6 h-6 animate-spin text-primary" />
      <span className="text-xs font-mono">Loading CodeLab Editor...</span>
    </div>
  ),
});

const MONACO_LANG_MAP: Record<string, string> = {
  cpp: "cpp",
  java: "java",
  python: "python",
};

const LOCAL_SOLVED_KEY = "studypilot_sheet_solved_v1";
const LOCAL_STARRED_KEY = "studypilot_sheet_starred_v1";

function CodeLabWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const problemParam = searchParams.get("problem");
  const sheetParam = (searchParams.get("sheet") as DSASheetId) || "neetcode150";

  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const { theme } = useTheme();

  // Find problem from param (by slug or by id)
  const currentProblem: SheetProblem = useMemo(() => {
    if (problemParam) {
      const bySlug = ALL_SHEET_PROBLEMS.find(
        (p) => p.slug.toLowerCase() === problemParam.toLowerCase()
      );
      if (bySlug) return bySlug;
      const idNum = parseInt(problemParam, 10);
      if (!isNaN(idNum)) {
        const byId = ALL_SHEET_PROBLEMS.find((p) => p.id === idNum);
        if (byId) return byId;
      }
    }
    // Default to Valid Anagram or Contains Duplicate
    return ALL_SHEET_PROBLEMS.find((p) => p.id === 242) || ALL_SHEET_PROBLEMS[0];
  }, [problemParam]);

  // Full problem details (description, examples, constraints, starter templates)
  const problemDetails: ProblemFullDetails = useMemo(() => {
    return getProblemFullDetails(currentProblem);
  }, [currentProblem]);

  // Solved and Starred state
  const [solvedSet, setSolvedSet] = useState<Set<number>>(new Set());
  const [starredSet, setStarredSet] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const s = localStorage.getItem(LOCAL_SOLVED_KEY);
      if (s) setSolvedSet(new Set(JSON.parse(s)));
      const star = localStorage.getItem(LOCAL_STARRED_KEY);
      if (star) setStarredSet(new Set(JSON.parse(star)));
    } catch {}
  }, []);

  const isSolved = solvedSet.has(currentProblem.id);
  const isStarred = starredSet.has(currentProblem.id);

  const toggleSolved = async () => {
    const updated = new Set(solvedSet);
    if (isSolved) {
      updated.delete(currentProblem.id);
    } else {
      updated.add(currentProblem.id);
    }
    setSolvedSet(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem(LOCAL_SOLVED_KEY, JSON.stringify(Array.from(updated)));
    }

    if (user) {
      try {
        await toggleLeetCodeProblem({
          problem_number: currentProblem.id,
          title: currentProblem.title,
          difficulty: currentProblem.difficulty,
          pattern: currentProblem.pattern,
          topics: currentProblem.category,
          url: currentProblem.leetcodeUrl,
          time_complexity: currentProblem.timeComplexity,
          space_complexity: currentProblem.spaceComplexity,
          notes: currentProblem.hint,
        });
      } catch (e) {
        console.error("Failed to sync status:", e);
      }
    }
  };

  const toggleStar = () => {
    const updated = new Set(starredSet);
    if (isStarred) {
      updated.delete(currentProblem.id);
    } else {
      updated.add(currentProblem.id);
    }
    setStarredSet(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem(LOCAL_STARRED_KEY, JSON.stringify(Array.from(updated)));
    }
  };

  // Find previous and next problem index in current list
  const currentSheetProblems = useMemo(() => {
    return ALL_SHEET_PROBLEMS.filter((p) => p.sheets.includes(sheetParam));
  }, [sheetParam]);

  const currentIndex = currentSheetProblems.findIndex((p) => p.id === currentProblem.id);
  const prevProblem = currentIndex > 0 ? currentSheetProblems[currentIndex - 1] : null;
  const nextProblem =
    currentIndex >= 0 && currentIndex < currentSheetProblems.length - 1
      ? currentSheetProblems[currentIndex + 1]
      : null;

  // Selected language & Editor code
  const [language, setLanguage] = useState<string>("python");
  const [sourceCode, setSourceCode] = useState<string>("");
  const [fontSize, setFontSize] = useState<number>(14);

  // Load starter code on problem or language change
  useEffect(() => {
    const saved = localStorage.getItem(`codelab_user_code_${currentProblem.id}_${language}`);
    if (saved) {
      setSourceCode(saved);
    } else {
      const template =
        language === "cpp"
          ? problemDetails.starterCode.cpp
          : language === "java"
          ? problemDetails.starterCode.java
          : problemDetails.starterCode.python;
      setSourceCode(template);
    }
    setExecutionResult(null);
    setErrorMsg(null);
    setExplainResult(null);
    setExplainError(null);
    setDebugResult(null);
    setDebugError(null);
    setAppliedDebugFix(false);
    setComplexityResult(null);
    setComplexityError(null);
    setReviewResult(null);
    setReviewError(null);
    setAppliedRefactoring(false);
  }, [currentProblem.id, language, problemDetails]);

  // Left panel active tab
  const [activeLeftTab, setActiveLeftTab] = useState<"question" | "hints" | "notes" | "ai_explain" | "ai_debug" | "ai_complexity" | "ai_tests" | "ai_review" | "ai_interview">("question");
  const [userNote, setUserNote] = useState<string>("");

  // AI Code Explanation state
  const [isExplaining, setIsExplaining] = useState<boolean>(false);
  const [explainResult, setExplainResult] = useState<CodeExplainResponse | null>(null);
  const [explainError, setExplainError] = useState<string | null>(null);

  // AI Code Debugger state
  const [isDebugging, setIsDebugging] = useState<boolean>(false);
  const [debugResult, setDebugResult] = useState<CodeDebugResponse | null>(null);
  const [debugError, setDebugError] = useState<string | null>(null);
  const [copiedDebugCode, setCopiedDebugCode] = useState<boolean>(false);
  const [appliedDebugFix, setAppliedDebugFix] = useState<boolean>(false);

  // AI Complexity Analyzer state
  const [isAnalyzingComplexity, setIsAnalyzingComplexity] = useState<boolean>(false);
  const [complexityResult, setComplexityResult] = useState<CodeComplexityResponse | null>(null);
  const [complexityError, setComplexityError] = useState<string | null>(null);

  // Smart AI Hints state
  const [isHintLoading, setIsHintLoading] = useState<boolean>(false);
  const [hintHistory, setHintHistory] = useState<CodeHintHistoryItem[]>([]);
  const [hintError, setHintError] = useState<string | null>(null);
  const [hintQuestion, setHintQuestion] = useState<string>("");
  const [showRevealConfirm, setShowRevealConfirm] = useState<boolean>(false);

  // AI Test Case Generator state
  const [isGeneratingTests, setIsGeneratingTests] = useState<boolean>(false);
  const [isRunningTests, setIsRunningTests] = useState<boolean>(false);
  const [generatedTests, setGeneratedTests] = useState<GeneratedTestCase[]>([]);
  const [selectedTestIds, setSelectedTestIds] = useState<Set<string>>(new Set());
  const [testRunResult, setTestRunResult] = useState<TestRunResponse | null>(null);
  const [testGenError, setTestGenError] = useState<string | null>(null);
  const [testWarning, setTestWarning] = useState<string | null>(null);

  // AI Code Reviewer state
  const [isReviewing, setIsReviewing] = useState<boolean>(false);
  const [reviewResult, setReviewResult] = useState<CodeReviewResponse | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [appliedRefactoring, setAppliedRefactoring] = useState<boolean>(false);

  // AI Interview Mode state
  const [interviewType, setInterviewType] = useState<InterviewType>("dsa");
  const [interviewDifficulty, setInterviewDifficulty] = useState<InterviewDifficulty>("Medium");
  const [interviewTopic, setInterviewTopic] = useState<string>("Arrays");
  const [interviewDuration, setInterviewDuration] = useState<number>(30);
  const [interviewStyle, setInterviewStyle] = useState<InterviewStyle>("practice");
  const [interviewSession, setInterviewSession] = useState<InterviewSessionResponse | null>(null);
  const [interviewHistory, setInterviewHistory] = useState<InterviewListItem[]>([]);
  const [interviewReplyInput, setInterviewReplyInput] = useState<string>("");
  const [isInterviewBusy, setIsInterviewBusy] = useState<boolean>(false);
  const [interviewError, setInterviewError] = useState<string | null>(null);
  const [interviewSecondsLeft, setInterviewSecondsLeft] = useState<number>(0);

  // Load previous interview sessions when authenticated
  useEffect(() => {
    if (!isAuthenticated) {
      setInterviewHistory([]);
      return;
    }
    listInterviews()
      .then((items) => setInterviewHistory(items || []))
      .catch(() => {});
  }, [isAuthenticated]);

  // Countdown timer for active timed/practice interview
  useEffect(() => {
    if (!interviewSession || interviewSession.status !== "active") return;
    const timer = setInterval(() => {
      setInterviewSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [interviewSession]);

  // Load persisted Smart AI Hint session for current problem
  useEffect(() => {
    setHintError(null);
    setShowRevealConfirm(false);
    setHintQuestion("");
    if (!isAuthenticated) {
      setHintHistory([]);
      return;
    }
    let cancelled = false;
    getCodeHintSession(currentProblem.id)
      .then((session) => {
        if (!cancelled) {
          setHintHistory(session.hints || []);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHintHistory([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [currentProblem.id, isAuthenticated]);

  // Load persisted AI Test Case session for current problem
  useEffect(() => {
    setTestGenError(null);
    setTestWarning(null);
    if (!isAuthenticated) {
      setGeneratedTests([]);
      setSelectedTestIds(new Set());
      setTestRunResult(null);
      return;
    }
    let cancelled = false;
    getGeneratedTests(currentProblem.id)
      .then((sess) => {
        if (!cancelled) {
          const cases = sess.test_cases || [];
          setGeneratedTests(cases);
          setSelectedTestIds(new Set(cases.map((c) => c.test_case_id)));
          setTestRunResult(sess.last_run || null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setGeneratedTests([]);
          setTestRunResult(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [currentProblem.id, isAuthenticated]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const notes = localStorage.getItem("studypilot_sheet_notes_v1");
    if (notes) {
      try {
        const parsed = JSON.parse(notes);
        setUserNote(parsed[currentProblem.id] || "");
      } catch {}
    }
  }, [currentProblem.id]);

  const handleSaveNote = (val: string) => {
    setUserNote(val);
    try {
      const notes = localStorage.getItem("studypilot_sheet_notes_v1");
      const parsed = notes ? JSON.parse(notes) : {};
      parsed[currentProblem.id] = val;
      localStorage.setItem("studypilot_sheet_notes_v1", JSON.stringify(parsed));
    } catch {}
  };

  // Right panel console state
  const [consoleOpen, setConsoleOpen] = useState<boolean>(true);
  const [activeConsoleTab, setActiveConsoleTab] = useState<"testcase" | "stdout" | "diagnostics" | "metrics">("stdout");
  const [stdin, setStdin] = useState<string>("");
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submissionSuccess, setSubmissionSuccess] = useState<boolean | null>(null);
  const [executionResult, setExecutionResult] = useState<CodeExecutionResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedOutput, setCopiedOutput] = useState<boolean>(false);

  // Prepopulate custom STDIN with Example 1 input
  useEffect(() => {
    if (problemDetails.examples && problemDetails.examples.length > 0) {
      setStdin(problemDetails.examples[0].input);
    }
  }, [problemDetails]);

  // Language Change
  const handleLanguageChange = (newLang: string) => {
    setLanguage(newLang);
  };

  // Code change
  const handleCodeChange = (val: string | undefined) => {
    const code = val || "";
    setSourceCode(code);
    try {
      localStorage.setItem(`codelab_user_code_${currentProblem.id}_${language}`, code);
    } catch {}
  };

  // Reset Code
  const handleResetCode = () => {
    const template =
      language === "cpp"
        ? problemDetails.starterCode.cpp
        : language === "java"
        ? problemDetails.starterCode.java
        : problemDetails.starterCode.python;
    setSourceCode(template);
    try {
      localStorage.setItem(`codelab_user_code_${currentProblem.id}_${language}`, template);
    } catch {}
    setExecutionResult(null);
    setErrorMsg(null);
    setSubmissionSuccess(null);
  };

  // Run Code in Judge0 sandbox
  const handleRunCode = useCallback(async () => {
    if (isRunning) return;
    if (!sourceCode.trim()) {
      setErrorMsg("Source code cannot be empty.");
      return;
    }

    if (!isAuthenticated) {
      setErrorMsg("Please sign in or use demo student login to execute code.");
      return;
    }

    setIsRunning(true);
    setErrorMsg(null);
    setSubmissionSuccess(null);
    setConsoleOpen(true);

    try {
      const response = await executeCode({
        language,
        source_code: sourceCode,
        stdin: stdin.trim() ? stdin : undefined,
      });

      setExecutionResult(response);

      if (response.status_id === 6 || (response.status_id >= 7 && response.status_id <= 12)) {
        setActiveConsoleTab("diagnostics");
      } else {
        setActiveConsoleTab("stdout");
      }

      // Record execution telemetry for Coding Insights (non-blocking)
      recordCodingActivity({
        problem_number: currentProblem.id,
        problem_title: currentProblem.title,
        topic: currentProblem.category,
        difficulty: currentProblem.difficulty,
        language,
        event_type: "execute",
        outcome:
          response.status_id === 3
            ? "passed"
            : response.status_id === 6
            ? "compilation_error"
            : response.status_id === 5
            ? "timeout"
            : "runtime_error",
        source_code: sourceCode,
      }).catch(() => {});
    } catch (err: any) {
      console.error("Execution failed:", err);
      setErrorMsg(err.message || "Failed to execute code in sandbox.");
      setActiveConsoleTab("diagnostics");
    } finally {
      setIsRunning(false);
    }
  }, [isRunning, sourceCode, stdin, language, isAuthenticated]);

  // Explain Code with Gemini
  const handleExplainCode = useCallback(async () => {
    if (isExplaining) return;

    setActiveLeftTab("ai_explain");

    if (!sourceCode.trim()) {
      setExplainError("Your editor is empty. Write or paste some code before requesting an explanation.");
      return;
    }

    if (!isAuthenticated) {
      setExplainError("Please sign in or use demo student login to request an AI code explanation.");
      return;
    }

    setIsExplaining(true);
    setExplainError(null);

    try {
      const combinedError = [executionResult?.compile_output, executionResult?.stderr]
        .filter((v): v is string => Boolean(v && v.trim()))
        .join("\n");

      const response = await explainCode({
        source_code: sourceCode,
        language,
        problem_title: currentProblem.title,
        problem_description: problemDetails.description,
        execution_output: executionResult?.stdout?.trim() ? executionResult.stdout : undefined,
        execution_error: combinedError || undefined,
      });

      setExplainResult(response);
    } catch (err: any) {
      console.error("AI explanation failed:", err);
      setExplainError(err?.message || "Failed to generate code explanation. Please try again.");
    } finally {
      setIsExplaining(false);
    }
  }, [isExplaining, sourceCode, language, isAuthenticated, currentProblem.title, problemDetails.description, executionResult]);

  // Debug Code with Gemini
  const handleDebugCode = useCallback(async () => {
    if (isDebugging) return;

    setActiveLeftTab("ai_debug");

    if (!sourceCode.trim()) {
      setDebugError("Your editor is empty. Write or paste some code before running AI Debugger.");
      return;
    }

    if (!isAuthenticated) {
      setDebugError("Please sign in or use demo student login to use AI Debugger.");
      return;
    }

    setIsDebugging(true);
    setDebugError(null);
    setAppliedDebugFix(false);

    try {
      const response = await debugCode({
        source_code: sourceCode,
        language,
        problem_title: currentProblem.title,
        problem_description: problemDetails.description,
        compiler_error: executionResult?.compile_output?.trim() ? executionResult.compile_output : undefined,
        runtime_error: executionResult?.stderr?.trim() ? executionResult.stderr : undefined,
        execution_output: executionResult?.stdout?.trim() ? executionResult.stdout : undefined,
        expected_output: problemDetails.examples?.[0]?.output,
        actual_output: executionResult?.stdout?.trim() ? executionResult.stdout : undefined,
      });

      setDebugResult(response);
    } catch (err: any) {
      console.error("AI debugging failed:", err);
      setDebugError(err?.message || "Failed to analyze code with AI Debugger. Please try again.");
    } finally {
      setIsDebugging(false);
    }
  }, [isDebugging, sourceCode, language, isAuthenticated, currentProblem.title, problemDetails.description, problemDetails.examples, executionResult]);

  const handleCopyDebugCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedDebugCode(true);
    setTimeout(() => setCopiedDebugCode(false), 2000);
  };

  const handleApplyDebugFix = () => {
    if (!debugResult?.corrected_code) return;
    handleCodeChange(debugResult.corrected_code);
    setAppliedDebugFix(true);
  };

  // Analyze Time & Space Complexity with Gemini
  const handleAnalyzeComplexity = useCallback(async () => {
    if (isAnalyzingComplexity) return;

    setActiveLeftTab("ai_complexity");

    if (!sourceCode.trim()) {
      setComplexityError("Your editor is empty. Write or paste some code before analyzing complexity.");
      return;
    }

    if (!isAuthenticated) {
      setComplexityError("Please sign in or use demo student login to analyze code complexity.");
      return;
    }

    setIsAnalyzingComplexity(true);
    setComplexityError(null);

    try {
      const response = await analyzeComplexity({
        source_code: sourceCode,
        language,
        problem_title: currentProblem.title,
        problem_description: problemDetails.description,
      });

      setComplexityResult(response);
    } catch (err: any) {
      console.error("Complexity analysis failed:", err);
      setComplexityError(err?.message || "Failed to analyze code complexity. Please try again.");
    } finally {
      setIsAnalyzingComplexity(false);
    }
  }, [isAnalyzingComplexity, sourceCode, language, isAuthenticated, currentProblem.title, problemDetails.description]);

  // Smart AI Hints handlers
  const highestHintLevel = useMemo(
    () => hintHistory.reduce((acc, h) => Math.max(acc, h.hint_level), 0),
    [hintHistory]
  );
  const isSolutionRevealed = useMemo(
    () => hintHistory.some((h) => h.is_solution_revealed),
    [hintHistory]
  );

  const handleRequestHint = useCallback(
    async (opts?: { level?: number; revealSolution?: boolean }) => {
      if (isHintLoading) return;

      if (!isAuthenticated) {
        setHintError("Please sign in or use demo student login to request Smart AI Hints.");
        return;
      }

      setIsHintLoading(true);
      setHintError(null);
      setShowRevealConfirm(false);

      try {
        const combinedError = [executionResult?.compile_output, executionResult?.stderr]
          .filter((v): v is string => Boolean(v && v.trim()))
          .join("\n");

        const response = await requestCodeHint({
          problem_id: currentProblem.id,
          problem_title: currentProblem.title,
          problem_description: problemDetails.description,
          examples: problemDetails.examples.map(
            (ex) => `Input: ${ex.input} -> Output: ${ex.output}`
          ),
          constraints: problemDetails.constraints,
          difficulty: currentProblem.difficulty,
          topic: currentProblem.category,
          pattern: currentProblem.pattern,
          language,
          source_code: sourceCode.trim() ? sourceCode : undefined,
          execution_error: combinedError || undefined,
          current_hint_level: opts?.level,
          reveal_solution: Boolean(opts?.revealSolution),
          user_question: hintQuestion.trim() ? hintQuestion.trim() : undefined,
        });

        setHintHistory(response.history || []);
        setHintQuestion("");
      } catch (err: any) {
        console.error("Smart AI Hint failed:", err);
        setHintError(err?.message || "Failed to generate hint. Please try again.");
      } finally {
        setIsHintLoading(false);
      }
    },
    [
      isHintLoading,
      isAuthenticated,
      executionResult,
      currentProblem,
      problemDetails,
      language,
      sourceCode,
      hintQuestion,
    ]
  );

  const handleResetHints = async () => {
    if (!isAuthenticated || isHintLoading) return;
    try {
      await resetCodeHintSession(currentProblem.id);
      setHintHistory([]);
      setHintError(null);
      setShowRevealConfirm(false);
    } catch (err: any) {
      setHintError(err?.message || "Failed to reset hint session.");
    }
  };

  // AI Test Case Generator & Runner handlers
  const handleGenerateTests = useCallback(
    async (regenerate = false) => {
      if (isGeneratingTests) return;
      setActiveLeftTab("ai_tests");

      if (!isAuthenticated) {
        setTestGenError("Please sign in or use demo student login to generate AI test cases.");
        return;
      }

      setIsGeneratingTests(true);
      setTestGenError(null);
      setTestWarning(null);

      try {
        const res = await generateTestCases({
          problem_id: currentProblem.id,
          problem_title: currentProblem.title,
          problem_description: problemDetails.description,
          constraints: problemDetails.constraints,
          examples: problemDetails.examples.map((ex) => ({
            input: ex.input,
            expected_output: ex.output,
          })),
          difficulty: currentProblem.difficulty,
          language,
          source_code: sourceCode.trim() ? sourceCode : undefined,
          max_cases: 6,
          regenerate,
        });
        setGeneratedTests(res.test_cases || []);
        setSelectedTestIds(new Set((res.test_cases || []).map((c) => c.test_case_id)));
        setTestWarning(res.missing_context_warning || null);
        setTestRunResult(null);
      } catch (err: any) {
        console.error("Test generation failed:", err);
        setTestGenError(err?.message || "Failed to generate test cases. Please try again.");
      } finally {
        setIsGeneratingTests(false);
      }
    },
    [isGeneratingTests, isAuthenticated, currentProblem, problemDetails, language, sourceCode]
  );

  const handleRunGeneratedTests = useCallback(
    async (onlySelected: boolean) => {
      if (isRunningTests || isGeneratingTests) return;
      if (!sourceCode.trim()) {
        setTestGenError("Your editor is empty. Write some code before running generated tests.");
        return;
      }
      if (!isAuthenticated) {
        setTestGenError("Please sign in to run generated test cases.");
        return;
      }
      const ids = onlySelected ? Array.from(selectedTestIds) : undefined;
      if (onlySelected && (!ids || ids.length === 0)) {
        setTestGenError("Select at least one test case to run.");
        return;
      }

      setIsRunningTests(true);
      setTestGenError(null);
      try {
        const res = await runGeneratedTests({
          problem_id: currentProblem.id,
          language,
          source_code: sourceCode,
          test_case_ids: ids,
        });
        setTestRunResult(res);
      } catch (err: any) {
        console.error("Test execution failed:", err);
        setTestGenError(err?.message || "Failed to execute generated test cases.");
      } finally {
        setIsRunningTests(false);
      }
    },
    [isRunningTests, isGeneratingTests, sourceCode, isAuthenticated, selectedTestIds, currentProblem.id, language]
  );

  const toggleTestSelection = (id: string) => {
    setSelectedTestIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // AI Code Reviewer handlers
  const handleReviewCode = useCallback(async () => {
    if (isReviewing) return;
    setActiveLeftTab("ai_review");

    if (!sourceCode.trim()) {
      setReviewError("Your editor is empty. Write or paste some code before requesting a code review.");
      return;
    }
    if (!isAuthenticated) {
      setReviewError("Please sign in or use demo student login to request an AI Code Review.");
      return;
    }

    setIsReviewing(true);
    setReviewError(null);
    setAppliedRefactoring(false);

    try {
      const combinedError = [executionResult?.compile_output, executionResult?.stderr]
        .filter((v): v is string => Boolean(v && v.trim()))
        .join("\n");

      const res = await reviewCode({
        source_code: sourceCode,
        language,
        problem_id: currentProblem.id,
        problem_title: currentProblem.title,
        problem_description: problemDetails.description,
        execution_output: executionResult?.stdout?.trim() ? executionResult.stdout : undefined,
        execution_error: combinedError || undefined,
        complexity_summary: complexityResult?.summary,
      });
      setReviewResult(res);
    } catch (err: any) {
      console.error("AI Code Review failed:", err);
      setReviewError(err?.message || "Failed to generate code review. Please try again.");
    } finally {
      setIsReviewing(false);
    }
  }, [isReviewing, sourceCode, isAuthenticated, executionResult, language, currentProblem, problemDetails.description, complexityResult]);

  const handleApplyRefactoring = () => {
    if (!reviewResult?.suggested_refactoring) return;
    handleCodeChange(reviewResult.suggested_refactoring);
    setAppliedRefactoring(true);
  };

  // AI Interview Mode handlers
  const handleStartInterview = async (useCurrentProblem: boolean) => {
    if (isInterviewBusy) return;
    if (!isAuthenticated) {
      setInterviewError("Please sign in or use demo student login to start an AI Interview.");
      return;
    }
    setIsInterviewBusy(true);
    setInterviewError(null);
    try {
      const sess = await startInterview({
        interview_type: interviewType,
        difficulty: useCurrentProblem ? (currentProblem.difficulty as InterviewDifficulty) : interviewDifficulty,
        topic: useCurrentProblem ? currentProblem.category : interviewTopic,
        language,
        duration_minutes: interviewDuration,
        style: interviewStyle,
        ...(useCurrentProblem
          ? {
              problem_id: currentProblem.id,
              problem_title: currentProblem.title,
              problem_description: problemDetails.description,
              examples: problemDetails.examples.map((ex) => ({
                input: ex.input,
                expected_output: ex.output,
              })),
              constraints: problemDetails.constraints,
            }
          : {}),
      });
      setInterviewSession(sess);
      setInterviewSecondsLeft(sess.duration_minutes * 60);
      listInterviews().then(setInterviewHistory).catch(() => {});
    } catch (err: any) {
      setInterviewError(err?.message || "Failed to start interview session.");
    } finally {
      setIsInterviewBusy(false);
    }
  };

  const handleResumeInterview = async (sessionId: number) => {
    if (isInterviewBusy) return;
    setIsInterviewBusy(true);
    setInterviewError(null);
    try {
      const sess = await getInterview(sessionId);
      setInterviewSession(sess);
      setInterviewSecondsLeft(sess.duration_minutes * 60);
    } catch (err: any) {
      setInterviewError(err?.message || "Failed to load interview session.");
    } finally {
      setIsInterviewBusy(false);
    }
  };

  const handleInterviewRespond = async (requestHint = false) => {
    if (!interviewSession || isInterviewBusy) return;
    const msg = requestHint
      ? interviewReplyInput.trim() || "I am stuck and would like a small hint."
      : interviewReplyInput.trim();
    if (!msg) {
      setInterviewError("Please enter your response or approach explanation.");
      return;
    }
    setIsInterviewBusy(true);
    setInterviewError(null);
    try {
      const updated = await respondInterview(interviewSession.session_id, {
        message: msg,
        source_code: sourceCode.trim() ? sourceCode : undefined,
        request_hint: requestHint,
      });
      setInterviewSession(updated);
      setInterviewReplyInput("");
    } catch (err: any) {
      setInterviewError(err?.message || "Failed to submit interview response.");
    } finally {
      setIsInterviewBusy(false);
    }
  };

  const handleInterviewSubmitCode = async () => {
    if (!interviewSession || isInterviewBusy) return;
    if (!sourceCode.trim()) {
      setInterviewError("Your editor is empty. Write code before running & submitting to the interviewer.");
      return;
    }
    setIsInterviewBusy(true);
    setInterviewError(null);
    try {
      const updated = await submitInterviewCode(interviewSession.session_id, {
        source_code: sourceCode,
        stdin: stdin.trim() ? stdin : "",
        language,
      });
      setInterviewSession(updated);
    } catch (err: any) {
      setInterviewError(err?.message || "Failed to execute and evaluate interview code.");
    } finally {
      setIsInterviewBusy(false);
    }
  };

  const handleEndInterview = async () => {
    if (!interviewSession || isInterviewBusy) return;
    setIsInterviewBusy(true);
    setInterviewError(null);
    try {
      const updated = await endInterview(interviewSession.session_id);
      setInterviewSession(updated);
      listInterviews().then(setInterviewHistory).catch(() => {});
    } catch (err: any) {
      setInterviewError(err?.message || "Failed to conclude interview.");
    } finally {
      setIsInterviewBusy(false);
    }
  };

  // Submit Solution
  const handleSubmitCode = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setConsoleOpen(true);
    await handleRunCode();
    // Mark as solved on accepted execution
    if (!isSolved) {
      await toggleSolved();
    }
    setSubmissionSuccess(true);
    setIsSubmitting(false);
  };

  // Keyboard shortcut Ctrl+Enter to run
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        handleRunCode();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleRunCode]);

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedOutput(true);
    setTimeout(() => setCopiedOutput(false), 2000);
  };

  return (
    <div className="min-h-screen bg-[#0F172A] text-slate-100 font-body flex flex-col">
      {/* ============================================================== */}
      {/* TOP COMPACT NAVIGATION BAR (LeetCode / NeetCode Style)         */}
      {/* ============================================================== */}
      <header className="h-13 bg-[#1E293B] border-b border-slate-700/60 px-4 flex items-center justify-between gap-3 flex-shrink-0 z-30">
        <div className="flex items-center gap-3">
          {/* Back to Questions List Button */}
          <Link
            href="/leetcode"
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors border border-slate-700/80"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">All Questions</span>
          </Link>

          {/* Sheet & Problem Navigator */}
          <div className="flex items-center gap-1 text-xs">
            <span className="px-2 py-0.5 rounded bg-primary/20 text-primary font-mono font-semibold text-[11px] hidden md:inline">
              {sheetParam === "neetcode150"
                ? "NeetCode 150"
                : sheetParam === "blind75"
                ? "Blind 75"
                : "Striver's A2Z"}
            </span>

            {/* Prev / Next Question Buttons */}
            <div className="flex items-center gap-0.5 ml-1">
              <button
                disabled={!prevProblem}
                onClick={() =>
                  prevProblem &&
                  router.push(`/codelab?problem=${prevProblem.slug}&sheet=${sheetParam}`)
                }
                title={prevProblem ? `Previous: ${prevProblem.title}` : "No previous problem"}
                className="p-1 rounded hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed text-slate-300"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                disabled={!nextProblem}
                onClick={() =>
                  nextProblem &&
                  router.push(`/codelab?problem=${nextProblem.slug}&sheet=${sheetParam}`)
                }
                title={nextProblem ? `Next: ${nextProblem.title}` : "No next problem"}
                className="p-1 rounded hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed text-slate-300"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Current Problem Name with Mark Solved */}
            <div className="flex items-center gap-2 ml-1">
              <span className="font-bold text-sm text-white flex items-center gap-1.5">
                <span>{currentProblem.id}.</span>
                <span>{currentProblem.title}</span>
              </span>

              {/* Status Mark Solved Button */}
              <button
                onClick={toggleSolved}
                className="cursor-pointer transition-transform active:scale-95"
                title={isSolved ? "Mark as unsolved" : "Mark as solved"}
              >
                {isSolved ? (
                  <div className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-xs">
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </div>
                ) : (
                  <div className="w-5 h-5 rounded-full border border-slate-500 hover:border-emerald-400 hover:bg-emerald-500/10 transition-colors" />
                )}
              </button>

              {/* Star Bookmark */}
              <button
                onClick={toggleStar}
                className="p-1 text-slate-400 hover:text-amber-400 transition-colors"
                title={isStarred ? "Starred" : "Star problem"}
              >
                <Star
                  className={`w-4 h-4 ${
                    isStarred ? "text-amber-400 fill-amber-400" : ""
                  }`}
                />
              </button>
            </div>
          </div>
        </div>

        {/* Right Controls: Language, Run, Submit */}
        <div className="flex items-center gap-2.5">
          {/* Language Selector */}
          <select
            value={language}
            onChange={(e) => handleLanguageChange(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-100 font-mono text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
          >
            <option value="python">Python 3</option>
            <option value="java">Java 21</option>
            <option value="cpp">C++17</option>
          </select>

          {/* Reset Code */}
          <button
            onClick={handleResetCode}
            title="Reset code to starter template"
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 transition-colors border border-slate-700/80 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          {/* Explain Code Button */}
          <button
            onClick={handleExplainCode}
            disabled={isExplaining}
            title="Explain current editor code with StudyPilot AI"
            className={`px-3 py-1.5 rounded-lg font-mono text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              isExplaining
                ? "bg-violet-600/40 text-violet-200 cursor-not-allowed border border-violet-500/30"
                : "bg-violet-600/20 hover:bg-violet-600/30 text-violet-200 border border-violet-500/40 active:scale-95"
            }`}
          >
            {isExplaining ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-300" />
                <span className="hidden sm:inline">Explaining...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5 text-violet-300" />
                <span className="hidden sm:inline">Explain Code</span>
              </>
            )}
          </button>

          {/* AI Debugger Button */}
          <button
            onClick={handleDebugCode}
            disabled={isDebugging}
            title="Diagnose compilation, runtime, or logical errors with AI Debugger"
            className={`px-3 py-1.5 rounded-lg font-mono text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              isDebugging
                ? "bg-amber-600/40 text-amber-200 cursor-not-allowed border border-amber-500/30"
                : "bg-amber-600/20 hover:bg-amber-600/30 text-amber-200 border border-amber-500/40 active:scale-95"
            }`}
          >
            {isDebugging ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-300" />
                <span className="hidden sm:inline">Debugging...</span>
              </>
            ) : (
              <>
                <Bug className="w-3.5 h-3.5 text-amber-300" />
                <span className="hidden sm:inline">AI Debugger</span>
              </>
            )}
          </button>

          {/* Analyze Complexity Button */}
          <button
            onClick={handleAnalyzeComplexity}
            disabled={isAnalyzingComplexity}
            title="Analyze Time & Space Complexity of current editor code"
            className={`px-3 py-1.5 rounded-lg font-mono text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              isAnalyzingComplexity
                ? "bg-sky-600/40 text-sky-200 cursor-not-allowed border border-sky-500/30"
                : "bg-sky-600/20 hover:bg-sky-600/30 text-sky-200 border border-sky-500/40 active:scale-95"
            }`}
          >
            {isAnalyzingComplexity ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-300" />
                <span className="hidden sm:inline">Analyzing...</span>
              </>
            ) : (
              <>
                <Cpu className="w-3.5 h-3.5 text-sky-300" />
                <span className="hidden md:inline">Analyze Complexity</span>
              </>
            )}
          </button>

          {/* Generate Test Cases Button */}
          <button
            onClick={() => handleGenerateTests(false)}
            disabled={isGeneratingTests}
            title="Generate normal, edge, boundary, and stress test cases"
            className={`px-3 py-1.5 rounded-lg font-mono text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              isGeneratingTests
                ? "bg-teal-600/40 text-teal-200 cursor-not-allowed border border-teal-500/30"
                : "bg-teal-600/20 hover:bg-teal-600/30 text-teal-200 border border-teal-500/40 active:scale-95"
            }`}
          >
            {isGeneratingTests ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-300" />
                <span className="hidden sm:inline">Generating...</span>
              </>
            ) : (
              <>
                <Layers className="w-3.5 h-3.5 text-teal-300" />
                <span className="hidden xl:inline">Generate Tests</span>
              </>
            )}
          </button>

          {/* AI Code Review Button */}
          <button
            onClick={handleReviewCode}
            disabled={isReviewing}
            title="Get a PR-style AI Code Review"
            className={`px-3 py-1.5 rounded-lg font-mono text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              isReviewing
                ? "bg-indigo-600/40 text-indigo-200 cursor-not-allowed border border-indigo-500/30"
                : "bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-200 border border-indigo-500/40 active:scale-95"
            }`}
          >
            {isReviewing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-300" />
                <span className="hidden sm:inline">Reviewing...</span>
              </>
            ) : (
              <>
                <CheckCheck className="w-3.5 h-3.5 text-indigo-300" />
                <span className="hidden xl:inline">AI Review</span>
              </>
            )}
          </button>

          {/* AI Interview Button */}
          <button
            onClick={() => setActiveLeftTab("ai_interview")}
            title="Start or resume AI Technical Interview Mode"
            className={`px-3 py-1.5 rounded-lg font-mono text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              interviewSession?.status === "active"
                ? "bg-rose-600/20 hover:bg-rose-600/30 text-rose-200 border border-rose-500/40"
                : "bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600"
            }`}
          >
            <Clock className="w-3.5 h-3.5 text-rose-300" />
            <span className="hidden xl:inline">
              {interviewSession?.status === "active" ? "Interview Live" : "Interview"}
            </span>
          </button>

          {/* Run Code Button */}
          <button
            onClick={handleRunCode}
            disabled={isRunning}
            className={`px-3.5 py-1.5 rounded-lg font-mono text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              isRunning
                ? "bg-slate-700 text-slate-400 cursor-not-allowed"
                : "bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 active:scale-95"
            }`}
          >
            {isRunning ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                <span>Running...</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current text-slate-200" />
                <span>Run</span>
                <kbd className="hidden md:inline-block text-[10px] bg-slate-900 px-1 py-0.2 rounded text-slate-400 font-mono">
                  Ctrl+Enter
                </kbd>
              </>
            )}
          </button>

          {/* Submit Button */}
          <button
            onClick={handleSubmitCode}
            disabled={isSubmitting || isRunning}
            className={`px-4 py-1.5 rounded-lg font-mono text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              isSubmitting
                ? "bg-emerald-600/60 text-white cursor-not-allowed"
                : "bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs active:scale-95"
            }`}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Submitting...</span>
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" />
                <span>Submit</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* ============================================================== */}
      {/* MAIN SPLIT SCREEN: LEFT QUESTION PANE & RIGHT CODE IDE PANE   */}
      {/* ============================================================== */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 overflow-hidden">
        {/* ==================== LEFT PANE: QUESTION WORKSPACE ==================== */}
        <div className="lg:col-span-5 border-r border-slate-700/60 bg-[#0B1329] flex flex-col min-h-0 overflow-hidden">
          {/* Question Tabs: Question, Solution/Hints, Notes */}
          <div className="h-10 bg-[#131D36] border-b border-slate-700/60 px-3 flex items-center gap-1 flex-shrink-0">
            <button
              onClick={() => setActiveLeftTab("question")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeLeftTab === "question"
                  ? "bg-[#1E293B] text-primary"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Question</span>
            </button>

            <button
              onClick={() => setActiveLeftTab("hints")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeLeftTab === "hints"
                  ? "bg-[#1E293B] text-primary"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Hints &amp; Approach</span>
            </button>

            <button
              onClick={() => setActiveLeftTab("notes")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeLeftTab === "notes"
                  ? "bg-[#1E293B] text-primary"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Personal Notes</span>
            </button>

            <button
              onClick={() => setActiveLeftTab("ai_explain")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeLeftTab === "ai_explain"
                  ? "bg-[#1E293B] text-violet-300"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Explain</span>
            </button>

            <button
              onClick={() => setActiveLeftTab("ai_debug")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeLeftTab === "ai_debug"
                  ? "bg-[#1E293B] text-amber-300"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Bug className="w-3.5 h-3.5" />
              <span>AI Debugger</span>
            </button>

            <button
              onClick={() => setActiveLeftTab("ai_complexity")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeLeftTab === "ai_complexity"
                  ? "bg-[#1E293B] text-sky-300"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>Complexity</span>
            </button>

            <button
              onClick={() => setActiveLeftTab("ai_tests")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeLeftTab === "ai_tests"
                  ? "bg-[#1E293B] text-teal-300"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>AI Tests</span>
            </button>

            <button
              onClick={() => setActiveLeftTab("ai_review")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeLeftTab === "ai_review"
                  ? "bg-[#1E293B] text-indigo-300"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>AI Review</span>
            </button>

            <button
              onClick={() => setActiveLeftTab("ai_interview")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeLeftTab === "ai_interview"
                  ? "bg-[#1E293B] text-rose-300"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Interview</span>
            </button>
          </div>

          {/* Question Tab Content (Scrollable) */}
          <div className="flex-1 overflow-y-auto p-5 text-xs text-slate-300 space-y-5 leading-relaxed">
            {/* TAB 1: QUESTION DESCRIPTION & EXAMPLES */}
            {activeLeftTab === "question" && (
              <div className="space-y-5">
                {/* Title & Metadata Tags */}
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1 className="text-xl font-bold text-white tracking-tight">
                      {currentProblem.title}
                    </h1>
                    {isSolved && (
                      <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        currentProblem.difficulty === "Easy"
                          ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                          : currentProblem.difficulty === "Medium"
                          ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                          : "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                      }`}
                    >
                      {currentProblem.difficulty}
                    </span>

                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-400 font-mono text-[11px]">
                      {currentProblem.category}
                    </span>

                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-400 font-mono text-[11px]">
                      {currentProblem.pattern}
                    </span>

                    <a
                      href={currentProblem.leetcodeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-auto text-slate-400 hover:text-primary flex items-center gap-1 font-mono text-[11px]"
                    >
                      <span>LeetCode</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                {/* Problem Description Text */}
                <div className="text-slate-200 text-sm space-y-3 whitespace-pre-wrap leading-relaxed">
                  {problemDetails.description}
                </div>

                {/* Examples Box */}
                <div className="space-y-3 pt-2">
                  <h3 className="font-semibold text-slate-200 text-xs uppercase tracking-wider font-mono">
                    Examples
                  </h3>

                  {problemDetails.examples.map((ex, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1.5 font-mono text-xs"
                    >
                      <div className="font-bold text-slate-200 text-[11px]">
                        Example {idx + 1}:
                      </div>
                      <div>
                        <span className="text-slate-400">Input: </span>
                        <span className="text-emerald-300">{ex.input}</span>
                      </div>
                      <div>
                        <span className="text-slate-400">Output: </span>
                        <span className="text-emerald-400 font-bold">{ex.output}</span>
                      </div>
                      {ex.explanation && (
                        <div className="text-slate-400 text-[11px] font-sans pt-1">
                          <span className="font-semibold text-slate-300">Explanation: </span>
                          {ex.explanation}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Constraints List */}
                <div className="space-y-2 pt-2">
                  <h3 className="font-semibold text-slate-200 text-xs uppercase tracking-wider font-mono">
                    Constraints
                  </h3>
                  <ul className="list-disc list-inside space-y-1 text-slate-400 font-mono text-xs">
                    {problemDetails.constraints.map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {/* TAB 2: HINTS & APPROACH */}
            {activeLeftTab === "hints" && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-primary/10 border border-primary/20 space-y-2">
                  <div className="flex items-center gap-1.5 text-primary font-bold">
                    <Sparkles className="w-4 h-4" />
                    <span>Algorithmic Pattern</span>
                  </div>
                  <p className="text-sm font-semibold text-white">
                    {currentProblem.pattern}
                  </p>
                  <p className="text-xs text-slate-300">
                    {currentProblem.hint}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1">
                    <span className="text-[10px] uppercase font-semibold text-slate-400 font-mono">
                      Target Time Complexity
                    </span>
                    <div className="font-mono text-sm font-bold text-emerald-400">
                      {currentProblem.timeComplexity}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1">
                    <span className="text-[10px] uppercase font-semibold text-slate-400 font-mono">
                      Target Space Complexity
                    </span>
                    <div className="font-mono text-sm font-bold text-sky-400">
                      {currentProblem.spaceComplexity}
                    </div>
                  </div>
                </div>

                {/* Smart AI Progressive Hints (Levels 1-5) */}
                <div className="p-4 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-3.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                        <HelpCircle className="w-3.5 h-3.5 text-primary" />
                        <span>Progressive Smart AI Hints</span>
                      </h4>
                      <p className="text-[11px] text-slate-400">
                        Step-by-step guidance (Level {highestHintLevel} / 5) without spoiling the solution.
                      </p>
                    </div>

                    {hintHistory.length > 0 && (
                      <button
                        onClick={handleResetHints}
                        disabled={isHintLoading}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 font-mono text-[10px] cursor-pointer"
                      >
                        Reset Hints
                      </button>
                    )}
                  </div>

                  {/* 5-level progress indicator */}
                  <div className="grid grid-cols-5 gap-1.5">
                    {[1, 2, 3, 4, 5].map((lvl) => (
                      <div
                        key={lvl}
                        className={`h-1.5 rounded-full transition-colors ${
                          lvl <= highestHintLevel
                            ? lvl === 5
                              ? "bg-amber-400"
                              : "bg-primary"
                            : "bg-slate-800"
                        }`}
                        title={`Level ${lvl}`}
                      />
                    ))}
                  </div>

                  {/* Optional specific question */}
                  <input
                    type="text"
                    value={hintQuestion}
                    onChange={(e) => setHintQuestion(e.target.value)}
                    placeholder="Optional: ask where you're stuck (e.g. why does my loop miss edge cases?)"
                    className="w-full px-3 py-2 rounded-lg bg-[#0F172A] border border-slate-700/80 text-slate-200 placeholder-slate-500 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                  />

                  {/* Action Buttons */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {highestHintLevel < 4 && (
                      <button
                        onClick={() =>
                          handleRequestHint({ level: Math.min(4, highestHintLevel + 1) })
                        }
                        disabled={isHintLoading}
                        className="px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed text-white font-mono text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        {isHintLoading ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Generating Hint...</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>
                              {highestHintLevel === 0
                                ? "Get Hint (Level 1)"
                                : `Next Hint (Level ${highestHintLevel + 1})`}
                            </span>
                          </>
                        )}
                      </button>
                    )}

                    {!isSolutionRevealed && (
                      <button
                        onClick={() => setShowRevealConfirm(true)}
                        disabled={isHintLoading}
                        className="px-3 py-1.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/40 text-amber-200 font-mono text-xs font-semibold cursor-pointer"
                      >
                        Reveal Solution (Level 5)
                      </button>
                    )}
                  </div>

                  {/* Explicit confirmation before Level 5 reveal */}
                  {showRevealConfirm && !isSolutionRevealed && (
                    <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 space-y-2 text-xs">
                      <p className="text-amber-200 font-medium">
                        Warning: Level 5 reveals the complete algorithm walkthrough and solution code. Are you sure?
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleRequestHint({ level: 5, revealSolution: true })}
                          disabled={isHintLoading}
                          className="px-3 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white font-mono text-[11px] font-semibold cursor-pointer"
                        >
                          Yes, Reveal Solution
                        </button>
                        <button
                          onClick={() => setShowRevealConfirm(false)}
                          className="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 font-mono text-[11px] cursor-pointer"
                        >
                          Keep Trying
                        </button>
                      </div>
                    </div>
                  )}

                  {hintError && (
                    <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start justify-between gap-2">
                      <span>{hintError}</span>
                      <button
                        onClick={() => handleRequestHint()}
                        className="px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-mono text-[10px] cursor-pointer"
                      >
                        Retry
                      </button>
                    </div>
                  )}

                  {/* Empty state */}
                  {!isHintLoading && hintHistory.length === 0 && !hintError && (
                    <div className="text-[11px] text-slate-400 pt-1">
                      No hints requested yet. Works even before writing code—click <strong>Get Hint (Level 1)</strong> to start.
                    </div>
                  )}

                  {/* Hint History Cards */}
                  {hintHistory.length > 0 && (
                    <div className="space-y-3 pt-1">
                      {hintHistory.map((h, idx) => (
                        <div
                          key={idx}
                          className={`p-3.5 rounded-xl border space-y-2 ${
                            h.is_solution_revealed
                              ? "bg-amber-500/5 border-amber-500/30"
                              : "bg-[#0F172A] border-slate-800"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-bold text-primary">
                              Level {h.hint_level}: {h.hint_title}
                            </span>
                            {h.is_solution_revealed && (
                              <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[10px]">
                                Solution Revealed
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">
                            {h.hint_content}
                          </p>
                          {h.learning_objective && (
                            <div className="text-[11px] text-slate-400">
                              <strong className="text-slate-300">Goal:</strong> {h.learning_objective}
                            </div>
                          )}
                          {h.next_step && (
                            <div className="text-[11px] text-emerald-300/90">
                              <strong>Next step:</strong> {h.next_step}
                            </div>
                          )}
                          {h.is_solution_revealed && h.solution_content && (
                            <pre className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-emerald-300 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap">
                              {h.solution_content}
                            </pre>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: NOTES & SCRATCHPAD */}
            {activeLeftTab === "notes" && (
              <div className="space-y-3 h-full flex flex-col">
                <div className="text-xs text-slate-400">
                  Save your personal notes, trade-offs, and key insights for this question.
                </div>
                <textarea
                  value={userNote}
                  onChange={(e) => handleSaveNote(e.target.value)}
                  placeholder="Write notes here... (e.g. remember to check empty edge cases, two-pointer trick, etc.)"
                  className="w-full flex-1 min-h-[300px] p-3 rounded-xl bg-[#131D36] border border-slate-700/60 text-slate-200 placeholder-slate-500 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-primary resize-none"
                />
              </div>
            )}

            {/* TAB 4: AI CODE EXPLANATION */}
            {activeLeftTab === "ai_explain" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-violet-400" />
                    <span className="font-bold text-sm text-white">AI Code Explanation</span>
                  </div>
                  <button
                    onClick={handleExplainCode}
                    disabled={isExplaining}
                    className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-mono text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {isExplaining ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Analyzing...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3 h-3" />
                        <span>{explainResult ? "Re-explain Code" : "Explain Editor Code"}</span>
                      </>
                    )}
                  </button>
                </div>

                {explainError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
                    <span>{explainError}</span>
                  </div>
                )}

                {isExplaining && (
                  <div className="p-6 rounded-xl bg-[#131D36] border border-slate-700/60 flex flex-col items-center justify-center gap-2.5 text-slate-300">
                    <Loader2 className="w-6 h-6 animate-spin text-violet-400" />
                    <span className="text-xs font-medium">Analyzing your {language.toUpperCase()} code with Gemini...</span>
                  </div>
                )}

                {!isExplaining && !explainResult && !explainError && (
                  <div className="p-5 rounded-xl bg-[#131D36] border border-slate-700/60 text-slate-400 text-xs space-y-2">
                    <p>
                      Click <strong className="text-slate-200">Explain Code</strong> in the toolbar above to get a structured breakdown of your current editor code—even before running it.
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Includes overview, algorithm logic, step-by-step trace, example walkthrough, key concepts, and improvement tips.
                    </p>
                  </div>
                )}

                {!isExplaining && explainResult && (
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
                      <span>Language: {explainResult.language.toUpperCase()}</span>
                      {explainResult.has_execution_context && (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                          Grounded with execution output
                        </span>
                      )}
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1.5">
                      <h4 className="text-[11px] font-mono uppercase tracking-wider text-violet-300 font-semibold">
                        A. Code Overview
                      </h4>
                      <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">
                        {explainResult.sections.overview}
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1.5">
                      <h4 className="text-[11px] font-mono uppercase tracking-wider text-violet-300 font-semibold">
                        B. Approach &amp; Logic
                      </h4>
                      <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">
                        {explainResult.sections.approach}
                      </p>
                    </div>

                    {explainResult.sections.step_by_step.length > 0 && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-2">
                        <h4 className="text-[11px] font-mono uppercase tracking-wider text-violet-300 font-semibold">
                          C. Step-by-Step Explanation
                        </h4>
                        <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-200 leading-relaxed">
                          {explainResult.sections.step_by_step.map((step, idx) => (
                            <li key={idx}>{step}</li>
                          ))}
                        </ol>
                      </div>
                    )}

                    {explainResult.sections.example_walkthrough && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <h4 className="text-[11px] font-mono uppercase tracking-wider text-violet-300 font-semibold">
                            D. Example Walkthrough
                          </h4>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-400">
                            Illustrative trace
                          </span>
                        </div>
                        <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">
                          {explainResult.sections.example_walkthrough}
                        </p>
                      </div>
                    )}

                    {explainResult.sections.key_concepts.length > 0 && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-2">
                        <h4 className="text-[11px] font-mono uppercase tracking-wider text-violet-300 font-semibold">
                          E. Key Concepts
                        </h4>
                        <ul className="list-disc list-inside space-y-1 text-xs text-slate-200 leading-relaxed">
                          {explainResult.sections.key_concepts.map((concept, idx) => (
                            <li key={idx}>{concept}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {explainResult.sections.improvements.length > 0 && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-2">
                        <h4 className="text-[11px] font-mono uppercase tracking-wider text-amber-300 font-semibold">
                          F. Possible Improvements
                        </h4>
                        <ul className="list-disc list-inside space-y-1 text-xs text-slate-200 leading-relaxed">
                          {explainResult.sections.improvements.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="p-3.5 rounded-xl bg-violet-500/10 border border-violet-500/30 space-y-1.5">
                      <h4 className="text-[11px] font-mono uppercase tracking-wider text-violet-300 font-semibold">
                        G. Summary
                      </h4>
                      <p className="text-xs text-slate-100 leading-relaxed whitespace-pre-wrap">
                        {explainResult.sections.summary}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 8: AI CODE REVIEWER */}
            {activeLeftTab === "ai_review" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <CheckCheck className="w-4 h-4 text-indigo-400" />
                    <span className="font-bold text-sm text-white">AI Code Review</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {reviewResult && (
                      <button
                        onClick={() =>
                          copyToClipboard(
                            `${reviewResult.overall_assessment}\n\nSummary: ${reviewResult.summary}\n\nFindings:\n` +
                              reviewResult.findings
                                .map((f) => `- [${f.severity.toUpperCase()}] ${f.title}: ${f.suggested_improvement}`)
                                .join("\n")
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Copy Review</span>
                      </button>
                    )}
                    <button
                      onClick={handleReviewCode}
                      disabled={isReviewing}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-mono text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      {isReviewing ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Reviewing...</span>
                        </>
                      ) : (
                        <>
                          <CheckCheck className="w-3 h-3" />
                          <span>{reviewResult ? "Re-review" : "Review Code"}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {reviewError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start justify-between gap-2">
                    <span>{reviewError}</span>
                    <button
                      onClick={handleReviewCode}
                      className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-200 font-mono text-[10px] cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {isReviewing && (
                  <div className="p-6 rounded-xl bg-[#131D36] border border-slate-700/60 flex flex-col items-center justify-center gap-2 text-slate-300">
                    <Loader2 className="w-6 h-6 animate-spin text-indigo-400" />
                    <span className="text-xs">Conducting PR-style review of your {language.toUpperCase()} code...</span>
                  </div>
                )}

                {!isReviewing && !reviewResult && !reviewError && (
                  <div className="p-5 rounded-xl bg-[#131D36] border border-slate-700/60 text-slate-400 text-xs space-y-1.5">
                    <p>
                      Click <strong className="text-slate-200">AI Review</strong> to receive structured feedback on readability, maintainability, efficiency, error handling, code smells, and security.
                    </p>
                  </div>
                )}

                {!isReviewing && reviewResult && (
                  <div className="space-y-3.5">
                    <div className="flex items-center gap-2 flex-wrap font-mono text-[11px]">
                      <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 uppercase">
                        Quality: {reviewResult.overall_quality.replace("_", " ")}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {reviewResult.review_disclaimer}
                      </span>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1.5">
                      <h4 className="text-[11px] font-mono uppercase tracking-wider text-indigo-300 font-semibold">
                        Overall Assessment
                      </h4>
                      <p className="text-xs text-slate-100 leading-relaxed whitespace-pre-wrap">
                        {reviewResult.overall_assessment}
                      </p>
                    </div>

                    {reviewResult.strengths.length > 0 && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-emerald-500/30 space-y-1.5">
                        <h4 className="text-[11px] font-mono uppercase tracking-wider text-emerald-300 font-semibold">
                          Strengths
                        </h4>
                        <ul className="list-disc list-inside space-y-1 text-xs text-slate-200">
                          {reviewResult.strengths.map((s, idx) => (
                            <li key={idx}>{s}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Findings grouped by severity */}
                    {(["critical", "high", "medium", "low", "informational"] as const).map((sev) => {
                      const group = reviewResult.findings.filter((f) => f.severity === sev);
                      if (group.length === 0) return null;
                      return (
                        <div key={sev} className="space-y-2">
                          <h4 className="text-[11px] font-mono uppercase tracking-wider text-slate-300 font-semibold">
                            {sev} Findings ({group.length})
                          </h4>
                          {group.map((f) => (
                            <div
                              key={f.finding_id}
                              className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-2 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="font-semibold text-white">{f.title}</span>
                                <div className="flex items-center gap-1.5 font-mono text-[10px]">
                                  <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 uppercase">
                                    {f.category.replace("_", " ")}
                                  </span>
                                  {f.line_start && (
                                    <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300">
                                      Line {f.line_start}{f.line_end && f.line_end !== f.line_start ? `–${f.line_end}` : ""}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <p className="text-slate-200">{f.description}</p>
                              <p className="text-[11px] text-slate-400">
                                <strong className="text-slate-300">Why it matters:</strong> {f.why_it_matters}
                              </p>
                              <div className="flex items-start justify-between gap-2 p-2.5 rounded-lg bg-[#0F172A] border border-slate-800">
                                <span className="text-[11px] text-emerald-300">
                                  <strong>Suggestion:</strong> {f.suggested_improvement}
                                </span>
                                <button
                                  onClick={() => copyToClipboard(f.suggested_improvement)}
                                  className="text-slate-400 hover:text-white flex-shrink-0 cursor-pointer"
                                  title="Copy suggestion"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })}

                    {reviewResult.suggested_refactoring && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-indigo-500/30 space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <h4 className="text-[11px] font-mono uppercase tracking-wider text-indigo-300 font-semibold">
                            Suggested Refactoring
                          </h4>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => copyToClipboard(reviewResult.suggested_refactoring!)}
                              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono text-[10px] flex items-center gap-1 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                              <span>Copy</span>
                            </button>
                            <button
                              onClick={handleApplyRefactoring}
                              className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-mono text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              <span>{appliedRefactoring ? "Applied to Editor" : "Apply Refactoring"}</span>
                            </button>
                          </div>
                        </div>
                        <pre className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-indigo-200 font-mono text-[11px] overflow-x-auto whitespace-pre">
                          {reviewResult.suggested_refactoring}
                        </pre>
                      </div>
                    )}

                    <div className="p-3.5 rounded-xl bg-indigo-500/10 border border-indigo-500/30 space-y-1">
                      <h4 className="text-[11px] font-mono uppercase tracking-wider text-indigo-300 font-semibold">
                        Summary
                      </h4>
                      <p className="text-xs text-slate-100 leading-relaxed">{reviewResult.summary}</p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 9: AI TECHNICAL INTERVIEW MODE */}
            {activeLeftTab === "ai_interview" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-rose-400" />
                    <span className="font-bold text-sm text-white">AI Technical Interview</span>
                  </div>
                  {interviewSession && (
                    <div className="flex items-center gap-2">
                      {interviewSession.status === "active" && (
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-rose-300 font-mono text-[11px]">
                          {Math.floor(interviewSecondsLeft / 60)}:
                          {String(interviewSecondsLeft % 60).padStart(2, "0")}
                        </span>
                      )}
                      <button
                        onClick={() => setInterviewSession(null)}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 font-mono text-[10px] cursor-pointer"
                      >
                        New Setup
                      </button>
                    </div>
                  )}
                </div>

                {interviewError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
                    {interviewError}
                  </div>
                )}

                {!interviewSession ? (
                  <div className="space-y-4">
                    <div className="p-4 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-3">
                      <div className="grid grid-cols-2 gap-2.5 text-xs">
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 uppercase mb-1">Type</label>
                          <select
                            value={interviewType}
                            onChange={(e) => setInterviewType(e.target.value as InterviewType)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                          >
                            <option value="dsa">DSA</option>
                            <option value="coding_fundamentals">Coding Fundamentals</option>
                            <option value="problem_solving">Problem Solving</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 uppercase mb-1">Difficulty</label>
                          <select
                            value={interviewDifficulty}
                            onChange={(e) => setInterviewDifficulty(e.target.value as InterviewDifficulty)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                          >
                            <option value="Easy">Easy</option>
                            <option value="Medium">Medium</option>
                            <option value="Hard">Hard</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 uppercase mb-1">Topic</label>
                          <select
                            value={interviewTopic}
                            onChange={(e) => setInterviewTopic(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                          >
                            <option value="Arrays">Arrays</option>
                            <option value="Strings">Strings</option>
                            <option value="Binary Search">Binary Search</option>
                            <option value="Linked Lists">Linked Lists</option>
                            <option value="Trees">Trees</option>
                            <option value="Graphs">Graphs</option>
                            <option value="Dynamic Programming">Dynamic Programming</option>
                            <option value="Greedy">Greedy</option>
                            <option value="Backtracking">Backtracking</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 uppercase mb-1">Style &amp; Duration</label>
                          <div className="flex gap-1.5">
                            <select
                              value={interviewStyle}
                              onChange={(e) => setInterviewStyle(e.target.value as InterviewStyle)}
                              className="flex-1 px-2 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                            >
                              <option value="practice">Practice</option>
                              <option value="timed">Timed</option>
                            </select>
                            <select
                              value={interviewDuration}
                              onChange={(e) => setInterviewDuration(Number(e.target.value))}
                              className="w-16 px-1.5 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                            >
                              <option value={15}>15m</option>
                              <option value={30}>30m</option>
                              <option value={45}>45m</option>
                            </select>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap pt-1">
                        <button
                          onClick={() => handleStartInterview(true)}
                          disabled={isInterviewBusy}
                          className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-mono text-xs font-semibold cursor-pointer"
                        >
                          {isInterviewBusy ? "Starting..." : `Interview on #${currentProblem.id}`}
                        </button>
                        <button
                          onClick={() => handleStartInterview(false)}
                          disabled={isInterviewBusy}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-mono text-xs cursor-pointer"
                        >
                          Start Topic Interview
                        </button>
                      </div>
                    </div>

                    {interviewHistory.length > 0 && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-2">
                        <h4 className="text-[11px] font-mono uppercase text-slate-400 font-semibold">
                          Previous Interviews
                        </h4>
                        <div className="space-y-1.5">
                          {interviewHistory.slice(0, 5).map((item) => (
                            <button
                              key={item.session_id}
                              onClick={() => handleResumeInterview(item.session_id)}
                              className="w-full text-left p-2.5 rounded-lg bg-[#0F172A] hover:bg-slate-800 border border-slate-800 flex items-center justify-between gap-2 text-xs cursor-pointer"
                            >
                              <span className="font-medium text-slate-200 truncate">
                                {item.problem_title} ({item.difficulty})
                              </span>
                              <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 uppercase">
                                {item.status}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] font-mono">
                      <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 uppercase">
                        Stage: {interviewSession.stage.replace("_", " ")}
                      </span>
                      <span className="text-slate-400">
                        {interviewSession.difficulty} · {interviewSession.topic} · {interviewSession.style}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1">
                      <div className="font-bold text-white text-xs">{interviewSession.problem_title}</div>
                      <p className="text-[11px] text-slate-300 whitespace-pre-wrap">
                        {interviewSession.problem_description}
                      </p>
                    </div>

                    {/* Conversation Thread */}
                    <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                      {interviewSession.messages.map((m, idx) => (
                        <div
                          key={idx}
                          className={`p-3 rounded-xl text-xs leading-relaxed ${
                            m.role === "interviewer"
                              ? "bg-[#131D36] border border-slate-700/60 text-slate-100"
                              : "bg-primary/15 border border-primary/30 text-slate-100 ml-4"
                          }`}
                        >
                          <div className="text-[10px] font-mono uppercase text-slate-400 mb-1">
                            {m.role === "interviewer" ? "Interviewer" : "You"}
                          </div>
                          <div className="whitespace-pre-wrap">{m.content}</div>
                        </div>
                      ))}
                    </div>

                    {interviewSession.latest_execution && (
                      <div className="p-2.5 rounded-lg bg-[#0F172A] border border-slate-800 font-mono text-[11px] text-slate-300">
                        Last Code Execution: <strong>{interviewSession.latest_execution.status}</strong>
                        {interviewSession.latest_execution.stdout && (
                          <div className="text-emerald-300 mt-1 truncate">
                            Output: {interviewSession.latest_execution.stdout}
                          </div>
                        )}
                      </div>
                    )}

                    {interviewSession.status === "active" && (
                      <div className="space-y-2">
                        <textarea
                          value={interviewReplyInput}
                          onChange={(e) => setInterviewReplyInput(e.target.value)}
                          placeholder="Explain your approach, complexity, or answer the interviewer..."
                          rows={3}
                          className="w-full p-2.5 rounded-xl bg-[#0F172A] border border-slate-700 text-slate-200 text-xs focus:outline-none focus:ring-1 focus:ring-rose-400 resize-none"
                        />
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            onClick={() => handleInterviewRespond(false)}
                            disabled={isInterviewBusy}
                            className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary/90 disabled:opacity-50 text-white font-mono text-[11px] font-semibold cursor-pointer"
                          >
                            {isInterviewBusy ? "Sending..." : "Submit Answer"}
                          </button>
                          <button
                            onClick={handleInterviewSubmitCode}
                            disabled={isInterviewBusy}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-mono text-[11px] font-semibold cursor-pointer"
                          >
                            Run &amp; Discuss Code
                          </button>
                          {interviewSession.style === "practice" && (
                            <button
                              onClick={() => handleInterviewRespond(true)}
                              disabled={isInterviewBusy}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-600/20 border border-amber-500/40 text-amber-200 font-mono text-[11px] cursor-pointer"
                            >
                              Request Hint
                            </button>
                          )}
                          <button
                            onClick={handleEndInterview}
                            disabled={isInterviewBusy}
                            className="ml-auto px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 font-mono text-[11px] font-semibold cursor-pointer"
                          >
                            End Interview
                          </button>
                        </div>
                      </div>
                    )}

                    {interviewSession.evaluation && (
                      <div className="p-4 rounded-xl bg-[#131D36] border border-emerald-500/30 space-y-3 text-xs">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <h4 className="font-mono uppercase text-emerald-300 font-bold text-[11px]">
                            Final Interview Evaluation
                          </h4>
                          <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                            {interviewSession.evaluation.code_correctness_grounded
                              ? "Execution-verified run"
                              : "No passing execution telemetry"}
                          </span>
                        </div>
                        <p className="text-slate-100">{interviewSession.evaluation.overall_assessment}</p>
                        <p className="text-[11px] text-slate-400">
                          {interviewSession.evaluation.evaluation_criteria_note}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
                          <div>
                            <strong className="text-emerald-300">Strengths:</strong>
                            <ul className="list-disc list-inside text-slate-200 mt-1">
                              {interviewSession.evaluation.strengths.map((s, i) => <li key={i}>{s}</li>)}
                            </ul>
                          </div>
                          <div>
                            <strong className="text-amber-300">Areas to Improve:</strong>
                            <ul className="list-disc list-inside text-slate-200 mt-1">
                              {interviewSession.evaluation.weaknesses.map((w, i) => <li key={i}>{w}</li>)}
                            </ul>
                          </div>
                        </div>
                        <div className="text-[11px] space-y-1 text-slate-300">
                          <div><strong>Approach:</strong> {interviewSession.evaluation.approach_quality}</div>
                          <div><strong>Code Quality:</strong> {interviewSession.evaluation.code_quality}</div>
                          <div><strong>Complexity:</strong> {interviewSession.evaluation.complexity_analysis}</div>
                          <div><strong>Communication:</strong> {interviewSession.evaluation.communication_feedback}</div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* TAB 5: AI CODE DEBUGGER */}
            {activeLeftTab === "ai_debug" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Bug className="w-4 h-4 text-amber-400" />
                    <span className="font-bold text-sm text-white">AI Code Debugger</span>
                  </div>
                  <button
                    onClick={handleDebugCode}
                    disabled={isDebugging}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-mono text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {isDebugging ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Analyzing...</span>
                      </>
                    ) : (
                      <>
                        <Bug className="w-3 h-3" />
                        <span>{debugResult ? "Re-run Debugger" : "Diagnose Code"}</span>
                      </>
                    )}
                  </button>
                </div>

                {debugError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
                      <span>{debugError}</span>
                    </div>
                    <button
                      onClick={handleDebugCode}
                      className="px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-mono text-[10px] flex-shrink-0 cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {isDebugging && (
                  <div className="p-6 rounded-xl bg-[#131D36] border border-slate-700/60 flex flex-col items-center justify-center gap-2.5 text-slate-300">
                    <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
                    <span className="text-xs font-medium">
                      Inspecting your {language.toUpperCase()} code and diagnostics with Gemini...
                    </span>
                  </div>
                )}

                {!isDebugging && !debugResult && !debugError && (
                  <div className="p-5 rounded-xl bg-[#131D36] border border-slate-700/60 text-slate-400 text-xs space-y-2">
                    <p>
                      Click <strong className="text-slate-200">AI Debugger</strong> to diagnose compilation, runtime, or logical bugs.
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Works with or without running code first. Running code provides compiler/runtime logs for execution-backed diagnosis.
                    </p>
                  </div>
                )}

                {!isDebugging && debugResult && (
                  <div className="space-y-3.5">
                    <div className="flex items-center gap-2 flex-wrap text-[11px] font-mono">
                      <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 uppercase">
                        {debugResult.error_category}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 uppercase">
                        Severity: {debugResult.severity}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 uppercase">
                        Confidence: {debugResult.confidence}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded border ${
                          debugResult.analysis_mode === "execution_backed"
                            ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
                            : "bg-sky-500/10 text-sky-300 border-sky-500/20"
                        }`}
                      >
                        {debugResult.analysis_mode === "execution_backed"
                          ? "Execution-backed"
                          : "Static analysis"}
                      </span>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1.5">
                      <h4 className="text-[11px] font-mono uppercase tracking-wider text-amber-300 font-semibold">
                        Root Cause
                      </h4>
                      <p className="text-xs text-slate-100 leading-relaxed whitespace-pre-wrap">
                        {debugResult.root_cause}
                      </p>
                    </div>

                    {debugResult.error_location && (
                      <div className="p-3 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1.5 font-mono text-xs">
                        <div className="text-[11px] text-slate-400">
                          Source Location:{" "}
                          <span className="text-amber-300 font-semibold">
                            {debugResult.error_location.line
                              ? `Line ${debugResult.error_location.line}${
                                  debugResult.error_location.column
                                    ? `, Col ${debugResult.error_location.column}`
                                    : ""
                                }`
                              : "Snippet"}
                          </span>
                        </div>
                        {debugResult.error_location.snippet && (
                          <pre className="p-2 rounded bg-slate-950 text-rose-300 overflow-x-auto text-[11px]">
                            {debugResult.error_location.snippet}
                          </pre>
                        )}
                      </div>
                    )}

                    <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1.5">
                      <h4 className="text-[11px] font-mono uppercase tracking-wider text-amber-300 font-semibold">
                        Diagnosis &amp; Explanation
                      </h4>
                      <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">
                        {debugResult.explanation}
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1.5">
                      <h4 className="text-[11px] font-mono uppercase tracking-wider text-emerald-300 font-semibold">
                        Suggested Fix
                      </h4>
                      <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">
                        {debugResult.suggested_fix}
                      </p>
                    </div>

                    {debugResult.corrected_code && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-emerald-500/30 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <h4 className="text-[11px] font-mono uppercase tracking-wider text-emerald-300 font-semibold">
                            Suggested Corrected Code
                          </h4>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => handleCopyDebugCode(debugResult.corrected_code!)}
                              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono text-[10px] flex items-center gap-1 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                              <span>{copiedDebugCode ? "Copied" : "Copy Code"}</span>
                            </button>
                            <button
                              onClick={handleApplyDebugFix}
                              className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              <span>{appliedDebugFix ? "Applied to Editor" : "Apply Fix"}</span>
                            </button>
                          </div>
                        </div>
                        <p className="text-[11px] text-amber-300/90">
                          Review and test AI-generated corrections before relying on them. Your original editor code is preserved until you click Apply Fix.
                        </p>
                        <pre className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-emerald-300 font-mono text-[11px] overflow-x-auto whitespace-pre">
                          {debugResult.corrected_code}
                        </pre>
                      </div>
                    )}

                    {debugResult.prevention_tips.length > 0 && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1.5">
                        <h4 className="text-[11px] font-mono uppercase tracking-wider text-sky-300 font-semibold">
                          Prevention Tips
                        </h4>
                        <ul className="list-disc list-inside space-y-1 text-xs text-slate-200">
                          {debugResult.prevention_tips.map((tip, idx) => (
                            <li key={idx}>{tip}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {debugResult.additional_notes && (
                      <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700/60 text-[11px] text-slate-300">
                        {debugResult.additional_notes}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* TAB 8: AI CODE REVIEWER */}
            {activeLeftTab === "ai_review" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <CheckCheck className="w-4 h-4 text-indigo-400" />
                    <span className="font-bold text-sm text-white">AI Code Review</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {reviewResult && (
                      <button
                        onClick={() =>
                          copyToClipboard(
                            `${reviewResult.overall_assessment}\n\nSummary: ${reviewResult.summary}\n\nFindings:\n` +
                              reviewResult.findings
                                .map((f) => `- [${f.severity.toUpperCase()}] ${f.title}: ${f.suggested_improvement}`)
                                .join("\n")
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Copy Review</span>
                      </button>
                    )}
                    <button
                      onClick={handleReviewCode}
                      disabled={isReviewing}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-mono text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      {isReviewing ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Reviewing...</span>
                        </>
                      ) : (
                        <>
                          <CheckCheck className="w-3 h-3" />
                          <span>{reviewResult ? "Re-review" : "Review Code"}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {reviewError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start justify-between gap-2">
                    <span>{reviewError}</span>
                    <button
                      onClick={handleReviewCode}
                      className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-200 font-mono text-[10px] cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {isReviewing && (
                  <div className="p-6 rounded-xl bg-[#131D36] border border-slate-700/60 flex flex-col items-center justify-center gap-2 text-slate-300">
                    <Loader2 className="w-6 h-6 animate-spin text-indigo-400" />
                    <span className="text-xs">Conducting PR-style review of your {language.toUpperCase()} code...</span>
                  </div>
                )}

                {!isReviewing && !reviewResult && !reviewError && (
                  <div className="p-5 rounded-xl bg-[#131D36] border border-slate-700/60 text-slate-400 text-xs space-y-1.5">
                    <p>
                      Click <strong className="text-slate-200">AI Review</strong> to receive structured feedback on readability, maintainability, efficiency, error handling, code smells, and security.
                    </p>
                  </div>
                )}

                {!isReviewing && reviewResult && (
                  <div className="space-y-3.5">
                    <div className="flex items-center gap-2 flex-wrap font-mono text-[11px]">
                      <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 uppercase">
                        Quality: {reviewResult.overall_quality.replace("_", " ")}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {reviewResult.review_disclaimer}
                      </span>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1.5">
                      <h4 className="text-[11px] font-mono uppercase tracking-wider text-indigo-300 font-semibold">
                        Overall Assessment
                      </h4>
                      <p className="text-xs text-slate-100 leading-relaxed whitespace-pre-wrap">
                        {reviewResult.overall_assessment}
                      </p>
                    </div>

                    {reviewResult.strengths.length > 0 && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-emerald-500/30 space-y-1.5">
                        <h4 className="text-[11px] font-mono uppercase tracking-wider text-emerald-300 font-semibold">
                          Strengths
                        </h4>
                        <ul className="list-disc list-inside space-y-1 text-xs text-slate-200">
                          {reviewResult.strengths.map((s, idx) => (
                            <li key={idx}>{s}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Findings grouped by severity */}
                    {(["critical", "high", "medium", "low", "informational"] as const).map((sev) => {
                      const group = reviewResult.findings.filter((f) => f.severity === sev);
                      if (group.length === 0) return null;
                      return (
                        <div key={sev} className="space-y-2">
                          <h4 className="text-[11px] font-mono uppercase tracking-wider text-slate-300 font-semibold">
                            {sev} Findings ({group.length})
                          </h4>
                          {group.map((f) => (
                            <div
                              key={f.finding_id}
                              className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-2 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="font-semibold text-white">{f.title}</span>
                                <div className="flex items-center gap-1.5 font-mono text-[10px]">
                                  <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 uppercase">
                                    {f.category.replace("_", " ")}
                                  </span>
                                  {f.line_start && (
                                    <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300">
                                      Line {f.line_start}{f.line_end && f.line_end !== f.line_start ? `–${f.line_end}` : ""}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <p className="text-slate-200">{f.description}</p>
                              <p className="text-[11px] text-slate-400">
                                <strong className="text-slate-300">Why it matters:</strong> {f.why_it_matters}
                              </p>
                              <div className="flex items-start justify-between gap-2 p-2.5 rounded-lg bg-[#0F172A] border border-slate-800">
                                <span className="text-[11px] text-emerald-300">
                                  <strong>Suggestion:</strong> {f.suggested_improvement}
                                </span>
                                <button
                                  onClick={() => copyToClipboard(f.suggested_improvement)}
                                  className="text-slate-400 hover:text-white flex-shrink-0 cursor-pointer"
                                  title="Copy suggestion"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })}

                    {reviewResult.suggested_refactoring && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-indigo-500/30 space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <h4 className="text-[11px] font-mono uppercase tracking-wider text-indigo-300 font-semibold">
                            Suggested Refactoring
                          </h4>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => copyToClipboard(reviewResult.suggested_refactoring!)}
                              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono text-[10px] flex items-center gap-1 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                              <span>Copy</span>
                            </button>
                            <button
                              onClick={handleApplyRefactoring}
                              className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-mono text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              <span>{appliedRefactoring ? "Applied to Editor" : "Apply Refactoring"}</span>
                            </button>
                          </div>
                        </div>
                        <pre className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-indigo-200 font-mono text-[11px] overflow-x-auto whitespace-pre">
                          {reviewResult.suggested_refactoring}
                        </pre>
                      </div>
                    )}

                    <div className="p-3.5 rounded-xl bg-indigo-500/10 border border-indigo-500/30 space-y-1">
                      <h4 className="text-[11px] font-mono uppercase tracking-wider text-indigo-300 font-semibold">
                        Summary
                      </h4>
                      <p className="text-xs text-slate-100 leading-relaxed">{reviewResult.summary}</p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 9: AI TECHNICAL INTERVIEW MODE */}
            {activeLeftTab === "ai_interview" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-rose-400" />
                    <span className="font-bold text-sm text-white">AI Technical Interview</span>
                  </div>
                  {interviewSession && (
                    <div className="flex items-center gap-2">
                      {interviewSession.status === "active" && (
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-rose-300 font-mono text-[11px]">
                          {Math.floor(interviewSecondsLeft / 60)}:
                          {String(interviewSecondsLeft % 60).padStart(2, "0")}
                        </span>
                      )}
                      <button
                        onClick={() => setInterviewSession(null)}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 font-mono text-[10px] cursor-pointer"
                      >
                        New Setup
                      </button>
                    </div>
                  )}
                </div>

                {interviewError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
                    {interviewError}
                  </div>
                )}

                {!interviewSession ? (
                  <div className="space-y-4">
                    <div className="p-4 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-3">
                      <div className="grid grid-cols-2 gap-2.5 text-xs">
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 uppercase mb-1">Type</label>
                          <select
                            value={interviewType}
                            onChange={(e) => setInterviewType(e.target.value as InterviewType)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                          >
                            <option value="dsa">DSA</option>
                            <option value="coding_fundamentals">Coding Fundamentals</option>
                            <option value="problem_solving">Problem Solving</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 uppercase mb-1">Difficulty</label>
                          <select
                            value={interviewDifficulty}
                            onChange={(e) => setInterviewDifficulty(e.target.value as InterviewDifficulty)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                          >
                            <option value="Easy">Easy</option>
                            <option value="Medium">Medium</option>
                            <option value="Hard">Hard</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 uppercase mb-1">Topic</label>
                          <select
                            value={interviewTopic}
                            onChange={(e) => setInterviewTopic(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                          >
                            <option value="Arrays">Arrays</option>
                            <option value="Strings">Strings</option>
                            <option value="Binary Search">Binary Search</option>
                            <option value="Linked Lists">Linked Lists</option>
                            <option value="Trees">Trees</option>
                            <option value="Graphs">Graphs</option>
                            <option value="Dynamic Programming">Dynamic Programming</option>
                            <option value="Greedy">Greedy</option>
                            <option value="Backtracking">Backtracking</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 uppercase mb-1">Style &amp; Duration</label>
                          <div className="flex gap-1.5">
                            <select
                              value={interviewStyle}
                              onChange={(e) => setInterviewStyle(e.target.value as InterviewStyle)}
                              className="flex-1 px-2 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                            >
                              <option value="practice">Practice</option>
                              <option value="timed">Timed</option>
                            </select>
                            <select
                              value={interviewDuration}
                              onChange={(e) => setInterviewDuration(Number(e.target.value))}
                              className="w-16 px-1.5 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                            >
                              <option value={15}>15m</option>
                              <option value={30}>30m</option>
                              <option value={45}>45m</option>
                            </select>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap pt-1">
                        <button
                          onClick={() => handleStartInterview(true)}
                          disabled={isInterviewBusy}
                          className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-mono text-xs font-semibold cursor-pointer"
                        >
                          {isInterviewBusy ? "Starting..." : `Interview on #${currentProblem.id}`}
                        </button>
                        <button
                          onClick={() => handleStartInterview(false)}
                          disabled={isInterviewBusy}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-mono text-xs cursor-pointer"
                        >
                          Start Topic Interview
                        </button>
                      </div>
                    </div>

                    {interviewHistory.length > 0 && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-2">
                        <h4 className="text-[11px] font-mono uppercase text-slate-400 font-semibold">
                          Previous Interviews
                        </h4>
                        <div className="space-y-1.5">
                          {interviewHistory.slice(0, 5).map((item) => (
                            <button
                              key={item.session_id}
                              onClick={() => handleResumeInterview(item.session_id)}
                              className="w-full text-left p-2.5 rounded-lg bg-[#0F172A] hover:bg-slate-800 border border-slate-800 flex items-center justify-between gap-2 text-xs cursor-pointer"
                            >
                              <span className="font-medium text-slate-200 truncate">
                                {item.problem_title} ({item.difficulty})
                              </span>
                              <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 uppercase">
                                {item.status}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] font-mono">
                      <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 uppercase">
                        Stage: {interviewSession.stage.replace("_", " ")}
                      </span>
                      <span className="text-slate-400">
                        {interviewSession.difficulty} · {interviewSession.topic} · {interviewSession.style}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1">
                      <div className="font-bold text-white text-xs">{interviewSession.problem_title}</div>
                      <p className="text-[11px] text-slate-300 whitespace-pre-wrap">
                        {interviewSession.problem_description}
                      </p>
                    </div>

                    {/* Conversation Thread */}
                    <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                      {interviewSession.messages.map((m, idx) => (
                        <div
                          key={idx}
                          className={`p-3 rounded-xl text-xs leading-relaxed ${
                            m.role === "interviewer"
                              ? "bg-[#131D36] border border-slate-700/60 text-slate-100"
                              : "bg-primary/15 border border-primary/30 text-slate-100 ml-4"
                          }`}
                        >
                          <div className="text-[10px] font-mono uppercase text-slate-400 mb-1">
                            {m.role === "interviewer" ? "Interviewer" : "You"}
                          </div>
                          <div className="whitespace-pre-wrap">{m.content}</div>
                        </div>
                      ))}
                    </div>

                    {interviewSession.latest_execution && (
                      <div className="p-2.5 rounded-lg bg-[#0F172A] border border-slate-800 font-mono text-[11px] text-slate-300">
                        Last Code Execution: <strong>{interviewSession.latest_execution.status}</strong>
                        {interviewSession.latest_execution.stdout && (
                          <div className="text-emerald-300 mt-1 truncate">
                            Output: {interviewSession.latest_execution.stdout}
                          </div>
                        )}
                      </div>
                    )}

                    {interviewSession.status === "active" && (
                      <div className="space-y-2">
                        <textarea
                          value={interviewReplyInput}
                          onChange={(e) => setInterviewReplyInput(e.target.value)}
                          placeholder="Explain your approach, complexity, or answer the interviewer..."
                          rows={3}
                          className="w-full p-2.5 rounded-xl bg-[#0F172A] border border-slate-700 text-slate-200 text-xs focus:outline-none focus:ring-1 focus:ring-rose-400 resize-none"
                        />
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            onClick={() => handleInterviewRespond(false)}
                            disabled={isInterviewBusy}
                            className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary/90 disabled:opacity-50 text-white font-mono text-[11px] font-semibold cursor-pointer"
                          >
                            {isInterviewBusy ? "Sending..." : "Submit Answer"}
                          </button>
                          <button
                            onClick={handleInterviewSubmitCode}
                            disabled={isInterviewBusy}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-mono text-[11px] font-semibold cursor-pointer"
                          >
                            Run &amp; Discuss Code
                          </button>
                          {interviewSession.style === "practice" && (
                            <button
                              onClick={() => handleInterviewRespond(true)}
                              disabled={isInterviewBusy}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-600/20 border border-amber-500/40 text-amber-200 font-mono text-[11px] cursor-pointer"
                            >
                              Request Hint
                            </button>
                          )}
                          <button
                            onClick={handleEndInterview}
                            disabled={isInterviewBusy}
                            className="ml-auto px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 font-mono text-[11px] font-semibold cursor-pointer"
                          >
                            End Interview
                          </button>
                        </div>
                      </div>
                    )}

                    {interviewSession.evaluation && (
                      <div className="p-4 rounded-xl bg-[#131D36] border border-emerald-500/30 space-y-3 text-xs">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <h4 className="font-mono uppercase text-emerald-300 font-bold text-[11px]">
                            Final Interview Evaluation
                          </h4>
                          <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                            {interviewSession.evaluation.code_correctness_grounded
                              ? "Execution-verified run"
                              : "No passing execution telemetry"}
                          </span>
                        </div>
                        <p className="text-slate-100">{interviewSession.evaluation.overall_assessment}</p>
                        <p className="text-[11px] text-slate-400">
                          {interviewSession.evaluation.evaluation_criteria_note}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
                          <div>
                            <strong className="text-emerald-300">Strengths:</strong>
                            <ul className="list-disc list-inside text-slate-200 mt-1">
                              {interviewSession.evaluation.strengths.map((s, i) => <li key={i}>{s}</li>)}
                            </ul>
                          </div>
                          <div>
                            <strong className="text-amber-300">Areas to Improve:</strong>
                            <ul className="list-disc list-inside text-slate-200 mt-1">
                              {interviewSession.evaluation.weaknesses.map((w, i) => <li key={i}>{w}</li>)}
                            </ul>
                          </div>
                        </div>
                        <div className="text-[11px] space-y-1 text-slate-300">
                          <div><strong>Approach:</strong> {interviewSession.evaluation.approach_quality}</div>
                          <div><strong>Code Quality:</strong> {interviewSession.evaluation.code_quality}</div>
                          <div><strong>Complexity:</strong> {interviewSession.evaluation.complexity_analysis}</div>
                          <div><strong>Communication:</strong> {interviewSession.evaluation.communication_feedback}</div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* TAB 6: AI TIME & SPACE COMPLEXITY ANALYZER */}
            {activeLeftTab === "ai_complexity" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-sky-400" />
                    <span className="font-bold text-sm text-white">Time &amp; Space Complexity</span>
                  </div>
                  <button
                    onClick={handleAnalyzeComplexity}
                    disabled={isAnalyzingComplexity}
                    className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-mono text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {isAnalyzingComplexity ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Analyzing...</span>
                      </>
                    ) : (
                      <>
                        <Cpu className="w-3 h-3" />
                        <span>{complexityResult ? "Re-analyze" : "Analyze Complexity"}</span>
                      </>
                    )}
                  </button>
                </div>

                {complexityError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
                      <span>{complexityError}</span>
                    </div>
                    <button
                      onClick={handleAnalyzeComplexity}
                      className="px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-mono text-[10px] flex-shrink-0 cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {isAnalyzingComplexity && (
                  <div className="p-6 rounded-xl bg-[#131D36] border border-slate-700/60 flex flex-col items-center justify-center gap-2.5 text-slate-300">
                    <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
                    <span className="text-xs font-medium">
                      Analyzing {language.toUpperCase()} complexity &amp; bottlenecks with Gemini...
                    </span>
                  </div>
                )}

                {!isAnalyzingComplexity && !complexityResult && !complexityError && (
                  <div className="p-5 rounded-xl bg-[#131D36] border border-slate-700/60 text-slate-400 text-xs space-y-2">
                    <p>
                      Click <strong className="text-slate-200">Analyze Complexity</strong> to estimate time complexity, auxiliary space, bottlenecks, and trade-offs for your current editor code.
                    </p>
                  </div>
                )}

                {!isAnalyzingComplexity && complexityResult && (
                  <div className="space-y-3.5">
                    <div className="flex items-center gap-2 flex-wrap text-[11px] font-mono">
                      <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 uppercase">
                        Confidence: {complexityResult.confidence}
                      </span>
                      <span className="text-slate-400 text-[10px]">
                        {complexityResult.estimate_disclaimer}
                      </span>
                    </div>

                    {/* A. Complexity Overview */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1">
                        <span className="text-[10px] font-mono uppercase text-slate-400">
                          Time Complexity
                        </span>
                        <div className="font-mono text-base font-bold text-emerald-400">
                          {complexityResult.time_complexity.big_o}
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          {complexityResult.time_complexity.explanation}
                        </p>
                      </div>

                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1">
                        <span className="text-[10px] font-mono uppercase text-slate-400">
                          Auxiliary Space
                        </span>
                        <div className="font-mono text-base font-bold text-sky-400">
                          {complexityResult.space_complexity.big_o}
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          {complexityResult.space_complexity.explanation}
                        </p>
                      </div>
                    </div>

                    {/* B. Case Analysis */}
                    {(complexityResult.best_case || complexityResult.average_case || complexityResult.worst_case) && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-2">
                        <h4 className="text-[11px] font-mono uppercase tracking-wider text-sky-300 font-semibold">
                          Case Analysis
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                          {complexityResult.best_case && (
                            <div className="p-2.5 rounded-lg bg-[#0F172A] border border-slate-800 space-y-1">
                              <span className="text-[10px] font-mono text-slate-400 uppercase">Best</span>
                              <div className="font-mono font-bold text-emerald-400">{complexityResult.best_case.big_o}</div>
                              <p className="text-[11px] text-slate-300">{complexityResult.best_case.explanation}</p>
                            </div>
                          )}
                          {complexityResult.average_case && (
                            <div className="p-2.5 rounded-lg bg-[#0F172A] border border-slate-800 space-y-1">
                              <span className="text-[10px] font-mono text-slate-400 uppercase">Average</span>
                              <div className="font-mono font-bold text-sky-400">{complexityResult.average_case.big_o}</div>
                              <p className="text-[11px] text-slate-300">{complexityResult.average_case.explanation}</p>
                            </div>
                          )}
                          {complexityResult.worst_case && (
                            <div className="p-2.5 rounded-lg bg-[#0F172A] border border-slate-800 space-y-1">
                              <span className="text-[10px] font-mono text-slate-400 uppercase">Worst</span>
                              <div className="font-mono font-bold text-amber-400">{complexityResult.worst_case.big_o}</div>
                              <p className="text-[11px] text-slate-300">{complexityResult.worst_case.explanation}</p>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* C. Explanation / Reasoning */}
                    <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1.5">
                      <h4 className="text-[11px] font-mono uppercase tracking-wider text-sky-300 font-semibold">
                        Algorithmic Reasoning
                      </h4>
                      <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">
                        {complexityResult.reasoning}
                      </p>
                    </div>

                    {/* D. Bottlenecks */}
                    {complexityResult.bottlenecks.length > 0 && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-amber-500/30 space-y-2">
                        <h4 className="text-[11px] font-mono uppercase tracking-wider text-amber-300 font-semibold">
                          Performance Bottlenecks
                        </h4>
                        <div className="space-y-2">
                          {complexityResult.bottlenecks.map((b, idx) => (
                            <div key={idx} className="p-2.5 rounded-lg bg-[#0F172A] border border-slate-800 space-y-1 text-xs">
                              <div className="flex items-center justify-between gap-2 font-mono">
                                <span className="font-semibold text-amber-200">{b.section}</span>
                                {b.line_start && (
                                  <span className="text-[10px] text-slate-400">
                                    Line {b.line_start}{b.line_end && b.line_end !== b.line_start ? `–${b.line_end}` : ""}
                                  </span>
                                )}
                              </div>
                              <p className="text-slate-300">{b.reason}</p>
                              <p className="text-[11px] text-slate-400">Impact: {b.impact}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* E. Optimization Suggestions */}
                    {complexityResult.optimizations.length > 0 && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-emerald-500/30 space-y-2">
                        <h4 className="text-[11px] font-mono uppercase tracking-wider text-emerald-300 font-semibold">
                          Optimization Suggestions
                        </h4>
                        <div className="space-y-2.5">
                          {complexityResult.optimizations.map((opt, idx) => (
                            <div key={idx} className="p-2.5 rounded-lg bg-[#0F172A] border border-slate-800 space-y-1.5 text-xs">
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="font-semibold text-emerald-300">{opt.approach}</span>
                                <div className="flex items-center gap-1.5 font-mono text-[10px]">
                                  {opt.expected_time && (
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-300">
                                      Time: {opt.expected_time}
                                    </span>
                                  )}
                                  {opt.expected_space && (
                                    <span className="px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-300">
                                      Space: {opt.expected_space}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <p className="text-slate-300">{opt.trade_offs}</p>
                              {opt.pseudocode && (
                                <pre className="p-2 rounded bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto whitespace-pre">
                                  {opt.pseudocode}
                                </pre>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Assumptions */}
                    {complexityResult.assumptions.length > 0 && (
                      <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700/60 space-y-1 text-[11px] text-slate-300">
                        <span className="font-mono uppercase text-slate-400 font-semibold">Assumptions:</span>
                        <ul className="list-disc list-inside space-y-0.5">
                          {complexityResult.assumptions.map((a, idx) => (
                            <li key={idx}>{a}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* F. Summary */}
                    <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/30 space-y-1">
                      <h4 className="text-[11px] font-mono uppercase tracking-wider text-sky-300 font-semibold">
                        Summary
                      </h4>
                      <p className="text-xs text-slate-100 leading-relaxed whitespace-pre-wrap">
                        {complexityResult.summary}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 8: AI CODE REVIEWER */}
            {activeLeftTab === "ai_review" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <CheckCheck className="w-4 h-4 text-indigo-400" />
                    <span className="font-bold text-sm text-white">AI Code Review</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {reviewResult && (
                      <button
                        onClick={() =>
                          copyToClipboard(
                            `${reviewResult.overall_assessment}\n\nSummary: ${reviewResult.summary}\n\nFindings:\n` +
                              reviewResult.findings
                                .map((f) => `- [${f.severity.toUpperCase()}] ${f.title}: ${f.suggested_improvement}`)
                                .join("\n")
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Copy Review</span>
                      </button>
                    )}
                    <button
                      onClick={handleReviewCode}
                      disabled={isReviewing}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-mono text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      {isReviewing ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Reviewing...</span>
                        </>
                      ) : (
                        <>
                          <CheckCheck className="w-3 h-3" />
                          <span>{reviewResult ? "Re-review" : "Review Code"}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {reviewError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start justify-between gap-2">
                    <span>{reviewError}</span>
                    <button
                      onClick={handleReviewCode}
                      className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-200 font-mono text-[10px] cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {isReviewing && (
                  <div className="p-6 rounded-xl bg-[#131D36] border border-slate-700/60 flex flex-col items-center justify-center gap-2 text-slate-300">
                    <Loader2 className="w-6 h-6 animate-spin text-indigo-400" />
                    <span className="text-xs">Conducting PR-style review of your {language.toUpperCase()} code...</span>
                  </div>
                )}

                {!isReviewing && !reviewResult && !reviewError && (
                  <div className="p-5 rounded-xl bg-[#131D36] border border-slate-700/60 text-slate-400 text-xs space-y-1.5">
                    <p>
                      Click <strong className="text-slate-200">AI Review</strong> to receive structured feedback on readability, maintainability, efficiency, error handling, code smells, and security.
                    </p>
                  </div>
                )}

                {!isReviewing && reviewResult && (
                  <div className="space-y-3.5">
                    <div className="flex items-center gap-2 flex-wrap font-mono text-[11px]">
                      <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 uppercase">
                        Quality: {reviewResult.overall_quality.replace("_", " ")}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {reviewResult.review_disclaimer}
                      </span>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1.5">
                      <h4 className="text-[11px] font-mono uppercase tracking-wider text-indigo-300 font-semibold">
                        Overall Assessment
                      </h4>
                      <p className="text-xs text-slate-100 leading-relaxed whitespace-pre-wrap">
                        {reviewResult.overall_assessment}
                      </p>
                    </div>

                    {reviewResult.strengths.length > 0 && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-emerald-500/30 space-y-1.5">
                        <h4 className="text-[11px] font-mono uppercase tracking-wider text-emerald-300 font-semibold">
                          Strengths
                        </h4>
                        <ul className="list-disc list-inside space-y-1 text-xs text-slate-200">
                          {reviewResult.strengths.map((s, idx) => (
                            <li key={idx}>{s}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Findings grouped by severity */}
                    {(["critical", "high", "medium", "low", "informational"] as const).map((sev) => {
                      const group = reviewResult.findings.filter((f) => f.severity === sev);
                      if (group.length === 0) return null;
                      return (
                        <div key={sev} className="space-y-2">
                          <h4 className="text-[11px] font-mono uppercase tracking-wider text-slate-300 font-semibold">
                            {sev} Findings ({group.length})
                          </h4>
                          {group.map((f) => (
                            <div
                              key={f.finding_id}
                              className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-2 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="font-semibold text-white">{f.title}</span>
                                <div className="flex items-center gap-1.5 font-mono text-[10px]">
                                  <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 uppercase">
                                    {f.category.replace("_", " ")}
                                  </span>
                                  {f.line_start && (
                                    <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300">
                                      Line {f.line_start}{f.line_end && f.line_end !== f.line_start ? `–${f.line_end}` : ""}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <p className="text-slate-200">{f.description}</p>
                              <p className="text-[11px] text-slate-400">
                                <strong className="text-slate-300">Why it matters:</strong> {f.why_it_matters}
                              </p>
                              <div className="flex items-start justify-between gap-2 p-2.5 rounded-lg bg-[#0F172A] border border-slate-800">
                                <span className="text-[11px] text-emerald-300">
                                  <strong>Suggestion:</strong> {f.suggested_improvement}
                                </span>
                                <button
                                  onClick={() => copyToClipboard(f.suggested_improvement)}
                                  className="text-slate-400 hover:text-white flex-shrink-0 cursor-pointer"
                                  title="Copy suggestion"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })}

                    {reviewResult.suggested_refactoring && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-indigo-500/30 space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <h4 className="text-[11px] font-mono uppercase tracking-wider text-indigo-300 font-semibold">
                            Suggested Refactoring
                          </h4>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => copyToClipboard(reviewResult.suggested_refactoring!)}
                              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono text-[10px] flex items-center gap-1 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                              <span>Copy</span>
                            </button>
                            <button
                              onClick={handleApplyRefactoring}
                              className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-mono text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              <span>{appliedRefactoring ? "Applied to Editor" : "Apply Refactoring"}</span>
                            </button>
                          </div>
                        </div>
                        <pre className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-indigo-200 font-mono text-[11px] overflow-x-auto whitespace-pre">
                          {reviewResult.suggested_refactoring}
                        </pre>
                      </div>
                    )}

                    <div className="p-3.5 rounded-xl bg-indigo-500/10 border border-indigo-500/30 space-y-1">
                      <h4 className="text-[11px] font-mono uppercase tracking-wider text-indigo-300 font-semibold">
                        Summary
                      </h4>
                      <p className="text-xs text-slate-100 leading-relaxed">{reviewResult.summary}</p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 9: AI TECHNICAL INTERVIEW MODE */}
            {activeLeftTab === "ai_interview" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-rose-400" />
                    <span className="font-bold text-sm text-white">AI Technical Interview</span>
                  </div>
                  {interviewSession && (
                    <div className="flex items-center gap-2">
                      {interviewSession.status === "active" && (
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-rose-300 font-mono text-[11px]">
                          {Math.floor(interviewSecondsLeft / 60)}:
                          {String(interviewSecondsLeft % 60).padStart(2, "0")}
                        </span>
                      )}
                      <button
                        onClick={() => setInterviewSession(null)}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 font-mono text-[10px] cursor-pointer"
                      >
                        New Setup
                      </button>
                    </div>
                  )}
                </div>

                {interviewError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
                    {interviewError}
                  </div>
                )}

                {!interviewSession ? (
                  <div className="space-y-4">
                    <div className="p-4 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-3">
                      <div className="grid grid-cols-2 gap-2.5 text-xs">
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 uppercase mb-1">Type</label>
                          <select
                            value={interviewType}
                            onChange={(e) => setInterviewType(e.target.value as InterviewType)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                          >
                            <option value="dsa">DSA</option>
                            <option value="coding_fundamentals">Coding Fundamentals</option>
                            <option value="problem_solving">Problem Solving</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 uppercase mb-1">Difficulty</label>
                          <select
                            value={interviewDifficulty}
                            onChange={(e) => setInterviewDifficulty(e.target.value as InterviewDifficulty)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                          >
                            <option value="Easy">Easy</option>
                            <option value="Medium">Medium</option>
                            <option value="Hard">Hard</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 uppercase mb-1">Topic</label>
                          <select
                            value={interviewTopic}
                            onChange={(e) => setInterviewTopic(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                          >
                            <option value="Arrays">Arrays</option>
                            <option value="Strings">Strings</option>
                            <option value="Binary Search">Binary Search</option>
                            <option value="Linked Lists">Linked Lists</option>
                            <option value="Trees">Trees</option>
                            <option value="Graphs">Graphs</option>
                            <option value="Dynamic Programming">Dynamic Programming</option>
                            <option value="Greedy">Greedy</option>
                            <option value="Backtracking">Backtracking</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 uppercase mb-1">Style &amp; Duration</label>
                          <div className="flex gap-1.5">
                            <select
                              value={interviewStyle}
                              onChange={(e) => setInterviewStyle(e.target.value as InterviewStyle)}
                              className="flex-1 px-2 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                            >
                              <option value="practice">Practice</option>
                              <option value="timed">Timed</option>
                            </select>
                            <select
                              value={interviewDuration}
                              onChange={(e) => setInterviewDuration(Number(e.target.value))}
                              className="w-16 px-1.5 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                            >
                              <option value={15}>15m</option>
                              <option value={30}>30m</option>
                              <option value={45}>45m</option>
                            </select>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap pt-1">
                        <button
                          onClick={() => handleStartInterview(true)}
                          disabled={isInterviewBusy}
                          className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-mono text-xs font-semibold cursor-pointer"
                        >
                          {isInterviewBusy ? "Starting..." : `Interview on #${currentProblem.id}`}
                        </button>
                        <button
                          onClick={() => handleStartInterview(false)}
                          disabled={isInterviewBusy}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-mono text-xs cursor-pointer"
                        >
                          Start Topic Interview
                        </button>
                      </div>
                    </div>

                    {interviewHistory.length > 0 && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-2">
                        <h4 className="text-[11px] font-mono uppercase text-slate-400 font-semibold">
                          Previous Interviews
                        </h4>
                        <div className="space-y-1.5">
                          {interviewHistory.slice(0, 5).map((item) => (
                            <button
                              key={item.session_id}
                              onClick={() => handleResumeInterview(item.session_id)}
                              className="w-full text-left p-2.5 rounded-lg bg-[#0F172A] hover:bg-slate-800 border border-slate-800 flex items-center justify-between gap-2 text-xs cursor-pointer"
                            >
                              <span className="font-medium text-slate-200 truncate">
                                {item.problem_title} ({item.difficulty})
                              </span>
                              <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 uppercase">
                                {item.status}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] font-mono">
                      <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 uppercase">
                        Stage: {interviewSession.stage.replace("_", " ")}
                      </span>
                      <span className="text-slate-400">
                        {interviewSession.difficulty} · {interviewSession.topic} · {interviewSession.style}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1">
                      <div className="font-bold text-white text-xs">{interviewSession.problem_title}</div>
                      <p className="text-[11px] text-slate-300 whitespace-pre-wrap">
                        {interviewSession.problem_description}
                      </p>
                    </div>

                    {/* Conversation Thread */}
                    <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                      {interviewSession.messages.map((m, idx) => (
                        <div
                          key={idx}
                          className={`p-3 rounded-xl text-xs leading-relaxed ${
                            m.role === "interviewer"
                              ? "bg-[#131D36] border border-slate-700/60 text-slate-100"
                              : "bg-primary/15 border border-primary/30 text-slate-100 ml-4"
                          }`}
                        >
                          <div className="text-[10px] font-mono uppercase text-slate-400 mb-1">
                            {m.role === "interviewer" ? "Interviewer" : "You"}
                          </div>
                          <div className="whitespace-pre-wrap">{m.content}</div>
                        </div>
                      ))}
                    </div>

                    {interviewSession.latest_execution && (
                      <div className="p-2.5 rounded-lg bg-[#0F172A] border border-slate-800 font-mono text-[11px] text-slate-300">
                        Last Code Execution: <strong>{interviewSession.latest_execution.status}</strong>
                        {interviewSession.latest_execution.stdout && (
                          <div className="text-emerald-300 mt-1 truncate">
                            Output: {interviewSession.latest_execution.stdout}
                          </div>
                        )}
                      </div>
                    )}

                    {interviewSession.status === "active" && (
                      <div className="space-y-2">
                        <textarea
                          value={interviewReplyInput}
                          onChange={(e) => setInterviewReplyInput(e.target.value)}
                          placeholder="Explain your approach, complexity, or answer the interviewer..."
                          rows={3}
                          className="w-full p-2.5 rounded-xl bg-[#0F172A] border border-slate-700 text-slate-200 text-xs focus:outline-none focus:ring-1 focus:ring-rose-400 resize-none"
                        />
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            onClick={() => handleInterviewRespond(false)}
                            disabled={isInterviewBusy}
                            className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary/90 disabled:opacity-50 text-white font-mono text-[11px] font-semibold cursor-pointer"
                          >
                            {isInterviewBusy ? "Sending..." : "Submit Answer"}
                          </button>
                          <button
                            onClick={handleInterviewSubmitCode}
                            disabled={isInterviewBusy}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-mono text-[11px] font-semibold cursor-pointer"
                          >
                            Run &amp; Discuss Code
                          </button>
                          {interviewSession.style === "practice" && (
                            <button
                              onClick={() => handleInterviewRespond(true)}
                              disabled={isInterviewBusy}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-600/20 border border-amber-500/40 text-amber-200 font-mono text-[11px] cursor-pointer"
                            >
                              Request Hint
                            </button>
                          )}
                          <button
                            onClick={handleEndInterview}
                            disabled={isInterviewBusy}
                            className="ml-auto px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 font-mono text-[11px] font-semibold cursor-pointer"
                          >
                            End Interview
                          </button>
                        </div>
                      </div>
                    )}

                    {interviewSession.evaluation && (
                      <div className="p-4 rounded-xl bg-[#131D36] border border-emerald-500/30 space-y-3 text-xs">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <h4 className="font-mono uppercase text-emerald-300 font-bold text-[11px]">
                            Final Interview Evaluation
                          </h4>
                          <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                            {interviewSession.evaluation.code_correctness_grounded
                              ? "Execution-verified run"
                              : "No passing execution telemetry"}
                          </span>
                        </div>
                        <p className="text-slate-100">{interviewSession.evaluation.overall_assessment}</p>
                        <p className="text-[11px] text-slate-400">
                          {interviewSession.evaluation.evaluation_criteria_note}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
                          <div>
                            <strong className="text-emerald-300">Strengths:</strong>
                            <ul className="list-disc list-inside text-slate-200 mt-1">
                              {interviewSession.evaluation.strengths.map((s, i) => <li key={i}>{s}</li>)}
                            </ul>
                          </div>
                          <div>
                            <strong className="text-amber-300">Areas to Improve:</strong>
                            <ul className="list-disc list-inside text-slate-200 mt-1">
                              {interviewSession.evaluation.weaknesses.map((w, i) => <li key={i}>{w}</li>)}
                            </ul>
                          </div>
                        </div>
                        <div className="text-[11px] space-y-1 text-slate-300">
                          <div><strong>Approach:</strong> {interviewSession.evaluation.approach_quality}</div>
                          <div><strong>Code Quality:</strong> {interviewSession.evaluation.code_quality}</div>
                          <div><strong>Complexity:</strong> {interviewSession.evaluation.complexity_analysis}</div>
                          <div><strong>Communication:</strong> {interviewSession.evaluation.communication_feedback}</div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* TAB 7: AI TEST CASE GENERATOR & EDGE CASE ANALYZER */}
            {activeLeftTab === "ai_tests" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-teal-400" />
                    <span className="font-bold text-sm text-white">AI Test Case Generator</span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      onClick={() => handleGenerateTests(generatedTests.length > 0)}
                      disabled={isGeneratingTests || isRunningTests}
                      className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-mono text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      {isGeneratingTests ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Generating...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3 h-3" />
                          <span>{generatedTests.length > 0 ? "Regenerate" : "Generate Test Cases"}</span>
                        </>
                      )}
                    </button>

                    {generatedTests.length > 0 && (
                      <>
                        <button
                          onClick={() => handleRunGeneratedTests(true)}
                          disabled={isRunningTests || isGeneratingTests}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-mono text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {isRunningTests ? "Running..." : "Run Selected"}
                        </button>
                        <button
                          onClick={() => handleRunGeneratedTests(false)}
                          disabled={isRunningTests || isGeneratingTests}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          Run All
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {testWarning && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs">
                    {testWarning}
                  </div>
                )}

                {testGenError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start justify-between gap-2">
                    <span>{testGenError}</span>
                    <button
                      onClick={() => handleGenerateTests(false)}
                      className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-200 font-mono text-[10px] cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {isGeneratingTests && (
                  <div className="p-6 rounded-xl bg-[#131D36] border border-slate-700/60 flex flex-col items-center justify-center gap-2 text-slate-300">
                    <Loader2 className="w-6 h-6 animate-spin text-teal-400" />
                    <span className="text-xs">Generating normal, edge, boundary, and stress cases...</span>
                  </div>
                )}

                {!isGeneratingTests && generatedTests.length === 0 && !testGenError && (
                  <div className="p-5 rounded-xl bg-[#131D36] border border-slate-700/60 text-slate-400 text-xs space-y-1.5">
                    <p>
                      Click <strong className="text-slate-200">Generate Test Cases</strong> to create categorized normal, edge, boundary, and stress inputs and run them safely in the Judge0 sandbox.
                    </p>
                  </div>
                )}

                {/* Execution Results Summary */}
                {testRunResult && (
                  <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-3">
                    <div className="flex items-center gap-2 flex-wrap font-mono text-[11px]">
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                        Passed: {testRunResult.passed_count}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300">
                        Failed: {testRunResult.failed_count}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300">
                        Errors: {testRunResult.error_count}
                      </span>
                      {testRunResult.unavailable_count > 0 && (
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                          Unverified/Comparison N/A: {testRunResult.unavailable_count}
                        </span>
                      )}
                    </div>

                    <div className="space-y-2.5">
                      {testRunResult.results.map((r) => (
                        <div
                          key={r.test_case_id}
                          className={`p-3 rounded-lg border space-y-1.5 text-xs ${
                            r.verdict === "passed"
                              ? "bg-emerald-500/5 border-emerald-500/30"
                              : r.verdict === "comparison_unavailable"
                              ? "bg-[#0F172A] border-slate-700"
                              : "bg-rose-500/5 border-rose-500/30"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap font-mono text-[11px]">
                            <span className="font-semibold text-white">{r.title}</span>
                            <div className="flex items-center gap-1.5">
                              {r.time && <span className="text-slate-400">{r.time}s</span>}
                              {r.memory && <span className="text-slate-400">{r.memory}KB</span>}
                              <span className="px-2 py-0.5 rounded bg-slate-800 uppercase text-[10px]">
                                {r.verdict.replace("_", " ")}
                              </span>
                            </div>
                          </div>
                          <div className="font-mono text-[11px] text-slate-300">
                            <span className="text-slate-400">Input:</span> {r.input}
                          </div>
                          {r.expected_output && (
                            <div className="font-mono text-[11px] text-slate-300">
                              <span className="text-slate-400">Expected ({r.expected_output_status}):</span>{" "}
                              {r.expected_output}
                            </div>
                          )}
                          {r.actual_output !== null && r.actual_output !== undefined && (
                            <div className="font-mono text-[11px] text-emerald-300">
                              <span className="text-slate-400">Actual:</span> {r.actual_output}
                            </div>
                          )}
                          {(r.compiler_error || r.runtime_error) && (
                            <pre className="p-2 rounded bg-slate-950 text-rose-300 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap">
                              {r.compiler_error || r.runtime_error}
                            </pre>
                          )}
                          {r.failure_explanation && (
                            <div className="p-2 rounded bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-200">
                              <strong>AI Failure Analysis:</strong> {r.failure_explanation}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Generated Test Case List */}
                {!isGeneratingTests && generatedTests.length > 0 && (
                  <div className="space-y-2.5">
                    {generatedTests.map((tc) => (
                      <div
                        key={tc.test_case_id}
                        className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedTestIds.has(tc.test_case_id)}
                              onChange={() => toggleTestSelection(tc.test_case_id)}
                              className="rounded border-slate-600"
                            />
                            <span className="font-semibold text-xs text-white">{tc.title}</span>
                          </label>
                          <div className="flex items-center gap-1.5 font-mono text-[10px]">
                            <span className="px-2 py-0.5 rounded bg-teal-500/15 text-teal-300 uppercase">
                              {tc.category}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded uppercase ${
                                tc.expected_output_status === "verified"
                                  ? "bg-emerald-500/15 text-emerald-300"
                                  : tc.expected_output_status === "inferred"
                                  ? "bg-amber-500/15 text-amber-300"
                                  : "bg-slate-800 text-slate-400"
                              }`}
                            >
                              {tc.expected_output_status}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 bg-[#0F172A] p-2 rounded-lg border border-slate-800 font-mono text-[11px]">
                          <span className="text-emerald-300 truncate">{tc.input}</span>
                          <button
                            onClick={() => copyToClipboard(tc.input)}
                            className="text-slate-400 hover:text-white flex items-center gap-1 flex-shrink-0 cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </button>
                        </div>

                        <p className="text-[11px] text-slate-300">{tc.explanation}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 8: AI CODE REVIEWER */}
            {activeLeftTab === "ai_review" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <CheckCheck className="w-4 h-4 text-indigo-400" />
                    <span className="font-bold text-sm text-white">AI Code Review</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {reviewResult && (
                      <button
                        onClick={() =>
                          copyToClipboard(
                            `${reviewResult.overall_assessment}\n\nSummary: ${reviewResult.summary}\n\nFindings:\n` +
                              reviewResult.findings
                                .map((f) => `- [${f.severity.toUpperCase()}] ${f.title}: ${f.suggested_improvement}`)
                                .join("\n")
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Copy Review</span>
                      </button>
                    )}
                    <button
                      onClick={handleReviewCode}
                      disabled={isReviewing}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-mono text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      {isReviewing ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Reviewing...</span>
                        </>
                      ) : (
                        <>
                          <CheckCheck className="w-3 h-3" />
                          <span>{reviewResult ? "Re-review" : "Review Code"}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {reviewError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start justify-between gap-2">
                    <span>{reviewError}</span>
                    <button
                      onClick={handleReviewCode}
                      className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-200 font-mono text-[10px] cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {isReviewing && (
                  <div className="p-6 rounded-xl bg-[#131D36] border border-slate-700/60 flex flex-col items-center justify-center gap-2 text-slate-300">
                    <Loader2 className="w-6 h-6 animate-spin text-indigo-400" />
                    <span className="text-xs">Conducting PR-style review of your {language.toUpperCase()} code...</span>
                  </div>
                )}

                {!isReviewing && !reviewResult && !reviewError && (
                  <div className="p-5 rounded-xl bg-[#131D36] border border-slate-700/60 text-slate-400 text-xs space-y-1.5">
                    <p>
                      Click <strong className="text-slate-200">AI Review</strong> to receive structured feedback on readability, maintainability, efficiency, error handling, code smells, and security.
                    </p>
                  </div>
                )}

                {!isReviewing && reviewResult && (
                  <div className="space-y-3.5">
                    <div className="flex items-center gap-2 flex-wrap font-mono text-[11px]">
                      <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 uppercase">
                        Quality: {reviewResult.overall_quality.replace("_", " ")}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {reviewResult.review_disclaimer}
                      </span>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1.5">
                      <h4 className="text-[11px] font-mono uppercase tracking-wider text-indigo-300 font-semibold">
                        Overall Assessment
                      </h4>
                      <p className="text-xs text-slate-100 leading-relaxed whitespace-pre-wrap">
                        {reviewResult.overall_assessment}
                      </p>
                    </div>

                    {reviewResult.strengths.length > 0 && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-emerald-500/30 space-y-1.5">
                        <h4 className="text-[11px] font-mono uppercase tracking-wider text-emerald-300 font-semibold">
                          Strengths
                        </h4>
                        <ul className="list-disc list-inside space-y-1 text-xs text-slate-200">
                          {reviewResult.strengths.map((s, idx) => (
                            <li key={idx}>{s}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Findings grouped by severity */}
                    {(["critical", "high", "medium", "low", "informational"] as const).map((sev) => {
                      const group = reviewResult.findings.filter((f) => f.severity === sev);
                      if (group.length === 0) return null;
                      return (
                        <div key={sev} className="space-y-2">
                          <h4 className="text-[11px] font-mono uppercase tracking-wider text-slate-300 font-semibold">
                            {sev} Findings ({group.length})
                          </h4>
                          {group.map((f) => (
                            <div
                              key={f.finding_id}
                              className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-2 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="font-semibold text-white">{f.title}</span>
                                <div className="flex items-center gap-1.5 font-mono text-[10px]">
                                  <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 uppercase">
                                    {f.category.replace("_", " ")}
                                  </span>
                                  {f.line_start && (
                                    <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300">
                                      Line {f.line_start}{f.line_end && f.line_end !== f.line_start ? `–${f.line_end}` : ""}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <p className="text-slate-200">{f.description}</p>
                              <p className="text-[11px] text-slate-400">
                                <strong className="text-slate-300">Why it matters:</strong> {f.why_it_matters}
                              </p>
                              <div className="flex items-start justify-between gap-2 p-2.5 rounded-lg bg-[#0F172A] border border-slate-800">
                                <span className="text-[11px] text-emerald-300">
                                  <strong>Suggestion:</strong> {f.suggested_improvement}
                                </span>
                                <button
                                  onClick={() => copyToClipboard(f.suggested_improvement)}
                                  className="text-slate-400 hover:text-white flex-shrink-0 cursor-pointer"
                                  title="Copy suggestion"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })}

                    {reviewResult.suggested_refactoring && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-indigo-500/30 space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <h4 className="text-[11px] font-mono uppercase tracking-wider text-indigo-300 font-semibold">
                            Suggested Refactoring
                          </h4>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => copyToClipboard(reviewResult.suggested_refactoring!)}
                              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono text-[10px] flex items-center gap-1 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                              <span>Copy</span>
                            </button>
                            <button
                              onClick={handleApplyRefactoring}
                              className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-mono text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              <span>{appliedRefactoring ? "Applied to Editor" : "Apply Refactoring"}</span>
                            </button>
                          </div>
                        </div>
                        <pre className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-indigo-200 font-mono text-[11px] overflow-x-auto whitespace-pre">
                          {reviewResult.suggested_refactoring}
                        </pre>
                      </div>
                    )}

                    <div className="p-3.5 rounded-xl bg-indigo-500/10 border border-indigo-500/30 space-y-1">
                      <h4 className="text-[11px] font-mono uppercase tracking-wider text-indigo-300 font-semibold">
                        Summary
                      </h4>
                      <p className="text-xs text-slate-100 leading-relaxed">{reviewResult.summary}</p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 9: AI TECHNICAL INTERVIEW MODE */}
            {activeLeftTab === "ai_interview" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-rose-400" />
                    <span className="font-bold text-sm text-white">AI Technical Interview</span>
                  </div>
                  {interviewSession && (
                    <div className="flex items-center gap-2">
                      {interviewSession.status === "active" && (
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-rose-300 font-mono text-[11px]">
                          {Math.floor(interviewSecondsLeft / 60)}:
                          {String(interviewSecondsLeft % 60).padStart(2, "0")}
                        </span>
                      )}
                      <button
                        onClick={() => setInterviewSession(null)}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 font-mono text-[10px] cursor-pointer"
                      >
                        New Setup
                      </button>
                    </div>
                  )}
                </div>

                {interviewError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
                    {interviewError}
                  </div>
                )}

                {!interviewSession ? (
                  <div className="space-y-4">
                    <div className="p-4 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-3">
                      <div className="grid grid-cols-2 gap-2.5 text-xs">
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 uppercase mb-1">Type</label>
                          <select
                            value={interviewType}
                            onChange={(e) => setInterviewType(e.target.value as InterviewType)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                          >
                            <option value="dsa">DSA</option>
                            <option value="coding_fundamentals">Coding Fundamentals</option>
                            <option value="problem_solving">Problem Solving</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 uppercase mb-1">Difficulty</label>
                          <select
                            value={interviewDifficulty}
                            onChange={(e) => setInterviewDifficulty(e.target.value as InterviewDifficulty)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                          >
                            <option value="Easy">Easy</option>
                            <option value="Medium">Medium</option>
                            <option value="Hard">Hard</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 uppercase mb-1">Topic</label>
                          <select
                            value={interviewTopic}
                            onChange={(e) => setInterviewTopic(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                          >
                            <option value="Arrays">Arrays</option>
                            <option value="Strings">Strings</option>
                            <option value="Binary Search">Binary Search</option>
                            <option value="Linked Lists">Linked Lists</option>
                            <option value="Trees">Trees</option>
                            <option value="Graphs">Graphs</option>
                            <option value="Dynamic Programming">Dynamic Programming</option>
                            <option value="Greedy">Greedy</option>
                            <option value="Backtracking">Backtracking</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 uppercase mb-1">Style &amp; Duration</label>
                          <div className="flex gap-1.5">
                            <select
                              value={interviewStyle}
                              onChange={(e) => setInterviewStyle(e.target.value as InterviewStyle)}
                              className="flex-1 px-2 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                            >
                              <option value="practice">Practice</option>
                              <option value="timed">Timed</option>
                            </select>
                            <select
                              value={interviewDuration}
                              onChange={(e) => setInterviewDuration(Number(e.target.value))}
                              className="w-16 px-1.5 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                            >
                              <option value={15}>15m</option>
                              <option value={30}>30m</option>
                              <option value={45}>45m</option>
                            </select>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap pt-1">
                        <button
                          onClick={() => handleStartInterview(true)}
                          disabled={isInterviewBusy}
                          className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-mono text-xs font-semibold cursor-pointer"
                        >
                          {isInterviewBusy ? "Starting..." : `Interview on #${currentProblem.id}`}
                        </button>
                        <button
                          onClick={() => handleStartInterview(false)}
                          disabled={isInterviewBusy}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-mono text-xs cursor-pointer"
                        >
                          Start Topic Interview
                        </button>
                      </div>
                    </div>

                    {interviewHistory.length > 0 && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-2">
                        <h4 className="text-[11px] font-mono uppercase text-slate-400 font-semibold">
                          Previous Interviews
                        </h4>
                        <div className="space-y-1.5">
                          {interviewHistory.slice(0, 5).map((item) => (
                            <button
                              key={item.session_id}
                              onClick={() => handleResumeInterview(item.session_id)}
                              className="w-full text-left p-2.5 rounded-lg bg-[#0F172A] hover:bg-slate-800 border border-slate-800 flex items-center justify-between gap-2 text-xs cursor-pointer"
                            >
                              <span className="font-medium text-slate-200 truncate">
                                {item.problem_title} ({item.difficulty})
                              </span>
                              <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 uppercase">
                                {item.status}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] font-mono">
                      <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 uppercase">
                        Stage: {interviewSession.stage.replace("_", " ")}
                      </span>
                      <span className="text-slate-400">
                        {interviewSession.difficulty} · {interviewSession.topic} · {interviewSession.style}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1">
                      <div className="font-bold text-white text-xs">{interviewSession.problem_title}</div>
                      <p className="text-[11px] text-slate-300 whitespace-pre-wrap">
                        {interviewSession.problem_description}
                      </p>
                    </div>

                    {/* Conversation Thread */}
                    <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                      {interviewSession.messages.map((m, idx) => (
                        <div
                          key={idx}
                          className={`p-3 rounded-xl text-xs leading-relaxed ${
                            m.role === "interviewer"
                              ? "bg-[#131D36] border border-slate-700/60 text-slate-100"
                              : "bg-primary/15 border border-primary/30 text-slate-100 ml-4"
                          }`}
                        >
                          <div className="text-[10px] font-mono uppercase text-slate-400 mb-1">
                            {m.role === "interviewer" ? "Interviewer" : "You"}
                          </div>
                          <div className="whitespace-pre-wrap">{m.content}</div>
                        </div>
                      ))}
                    </div>

                    {interviewSession.latest_execution && (
                      <div className="p-2.5 rounded-lg bg-[#0F172A] border border-slate-800 font-mono text-[11px] text-slate-300">
                        Last Code Execution: <strong>{interviewSession.latest_execution.status}</strong>
                        {interviewSession.latest_execution.stdout && (
                          <div className="text-emerald-300 mt-1 truncate">
                            Output: {interviewSession.latest_execution.stdout}
                          </div>
                        )}
                      </div>
                    )}

                    {interviewSession.status === "active" && (
                      <div className="space-y-2">
                        <textarea
                          value={interviewReplyInput}
                          onChange={(e) => setInterviewReplyInput(e.target.value)}
                          placeholder="Explain your approach, complexity, or answer the interviewer..."
                          rows={3}
                          className="w-full p-2.5 rounded-xl bg-[#0F172A] border border-slate-700 text-slate-200 text-xs focus:outline-none focus:ring-1 focus:ring-rose-400 resize-none"
                        />
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            onClick={() => handleInterviewRespond(false)}
                            disabled={isInterviewBusy}
                            className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary/90 disabled:opacity-50 text-white font-mono text-[11px] font-semibold cursor-pointer"
                          >
                            {isInterviewBusy ? "Sending..." : "Submit Answer"}
                          </button>
                          <button
                            onClick={handleInterviewSubmitCode}
                            disabled={isInterviewBusy}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-mono text-[11px] font-semibold cursor-pointer"
                          >
                            Run &amp; Discuss Code
                          </button>
                          {interviewSession.style === "practice" && (
                            <button
                              onClick={() => handleInterviewRespond(true)}
                              disabled={isInterviewBusy}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-600/20 border border-amber-500/40 text-amber-200 font-mono text-[11px] cursor-pointer"
                            >
                              Request Hint
                            </button>
                          )}
                          <button
                            onClick={handleEndInterview}
                            disabled={isInterviewBusy}
                            className="ml-auto px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 font-mono text-[11px] font-semibold cursor-pointer"
                          >
                            End Interview
                          </button>
                        </div>
                      </div>
                    )}

                    {interviewSession.evaluation && (
                      <div className="p-4 rounded-xl bg-[#131D36] border border-emerald-500/30 space-y-3 text-xs">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <h4 className="font-mono uppercase text-emerald-300 font-bold text-[11px]">
                            Final Interview Evaluation
                          </h4>
                          <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                            {interviewSession.evaluation.code_correctness_grounded
                              ? "Execution-verified run"
                              : "No passing execution telemetry"}
                          </span>
                        </div>
                        <p className="text-slate-100">{interviewSession.evaluation.overall_assessment}</p>
                        <p className="text-[11px] text-slate-400">
                          {interviewSession.evaluation.evaluation_criteria_note}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
                          <div>
                            <strong className="text-emerald-300">Strengths:</strong>
                            <ul className="list-disc list-inside text-slate-200 mt-1">
                              {interviewSession.evaluation.strengths.map((s, i) => <li key={i}>{s}</li>)}
                            </ul>
                          </div>
                          <div>
                            <strong className="text-amber-300">Areas to Improve:</strong>
                            <ul className="list-disc list-inside text-slate-200 mt-1">
                              {interviewSession.evaluation.weaknesses.map((w, i) => <li key={i}>{w}</li>)}
                            </ul>
                          </div>
                        </div>
                        <div className="text-[11px] space-y-1 text-slate-300">
                          <div><strong>Approach:</strong> {interviewSession.evaluation.approach_quality}</div>
                          <div><strong>Code Quality:</strong> {interviewSession.evaluation.code_quality}</div>
                          <div><strong>Complexity:</strong> {interviewSession.evaluation.complexity_analysis}</div>
                          <div><strong>Communication:</strong> {interviewSession.evaluation.communication_feedback}</div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* ==================== RIGHT PANE: MONACO EDITOR & CONSOLE ==================== */}
        <div className="lg:col-span-7 flex flex-col min-h-0 bg-[#0F172A] overflow-hidden">
          {/* Editor Header Bar */}
          <div className="h-10 bg-[#131D36] border-b border-slate-700/60 px-4 flex items-center justify-between flex-shrink-0">
            <div className="flex items-center gap-2">
              <Code2 className="w-3.5 h-3.5 text-primary" />
              <span className="font-mono text-xs text-slate-200 font-semibold">
                {language === "cpp"
                  ? "main.cpp"
                  : language === "java"
                  ? "Main.java"
                  : "solution.py"}
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
              <span className="text-[10px]">Font:</span>
              <button
                onClick={() => setFontSize((f) => Math.max(12, f - 1))}
                className="px-1.5 py-0.5 rounded hover:bg-slate-800"
              >
                -
              </button>
              <span>{fontSize}px</span>
              <button
                onClick={() => setFontSize((f) => Math.min(20, f + 1))}
                className="px-1.5 py-0.5 rounded hover:bg-slate-800"
              >
                +
              </button>
            </div>
          </div>

          {/* Monaco Editor Component */}
          <div className="flex-1 min-h-0 w-full relative">
            <Editor
              height="100%"
              language={MONACO_LANG_MAP[language] || "python"}
              theme="vs-dark"
              value={sourceCode}
              onChange={handleCodeChange}
              options={{
                fontSize,
                minimap: { enabled: false },
                automaticLayout: true,
                scrollBeyondLastLine: false,
                tabSize: 4,
                lineNumbers: "on",
                padding: { top: 12, bottom: 12 },
                wordWrap: "on",
                suggestOnTriggerCharacters: true,
                bracketPairColorization: { enabled: true },
              }}
            />
          </div>

          {/* Collapsible Console Drawer at Bottom */}
          <div
            className={`border-t border-slate-700/60 bg-[#131D36] flex flex-col flex-shrink-0 transition-all duration-200 ${
              consoleOpen ? "h-64 sm:h-72" : "h-9"
            }`}
          >
            {/* Console Bar Header */}
            <div className="h-9 px-4 bg-[#1E293B] flex items-center justify-between border-b border-slate-700/60 select-none">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setConsoleOpen(!consoleOpen)}
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
                >
                  <Terminal className="w-3.5 h-3.5 text-primary" />
                  <span>Console</span>
                  {consoleOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>

                {consoleOpen && (
                  <div className="flex items-center gap-1 ml-4 text-xs font-mono">
                    <button
                      onClick={() => setActiveConsoleTab("stdout")}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                        activeConsoleTab === "stdout"
                          ? "bg-slate-800 text-primary"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      Output
                    </button>
                    <button
                      onClick={() => setActiveConsoleTab("testcase")}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                        activeConsoleTab === "testcase"
                          ? "bg-slate-800 text-primary"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      Test Case (STDIN)
                    </button>
                    <button
                      onClick={() => setActiveConsoleTab("diagnostics")}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                        activeConsoleTab === "diagnostics"
                          ? "bg-slate-800 text-primary"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      Errors
                      {(executionResult?.compile_output || executionResult?.stderr || errorMsg) && (
                        <span className="ml-1 w-1.5 h-1.5 rounded-full bg-rose-500 inline-block"></span>
                      )}
                    </button>
                    <button
                      onClick={() => setActiveConsoleTab("metrics")}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                        activeConsoleTab === "metrics"
                          ? "bg-slate-800 text-primary"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      Metrics
                    </button>
                  </div>
                )}
              </div>

              {/* Status / Verdict Badge */}
              <div className="flex items-center gap-2">
                {executionResult && (
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded font-mono font-semibold ${
                      executionResult.status_id === 3
                        ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                        : "bg-rose-500/20 text-rose-400 border border-rose-500/30"
                    }`}
                  >
                    {executionResult.status}
                  </span>
                )}
              </div>
            </div>

            {/* Console Content Canvas */}
            {consoleOpen && (
              <div className="flex-1 p-3.5 font-mono text-xs overflow-y-auto bg-[#0B1329] text-slate-200">
                {/* TAB 1: OUTPUT */}
                {activeConsoleTab === "stdout" && (
                  <div className="h-full flex flex-col">
                    {isRunning ? (
                      <div className="flex-1 flex flex-col items-center justify-center text-slate-400 gap-2">
                        <Loader2 className="w-5 h-5 animate-spin text-primary" />
                        <span>Compiling and executing in sandbox...</span>
                      </div>
                    ) : executionResult ? (
                      <div className="h-full flex flex-col">
                        <div className="flex items-center justify-between pb-1 text-slate-400 text-[11px]">
                          <span>Program Standard Output:</span>
                          <button
                            onClick={() => copyToClipboard(executionResult.stdout || "")}
                            className="hover:text-white flex items-center gap-1 cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            <span>{copiedOutput ? "Copied" : "Copy"}</span>
                          </button>
                        </div>
                        <pre className="flex-1 whitespace-pre-wrap break-all text-emerald-300 bg-[#0F172A] p-2.5 rounded-lg border border-slate-800">
                          {executionResult.stdout || "(No stdout output generated)"}
                        </pre>
                      </div>
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center text-slate-500 gap-1.5 text-center">
                        <Terminal className="w-6 h-6 opacity-40" />
                        <span>Click &quot;Run&quot; or press Ctrl+Enter to execute test code.</span>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 2: TEST CASE (STDIN) */}
                {activeConsoleTab === "testcase" && (
                  <div className="h-full flex flex-col space-y-1.5">
                    <span className="text-[11px] text-slate-400">
                      Test Case Input (STDIN passed to cin / sys.stdin):
                    </span>
                    <textarea
                      value={stdin}
                      onChange={(e) => setStdin(e.target.value)}
                      placeholder="Enter custom test input here..."
                      className="flex-1 w-full bg-[#0F172A] p-2.5 rounded-lg border border-slate-800 text-slate-200 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-primary resize-none"
                    />
                  </div>
                )}

                {/* TAB 3: DIAGNOSTICS & ERRORS */}
                {activeConsoleTab === "diagnostics" && (
                  <div className="h-full space-y-2 overflow-y-auto">
                    {errorMsg && (
                      <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300">
                        {errorMsg}
                      </div>
                    )}
                    {executionResult?.compile_output && (
                      <div>
                        <div className="text-[11px] text-amber-400 font-semibold mb-1">
                          Compiler Output:
                        </div>
                        <pre className="p-2.5 rounded-lg bg-slate-950 text-rose-300 border border-rose-900/40 whitespace-pre-wrap">
                          {executionResult.compile_output}
                        </pre>
                      </div>
                    )}
                    {executionResult?.stderr && (
                      <div>
                        <div className="text-[11px] text-rose-400 font-semibold mb-1">
                          Standard Error (stderr):
                        </div>
                        <pre className="p-2.5 rounded-lg bg-slate-950 text-rose-400 border border-rose-900/40 whitespace-pre-wrap">
                          {executionResult.stderr}
                        </pre>
                      </div>
                    )}
                    {!errorMsg && !executionResult?.compile_output && !executionResult?.stderr && (
                      <div className="h-full flex items-center justify-center text-slate-500">
                        No errors or compiler warnings reported.
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 4: METRICS */}
                {activeConsoleTab === "metrics" && (
                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-3 rounded-lg bg-[#0F172A] border border-slate-800 space-y-1">
                      <span className="text-[10px] text-slate-400 uppercase font-semibold">
                        Runtime
                      </span>
                      <div className="text-sm font-bold text-white">
                        {executionResult?.time ? `${executionResult.time} s` : "N/A"}
                      </div>
                    </div>

                    <div className="p-3 rounded-lg bg-[#0F172A] border border-slate-800 space-y-1">
                      <span className="text-[10px] text-slate-400 uppercase font-semibold">
                        Memory
                      </span>
                      <div className="text-sm font-bold text-white">
                        {executionResult?.memory ? `${executionResult.memory} KB` : "N/A"}
                      </div>
                    </div>

                    <div className="p-3 rounded-lg bg-[#0F172A] border border-slate-800 space-y-1">
                      <span className="text-[10px] text-slate-400 uppercase font-semibold">
                        Exit Code
                      </span>
                      <div className="text-sm font-bold text-white">
                        {executionResult?.exit_code != null ? executionResult.exit_code : "N/A"}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 8: AI CODE REVIEWER */}
            {activeLeftTab === "ai_review" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <CheckCheck className="w-4 h-4 text-indigo-400" />
                    <span className="font-bold text-sm text-white">AI Code Review</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {reviewResult && (
                      <button
                        onClick={() =>
                          copyToClipboard(
                            `${reviewResult.overall_assessment}\n\nSummary: ${reviewResult.summary}\n\nFindings:\n` +
                              reviewResult.findings
                                .map((f) => `- [${f.severity.toUpperCase()}] ${f.title}: ${f.suggested_improvement}`)
                                .join("\n")
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Copy Review</span>
                      </button>
                    )}
                    <button
                      onClick={handleReviewCode}
                      disabled={isReviewing}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-mono text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      {isReviewing ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Reviewing...</span>
                        </>
                      ) : (
                        <>
                          <CheckCheck className="w-3 h-3" />
                          <span>{reviewResult ? "Re-review" : "Review Code"}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {reviewError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start justify-between gap-2">
                    <span>{reviewError}</span>
                    <button
                      onClick={handleReviewCode}
                      className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-200 font-mono text-[10px] cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {isReviewing && (
                  <div className="p-6 rounded-xl bg-[#131D36] border border-slate-700/60 flex flex-col items-center justify-center gap-2 text-slate-300">
                    <Loader2 className="w-6 h-6 animate-spin text-indigo-400" />
                    <span className="text-xs">Conducting PR-style review of your {language.toUpperCase()} code...</span>
                  </div>
                )}

                {!isReviewing && !reviewResult && !reviewError && (
                  <div className="p-5 rounded-xl bg-[#131D36] border border-slate-700/60 text-slate-400 text-xs space-y-1.5">
                    <p>
                      Click <strong className="text-slate-200">AI Review</strong> to receive structured feedback on readability, maintainability, efficiency, error handling, code smells, and security.
                    </p>
                  </div>
                )}

                {!isReviewing && reviewResult && (
                  <div className="space-y-3.5">
                    <div className="flex items-center gap-2 flex-wrap font-mono text-[11px]">
                      <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 uppercase">
                        Quality: {reviewResult.overall_quality.replace("_", " ")}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {reviewResult.review_disclaimer}
                      </span>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1.5">
                      <h4 className="text-[11px] font-mono uppercase tracking-wider text-indigo-300 font-semibold">
                        Overall Assessment
                      </h4>
                      <p className="text-xs text-slate-100 leading-relaxed whitespace-pre-wrap">
                        {reviewResult.overall_assessment}
                      </p>
                    </div>

                    {reviewResult.strengths.length > 0 && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-emerald-500/30 space-y-1.5">
                        <h4 className="text-[11px] font-mono uppercase tracking-wider text-emerald-300 font-semibold">
                          Strengths
                        </h4>
                        <ul className="list-disc list-inside space-y-1 text-xs text-slate-200">
                          {reviewResult.strengths.map((s, idx) => (
                            <li key={idx}>{s}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Findings grouped by severity */}
                    {(["critical", "high", "medium", "low", "informational"] as const).map((sev) => {
                      const group = reviewResult.findings.filter((f) => f.severity === sev);
                      if (group.length === 0) return null;
                      return (
                        <div key={sev} className="space-y-2">
                          <h4 className="text-[11px] font-mono uppercase tracking-wider text-slate-300 font-semibold">
                            {sev} Findings ({group.length})
                          </h4>
                          {group.map((f) => (
                            <div
                              key={f.finding_id}
                              className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-2 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="font-semibold text-white">{f.title}</span>
                                <div className="flex items-center gap-1.5 font-mono text-[10px]">
                                  <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 uppercase">
                                    {f.category.replace("_", " ")}
                                  </span>
                                  {f.line_start && (
                                    <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300">
                                      Line {f.line_start}{f.line_end && f.line_end !== f.line_start ? `–${f.line_end}` : ""}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <p className="text-slate-200">{f.description}</p>
                              <p className="text-[11px] text-slate-400">
                                <strong className="text-slate-300">Why it matters:</strong> {f.why_it_matters}
                              </p>
                              <div className="flex items-start justify-between gap-2 p-2.5 rounded-lg bg-[#0F172A] border border-slate-800">
                                <span className="text-[11px] text-emerald-300">
                                  <strong>Suggestion:</strong> {f.suggested_improvement}
                                </span>
                                <button
                                  onClick={() => copyToClipboard(f.suggested_improvement)}
                                  className="text-slate-400 hover:text-white flex-shrink-0 cursor-pointer"
                                  title="Copy suggestion"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })}

                    {reviewResult.suggested_refactoring && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-indigo-500/30 space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <h4 className="text-[11px] font-mono uppercase tracking-wider text-indigo-300 font-semibold">
                            Suggested Refactoring
                          </h4>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => copyToClipboard(reviewResult.suggested_refactoring!)}
                              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono text-[10px] flex items-center gap-1 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                              <span>Copy</span>
                            </button>
                            <button
                              onClick={handleApplyRefactoring}
                              className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-mono text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              <span>{appliedRefactoring ? "Applied to Editor" : "Apply Refactoring"}</span>
                            </button>
                          </div>
                        </div>
                        <pre className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-indigo-200 font-mono text-[11px] overflow-x-auto whitespace-pre">
                          {reviewResult.suggested_refactoring}
                        </pre>
                      </div>
                    )}

                    <div className="p-3.5 rounded-xl bg-indigo-500/10 border border-indigo-500/30 space-y-1">
                      <h4 className="text-[11px] font-mono uppercase tracking-wider text-indigo-300 font-semibold">
                        Summary
                      </h4>
                      <p className="text-xs text-slate-100 leading-relaxed">{reviewResult.summary}</p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 9: AI TECHNICAL INTERVIEW MODE */}
            {activeLeftTab === "ai_interview" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-rose-400" />
                    <span className="font-bold text-sm text-white">AI Technical Interview</span>
                  </div>
                  {interviewSession && (
                    <div className="flex items-center gap-2">
                      {interviewSession.status === "active" && (
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-rose-300 font-mono text-[11px]">
                          {Math.floor(interviewSecondsLeft / 60)}:
                          {String(interviewSecondsLeft % 60).padStart(2, "0")}
                        </span>
                      )}
                      <button
                        onClick={() => setInterviewSession(null)}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 font-mono text-[10px] cursor-pointer"
                      >
                        New Setup
                      </button>
                    </div>
                  )}
                </div>

                {interviewError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
                    {interviewError}
                  </div>
                )}

                {!interviewSession ? (
                  <div className="space-y-4">
                    <div className="p-4 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-3">
                      <div className="grid grid-cols-2 gap-2.5 text-xs">
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 uppercase mb-1">Type</label>
                          <select
                            value={interviewType}
                            onChange={(e) => setInterviewType(e.target.value as InterviewType)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                          >
                            <option value="dsa">DSA</option>
                            <option value="coding_fundamentals">Coding Fundamentals</option>
                            <option value="problem_solving">Problem Solving</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 uppercase mb-1">Difficulty</label>
                          <select
                            value={interviewDifficulty}
                            onChange={(e) => setInterviewDifficulty(e.target.value as InterviewDifficulty)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                          >
                            <option value="Easy">Easy</option>
                            <option value="Medium">Medium</option>
                            <option value="Hard">Hard</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 uppercase mb-1">Topic</label>
                          <select
                            value={interviewTopic}
                            onChange={(e) => setInterviewTopic(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                          >
                            <option value="Arrays">Arrays</option>
                            <option value="Strings">Strings</option>
                            <option value="Binary Search">Binary Search</option>
                            <option value="Linked Lists">Linked Lists</option>
                            <option value="Trees">Trees</option>
                            <option value="Graphs">Graphs</option>
                            <option value="Dynamic Programming">Dynamic Programming</option>
                            <option value="Greedy">Greedy</option>
                            <option value="Backtracking">Backtracking</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono text-slate-400 uppercase mb-1">Style &amp; Duration</label>
                          <div className="flex gap-1.5">
                            <select
                              value={interviewStyle}
                              onChange={(e) => setInterviewStyle(e.target.value as InterviewStyle)}
                              className="flex-1 px-2 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                            >
                              <option value="practice">Practice</option>
                              <option value="timed">Timed</option>
                            </select>
                            <select
                              value={interviewDuration}
                              onChange={(e) => setInterviewDuration(Number(e.target.value))}
                              className="w-16 px-1.5 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200"
                            >
                              <option value={15}>15m</option>
                              <option value={30}>30m</option>
                              <option value={45}>45m</option>
                            </select>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap pt-1">
                        <button
                          onClick={() => handleStartInterview(true)}
                          disabled={isInterviewBusy}
                          className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-mono text-xs font-semibold cursor-pointer"
                        >
                          {isInterviewBusy ? "Starting..." : `Interview on #${currentProblem.id}`}
                        </button>
                        <button
                          onClick={() => handleStartInterview(false)}
                          disabled={isInterviewBusy}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-mono text-xs cursor-pointer"
                        >
                          Start Topic Interview
                        </button>
                      </div>
                    </div>

                    {interviewHistory.length > 0 && (
                      <div className="p-3.5 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-2">
                        <h4 className="text-[11px] font-mono uppercase text-slate-400 font-semibold">
                          Previous Interviews
                        </h4>
                        <div className="space-y-1.5">
                          {interviewHistory.slice(0, 5).map((item) => (
                            <button
                              key={item.session_id}
                              onClick={() => handleResumeInterview(item.session_id)}
                              className="w-full text-left p-2.5 rounded-lg bg-[#0F172A] hover:bg-slate-800 border border-slate-800 flex items-center justify-between gap-2 text-xs cursor-pointer"
                            >
                              <span className="font-medium text-slate-200 truncate">
                                {item.problem_title} ({item.difficulty})
                              </span>
                              <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 uppercase">
                                {item.status}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] font-mono">
                      <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 uppercase">
                        Stage: {interviewSession.stage.replace("_", " ")}
                      </span>
                      <span className="text-slate-400">
                        {interviewSession.difficulty} · {interviewSession.topic} · {interviewSession.style}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-[#131D36] border border-slate-700/60 space-y-1">
                      <div className="font-bold text-white text-xs">{interviewSession.problem_title}</div>
                      <p className="text-[11px] text-slate-300 whitespace-pre-wrap">
                        {interviewSession.problem_description}
                      </p>
                    </div>

                    {/* Conversation Thread */}
                    <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                      {interviewSession.messages.map((m, idx) => (
                        <div
                          key={idx}
                          className={`p-3 rounded-xl text-xs leading-relaxed ${
                            m.role === "interviewer"
                              ? "bg-[#131D36] border border-slate-700/60 text-slate-100"
                              : "bg-primary/15 border border-primary/30 text-slate-100 ml-4"
                          }`}
                        >
                          <div className="text-[10px] font-mono uppercase text-slate-400 mb-1">
                            {m.role === "interviewer" ? "Interviewer" : "You"}
                          </div>
                          <div className="whitespace-pre-wrap">{m.content}</div>
                        </div>
                      ))}
                    </div>

                    {interviewSession.latest_execution && (
                      <div className="p-2.5 rounded-lg bg-[#0F172A] border border-slate-800 font-mono text-[11px] text-slate-300">
                        Last Code Execution: <strong>{interviewSession.latest_execution.status}</strong>
                        {interviewSession.latest_execution.stdout && (
                          <div className="text-emerald-300 mt-1 truncate">
                            Output: {interviewSession.latest_execution.stdout}
                          </div>
                        )}
                      </div>
                    )}

                    {interviewSession.status === "active" && (
                      <div className="space-y-2">
                        <textarea
                          value={interviewReplyInput}
                          onChange={(e) => setInterviewReplyInput(e.target.value)}
                          placeholder="Explain your approach, complexity, or answer the interviewer..."
                          rows={3}
                          className="w-full p-2.5 rounded-xl bg-[#0F172A] border border-slate-700 text-slate-200 text-xs focus:outline-none focus:ring-1 focus:ring-rose-400 resize-none"
                        />
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            onClick={() => handleInterviewRespond(false)}
                            disabled={isInterviewBusy}
                            className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary/90 disabled:opacity-50 text-white font-mono text-[11px] font-semibold cursor-pointer"
                          >
                            {isInterviewBusy ? "Sending..." : "Submit Answer"}
                          </button>
                          <button
                            onClick={handleInterviewSubmitCode}
                            disabled={isInterviewBusy}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-mono text-[11px] font-semibold cursor-pointer"
                          >
                            Run &amp; Discuss Code
                          </button>
                          {interviewSession.style === "practice" && (
                            <button
                              onClick={() => handleInterviewRespond(true)}
                              disabled={isInterviewBusy}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-600/20 border border-amber-500/40 text-amber-200 font-mono text-[11px] cursor-pointer"
                            >
                              Request Hint
                            </button>
                          )}
                          <button
                            onClick={handleEndInterview}
                            disabled={isInterviewBusy}
                            className="ml-auto px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 font-mono text-[11px] font-semibold cursor-pointer"
                          >
                            End Interview
                          </button>
                        </div>
                      </div>
                    )}

                    {interviewSession.evaluation && (
                      <div className="p-4 rounded-xl bg-[#131D36] border border-emerald-500/30 space-y-3 text-xs">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <h4 className="font-mono uppercase text-emerald-300 font-bold text-[11px]">
                            Final Interview Evaluation
                          </h4>
                          <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                            {interviewSession.evaluation.code_correctness_grounded
                              ? "Execution-verified run"
                              : "No passing execution telemetry"}
                          </span>
                        </div>
                        <p className="text-slate-100">{interviewSession.evaluation.overall_assessment}</p>
                        <p className="text-[11px] text-slate-400">
                          {interviewSession.evaluation.evaluation_criteria_note}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
                          <div>
                            <strong className="text-emerald-300">Strengths:</strong>
                            <ul className="list-disc list-inside text-slate-200 mt-1">
                              {interviewSession.evaluation.strengths.map((s, i) => <li key={i}>{s}</li>)}
                            </ul>
                          </div>
                          <div>
                            <strong className="text-amber-300">Areas to Improve:</strong>
                            <ul className="list-disc list-inside text-slate-200 mt-1">
                              {interviewSession.evaluation.weaknesses.map((w, i) => <li key={i}>{w}</li>)}
                            </ul>
                          </div>
                        </div>
                        <div className="text-[11px] space-y-1 text-slate-300">
                          <div><strong>Approach:</strong> {interviewSession.evaluation.approach_quality}</div>
                          <div><strong>Code Quality:</strong> {interviewSession.evaluation.code_quality}</div>
                          <div><strong>Complexity:</strong> {interviewSession.evaluation.complexity_analysis}</div>
                          <div><strong>Communication:</strong> {interviewSession.evaluation.communication_feedback}</div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function CodeLabPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#0F172A] flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      }
    >
      <CodeLabWorkspace />
    </Suspense>
  );
}
