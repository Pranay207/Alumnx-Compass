"use client";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useCallback,
  useRef,
  useState,
  useMemo,
  useId,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnswerMarkdown } from "./answer-markdown";
import {
  Compass,
  MessageSquare,
  BarChart3,
  Plus,
  Search,
  ArrowUpRight,
  ArrowRight,
  ArrowUp,
  Paperclip,
  BookOpen,
  Briefcase,
  GraduationCap,
  Sparkles,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  X,
  Loader2,
  FileText,
  FileUser,
  MapPin,
  Clock,
  Smile,
  Meh,
  Frown,
  Menu,
  ShieldCheck,
  ExternalLink,
  Trash2,
  Copy,
  Info,
  UserRound,
  RotateCcw,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import type {
  Conversation,
  Message,
  Profile,
  Rating,
  Source,
  Usage,
  Workspace,
  JobSearch,
  Run,
} from "@/lib/types";
import { isJobRequest, sumUsage } from "@/lib/domain";
import { canRetryAnswer } from "@/lib/conversation";
import { cleanProfile } from "@/lib/profile";
import { formatUsd as money } from "@/lib/pricing";
import { analytics, conversationsInPeriod } from "@/lib/analytics";
import {
  useMobileLayout,
  useOverlayFocus,
  useProfileOverlay,
} from "./mobile-layout";
import { SourcePassage } from "./source-passage";
import { sourceDocument, sourceTitle } from "@/lib/source-preview";

type PendingRequest = {
  id: string;
  conversationId: string;
  text: string;
  jobSearch?: JobSearch;
  retryOf?: string;
  terminal?: boolean;
  confirmCreditData?: boolean;
};
type State = {
  data: Workspace | null;
  active: Conversation | undefined;
  activeId: string | null;
  loading: boolean;
  busy: boolean;
  progress: string;
  failedRequest: PendingRequest | null;
  retryRequest: () => Promise<void>;
  retryAnswer: (message: Message) => Promise<void>;
  mobile: boolean;
  profileOverlay: boolean;
  profileOpen: boolean;
  setProfileOpen: (value: boolean) => void;
  revealProfile: () => void;
  profileRevealRequested: boolean;
  acknowledgeProfileReveal: () => void;
  error: string;
  setError: (value: string) => void;
  select: (id: string | null) => void;
  send: (text: string, jobSearch?: JobSearch) => Promise<boolean>;
  upload: (file: File) => Promise<boolean>;
  update: (value: Conversation) => void;
  feedback: (id: string, rating: Rating) => Promise<void>;
  saveProfile: (profile: Profile) => Promise<void>;
  removeAttachment: (id: string) => Promise<void>;
  removeConversation: (id: string) => Promise<void>;
  setup: boolean;
  setSetup: (value: boolean) => void;
};
const Context = createContext<State | null>(null);
class ApiRequestError extends Error {
  constructor(message: string, public code?: string) { super(message); }
}
function useWorkspace() {
  const value = useContext(Context);
  if (!value) throw new Error("Missing workspace");
  return value;
}
async function request<T>(
  url: string,
  body?: unknown,
  method = "POST",
): Promise<T> {
  const response = await fetch(url, {
    method,
    headers:
      body instanceof FormData
        ? undefined
        : { "Content-Type": "application/json" },
    body:
      body instanceof FormData
        ? body
        : body === undefined
          ? undefined
          : JSON.stringify(body),
    cache: "no-store",
  });
  const data = await response.json();
  if (!response.ok)
    throw new ApiRequestError(data.error ?? "This request could not be completed.", data.code);
  return data;
}
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
function cleanWorkspace(value: Workspace): Workspace {
  return { ...value, conversations: value.conversations.map((conversation) => conversation.profile
    ? { ...conversation, profile: cleanProfile(conversation.profile) } : conversation) };
}
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const mobile = useMobileLayout();
  const profileOverlay = useProfileOverlay();
  const [data, setData] = useState<Workspace | null>(null),
    [activeId, setActiveId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [setup, setSetup] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileRevealRequested, setProfileRevealRequested] = useState(false);
  const revealProfile = useCallback(() => {
    setProfileOpen(true);
    setProfileRevealRequested(true);
  }, []);
  const acknowledgeProfileReveal = useCallback(() => setProfileRevealRequested(false), []);
  useEffect(() => {
    if (!profileOpen) setProfileRevealRequested(false);
  }, [profileOpen]);
  const [progress, setProgress] = useState("");
  const [failedRequest, setFailedRequest] = useState<PendingRequest | null>(null);
  const [creditPrompt, setCreditPrompt] = useState<{
    hasHistory: boolean;
    resolve: (accepted: boolean) => void;
  } | null>(null);
  const creditApproval = useRef<Promise<boolean> | null>(null);
  const workspaceLoad = useRef<Promise<Workspace> | null>(null);
  const busyRef = useRef(false);
  const active = data?.conversations.find((c) => c.id === activeId);
  function select(id: string | null) {
    setActiveId(id);
    if (id) localStorage.setItem("compass-active", id);
    else localStorage.removeItem("compass-active");
  }
  function update(value: Conversation) {
    if (value.profile) value = { ...value, profile: cleanProfile(value.profile) };
    setData((previous) => {
      if (!previous) return previous;
      const existing = previous.conversations.find((c) => c.id === value.id);
      if (
        existing &&
        Date.parse(existing.updatedAt) > Date.parse(value.updatedAt)
      )
        return previous;
      return {
        ...previous,
        conversations: [
          value,
          ...previous.conversations.filter((c) => c.id !== value.id),
        ],
      };
    });
  }
  useEffect(() => {
    let cancelled = false;
    // Reuse the initial request when React replays the effect. Two cookie-less
    // requests can otherwise create different guest sessions on first load.
    (workspaceLoad.current ??= request<Workspace>("/api/workspace", undefined, "GET"))
      .then((value) => {
        if (cancelled) return;
        setData(cleanWorkspace(value));
        const saved = localStorage.getItem("compass-active");
        if (saved && value.conversations.some((c) => c.id === saved))
          setActiveId(saved);
        else if (value.conversations.length)
          setActiveId(value.conversations[0].id);
      })
      .catch((error) => {
        if (!cancelled) setError(error.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  async function ensureConversation() {
    if (active) return active;
    const value = await request<Conversation>("/api/conversations", {});
    update(value);
    select(value.id);
    return value;
  }
  async function approveCreditProcessing(newUpload = false, target: Conversation | null | undefined = active, requiredByServer = false) {
    if (!requiredByServer && (!data?.status.creditGateway || (!newUpload && target?.creditDataConfirmed))) return true;
    if (creditApproval.current) return creditApproval.current;
    if (profileOverlay) setProfileOpen(false);
    setProgress("Waiting for your data-sharing choice…");
    const approval = new Promise<boolean>((resolve) => {
      setCreditPrompt({ hasHistory: target === null || Boolean(target?.messages.length || target?.profile), resolve });
    });
    creditApproval.current = approval;
    return approval;
  }
  async function requestWithCreditApproval<T>(
    url: string,
    body: Record<string, unknown> | FormData,
    target: Conversation | null | undefined,
    newUpload = false,
  ): Promise<T> {
    try {
      return await request<T>(url, body);
    } catch (error) {
      if (!(error instanceof ApiRequestError) || error.code !== "credit_confirmation_required") throw error;
      // A tab can retain its old service configuration after a deployment.
      // The server rejected this request before invoking AI; obtain explicit
      // confirmation, then retry that same request once.
      setData(previous => previous ? { ...previous, status: { ...previous.status, creditGateway: true } } : previous);
      if (!await approveCreditProcessing(newUpload, target, true))
        throw new ApiRequestError("AI processing was cancelled. Your data was not sent to the credit service.", "credit_confirmation_cancelled");
      if (body instanceof FormData) body.set("confirmCreditData", "true");
      else body = { ...body, confirmCreditData: true };
      setProgress("Continuing your request…");
      return request<T>(url, body);
    }
  }
  async function perform(pending: PendingRequest, recoverOnly = false) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFailedRequest(null);
    setError("");
    setProgress(recoverOnly ? "Checking your saved response…" : pending.jobSearch || isJobRequest(pending.text)
      ? "Searching the Alumnx job portal…" : "Preparing your answer…");
    try {
      const target = data?.conversations.find(conversation => conversation.id === pending.conversationId) ?? null;
      if (!recoverOnly && data?.status.creditGateway && !pending.confirmCreditData) {
        if (!await approveCreditProcessing(false, target)) { setFailedRequest(pending); return; }
        pending.confirmCreditData = true;
      }
      localStorage.setItem("compass-pending", JSON.stringify(pending));
      type Result = { conversation: Conversation; run: Run };
      let result = recoverOnly
        ? await request<Result>("/api/runs/" + pending.id, undefined, "GET")
        : await requestWithCreditApproval<Result>("/api/chat", {
          conversationId: pending.conversationId, requestId: pending.id,
          message: pending.text, jobSearch: pending.jobSearch, retryOf: pending.retryOf,
          confirmCreditData: pending.confirmCreditData,
        }, target);
      for (let attempt = 0; result.run.status === "running" && attempt < 45; attempt++) {
        setProgress("Waiting for the saved response…");
        await wait(2000);
        result = await request<Result>("/api/runs/" + pending.id, undefined, "GET");
      }
      if (result.run.result && !result.conversation.messages.some((message) => message.id === result.run.result!.id)) {
        result = await requestWithCreditApproval<Result>("/api/chat", {
          conversationId: pending.conversationId, requestId: pending.id,
          message: pending.text, jobSearch: pending.jobSearch, retryOf: pending.retryOf,
          confirmCreditData: pending.confirmCreditData,
        }, target);
      }
      update(result.conversation);
      if (result.run.status === "running")
        throw new Error("The response is still being saved. Retry request to check it without sending another question.");
      if (result.run.status === "error" && !result.run.result) {
        pending.terminal = true;
        throw new Error(result.run.error ?? "This request could not finish. You can retry it.");
      }
      localStorage.removeItem("compass-pending");
    } catch (error) {
      setFailedRequest(pending);
      localStorage.setItem("compass-pending", JSON.stringify(pending));
      setError((error as Error).message);
    } finally {
      busyRef.current = false;
      setBusy(false);
      setProgress("");
    }
  }
  async function send(text: string, jobSearch?: JobSearch) {
    if (busyRef.current || !text.trim()) return false;
    if (failedRequest?.conversationId === activeId) {
      setError("Use Retry request below to recover your previous question first.");
      return false;
    }
    busyRef.current = true;
    setBusy(true);
    setProgress("Preparing your conversation…");
    try {
      if (!await approveCreditProcessing()) {
        busyRef.current = false; setBusy(false); setProgress(""); return false;
      }
      const value = await ensureConversation(), requestId = crypto.randomUUID();
      update({ ...value, messages: [...value.messages, {
        id: requestId, requestId, role: "user", text: text.trim(),
        createdAt: new Date().toISOString(), ...(jobSearch ? { jobSearch } : {}),
      }] });
      busyRef.current = false;
      await perform({ id: requestId, conversationId: value.id, text: text.trim(), jobSearch,
        confirmCreditData: data?.status.creditGateway === true });
      return true;
    } catch (error) {
      busyRef.current = false;
      setBusy(false);
      setProgress("");
      setError((error as Error).message);
      return false;
    }
  }
  async function retryRequest() {
    if (!failedRequest || busyRef.current) return;
    await perform(failedRequest.terminal ? {
      ...failedRequest, id: crypto.randomUUID(), retryOf: failedRequest.id, terminal: false,
    } : failedRequest);
  }
  async function retryAnswer(message: Message) {
    if (!active || !canRetryAnswer(message) || busyRef.current || active.messages.at(-1)?.id !== message.id) return;
    const question = active.messages.find((item) => item.id === message.replyTo && item.role === "user");
    if (!question) return;
    if (!await approveCreditProcessing()) return;
    await perform({ id: crypto.randomUUID(), conversationId: active.id, text: question.text,
      jobSearch: question.jobSearch, retryOf: message.requestId, confirmCreditData: data?.status.creditGateway === true });
  }
  useEffect(() => {
    if (loading || !data) return;
    const pending = localStorage.getItem("compass-pending");
    if (!pending) return;
    try {
      const saved = JSON.parse(pending) as PendingRequest;
      if (saved.text) void perform(saved, true);
      else localStorage.removeItem("compass-pending");
    } catch { localStorage.removeItem("compass-pending"); }
    // Recovery runs once after the workspace loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);
  async function upload(file: File) {
    if (busyRef.current || loading || !data) return false;
    if (!/\.(pdf|docx)$/i.test(file.name) || file.size > 5 * 1024 * 1024) {
      setError("Choose a PDF or DOCX resume smaller than 5 MB.");
      return false;
    }
    setBusy(true);
    busyRef.current = true;
    setProgress("Preparing your private upload…");
    setError("");
    let pendingAttachment: string | null = null;
    try {
      if (!await approveCreditProcessing(true)) return false;
      setProgress("Preparing your private upload…");
      const value = await ensureConversation();
      let result: Conversation;
      if (data?.status.storage === "supabase") {
        const signed = await request<{ id: string; signedUrl: string }>(
          "/api/uploads/sign",
          { name: file.name, size: file.size },
        );
        pendingAttachment = signed.id;
        setProgress("Uploading your resume…");
        const sent = await fetch(signed.signedUrl, {
          method: "PUT",
          headers: {
            "Content-Type": /\.pdf$/i.test(file.name)
              ? "application/pdf"
              : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "x-upsert": "false",
          },
          body: file,
        });
        if (!sent.ok)
          throw new Error(
            "The resume could not be uploaded. Please try again.",
          );
        setProgress("Reading your resume and extracting your profile…");
        result = await requestWithCreditApproval<Conversation>("/api/resume", {
          conversationId: value.id,
          attachmentId: signed.id,
          confirmCreditData: data?.status.creditGateway === true,
        }, value, true);
      } else {
        setProgress("Uploading and reviewing your resume…");
        const form = new FormData();
        form.set("file", file);
        form.set("conversationId", value.id);
        if (data?.status.creditGateway) form.set("confirmCreditData", "true");
        result = await requestWithCreditApproval<Conversation>("/api/resume", form, value, true);
      }
      pendingAttachment = null;
      update(result);
      return true;
    } catch (error) {
      let cleanupFailed = false;
      if (pendingAttachment) {
        try {
          await request(
            "/api/attachments/" + pendingAttachment,
            undefined,
            "DELETE",
          );
        } catch {
          cleanupFailed = true;
        }
      }
      try {
        setData(cleanWorkspace(await request<Workspace>("/api/workspace", undefined, "GET")));
      } catch {
        /* Retain the loaded history. */
      }
      setError(
        (error as Error).message +
          (cleanupFailed
            ? " The incomplete upload could not be removed. Please retry the upload cleanup."
            : ""),
      );
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
      setProgress("");
    }
  }
  async function feedback(id: string, rating: Rating) {
    if (!active) return;
    try {
      update(
        await request<Conversation>("/api/feedback", {
          conversationId: active.id,
          messageId: id,
          rating,
        }),
      );
    } catch (error) {
      setError((error as Error).message);
    }
  }
  async function saveProfile(profile: Profile) {
    if (!active) return;
    update(
      await request<Conversation>("/api/profile", {
        conversationId: active.id,
        profile,
      }),
    );
  }
  async function removeAttachment(id: string) {
    await request("/api/attachments/" + id, undefined, "DELETE");
    const refreshed = await request<Workspace>(
      "/api/workspace",
      undefined,
      "GET",
    );
    setData(cleanWorkspace(refreshed));
  }
  async function removeConversation(id: string) {
    if (busy) throw new Error("Wait for the current reply to finish.");
    await request("/api/conversations/" + encodeURIComponent(id), undefined, "DELETE");
    const refreshed = await request<Workspace>("/api/workspace", undefined, "GET");
    setData(cleanWorkspace(refreshed));
    if (activeId === id) {
      select(null);
      setProfileOpen(false);
      localStorage.removeItem("compass-pending");
    }
  }
  return (
    <Context.Provider
      value={{
        data,
        active,
        activeId,
        loading,
        busy,
        progress,
        failedRequest,
        retryRequest,
        retryAnswer,
        mobile,
        profileOverlay,
        profileOpen,
        setProfileOpen,
        revealProfile,
        profileRevealRequested,
        acknowledgeProfileReveal,
        error,
        setError,
        select,
        send,
        upload,
        update,
        feedback,
        saveProfile,
        removeAttachment,
        removeConversation,
        setup,
        setSetup,
      }}
    >
      {children}
      {creditPrompt && (
        <CreditProcessingDialog
          hasHistory={creditPrompt.hasHistory}
          finish={(accepted) => {
            const prompt = creditPrompt;
            creditApproval.current = null;
            setCreditPrompt(null);
            prompt.resolve(accepted);
          }}
        />
      )}
    </Context.Provider>
  );
}
function CreditProcessingDialog({ hasHistory, finish }: {
  hasHistory: boolean;
  finish: (accepted: boolean) => void;
}) {
  const [confirmed, setConfirmed] = useState(false);
  return (
    <Modal title="Before using the AI credit service" close={() => finish(false)}>
      <div className="credit-policy-copy">
        <p>Alumnx organizers can view AI prompts and responses sent through this competition credit service. This includes extracted resume text and conversation context.</p>
        <p>Use only sample or anonymized data. Do not include personal or confidential information.</p>
        {hasHistory && <p>This also applies to the messages and profile already saved in this conversation. Start a new conversation if they contain personal information.</p>}
        <label className="credit-confirmation">
          <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
          <span>This conversation and any resume contain only sample or anonymized, non-confidential data.</span>
        </label>
        <div className="credit-policy-actions">
          <button className="secondary-button" onClick={() => finish(false)}>Cancel</button>
          <button className="primary-button" disabled={!confirmed} onClick={() => finish(true)}>Continue with sample data</button>
        </div>
      </div>
    </Modal>
  );
}
function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">
        <Compass size={26} strokeWidth={1.7} />
      </span>
      <span>
        compass<span className="brand-by">BY ALUMNX AI LABS</span>
      </span>
    </div>
  );
}
export function AppShell({ children }: { children: ReactNode }) {
  const {
    data,
    activeId,
    select,
    setSetup,
    error,
    setError,
    loading,
    busy,
    mobile,
    profileOverlay,
    profileOpen,
    setProfileOpen,
    revealProfile,
    removeConversation,
  } = useWorkspace();
  const pathname = usePathname(),
    router = useRouter();
  const [search, setSearch] = useState(""),
    [mobileMenu, setMobileMenu] = useState(false),
    [shortcutLabel, setShortcutLabel] = useState("Ctrl+K");
  const [deleteTarget, setDeleteTarget] = useState<Conversation | null>(null),
    [deleting, setDeleting] = useState(false);
  const sidebar = useRef<HTMLElement>(null);
  const closeMenu = useCallback(() => setMobileMenu(false), []);
  useOverlayFocus(mobile && mobileMenu, sidebar, closeMenu);
  useEffect(() => {
    if (!mobile) setMobileMenu(false);
  }, [mobile]);
  useEffect(() => {
    setShortcutLabel(
      /Macintosh|Mac OS X|iPhone|iPad|iPod/.test(navigator.userAgent)
        ? "⌘K"
        : "Ctrl+K",
    );
  }, []);
  const isAnalytics = pathname.startsWith("/analytics");
  useEffect(() => {
    if (isAnalytics) setProfileOpen(false);
  }, [isAnalytics, setProfileOpen]);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "k" &&
        !busy
      ) {
        event.preventDefault();
        select(null);
        router.push("/");
        setMobileMenu(false);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [busy, router]);
  const history = (data?.conversations ?? []).filter((c) =>
    c.title.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <div className="app-shell">
      <aside className="rail">
        <nav className="rail-nav" aria-label="Workspace sections">
          <Link
            href="/"
            className={!isAnalytics ? "active" : ""}
            aria-label="Conversations"
            title="Conversations"
          >
            <MessageSquare size={21} />
          </Link>
          <Link
            href="/analytics"
            className={isAnalytics ? "active" : ""}
            aria-label="Analytics"
            title="Analytics"
          >
            <BarChart3 size={21} />
          </Link>
        </nav>
        <div className="rail-bottom">
          <span
            className="user-avatar"
            role="img"
            aria-label="Guest workspace"
            title="Guest workspace"
          >
            <UserRound size={17} aria-hidden="true" />
          </span>
        </div>
      </aside>
      <aside
        id="workspace-sidebar"
        ref={sidebar}
        className={`sidebar ${mobileMenu ? "mobile-open" : ""}`}
        role={mobile ? "dialog" : undefined}
        aria-label={mobile ? "Navigation" : "Conversations"}
        aria-modal={mobile && mobileMenu ? true : undefined}
        inert={mobile && !mobileMenu}
        tabIndex={mobile ? -1 : undefined}
      >
        <div className="sidebar-brand">
          <Brand />
          <button
            className="icon-button mobile-only"
            onClick={() => setMobileMenu(false)}
            aria-label="Close conversations"
          >
            <X size={20} />
          </button>
        </div>
        <nav className="mobile-navigation" aria-label="Workspace navigation">
          <Link
            href="/"
            aria-current={!isAnalytics ? "page" : undefined}
            onClick={() => setMobileMenu(false)}
          >
            <MessageSquare size={16} /> Conversations
          </Link>
          <Link
            href="/analytics"
            aria-current={isAnalytics ? "page" : undefined}
            onClick={() => setMobileMenu(false)}
          >
            <BarChart3 size={16} /> Analytics
          </Link>
        </nav>
        <button
          className="new-chat"
          disabled={busy}
          aria-keyshortcuts={shortcutLabel === "⌘K" ? "Meta+K" : "Control+K"}
          onClick={() => {
            select(null);
            router.push("/");
            setMobileMenu(false);
          }}
        >
          <Plus size={18} /> New conversation
          <span aria-hidden="true">{shortcutLabel}</span>
        </button>
        <label className="search-field">
          <Search size={16} aria-hidden="true" />
          <input
            placeholder="Search conversations"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search conversations"
          />
        </label>
        <div className="sidebar-section">
          YOUR CONVERSATIONS <span>{data?.conversations.length ?? 0}</span>
        </div>
        <div className="conversation-list">
          {loading ? (
            <div className="sidebar-empty">
              <Loader2 size={20} className="spin" />
              <p>Opening your workspace…</p>
            </div>
          ) : history.length ? (
            history.map((c) => (
              <div key={c.id} className={`conversation-row ${activeId === c.id && !isAnalytics ? "selected" : ""}`}>
              <button
                disabled={busy}
                className={`conversation-item ${activeId === c.id && !isAnalytics ? "selected" : ""}`}
                onClick={() => {
                  select(c.id);
                  router.push("/");
                  setMobileMenu(false);
                }}
              >
                <span className="conversation-symbol">
                  {c.profile ? (
                    <Briefcase size={16} />
                  ) : (
                    <MessageSquare size={16} />
                  )}
                </span>
                <span className="conversation-description">
                  <strong>{c.title}</strong>
                  <span>
                    {c.messages
                      .at(-1)
                      ?.text.replace(/[*#]/g, "")
                      .slice(0, 54) || "Start with a question"}
                  </span>
                </span>
              </button>
              <button
                className="icon-button conversation-delete"
                disabled={busy || deleting}
                aria-label={`Delete conversation: ${c.title}`}
                title="Delete conversation"
                onClick={() => {
                  setDeleteTarget(c);
                  setMobileMenu(false);
                }}
              >
                <Trash2 size={16} />
              </button>
              </div>
            ))
          ) : (
            <div className="sidebar-empty">
              <MessageSquare size={26} strokeWidth={1.3} />
              <p>{search ? "No conversations found." : "A fresh start."}</p>
              <small>
                {search
                  ? "Try a different search."
                  : "Your conversations will appear here, ready whenever you return."}
              </small>
            </div>
          )}
        </div>
        <div className="sidebar-guide">
          <div className="guide-eyebrow">
            <span className="tiny-dot" /> BUILT AROUND YOUR NEXT STEP
          </div>
          <h3>Learn. Build. Move forward.</h3>
          <p>
            Programs, practical guidance and opportunities. One conversation
            away.
          </p>
          <a href="https://alumnx.com" target="_blank" rel="noreferrer">
            Explore Alumnx <ArrowUpRight size={15} />
          </a>
        </div>
        <div className="sidebar-footer">
          <ShieldCheck size={15} />
          <span>{data?.status.creditGateway ? "Saved to your workspace" : "Your conversations stay private"}</span>
        </div>
      </aside>
      {mobileMenu && (
        <button
          className="sidebar-scrim"
          aria-label="Close menu"
          onClick={() => setMobileMenu(false)}
        />
      )}
      <main className="main-workspace" inert={mobile && mobileMenu}>
        <header className="workspace-header">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-only"
              onClick={() => setMobileMenu(true)}
              aria-label="Open conversations"
              aria-controls="workspace-sidebar"
              aria-expanded={mobileMenu}
              aria-haspopup="dialog"
            >
              <Menu size={21} />
            </button>
            <span>Your workspace</span>
            <span className="breadcrumb-slash">/</span>
            {isAnalytics ? (
              <strong>Analytics</strong>
            ) : (
              <h1 className="workspace-title">
                <span className="workspace-desktop-title">Conversations</span>
                <span className="workspace-mobile-title">Compass</span>
              </h1>
            )}
          </div>
          <div className="workspace-header-actions">
            <button
              className="connection-pill"
              onClick={() => setSetup(true)}
              disabled={loading || !data}
              aria-busy={loading}
            >
              {loading ? (
                <Loader2 size={13} className="spin" aria-hidden="true" />
              ) : (
                <span
                  className={`tiny-dot ${data?.status.ai ? "" : "muted-dot"}`}
                  aria-hidden="true"
                />
              )}
              <span className="connection-label">
                {loading
                  ? "Loading…"
                  : !data
                    ? "Unavailable"
                    : data.status.ai
                      ? "AI enabled"
                      : "Preview"}
              </span>
              <ChevronDown size={13} />
            </button>
            {!isAnalytics && (
              <button
                className="profile-trigger"
                onClick={() => profileOpen ? setProfileOpen(false) : revealProfile()}
                aria-label="Toggle career profile"
                aria-controls="career-profile"
                aria-expanded={profileOpen}
                aria-haspopup={profileOverlay ? "dialog" : undefined}
                title="Career profile"
              >
                <FileUser size={19} />
                <span>Career profile</span>
              </button>
            )}
            <span className="header-divider" />
            <a
              className="text-link"
              href="https://alumnx.com"
              target="_blank"
              rel="noreferrer"
            >
              Alumnx AI Labs <ArrowUpRight size={14} />
            </a>
          </div>
        </header>
        {error && (
          <div role="alert" className="error-banner">
            <Info size={17} />
            <span>{error}</span>
            <button onClick={() => setError("")} aria-label="Dismiss error">
              <X size={16} />
            </button>
          </div>
        )}
        {children}
      </main>
      <SetupDialog />
      {deleteTarget && (
        <Modal title="Delete this conversation?" close={() => { if (!deleting) setDeleteTarget(null); }}>
          <p className="delete-conversation-title">{deleteTarget.title}</p>
          <p className="modal-intro">This permanently removes this chat and its saved messages. Resumes used only in this chat will also be deleted.</p>
          <div className="dialog-actions">
            <button className="secondary-button" disabled={deleting} onClick={() => setDeleteTarget(null)}>Cancel</button>
            <button className="primary-button danger-button" disabled={deleting} onClick={async () => {
              setDeleting(true);
              try {
                await removeConversation(deleteTarget.id);
                setDeleteTarget(null);
              } catch (error) {
                setError((error as Error).message);
                setDeleteTarget(null);
              } finally {
                setDeleting(false);
              }
            }}>{deleting ? "Deleting…" : "Delete conversation"}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
function SetupDialog() {
  const { data, setup, setSetup } = useWorkspace();
  if (!setup) return null;
  const items = [
    {
      icon: Sparkles,
      name: "AI answers",
      description:
        "Explore Alumnx programs with answers grounded in the official knowledge base.",
      ready: data?.status.ai,
    },
    {
      icon: Briefcase,
      name: "Alumnx Jobs",
      description:
        "Search live job listings and compare them with your career profile.",
      ready: data?.status.jobs,
    },
    {
      icon: ShieldCheck,
      name: "Saved conversations",
      description: "Return to your conversations in this browser.",
      ready: Boolean(data),
    },
  ];
  return (
    <Modal title="Workspace features" close={() => setSetup(false)}>
      <p className="modal-intro">
        See which features are enabled in this workspace.
      </p>
      {data?.status.creditGateway && <p className="credit-policy-summary">AI runs through the Alumnx credit service. Organizers can view prompts, extracted resume text and responses. Use only sample or anonymized, non-confidential data.</p>}
      <div className="connection-list">
        {items.map(({ icon: Icon, ...item }) => (
          <div className="connection-row" key={item.name}>
            <span className="service-icon">
              <Icon size={21} />
            </span>
            <div>
              <strong>{item.name}</strong>
              <p>{item.description}</p>
            </div>
            <span className={`status-label ${item.ready ? "ready" : ""}`}>
              {item.ready ? "Enabled" : "Unavailable"}
            </span>
          </div>
        ))}
      </div>
      <button
        className="primary-button full-width"
        onClick={() => setSetup(false)}
      >
        Return to workspace <ArrowRight size={16} />
      </button>
    </Modal>
  );
}
function Modal({
  title,
  close,
  children,
  className = "",
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = dialog.current;
    d?.showModal();
    return () => {
      d?.close();
    };
  }, []);
  return (
    <dialog
      className={`modal ${className}`.trim()}
      aria-labelledby={titleId}
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="modal-heading">
        <h2 id={titleId}>{title}</h2>
        <button
          className="icon-button"
          onClick={close}
          aria-label="Close dialog"
        >
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function ChatView() {
  const {
    active, data, busy, loading, send, upload, mobile, profileOverlay, profileOpen, setProfileOpen, revealProfile,
    progress, failedRequest, retryRequest,
  } = useWorkspace();
  const [draft, setDraft] = useState(""),
    [source, setSource] = useState<Source | null>(null),
    [jobSearch, setJobSearch] = useState(false),
    [jobRole, setJobRole] = useState(""),
    [jobLocation, setJobLocation] = useState("");
  const file = useRef<HTMLInputElement>(null),
    input = useRef<HTMLTextAreaElement>(null),
    bottom = useRef<HTMLDivElement>(null);
  const closeProfile = useCallback(() => setProfileOpen(false), [setProfileOpen]);
  useLayoutEffect(() => {
    const field = input.current;
    if (!field) return;
    function resize() {
      field!.style.height = "auto";
      field!.style.height = `${Math.min(field!.scrollHeight, 128)}px`;
    }
    resize();
    let width = field.clientWidth;
    const observer = new ResizeObserver(() => {
      if (field.clientWidth !== width) {
        width = field.clientWidth;
        resize();
      }
    });
    observer.observe(field);
    return () => observer.disconnect();
  }, [draft, mobile]);
  useEffect(() => {
    const latest = active?.messages.at(-1);
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    if (!busy && latest?.role === "assistant" && !latest.error && latest.jobs?.length) {
      const results = bottom.current?.parentElement?.querySelectorAll(".job-results-summary");
      results?.[results.length - 1]?.scrollIntoView({ behavior, block: "start" });
    } else {
      bottom.current?.scrollIntoView({ behavior, block: "end" });
    }
  }, [active?.id, active?.messages.length, busy]);
  useEffect(() => {
    setProfileOpen(!profileOverlay && Boolean(active?.profile));
    // A stored profile stays available without covering a returning user's chat.
    // New uploads open it explicitly after analysis succeeds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, profileOverlay]);
  const totals = sumUsage(active?.messages.flatMap((m) => m.usage ?? []) ?? []);
  const hasMessages = Boolean(active?.messages.length);
  async function submit(value = draft, jobSearch?: JobSearch) {
    if (!value.trim() || busy || loading) return;
    setDraft("");
    const accepted = await send(value, jobSearch);
    if (!accepted) setDraft((current) => current || value);
  }
  const starters = [
    {
      icon: GraduationCap,
      title: "Explore programs",
      subtitle: "Compare fees and curriculum",
      action: () =>
        void submit("Compare Alumnx programs, their fees and what each includes."),
    },
    {
      icon: FileUser,
      title: "Review my resume",
      subtitle: data?.status.creditGateway ? "Use a sample or anonymized resume" : "Understand your skills and next steps",
      action: () => file.current?.click(),
    },
    {
      icon: Briefcase,
      title: "Find jobs",
      subtitle: "Search by role, skill or location",
      action: () => {
        setJobRole(active?.profile?.targetRole ?? "");
        setJobLocation(active?.profile?.location ?? "");
        setJobSearch(true);
      },
    },
  ];
  return (
    <div className="chat-layout">
      <section className="chat-panel" inert={profileOverlay && profileOpen}>
        <div
          className={`message-scroll ${!hasMessages ? "welcome-scroll" : ""}`}
          aria-live="polite"
        >
          {!hasMessages ? (
            <div className="welcome">
              <div className="welcome-emblem">
                <Compass size={43} strokeWidth={1.3} />
                <span className="emblem-spark">
                  <Sparkles size={15} />
                </span>
              </div>
              <div className="eyebrow">
                A LITTLE CLARITY. A LOT OF POSSIBILITY.
              </div>
              <h2>
                A clearer path
                <br />
                {" "}
                into <span>AI.</span>
              </h2>
              <p>
                Explore Alumnx programs, review your resume, and find jobs that
                fit.
              </p>
              <div className="starter-grid">
                {starters.map(({ icon: Icon, ...item }) => (
                  <button
                    disabled={busy || loading || !data}
                    key={item.title}
                    className="starter-card"
                    onClick={item.action}
                  >
                    <span className="starter-icon">
                      <Icon size={21} strokeWidth={1.6} />
                    </span>
                    <strong>{item.title}</strong>
                    <small>{item.subtitle}</small>
                    <ArrowUpRight size={16} className="starter-arrow" />
                  </button>
                ))}
              </div>
              <div className="welcome-trust">
                <BookOpen size={13} />
                <span>
                  Answers grounded in Alumnx’s official knowledge base
                </span>
              </div>
            </div>
          ) : (
            <div className="messages">
              <div className="date-divider">
                <span>
                  {new Date(active!.createdAt).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </span>
              </div>
              {active!.messages.map((message) => (
                <MessageBubble
                  key={message.id}
                  message={message}
                  onSource={setSource}
                  latest={active!.messages.at(-1)?.id === message.id}
                  onUpload={() => file.current?.click()}
                  onJobSearch={starters[2].action}
                />
              ))}
              {busy && (
                <div className="assistant-row">
                  <div className="small-agent">
                    <Compass size={15} />
                  </div>
                  <div className="thinking-bubble" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </div>
                </div>
              )}
              <div ref={bottom} />
            </div>
          )}
        </div>
        <div className="composer-section">
          {data?.status.creditGateway && (
            <p className="credit-service-notice"><Info size={13} aria-hidden="true" /> Alumnx can view AI requests. Use sample data only.</p>
          )}
          {busy && (
            <div className="operation-status" role="status">
              <Loader2 size={15} className="spin" aria-hidden="true" />
              <span>{progress || "Working on your request…"}</span>
            </div>
          )}
          {failedRequest && failedRequest.conversationId === active?.id && !busy && (
            <div className="request-recovery" role="status">
              <div><strong>Your question is saved for retry</strong><p>{failedRequest.text}</p></div>
              <button type="button" onClick={() => void retryRequest()}><RotateCcw size={15} /> Retry request</button>
            </div>
          )}
          {active?.profile && (
            <button
              className="profile-context"
              onClick={revealProfile}
            >
              <FileText size={14} />
              <span>Career profile ready</span>
              <small>{active.profile.skills.length} skills</small>
              <ArrowUpRight size={13} />
            </button>
          )}
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <button
              className="attach-button"
              type="button"
              disabled={busy || loading || !data}
              onClick={() => file.current?.click()}
              aria-label="Upload resume"
            >
              <Paperclip size={21} />
            </button>
            <textarea
              ref={input}
              aria-label="Message Compass"
              enterKeyHint={mobile ? "enter" : "send"}
              rows={1}
              placeholder={
                mobile
                  ? "Ask Compass…"
                  : "Ask about programs, careers or your next opportunity…"
              }
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={6000}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing &&
                  !mobile
                ) {
                  e.preventDefault();
                  void submit();
                }
              }}
            />
            <button
              className="send-button"
              disabled={!draft.trim() || busy || loading || !data}
              aria-label="Send message"
            >
              {busy ? (
                <Loader2 size={18} className="spin" />
              ) : (
                <ArrowUp size={20} />
              )}
            </button>
          </form>
          <div className="composer-meta">
            <span>
              <ShieldCheck size={12} /> {data?.status.creditGateway ? "Sample data only" : "Private workspace"} · PDF & DOCX up to 5
              MB
            </span>
            {hasMessages ? (
              <span>
                {usageTokens(totals, true)} <span className="meta-dot">·</span>{" "}
                {usageCost(totals)}
              </span>
            ) : (
              <span>
                Enter to send <span className="key-cap">↵</span>
              </span>
            )}
          </div>
        </div>
      </section>
      <input
        type="file"
        ref={file}
        accept=".pdf,.docx"
        hidden
        onChange={(e) => {
          const selected = e.target.files?.[0];
          if (selected)
            void upload(selected).then((succeeded) => {
              if (succeeded && file.current?.isConnected) revealProfile();
            });
          e.target.value = "";
        }}
      />
      {profileOpen && (
        <>
          <button
            className="profile-scrim"
            aria-label="Close career profile"
            onClick={closeProfile}
          />
          <ProfilePanel close={closeProfile} onUpload={() => file.current?.click()} />
        </>
      )}
      {jobSearch && (
        <Modal title="Find jobs" close={() => setJobSearch(false)}>
          <p className="modal-intro">
            Search by role or skill. Add a location to narrow the results.
          </p>
          <form
            className="profile-form job-search-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!jobRole.trim() || busy || loading) return;
              const query = `Find ${jobRole.trim()} jobs${jobLocation.trim() ? ` in ${jobLocation.trim()}` : ""}.`;
              setJobSearch(false);
              void submit(query, {
                keyword: jobRole.trim(),
                location: jobLocation.trim(),
              });
            }}
          >
            <label>
              Role or keyword
              <input
                autoFocus
                required
                maxLength={120}
                placeholder="e.g. AI Engineer, Python, Frontend"
                value={jobRole}
                onChange={(event) => setJobRole(event.target.value)}
              />
            </label>
            <label>
              Preferred location (optional)
              <input
                maxLength={120}
                placeholder="e.g. Hyderabad or Remote"
                value={jobLocation}
                onChange={(event) => setJobLocation(event.target.value)}
              />
            </label>
            <button
              className="primary-button full-width"
              disabled={!jobRole.trim() || busy || loading}
            >
              <Search size={17} /> Search jobs
            </button>
          </form>
        </Modal>
      )}
      {source && (
        <Modal title={sourceTitle(source.title)} className="source-modal" close={() => setSource(null)}>
          <div className="source-meta">
            <span><BookOpen size={15} /> {sourceDocument(source.url).name}</span>
            <p>This passage is cited in the answer.</p>
          </div>
          <SourcePassage source={source} />
          <footer className="source-footer">
            <a
              className="primary-button full-width"
              href={source.url}
              target="_blank"
              rel="noreferrer"
              title={`Opens ${sourceDocument(source.url).name} in a new tab`}
            >
              {sourceDocument(source.url).action} <ExternalLink size={15} />
            </a>
          </footer>
        </Modal>
      )}
    </div>
  );
}
function MessageBubble({
  message,
  onSource,
  latest,
  onUpload,
  onJobSearch,
}: {
  message: Message;
  onSource: (value: Source) => void;
  latest: boolean;
  onUpload: () => void;
  onJobSearch: () => void;
}) {
  const { feedback, removeAttachment, setError, busy, active, send, revealProfile, retryAnswer } = useWorkspace();
  const [usageOpen, setUsageOpen] = useState(false),
    [copied, setCopied] = useState(false);
  const user = message.role === "user",
    totals = sumUsage(message.usage ?? []);
  const latestQuestion = active?.messages.filter((item) => item.role === "user").at(-1)?.text ?? "";
  const nextCareerStep = message.category === "Careers" || /\b(?:choose|best fits?|fits? my|suited)\b/i.test(latestQuestion);
  const ratingIcons = { Happy: Smile, Neutral: Meh, "Not happy": Frown };
  const hasJobResults = !user && !message.error && Boolean(message.jobs?.length);
  const answerContent = (
    <>
      <div className="markdown">
        <AnswerMarkdown>{message.text}</AnswerMarkdown>
      </div>
      {!!message.sources?.length && (
        <div className="source-cards">
          <span className="source-cards-label">
            <BookOpen size={12} /> FROM THE KNOWLEDGE BASE
          </span>
          {message.sources.map((source, i) => (
            <button
              key={source.id}
              onClick={() => onSource(source)}
              aria-haspopup="dialog"
              title="Read the supporting passage"
            >
              <span>{i + 1}</span>
              {source.title.replace(/^\d+(\.\d+)?\.?\s*/, "")}
              <ChevronRight size={14} />
            </button>
          ))}
        </div>
      )}
    </>
  );
  return (
    <div className={`message-row ${user ? "user-row" : "assistant-row"}`}>
      {!user && (
        <div className="small-agent">
          <Compass size={16} />
        </div>
      )}
      <div className="message-content">
        <div
          className={`message-bubble ${user ? "user-bubble" : "assistant-bubble"} ${message.error ? "failed-bubble" : ""}`}
        >
          {message.attachment && (
            <div className="attachment-card">
              <FileText size={24} />
              <div>
                <strong>{message.attachment.name}</strong>
                <span>Resume · Private upload</span>
              </div>
              <button
                className="icon-button"
                disabled={busy}
                aria-label="Delete uploaded resume"
                onClick={() =>
                  void removeAttachment(message.attachment!.id).catch((error) =>
                    setError(error.message),
                  )
                }
              >
                <Trash2 size={15} />
              </button>
            </div>
          )}
          {hasJobResults ? (
            <div className="job-results-summary">
              <strong>{message.jobs!.length} {message.jobs!.length === 1 ? "job opportunity" : "job opportunities"}</strong>
              <p>{message.jobs!.some(job => job.score !== null)
                ? "Compare fit and skill gaps."
                : "Explore the original job listings."}</p>
            </div>
          ) : answerContent}
          {!!message.jobs?.length && (
            <div className="job-list">
              {message.jobs.map((job) => (
                <article key={job.id} className="job-card">
                  <div className="job-topline">
                    <span className="company-avatar">
                      {job.company.slice(0, 1)}
                    </span>
                    <span className="company-name">{job.company}</span>
                    {job.score !== null && (
                      <span className={`match-score ${job.fit?.caveats.length ? "match-caution" : ""}`}>{job.score}% match</span>
                    )}
                  </div>
                  <h3>{job.title}</h3>
                  <div className="job-meta">
                    <span>
                      <MapPin size={13} />
                      {job.location || "Location not provided"}
                    </span>
                    <span>{job.workMode || "Work mode not provided"}</span>
                  </div>
                  {job.experienceLabel && (
                    <p className="job-detail">
                      <strong>Experience:</strong> {job.experienceLabel}
                    </p>
                  )}
                  {job.applicationDeadline && (
                    <p className="job-detail">
                      <strong>Listed deadline:</strong>{" "}
                      {job.applicationDeadline}
                    </p>
                  )}
                  {job.availabilityNote && (
                    <p className="job-missing">{job.availabilityNote}</p>
                  )}
                  {job.score !== null && job.fit && (
                    <div className="job-fit-evidence">
                      {job.fit.caveats.map((reason) => <p className="fit-caution" key={reason}>{reason}</p>)}
                      {job.fit.reasons.length > 0 && (
                        <details><summary>Why this score?</summary><ul>{job.fit.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
                          <p>Evidence coverage: {job.fit.coverage}% of the scoring criteria. Experience gaps, a different role and limited evidence cap the score.</p>
                        </details>
                      )}
                    </div>
                  )}
                  {job.matched.length > 0 && (
                    <div className="skill-list">
                      {job.matched.map((s) => (
                        <span key={s} className="skill matched">
                          <Check size={11} />
                          {s}
                        </span>
                      ))}
                    </div>
                  )}
                  {job.score !== null && job.gaps.length > 0 && (
                    <p className="job-detail">
                      <strong>Skills to build:</strong> {job.gaps.join(", ")}
                    </p>
                  )}
                  {(job.score === null ||
                    (!job.matched.length && !job.gaps.length)) &&
                    job.skills.length > 0 && (
                      <p className="job-detail">
                        <strong>Listed skills:</strong> {job.skills.join(", ")}
                      </p>
                    )}
                  {job.missing.length > 0 && (
                    <p className="job-missing">
                      Not provided: {job.missing.join(", ")}.
                      {job.score !== null && " Score uses known criteria."}
                    </p>
                  )}
                  <a
                    href={job.url}
                    target="_blank"
                    rel="noreferrer"
                    className="job-link"
                  >
                    View original job listing <ArrowUpRight size={14} />
                  </a>
                </article>
              ))}
            </div>
          )}
          {hasJobResults && (
            <details className="job-response-details">
              <summary>Search notes and advice <ChevronDown size={15} aria-hidden="true" /></summary>
              {answerContent}
            </details>
          )}
          <div className="bubble-time">
            {new Date(message.createdAt).toLocaleTimeString("en-IN", {
              hour: "2-digit",
              minute: "2-digit",
            })}
            {user && <CheckCheck size={14} />}
          </div>
        </div>
        {!user && (
          <div className="response-tools">
            {!message.error && (
              <div className="rating-buttons">
                <span>Helpful?</span>
                {(["Happy", "Neutral", "Not happy"] as Rating[]).map(
                  (rating) => {
                    const Icon = ratingIcons[rating];
                    return (
                      <button
                        title={rating}
                        aria-label={`Rate ${rating}`}
                        aria-pressed={message.feedback === rating}
                        disabled={busy}
                        key={rating}
                        className={message.feedback === rating ? "rated" : ""}
                        onClick={() => void feedback(message.id, rating)}
                      >
                        <Icon size={16} />
                      </button>
                    );
                  },
                )}
                {message.feedback && <small>Feedback saved</small>}
              </div>
            )}
            <div className="response-tools-right">
              {latest && canRetryAnswer(message) && (
                <button className="retry-answer" disabled={busy} onClick={() => void retryAnswer(message)}>
                  <RotateCcw size={14} /> Retry answer
                </button>
              )}
              <button
                title="Copy response"
                aria-label="Copy response"
                onClick={() => {
                  void navigator.clipboard.writeText(message.text).then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  });
                }}
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
              </button>
              <button
                className="usage-toggle"
                onClick={() => setUsageOpen(!usageOpen)}
              >
                {message.preview
                  ? message.category === "Jobs"
                    ? "Resume text preview"
                    : "Knowledge preview"
                  : totals.hasKnownUsage
                    ? usageTokens(totals, true)
                    : message.usage?.length === 0
                      ? "No model call"
                    : "Usage details"}
                <ChevronDown size={12} />
              </button>
            </div>
          </div>
        )}
        {usageOpen && <UsageTable usage={message.usage ?? []} />}
        {!user && latest && !message.error && !message.preview && !busy && (
          <div className="follow-up-actions" aria-label="Suggested next steps">
            {message.category === "Jobs" ? <>
              <button onClick={active?.profile ? revealProfile : onUpload}>
                {active?.profile ? "Review my profile" : "Add a resume"}<ArrowRight size={13} />
              </button>
              <button onClick={onJobSearch}>Search another role<ArrowRight size={13} /></button>
            </> : ["Programs", "Fees", "Schedules", "Careers"].includes(message.category ?? "") ? <>
              {nextCareerStep ? (
                <button onClick={active?.profile ? () => void send("Find matching jobs for my resume") : onUpload}>
                  {active?.profile ? "See matching jobs" : "Add a resume"}<ArrowRight size={13} />
                </button>
              ) : (
                <button onClick={() => void send(active?.profile
                  ? "Which Alumnx program best fits my saved career profile, and why?"
                  : "Help me choose an Alumnx program. What should I consider?")}>Help me choose<ArrowRight size={13} /></button>
              )}
              <button onClick={() => void send(message.category === "Schedules"
                ? "Compare Alumnx program fees and what each includes."
                : "What are the schedules and weekly time commitments for the Alumnx programs?")}>
                {message.category === "Schedules" ? "Compare fees" : "Check schedules"}<ArrowRight size={13} />
              </button>
            </> : null}
          </div>
        )}
      </div>
    </div>
  );
}
function UsageTable({
  usage,
  title = "Query usage",
}: {
  usage: Usage[];
  title?: string;
}) {
  const totals = sumUsage(usage);
  return (
    <div className="usage-panel">
      <strong>{title}</strong>
      {!usage.length ? (
        <p>
          No model calls were recorded. Tokens and estimated costs are
          unavailable.
        </p>
      ) : (
        <>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Stage</th>
                  <th>Input</th>
                  <th>Output*</th>
                  <th>Est. cost</th>
                </tr>
              </thead>
              <tbody>
                {usage.map((row) => (
                  <tr key={row.id}>
                    <td>
                      {row.stage}
                      <small>
                        {row.model} · {row.status}
                      </small>
                    </td>
                    <td>
                      {row.input?.toLocaleString() ?? "—"}
                      {row.inputSource === "countTokens" && (
                        <small>Provider token count</small>
                      )}
                    </td>
                    <td>
                      {row.output === null
                        ? "—"
                        : (row.output + row.thinking).toLocaleString()}
                    </td>
                    <td>{money(row.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            <strong>{usageCost(totals)}</strong>
            {totals.missingCost > 0 &&
              ` · ${totals.missingCost} call cost unavailable. This is a known subtotal.`}
          </p>
          {totals.missingUsage > 0 && (
            <p>
              {usageTokens(totals, true)} · {totals.missingUsage} call token
              counts unavailable.
            </p>
          )}
          <p>
            *Output includes reported thinking tokens. Costs use saved model
            rates before credits; missing rates or usage display as unavailable.
            {usage.some((row) => row.inputSource === "countTokens") &&
              " Embedding input was counted by the provider before the call; no generated output tokens are charged."}
          </p>
        </>
      )}
    </div>
  );
}
function ProfilePanel({
  close,
  onUpload,
}: {
  close: () => void;
  onUpload: () => void;
}) {
  const { active, saveProfile, send, busy, setError, profileOverlay, profileRevealRequested, acknowledgeProfileReveal } = useWorkspace();
  const panel = useRef<HTMLElement>(null);
  useOverlayFocus(profileOverlay, panel, close);
  useLayoutEffect(() => {
    if (!profileRevealRequested || !panel.current) return;
    const body = panel.current.querySelector<HTMLElement>(".profile-body, .profile-empty");
    if (body) body.scrollTop = 0;
    if (!profileOverlay) panel.current.focus({ preventScroll: true });
    acknowledgeProfileReveal();
  }, [profileRevealRequested, profileOverlay, acknowledgeProfileReveal]);
  const [editing, setEditing] = useState(false),
    [saving, setSaving] = useState(false);
  const [skillsExpanded, setSkillsExpanded] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(
    active?.profile ? cleanProfile(active.profile) : null,
  );
  useEffect(() => {
    setProfile(active?.profile ? cleanProfile(active.profile) : null);
    setEditing(false);
    setSkillsExpanded(false);
  }, [active?.profile]);
  return (
    <aside
      id="career-profile"
      ref={panel}
      className="profile-panel"
      role={profileOverlay ? "dialog" : undefined}
      aria-label="Career profile"
      aria-modal={profileOverlay ? true : undefined}
      tabIndex={-1}
    >
      <div className="profile-heading">
        <span>Your career compass</span>
        <button
          className="icon-button"
          onClick={close}
          aria-label="Close profile"
        >
          <X size={18} />
        </button>
      </div>
      {!profile ? (
        <div className="profile-empty">
          <div className="profile-illustration">
            <FileText size={42} strokeWidth={1.2} />
            <span>
              <Sparkles size={18} />
            </span>
          </div>
          <h3>Let’s find your fit.</h3>
          <p>
            A resume gives Compass a better picture of your skills and the
            opportunities that suit you.
          </p>
          <button className="primary-button" onClick={onUpload}>
            <Paperclip size={15} /> Upload your resume
          </button>
          <small>PDF or DOCX · Up to 5 MB</small>
          <div className="profile-how">
            <span className="eyebrow">WHAT HAPPENS NEXT</span>
            {[
              "Review your skills and experience",
              "Set your role and preferences",
              "Explore ranked job matches",
            ].map((text, i) => (
              <div key={text}>
                <span>{i + 1}</span>
                {text}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="profile-body">
          <div className="profile-ready">
            <span>
              <Check size={15} />
            </span>{" "}
            Profile saved · Review for accuracy
          </div>
          <div className="profile-section-heading">
            <h3>Career profile</h3>
            <button
              className="text-link profile-edit-toggle"
              disabled={busy || saving}
              onClick={() => {
                setProfile(active?.profile ? cleanProfile(active.profile) : null);
                setEditing(!editing);
              }}
            >
              {editing ? "Cancel" : "Edit"}
            </button>
          </div>
          {editing ? (
            <form
              className="profile-form"
              onSubmit={async (e) => {
                e.preventDefault();
                setSaving(true);
                try {
                  await saveProfile(profile);
                  setEditing(false);
                } catch (error) {
                  setError((error as Error).message);
                } finally {
                  setSaving(false);
                }
              }}
            >
              <label>
                Skills, separated by commas
                <textarea
                  value={profile.skills.join(", ")}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      skills: e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </label>
              <label>
                Qualifications, one per line
                <textarea
                  value={profile.qualifications.join("\n")}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      qualifications: e.target.value
                        .split("\n")
                        .map((item) => item.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </label>
              <label>
                Years of experience
                <input
                  type="number"
                  min="0"
                  max="70"
                  step="0.1"
                  aria-describedby="experience-help"
                  value={profile.experienceYears ?? ""}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      experienceYears:
                        e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                />
              </label>
              <small id="experience-help" className="field-help">Count professional work and internships only. Enter 0 if you have none; leave blank if unknown.</small>
              <label>
                Target role
                <input
                  value={profile.targetRole}
                  placeholder="e.g. AI Engineer"
                  onChange={(e) =>
                    setProfile({ ...profile, targetRole: e.target.value })
                  }
                />
              </label>
              <label>
                Preferred location
                <input
                  value={profile.location}
                  placeholder="e.g. Hyderabad"
                  onChange={(e) =>
                    setProfile({ ...profile, location: e.target.value })
                  }
                />
              </label>
              <label>
                Work mode
                <select
                  value={profile.workMode}
                  onChange={(e) =>
                    setProfile({ ...profile, workMode: e.target.value })
                  }
                >
                  <option value="">Any work mode</option>
                  <option>Remote</option>
                  <option>Hybrid</option>
                  <option>Onsite</option>
                </select>
              </label>
              <button className="primary-button full-width" disabled={saving}>
                {saving ? "Saving…" : "Save profile"}
              </button>
            </form>
          ) : (
            <>
              <div className="profile-details">
                <div>
                  <span>Target role</span>
                  <strong>{profile.targetRole || "Add a role"}</strong>
                </div>
                <div>
                  <span>Professional experience</span>
                  <strong>
                    {profile.experienceYears === null
                      ? "Not provided"
                      : `${profile.experienceYears} ${profile.experienceYears === 1 ? "year" : "years"}`}
                  </strong>
                </div>
                <div>
                  <span>Location</span>
                  <strong>{profile.location || "Open to locations"}</strong>
                </div>
                <div>
                  <span>Work mode</span>
                  <strong>{profile.workMode || "Any work mode"}</strong>
                </div>
              </div>
              {profile.experienceYears === null && (
                <div className="profile-completeness">
                  <p>Experience is missing. Add it to improve job matching and program advice.</p>
                  <button className="text-link" onClick={() => setEditing(true)}>Add experience</button>
                </div>
              )}
              <div className="profile-skills">
                <span className="profile-label">YOUR SKILLS · {profile.skills.length}</span>
                <div className="skill-list" id="career-profile-skills">
                  {profile.skills.length ? (
                    (skillsExpanded ? profile.skills : profile.skills.slice(0, 8)).map((s) => (
                      <span className="skill" key={s}>{s}</span>
                    ))
                  ) : (
                    <p>Add your skills to improve matching.</p>
                  )}
                </div>
                {profile.skills.length > 8 && (
                  <button
                    className="text-link profile-skills-toggle"
                    aria-expanded={skillsExpanded}
                    aria-controls="career-profile-skills"
                    onClick={() => setSkillsExpanded(!skillsExpanded)}
                  >
                    {skillsExpanded ? "Show fewer skills" : `Show all ${profile.skills.length} skills`}
                    <ChevronDown size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
              {profile.qualifications.length > 0 && (
                <>
                  <span className="profile-label">QUALIFICATIONS</span>
                  <ul className="qualification-list">
                    {profile.qualifications.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                </>
              )}
            </>
          )}
        </div>
      )}
      {profile && !editing && (
        <div className="profile-footer">
          <button
            className="primary-button full-width"
            disabled={busy}
            onClick={() => {
              if (profileOverlay) close();
              void send(
                `Find matching jobs${profile.targetRole ? ` for ${profile.targetRole}` : " for my resume"}`,
              );
            }}
          >
            <Search size={16} /> Find matching jobs
          </button>
          <p className="profile-footnote">Matches explain the fit, the gaps and the available job details.</p>
        </div>
      )}
    </aside>
  );
}
function usageTokens(total: ReturnType<typeof sumUsage>, unit = false) {
  if (!total.hasKnownUsage) return unit ? "Usage unavailable" : "—";
  return (
    (total.input + total.output).toLocaleString() +
    (total.available ? "" : " known") +
    (unit ? " tokens" : "")
  );
}
function usageCost(total: ReturnType<typeof sumUsage>) {
  return total.cost !== null
    ? money(total.cost)
    : total.knownCost !== null
      ? `${money(total.knownCost)} known`
      : "Cost unavailable";
}
export function AnalyticsView() {
  const { data, loading, select } = useWorkspace();
  const router = useRouter(),
    [period, setPeriod] = useState("all"),
    [detail, setDetail] = useState<Conversation | null>(null);
  const conversations = useMemo(
    () =>
      conversationsInPeriod(
        data?.conversations ?? [],
        period === "all" ? null : 7,
      ),
    [data, period],
  );
  const report = useMemo(() => analytics(conversations), [conversations]);
  if (loading) return <AnalyticsLoading />;
  if (!data) return (
    <div className="analytics-page">
      <div className="analytics-title">
        <div>
          <h1>Insights are unavailable</h1>
          <p>Refresh the page to reload your workspace.</p>
        </div>
      </div>
    </div>
  );
  const colors = ["#16836b", "#dba44a", "#cd7969"];
  return (
    <div className="analytics-page">
      <div className="analytics-title">
        <div>
          <span className="eyebrow">WORKSPACE INSIGHTS</span>
          <h1>Every conversation, understood.</h1>
          <p>A clear view of your questions, feedback and AI usage.</p>
        </div>
        <select
          aria-label="Analytics time range"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
        >
          <option value="all">All time</option>
          <option value="7">Last 7 days</option>
        </select>
      </div>
      <div className="metric-grid">
        {[
          {
            label: "CONVERSATIONS",
            value: String(report.conversations),
            hint: `${report.queries} ${report.queries === 1 ? "question" : "questions"} asked`,
            icon: MessageSquare,
          },
          {
            label: "USER SATISFACTION",
            value:
              report.satisfaction === null ? "—" : report.satisfaction + "%",
            hint: `${report.humanCount} human ratings · Happy / all ratings`,
            icon: Smile,
          },
          {
            label: "TOKENS USED",
            value: report.totals.hasKnownUsage
              ? (report.totals.input + report.totals.output).toLocaleString()
              : "—",
            hint: report.totals.missingUsage
              ? `Known subtotal · ${report.totals.missingUsage} call token counts unavailable`
              : report.usage.length
                ? `${report.usage.length} model calls`
                : "No model usage recorded",
            icon: Sparkles,
          },
          {
            label: "ESTIMATED API COST",
            value:
              report.totals.cost === null && report.totals.knownCost === null
                ? "—"
                : usageCost(report.totals),
            hint: report.totals.missingCost
              ? `Known subtotal · ${report.totals.missingCost} call costs unavailable`
              : "Before credits · excludes hosting",
            icon: BarChart3,
          },
        ].map(({ icon: Icon, ...item }) => (
          <article className="metric-card" key={item.label}>
            <div>
              <span>{item.label}</span>
              <Icon size={17} />
            </div>
            <strong>{item.value}</strong>
            <small>{item.hint}</small>
          </article>
        ))}
      </div>
      <div className="analytics-chart-grid">
        <section className="chart-card category-chart">
          <div className="card-heading">
            <div>
              <h2>What’s on your mind</h2>
              <p>Questions grouped by topic</p>
            </div>
            <span className="subtle-badge">{report.queries} {report.queries === 1 ? "question" : "questions"}</span>
          </div>
          {report.queries ? (
            <div className="chart-container">
              <ResponsiveContainer width="100%" height={240}>
                <BarChart
                  data={report.categories}
                  barSize={27}
                  margin={{ top: 15, right: 6, left: -25, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#e9eeeb"
                  />
                  <XAxis
                    dataKey="name"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "#586d63" }}
                  />
                  <YAxis
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "#586d63" }}
                  />
                  <Tooltip cursor={{ fill: "#edf5f0" }} />
                  <Bar dataKey="value" fill="#218b73" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChart
              icon="questions"
              title="Your questions will tell a story"
              text="Start a conversation to see which topics you explore."
            />
          )}
        </section>
        <section className="chart-card">
          <div className="card-heading">
            <div>
              <h2>How helpful was Compass?</h2>
              <p>Explicit response feedback</p>
            </div>
            <span className="human-label">Human Provided</span>
          </div>
          {report.humanCount ? (
            <div className="feedback-chart">
              <div className="donut">
                <ResponsiveContainer width="100%" height={180}>
                  <PieChart>
                    <Pie
                      data={report.distribution}
                      dataKey="value"
                      innerRadius={54}
                      outerRadius={72}
                      paddingAngle={4}
                      stroke="none"
                    >
                      {report.distribution.map((_, i) => (
                        <Cell key={i} fill={colors[i]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
                <div>
                  <strong>{report.humanCount}</strong>
                  <span>ratings</span>
                </div>
              </div>
              <div className="feedback-legend">
                {report.distribution.map((item, i) => (
                  <div key={item.name}>
                    <span style={{ background: colors[i] }} />
                    <span>{item.name}</span>
                    <strong>{item.value}</strong>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <EmptyChart
              icon="feedback"
              title="Your feedback matters"
              text="Rate a response Happy, Neutral or Not happy to see it here."
            />
          )}
        </section>
      </div>
      <section className="sentiment-card">
        <span className="sentiment-icon">
          <Sparkles size={20} />
        </span>
        <div>
          <strong>
            Conversation sentiment{" "}
            <span className="ai-label">AI Evaluated</span>
          </strong>
          <p>
            Inferred only when human feedback is absent. These estimates are
            excluded from the satisfaction score.
          </p>
        </div>
        <div className="sentiment-stats">
          {Object.entries(report.ai).map(([name, count]) => (
            <span key={name}>
              <strong>{count}</strong>
              {name}
            </span>
          ))}
        </div>
      </section>
      <section className="chart-card conversation-table-card">
        <div className="card-heading">
          <div>
            <h2>A closer look</h2>
            <p>Conversation history and usage, in one place</p>
          </div>
          <span className="subtle-badge">
            {conversations.length} conversations
          </span>
        </div>
        {!conversations.length ? (
          <div className="table-empty">
            <MessageSquare size={25} />
            <p>Your conversations will appear here.</p>
            <Link className="text-link" href="/">
              Start a conversation <ArrowRight size={14} />
            </Link>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="conversation-table">
              <thead>
                <tr>
                  <th>Conversation</th>
                  <th>Questions</th>
                  <th>Feedback</th>
                  <th>Tokens</th>
                  <th>Est. cost</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {conversations.map((c) => {
                  const usage = c.messages.flatMap((m) => m.usage ?? []),
                    total = sumUsage(usage);
                  const ratings = c.messages.filter((m) => m.feedback);
                  const latestAi = c.messages
                    .filter((m) => m.role === "assistant" && m.sentiment)
                    .at(-1)?.sentiment;
                  return (
                    <tr key={c.id}>
                      <td>
                        <button
                          className="table-title"
                          onClick={() => {
                            select(c.id);
                            router.push("/");
                          }}
                        >
                          {c.title}
                        </button>
                        <small>
                          {new Date(c.updatedAt).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                          })}
                        </small>
                      </td>
                      <td>
                        {c.messages.filter((m) => m.role === "user").length}
                      </td>
                      <td>
                        {ratings.length ? (
                          <span className="human-label">
                            {ratings.at(-1)!.feedback}
                          </span>
                        ) : latestAi ? (
                          <span
                            className="ai-label"
                            title="AI Evaluated from conversation context"
                          >
                            {latestAi.value} · AI estimate
                          </span>
                        ) : (
                          <span className="muted-text">No human rating</span>
                        )}
                      </td>
                      <td>{usageTokens(total)}</td>
                      <td>
                        {total.cost === null && total.knownCost === null
                          ? "—"
                          : usageCost(total)}
                      </td>
                      <td>
                        <button
                          className="icon-button"
                          aria-label={`View usage for ${c.title}`}
                          onClick={() => setDetail(c)}
                        >
                          <ArrowUpRight size={16} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <div className="analytics-footer">
        <ShieldCheck size={13} /> Insights are limited to your own workspace.
        Missing usage and prices are shown as unavailable.
      </div>
      {detail && (
        <Modal title={detail.title} close={() => setDetail(null)}>
          <UsageTable
            usage={detail.messages.flatMap((m) => m.usage ?? [])}
            title="Conversation usage"
          />
        </Modal>
      )}
    </div>
  );
}
function AnalyticsLoading() {
  return (
    <div className="analytics-page analytics-loading" aria-busy="true">
      <div className="analytics-title">
        <div>
          <span className="eyebrow">WORKSPACE INSIGHTS</span>
          <h1>Every conversation, understood.</h1>
          <p>A clear view of your questions, feedback and AI usage.</p>
        </div>
      </div>
      <div className="loading-notice" role="status">
        <Loader2 size={18} className="spin" aria-hidden="true" />
        Loading workspace insights…
      </div>
      <div className="metric-grid" aria-hidden="true">
        {[0, 1, 2, 3].map((key) => (
          <div className="metric-card" key={key}>
            <div className="skeleton-block skeleton-label" />
            <div className="skeleton-block skeleton-value" />
            <div className="skeleton-block skeleton-hint" />
          </div>
        ))}
      </div>
      <div className="analytics-chart-grid" aria-hidden="true">
        {[0, 1].map((key) => (
          <div className="chart-card" key={key}>
            <div className="card-heading"><div className="skeleton-block skeleton-label" /></div>
            <div className="skeleton-block skeleton-chart" />
          </div>
        ))}
      </div>
    </div>
  );
}

function EmptyChart({
  icon,
  title,
  text,
}: {
  icon: string;
  title: string;
  text: string;
}) {
  return (
    <div className="empty-chart">
      <span>
        {icon === "feedback" ? (
          <Smile size={25} strokeWidth={1.3} />
        ) : (
          <BarChart3 size={25} strokeWidth={1.3} />
        )}
      </span>
      <strong>{title}</strong>
      <p>{text}</p>
    </div>
  );
}
