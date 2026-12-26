"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { LeadCalendar } from "@/components/LeadCalendar";
import { WorkspaceCredentialsCard } from "@/components/super-admin/WorkspaceCredentialsCard";
import { Inter } from "next/font/google";
import {
  Activity,
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  CornerUpLeft,
  Download,
  ExternalLink,
  GitBranch,
  LayoutGrid,
  PanelLeft,
  PanelLeftClose,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Stethoscope,
  Upload,
  User,
  Wifi,
  X,
} from "lucide-react";
import {
  SuperAdminSidebar,
  type Level2NavTab,
} from "@/components/super-admin/SuperAdminSidebar";
import {
  computeAutoLayoutPositions,
  type CanvasBranchOption,
  type CanvasEdgeConfig,
  type CanvasFlow,
  type CanvasStep,
} from "@/components/admin/FlowCanvas";
import { downloadBulkUploadSampleXlsx } from "@/lib/bulk-upload-template";

const FlowCanvas = dynamic(
  () => import("@/components/admin/FlowCanvas").then((m) => m.FlowCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="h-full flex items-center justify-center text-xs text-[#6B7280]">
        Loading WhatsApp Drip Builder…
      </div>
    ),
  }
);

const KpiSparkline = dynamic(
  () =>
    import("@/components/super-admin/WorkspaceOverviewCharts").then(
      (m) => m.KpiSparkline
    ),
  { ssr: false }
);

const StatusBreakdownChart = dynamic(
  () =>
    import("@/components/super-admin/WorkspaceOverviewCharts").then(
      (m) => m.StatusBreakdownChart
    ),
  { ssr: false }
);

const PerformanceLineChart = dynamic(
  () =>
    import("@/components/super-admin/WorkspaceOverviewCharts").then(
      (m) => m.PerformanceLineChart
    ),
  { ssr: false }
);

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

interface SuperAdminUser {
  id: string;
  email: string;
  name: string;
  role: "SUPER_ADMIN" | "ADMIN" | "STAFF";
  workspace_id: string | null;
}

interface WorkspaceItem {
  id: string;
  name: string;
  slug: string;
  industry: string;
  is_active: boolean;
  allow_admin_bulk_upload?: boolean;
  appointmentsCount?: number;
  purchasedCount?: number;
  conversionRate?: number;
  messagesSent?: number;
  lastActivityAt?: string | null;
}

interface StatusItem {
  id: string;
  workspace_id: string | null;
  workspace_name?: string | null;
  key: string;
  label: string;
  color: "blue" | "emerald" | "amber" | "rose" | "slate" | "purple";
  description?: string | null;
  is_system: boolean;
}

interface StatusLogItem {
  id: string;
  old_status: string | null;
  new_status: string;
  service_name?: string | null;
  payment_amount?: number | null;
  note?: string | null;
  changed_by_email?: string | null;
  created_at: string;
}

interface SuperAdminAppointment {
  id: string;
  workspace_id: string;
  workspace_name: string;
  patient_id: string;
  patient_name: string;
  patient_phone: string;
  patient_email: string;
  appointment_date: string;
  slot_time: string;
  status: string;
  treatment_reason: string;
  service_name: string | null;
  payment_amount: number | null;
  status_updated_at: string | null;
  notes: string;
  created_at: string;
  statusLogs: StatusLogItem[];
}

interface AuditLogItem {
  id: string;
  actor_user_id: string | null;
  actor_name: string | null;
  actor_role: string;
  workspace_id: string | null;
  workspace_name?: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  metadata_json: Record<string, unknown>;
  created_at: string;
}

const PASTEL_BADGE: Record<StatusItem["color"], string> = {
  blue: "bg-[#EEF2FF] text-[#4F6AF5] border-[#DCE3FF]",
  emerald: "bg-[#ECFDF3] text-[#2E9E76] border-[#D1F7E3]",
  amber: "bg-[#FFFBEB] text-[#B47A2A] border-[#FDECC8]",
  rose: "bg-[#FEF3F2] text-[#D96A6A] border-[#FCE0DD]",
  slate: "bg-[#F3F4F6] text-[#6B7280] border-[#E5E7EB]",
  purple: "bg-[#F3F0FF] text-[#6E56CF] border-[#E4DDFF]",
};

const DONUT_COLORS: Record<string, string> = {
  BOOKED: "#8BA4F9",
  scheduled: "#8BA4F9",
  VISITED_PURCHASED: "#2E9E76",
  completed: "#2E9E76",
  VISITED_NO_PURCHASE: "#E8C284",
  NO_SHOW: "#D96A6A",
  no_show: "#D96A6A",
  CANCELLED: "#9CA3AF",
  cancelled: "#9CA3AF",
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

interface WorkspaceTemplateButton {
  type: "QUICK_REPLY" | "URL" | "PHONE_NUMBER";
  text: string;
  url?: string;
  phone_number?: string;
}

interface WorkspaceTemplateItem {
  id: string;
  meta_template_id: string | null;
  name: string;
  category: "UTILITY" | "MARKETING" | "AUTHENTICATION";
  language: string;
  status: "APPROVED" | "PENDING" | "REJECTED" | "PAUSED" | "DISABLED";
  rejected_reason: string | null;
  header_text: string | null;
  body_text: string;
  footer_text: string | null;
  buttons: WorkspaceTemplateButton[];
}

interface WorkspaceLeadItem {
  id: string;
  name: string;
  phone: string;
  email: string;
  created_at: string;
}

interface WorkspaceClientCacheEntry {
  workspace: WorkspaceItem;
  statuses: StatusItem[];
  appointments: SuperAdminAppointment[];
  wsLeads: WorkspaceLeadItem[];
  auditLogs: AuditLogItem[];
  wsFlows: CanvasFlow[];
  wsTemplates: WorkspaceTemplateItem[];
  flowEvents: Array<{ key: string; label: string; description?: string }>;
  availableTemplates: Array<{ name: string; status?: string }>;
  wabaId: string;
  phoneNumberId: string;
  hasAccessToken: boolean;
  maskedAccessToken: string;
  verifyToken: string;
  displayPhone: string;
  updatedAt: number;
}

const workspaceClientCache = new Map<string, WorkspaceClientCacheEntry>();

export default function WorkspaceDashboardClient({ slug }: { slug: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTabParam = searchParams.get("tab") as Level2NavTab | null;
  const validTabs: Level2NavTab[] = [
    "overview",
    "appointments",
    "calendar",
    "statuses",
    "flows",
    "templates",
    "audit",
    "settings",
  ];
  const cached = workspaceClientCache.get(slug);
  const [user, setUser] = useState<SuperAdminUser | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [loginEmail, setLoginEmail] = useState("superadmin@saas.local");
  const [loginPassword, setLoginPassword] = useState("super1234");
  const [loginError, setLoginError] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);

  const [activeTab, setActiveTab] = useState<Level2NavTab>(
    initialTabParam && validTabs.includes(initialTabParam)
      ? initialTabParam
      : "overview"
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [workspace, setWorkspace] = useState<WorkspaceItem | null>(
    cached?.workspace ?? null
  );
  const [workspaceNotFound, setWorkspaceNotFound] = useState(false);
  const [statuses, setStatuses] = useState<StatusItem[]>(
    cached?.statuses ?? []
  );
  const [appointments, setAppointments] = useState<SuperAdminAppointment[]>(
    cached?.appointments ?? []
  );
  const [wsLeads, setWsLeads] = useState<WorkspaceLeadItem[]>(
    cached?.wsLeads ?? []
  );
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>(
    cached?.auditLogs ?? []
  );
  const [wsFlows, setWsFlows] = useState<CanvasFlow[]>(
    cached?.wsFlows ?? []
  );
  const [wsTemplates, setWsTemplates] = useState<WorkspaceTemplateItem[]>(
    cached?.wsTemplates ?? []
  );
  const [syncingWorkspaceTemplates, setSyncingWorkspaceTemplates] =
    useState(false);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [editingMetaTemplateId, setEditingMetaTemplateId] = useState<
    string | null
  >(null);
  const [tplName, setTplName] = useState("");
  const [tplCategory, setTplCategory] = useState<
    "UTILITY" | "MARKETING" | "AUTHENTICATION"
  >("UTILITY");
  const [tplLanguage, setTplLanguage] = useState("en");
  const [tplHeader, setTplHeader] = useState("");
  const [tplBody, setTplBody] = useState("");
  const [tplFooter, setTplFooter] = useState("");
  const [tplButtons, setTplButtons] = useState<WorkspaceTemplateButton[]>([]);
  const [tplBodySamples, setTplBodySamples] = useState<Record<number, string>>(
    {}
  );
  const [tplHeaderSample, setTplHeaderSample] = useState("");
  const tplBodyTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [tplFormError, setTplFormError] = useState<string | null>(null);
  const [submittingTemplate, setSubmittingTemplate] = useState(false);
  const [selectedFlowId, setSelectedFlowId] = useState<string>(
    cached?.wsFlows[0]?.id ?? ""
  );
  const [deletingFlow, setDeletingFlow] = useState(false);
  const [deleteFlowTarget, setDeleteFlowTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [inspectedNodeId, setInspectedNodeId] = useState<string | null>(null);
  const [selectedAuditLog, setSelectedAuditLog] =
    useState<AuditLogItem | null>(null);
  const [actionFilter, setActionFilter] = useState("ALL");

  const [statusFilter, setStatusFilter] = useState("all");
  const [dateRangeLabel, setDateRangeLabel] = useState("30d");
  const [searchQuery, setSearchQuery] = useState("");
  const [loadingData, setLoadingData] = useState(!cached);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Status update modal
  const [editingAppt, setEditingAppt] = useState<SuperAdminAppointment | null>(
    null
  );
  const [nextStatus, setNextStatus] = useState("");
  const [serviceName, setServiceName] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Create custom status modal (auto-bound to this workspace)
  const [newStatusModalOpen, setNewStatusModalOpen] = useState(false);
  const [newStatusLabel, setNewStatusLabel] = useState("");
  const [newStatusColor, setNewStatusColor] =
    useState<StatusItem["color"]>("purple");
  const [newStatusDesc, setNewStatusDesc] = useState("");
  const [creatingStatus, setCreatingStatus] = useState(false);

  // Per-workspace Meta WABA configuration (SUPER_ADMIN only)
  const [wabaId, setWabaId] = useState("");
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [accessTokenInput, setAccessTokenInput] = useState("");
  const [maskedAccessToken, setMaskedAccessToken] = useState("");
  const [hasAccessToken, setHasAccessToken] = useState(false);
  const [verifyToken, setVerifyToken] = useState("");
  const [displayPhone, setDisplayPhone] = useState("");
  const [savingWaba, setSavingWaba] = useState(false);
  const [savingBulkPerm, setSavingBulkPerm] = useState(false);
  const [bulkUploadModalOpen, setBulkUploadModalOpen] = useState(false);
  const [bulkFile, setBulkFile] = useState<File | null>(null);
  const [uploadingBulk, setUploadingBulk] = useState(false);
  const [testingWaba, setTestingWaba] = useState(false);
  const [wabaTestResult, setWabaTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [syncingTemplates, setSyncingTemplates] = useState(false);
  const [syncedTemplates, setSyncedTemplates] = useState<
    Array<{ id: string; name: string; status: string; category: string }>
  >([]);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  // Full Flow Editor state (SUPER_ADMIN editing inside Level 2)
  const [toolMode, setToolMode] = useState<"select" | "pan">("select");
  const [saveStatus, setSaveStatus] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [publishingFlow, setPublishingFlow] = useState(false);
  const [undoStack, setUndoStack] = useState<CanvasFlow[]>([]);
  const [redoStack, setRedoStack] = useState<CanvasFlow[]>([]);
  const [flowEvents, setFlowEvents] = useState<
    Array<{ key: string; label: string; description?: string }>
  >([]);
  const [availableTemplates, setAvailableTemplates] = useState<
    Array<{ name: string; status?: string }>
  >([]);
  const [newFlowModalOpen, setNewFlowModalOpen] = useState(false);
  const [newFlowName, setNewFlowName] = useState("");
  const [creatingFlow, setCreatingFlow] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 4000);
  };

  const fetchAllData = useCallback(async () => {
    const daysNum =
      dateRangeLabel === "7d" ? "7" : dateRangeLabel === "90d" ? "90" : "30";

    // Kick off slug-scoped and global fetches immediately in parallel (no waterfall)
    const [ovRes, flRes, wabaRes, tplRes, wsTplRes] = await Promise.all([
      fetch("/api/super-admin/overview", { cache: "no-store" }),
      fetch(`/api/super-admin/workspaces/${encodeURIComponent(slug)}/flows`, {
        cache: "no-store",
      }),
      fetch(`/api/super-admin/workspaces/${encodeURIComponent(slug)}/waba`, {
        cache: "no-store",
      }),
      fetch(`/api/whatsapp/templates`, { cache: "no-store" }),
      fetch(`/api/super-admin/workspaces/${encodeURIComponent(slug)}/templates`, {
        cache: "no-store",
      }),
    ]);

    if (!ovRes.ok) {
      setLoadingData(false);
      return;
    }
    const ovData = (await ovRes.json()) as { workspaces?: WorkspaceItem[] };
    const matched = (ovData.workspaces ?? []).find((w) => w.slug === slug);
    if (!matched) {
      setWorkspace(null);
      setWorkspaceNotFound(true);
      setLoadingData(false);
      return;
    }

    setWorkspace(matched);
    setWorkspaceNotFound(false);

    const qs = new URLSearchParams({
      workspaceId: matched.id,
      status: statusFilter,
      q: searchQuery,
    }).toString();

    const auditQs = new URLSearchParams({
      workspaceId: matched.id,
      action: actionFilter,
      days: daysNum,
      q: searchQuery,
    }).toString();

    const [stRes, apRes, audRes, evRes, leadsRes] = await Promise.all([
      fetch(
        `/api/super-admin/statuses?workspaceId=${encodeURIComponent(matched.id)}`,
        { cache: "no-store", credentials: "include" }
      ),
      fetch(`/api/super-admin/appointments?${qs}`, {
        cache: "no-store",
        credentials: "include",
      }),
      fetch(`/api/super-admin/audit-logs?${auditQs}`, {
        cache: "no-store",
        credentials: "include",
      }),
      fetch(
        `/api/whatsapp/events?workspaceId=${encodeURIComponent(matched.id)}`,
        { cache: "no-store", credentials: "include" }
      ),
      fetch(
        `/api/patients?workspaceId=${encodeURIComponent(matched.id)}`,
        { cache: "no-store", credentials: "include" }
      ),
    ]);

    let nextStatuses: StatusItem[] = [];
    let nextAppointments: SuperAdminAppointment[] = [];
    let nextLeads: WorkspaceLeadItem[] = [];
    let nextAuditLogs: AuditLogItem[] = [];
    let nextFlows: CanvasFlow[] = [];
    let nextWsTemplates: WorkspaceTemplateItem[] = [];
    let nextEvents: Array<{ key: string; label: string; description?: string }> = [];
    let nextTemplates: Array<{ name: string; status?: string }> = [];
    let nextWaba = {
      wabaId: "",
      phoneNumberId: "",
      hasAccessToken: false,
      maskedAccessToken: "",
      verifyToken: "",
      displayPhone: "",
    };

    if (stRes.ok) {
      const stData = (await stRes.json()) as { statuses?: StatusItem[] };
      nextStatuses = stData.statuses ?? [];
      setStatuses(nextStatuses);
    }
    if (apRes.ok) {
      const apData = (await apRes.json()) as {
        appointments?: SuperAdminAppointment[];
      };
      nextAppointments = apData.appointments ?? [];
      setAppointments(nextAppointments);
    }
    if (leadsRes.ok) {
      const leadsData = (await leadsRes.json()) as {
        patients?: WorkspaceLeadItem[];
      };
      nextLeads = leadsData.patients ?? [];
      setWsLeads(nextLeads);
    }
    if (audRes.ok) {
      const audData = (await audRes.json()) as { logs?: AuditLogItem[] };
      nextAuditLogs = audData.logs ?? [];
      setAuditLogs(nextAuditLogs);
    }
    if (flRes.ok) {
      const flData = (await flRes.json()) as { flows?: CanvasFlow[] };
      nextFlows = flData.flows ?? [];
      setWsFlows(nextFlows);
      setSelectedFlowId((prev) =>
        nextFlows.some((f) => f.id === prev) ? prev : nextFlows[0]?.id ?? ""
      );
    } else {
      const flErr = (await flRes.json().catch(() => ({}))) as {
        error?: string;
      };
      showToast(flErr.error ?? `Failed to load flows (HTTP ${flRes.status}).`);
    }
    if (wabaRes.ok) {
      const wabaData = (await wabaRes.json()) as {
        waba_id?: string;
        phone_number_id?: string;
        has_access_token?: boolean;
        masked_access_token?: string;
        verify_token?: string;
        display_phone?: string;
      };
      nextWaba = {
        wabaId: wabaData.waba_id ?? "",
        phoneNumberId: wabaData.phone_number_id ?? "",
        hasAccessToken: Boolean(wabaData.has_access_token),
        maskedAccessToken: wabaData.masked_access_token ?? "",
        verifyToken: wabaData.verify_token ?? "",
        displayPhone: wabaData.display_phone ?? "",
      };
      setWabaId(nextWaba.wabaId);
      setPhoneNumberId(nextWaba.phoneNumberId);
      setHasAccessToken(nextWaba.hasAccessToken);
      setMaskedAccessToken(nextWaba.maskedAccessToken);
      setAccessTokenInput("");
      setVerifyToken(nextWaba.verifyToken);
      setDisplayPhone(nextWaba.displayPhone);
    }
    if (evRes.ok) {
      const evData = (await evRes.json()) as {
        events?: Array<{ key: string; label: string; description?: string }>;
      };
      nextEvents = evData.events ?? [];
      setFlowEvents(nextEvents);
    }
    if (tplRes.ok) {
      const tplData = (await tplRes.json()) as {
        templates?: Array<{ name: string; status?: string }>;
      };
      nextTemplates = tplData.templates ?? [];
      setAvailableTemplates(nextTemplates);
    }
    if (wsTplRes.ok) {
      const wsTplData = (await wsTplRes.json()) as {
        templates?: WorkspaceTemplateItem[];
      };
      nextWsTemplates = wsTplData.templates ?? [];
      setWsTemplates(nextWsTemplates);
    }

    workspaceClientCache.set(slug, {
      workspace: matched,
      statuses: nextStatuses,
      appointments: nextAppointments,
      wsLeads: nextLeads,
      auditLogs: nextAuditLogs,
      wsFlows: nextFlows,
      wsTemplates: nextWsTemplates,
      flowEvents: nextEvents,
      availableTemplates: nextTemplates,
      ...nextWaba,
      updatedAt: Date.now(),
    });
    setLoadingData(false);
  }, [slug, statusFilter, searchQuery, actionFilter, dateRangeLabel]);

  const loadAll = useCallback(async () => {
    setLoadingData(true);
    try {
      await fetchAllData();
    } finally {
      setLoadingData(false);
    }
  }, [fetchAllData]);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((data: { user?: SuperAdminUser | null }) => {
        if (!active) return;
        if (data.user && data.user.role === "SUPER_ADMIN") {
          setUser(data.user);
        }
      })
      .finally(() => {
        if (active) setCheckingAuth(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (user?.role !== "SUPER_ADMIN") return;
    let active = true;
    Promise.resolve()
      .then(() => fetchAllData())
      .finally(() => {
        if (active) setLoadingData(false);
      });
    return () => {
      active = false;
    };
  }, [user, fetchAllData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    setLoggingIn(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      const data = (await res.json()) as {
        user?: SuperAdminUser;
        error?: string;
      };
      if (!res.ok || !data.user) {
        setLoginError(data.error ?? "Login failed.");
        return;
      }
      if (data.user.role !== "SUPER_ADMIN") {
        setLoginError("403 Forbidden: Only SUPER_ADMIN accounts can enter.");
        return;
      }
      setUser(data.user);
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
  };

  const handleQuickStatusChange = async (
    apptId: string,
    newStatusKey: string
  ) => {
    const res = await fetch(
      `/api/super-admin/appointments/${encodeURIComponent(apptId)}/status`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatusKey }),
      }
    );
    const data = (await res.json()) as {
      ok?: boolean;
      emittedEvent?: string;
      queuedCount?: number;
      error?: string;
    };
    if (res.ok && data.ok) {
      showToast(
        `Status → ${newStatusKey} · Emitted ${data.emittedEvent} (${data.queuedCount ?? 0} queued)`
      );
      await loadAll();
    } else {
      showToast(data.error ?? "Failed to update status.");
    }
  };

  const handleSaveStatusUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAppt || !nextStatus) return;
    setUpdatingStatus(true);
    try {
      const res = await fetch(
        `/api/super-admin/appointments/${encodeURIComponent(editingAppt.id)}/status`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: nextStatus,
            serviceName: serviceName.trim() || undefined,
            paymentAmount: paymentAmount.trim() || undefined,
            note: statusNote.trim() || undefined,
          }),
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        emittedEvent?: string;
        queuedCount?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        showToast(data.error ?? "Failed to update status.");
        return;
      }
      showToast(
        `Status → ${nextStatus} · Emitted ${data.emittedEvent} (${data.queuedCount ?? 0} queued)`
      );
      setEditingAppt(null);
      await loadAll();
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleCreateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newStatusLabel.trim().length < 2 || !workspace) return;
    setCreatingStatus(true);
    try {
      const res = await fetch("/api/super-admin/statuses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: workspace.id,
          label: newStatusLabel.trim(),
          color: newStatusColor,
          description: newStatusDesc.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        statuses?: StatusItem[];
        error?: string;
      };
      if (res.ok && data.ok && data.statuses) {
        setStatuses(data.statuses);
        setNewStatusLabel("");
        setNewStatusDesc("");
        setNewStatusModalOpen(false);
        showToast("Custom status added & synced to Flow Builder!");
        await fetchAllData();
      } else {
        showToast(data.error ?? "Failed to create status.");
      }
    } finally {
      setCreatingStatus(false);
    }
  };

  const handleDeleteStatus = async (st: StatusItem) => {
    const apptRefs = appointments.filter((a) => a.status === st.key).length;
    const flowRefs = wsFlows.filter(
      (f) =>
        f.trigger_event === `status:${st.key}` ||
        f.trigger_config?.eventKey === `status:${st.key}`
    ).length;

    if (apptRefs > 0 || flowRefs > 0) {
      const ok = window.confirm(
        `Status "${st.label}" (${st.key}) is currently referenced by ${apptRefs} appointment(s) and ${flowRefs} flow(s). Remove it from this workspace?`
      );
      if (!ok) return;
    }

    const wsParam = workspace?.id
      ? `&workspaceId=${encodeURIComponent(workspace.id)}`
      : "";
    const res = await fetch(
      `/api/super-admin/statuses?id=${encodeURIComponent(st.id)}${wsParam}`,
      { method: "DELETE" }
    );
    const data = (await res.json().catch(() => ({}))) as {
      statuses?: StatusItem[];
      error?: string;
    };
    if (res.ok && data.statuses) {
      setStatuses(data.statuses);
      showToast(`Removed status "${st.label}".`);
    } else {
      showToast(data.error ?? "Failed to remove status.");
    }
  };

  const persistFlow = useCallback(
    async (flowToSave: CanvasFlow, opts?: { publish?: boolean }) => {
      if (opts?.publish) {
        setPublishingFlow(true);
      } else {
        setSaveStatus("saving");
      }
      setSaveError(null);
      try {
        const res = await fetch(
          `/api/super-admin/workspaces/${encodeURIComponent(slug)}/flows`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              flowId: flowToSave.id,
              name: flowToSave.name,
              triggerEvent: flowToSave.trigger_event,
              triggerConfig: opts?.publish
                ? { ...flowToSave.trigger_config, published: true }
                : flowToSave.trigger_config,
              triggerX: flowToSave.trigger_x,
              triggerY: flowToSave.trigger_y,
              flowEdges: flowToSave.flow_edges,
              enabled: flowToSave.enabled,
              steps: flowToSave.steps,
              publish: opts?.publish ?? false,
            }),
          }
        );
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          flows?: CanvasFlow[];
          error?: string;
        };
        if (!res.ok || !data.ok) {
          const errMsg = data.error ?? `Save failed (HTTP ${res.status})`;
          setSaveStatus("error");
          setSaveError(errMsg);
          showToast(errMsg);
          return;
        }
        if (Array.isArray(data.flows)) {
          setWsFlows(data.flows);
        }
        setSaveStatus("saved");
        setSaveError(null);
        if (opts?.publish) {
          showToast(`Published "${flowToSave.name}" live!`);
        }
      } catch (err) {
        const errMsg =
          err instanceof Error ? err.message : "Network error while saving flow.";
        setSaveStatus("error");
        setSaveError(errMsg);
        showToast(errMsg);
      } finally {
        if (opts?.publish) {
          setPublishingFlow(false);
        }
      }
    },
    [slug]
  );

  const mutateActiveFlow = useCallback(
    (
      updater: (flow: CanvasFlow) => CanvasFlow,
      opts?: { immediate?: boolean; skipUndo?: boolean }
    ) => {
      setWsFlows((prev) => {
        const target = prev.find((f) => f.id === selectedFlowId) ?? prev[0];
        if (!target) return prev;
        if (!opts?.skipUndo) {
          setUndoStack((u) => [...u.slice(-19), target]);
          setRedoStack([]);
        }
        const updated = updater(target);
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        if (opts?.immediate) {
          void persistFlow(updated);
        } else {
          setSaveStatus("saving");
          saveTimerRef.current = setTimeout(() => {
            void persistFlow(updated);
          }, 500);
        }
        return prev.map((f) => (f.id === target.id ? updated : f));
      });
    },
    [persistFlow, selectedFlowId]
  );

  const handleToggleAdminBulkUpload = async (nextVal: boolean) => {
    setSavingBulkPerm(true);
    try {
      const res = await fetch(
        `/api/super-admin/workspaces/${encodeURIComponent(slug)}/settings`,
        {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ allow_admin_bulk_upload: nextVal }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        workspace?: { allow_admin_bulk_upload?: boolean };
        error?: string;
      };
      if (res.ok && data.ok) {
        setWorkspace((prev) =>
          prev
            ? {
                ...prev,
                allow_admin_bulk_upload: Boolean(
                  data.workspace?.allow_admin_bulk_upload ?? nextVal
                ),
              }
            : prev
        );
        showToast(
          nextVal
            ? "Enabled Bulk Data Upload for Workspace Admin."
            : "Restricted Bulk Data Upload to Super Admin only."
        );
      } else {
        showToast(data.error ?? "Failed to update workspace permission.");
      }
    } finally {
      setSavingBulkPerm(false);
    }
  };

  const handleSubmitBulkUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkFile) {
      showToast("Please select a .csv or .xlsx file.");
      return;
    }
    setUploadingBulk(true);
    try {
      const formData = new FormData();
      formData.append("file", bulkFile);
      const res = await fetch(
        `/api/workspaces/${encodeURIComponent(slug)}/bulk-upload`,
        {
          method: "POST",
          body: formData,
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };
      if (res.ok && data.ok) {
        setBulkUploadModalOpen(false);
        setBulkFile(null);
        showToast(data.message ?? "Bulk upload complete.");
        await fetchAllData();
      } else {
        showToast(data.error ?? `Bulk upload failed (HTTP ${res.status}).`);
      }
    } finally {
      setUploadingBulk(false);
    }
  };

  const handleSyncWorkspaceTemplates = async () => {
    setSyncingWorkspaceTemplates(true);
    try {
      const res = await fetch(
        `/api/super-admin/workspaces/${encodeURIComponent(slug)}/templates`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "sync" }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        count?: number;
        templates?: WorkspaceTemplateItem[];
        error?: string;
      };
      if (res.ok && data.templates) {
        setWsTemplates(data.templates);
        showToast(`Synced ${data.count ?? data.templates.length} template(s) from Meta.`);
      } else {
        showToast(data.error ?? "Failed to sync templates from Meta.");
      }
    } finally {
      setSyncingWorkspaceTemplates(false);
    }
  };

  const openCreateTemplateModal = () => {
    setEditingMetaTemplateId(null);
    setTplName("");
    setTplCategory("UTILITY");
    setTplLanguage("en");
    setTplHeader("");
    setTplHeaderSample("");
    setTplBody("");
    setTplBodySamples({});
    setTplFooter("");
    setTplButtons([]);
    setTemplateModalOpen(true);
  };

  const openEditTemplateModal = (tpl: WorkspaceTemplateItem) => {
    setEditingMetaTemplateId(tpl.meta_template_id);
    setTplName(tpl.name);
    setTplCategory(tpl.category);
    setTplLanguage(tpl.language);
    setTplHeader(tpl.header_text ?? "");
    setTplHeaderSample("");
    setTplBody(tpl.body_text ?? "");
    setTplBodySamples({});
    setTplFooter(tpl.footer_text ?? "");
    setTplButtons(tpl.buttons ?? []);
    setTemplateModalOpen(true);
  };

  const handleSubmitWorkspaceTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const buttonErr = tplButtons.reduce<string | null>((acc, b) => {
      if (acc || !b.text.trim()) return acc;
      if (
        b.type === "PHONE_NUMBER" &&
        (b.phone_number ?? "").replace(/\D/g, "").length < 8
      ) {
        return `Call button "${b.text.trim()}" requires a valid phone number (e.g. +919893130360).`;
      }
      if (b.type === "URL" && !(b.url ?? "").trim().startsWith("https://")) {
        return `URL button "${b.text.trim()}" requires a valid https:// URL.`;
      }
      return null;
    }, null);
    if (buttonErr) {
      setTplFormError(buttonErr);
      return;
    }

    setTplFormError(null);
    setSubmittingTemplate(true);
    try {
      const isEdit = Boolean(editingMetaTemplateId);
      const bodyVarNums = Array.from(
        new Set(
          Array.from(tplBody.matchAll(/\{\{(\d+)\}\}/g)).map((m) =>
            Number(m[1])
          )
        )
      ).sort((a, b) => a - b);
      const samples =
        bodyVarNums.length > 0
          ? bodyVarNums.map(
              (n) =>
                (tplBodySamples[n] ?? "").trim() ||
                (n === 1 ? "Rahul" : n === 2 ? "Riva" : `Sample ${n}`)
            )
          : undefined;
      const headerSample = /\{\{1\}\}/.test(tplHeader)
        ? tplHeaderSample.trim() || "Sample"
        : undefined;

      const formattedTplName = tplName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, "_");
      const res = await fetch(
        `/api/super-admin/workspaces/${encodeURIComponent(slug)}/templates`,
        {
          method: isEdit ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: isEdit ? undefined : "create",
            meta_template_id: editingMetaTemplateId,
            name: formattedTplName,
            category: tplCategory,
            language: tplLanguage.trim() || "en",
            header: tplHeader.trim() || undefined,
            headerSample,
            body: tplBody.trim(),
            samples,
            footer: tplFooter.trim() || undefined,
            buttons: tplButtons.filter((b) => b.text.trim()),
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        templates?: WorkspaceTemplateItem[];
        error?: string;
      };
      if (res.ok && data.templates) {
        setWsTemplates(data.templates);
        setTemplateModalOpen(false);
        setTplFormError(null);
        showToast(
          isEdit
            ? `Updated template "${formattedTplName}" on Meta.`
            : `Submitted "${formattedTplName}" to Meta for approval!`
        );
      } else {
        const errMsg = data.error ?? "Failed to submit template to Meta.";
        setTplFormError(errMsg);
        showToast(errMsg);
      }
    } finally {
      setSubmittingTemplate(false);
    }
  };

  const handleDeleteWorkspaceTemplate = async (tpl: WorkspaceTemplateItem) => {
    if (
      !window.confirm(
        `Delete template "${tpl.name}" (${tpl.language}) from Meta and this workspace?`
      )
    ) {
      return;
    }
    const qs = new URLSearchParams({
      id: tpl.id,
      name: tpl.name,
    }).toString();
    const res = await fetch(
      `/api/super-admin/workspaces/${encodeURIComponent(slug)}/templates?${qs}`,
      { method: "DELETE" }
    );
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      templates?: WorkspaceTemplateItem[];
      error?: string;
    };
    if (res.ok && data.templates) {
      setWsTemplates(data.templates);
      showToast(`Deleted template "${tpl.name}".`);
    } else {
      showToast(data.error ?? "Failed to delete template.");
    }
  };

  const handleCreateStarterFlow = async () => {
    setCreatingFlow(true);
    try {
      const res = await fetch(
        `/api/super-admin/workspaces/${encodeURIComponent(slug)}/flows`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "create_flow",
            name: "Booking Confirmation Flow",
            flowType: "custom",
            triggerEvent: "booking_created",
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        id?: string;
        flows?: CanvasFlow[];
        error?: string;
      };
      if (res.ok && data.flows) {
        setWsFlows(data.flows);
        if (data.id) setSelectedFlowId(data.id);
        setInspectedNodeId("trigger");
        showToast("Starter WhatsApp flow created!");
      } else {
        showToast(data.error ?? `Failed to create flow (HTTP ${res.status}).`);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Network error while creating flow."
      );
    } finally {
      setCreatingFlow(false);
    }
  };

  const handleCreateNewFlow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newFlowName.trim().length < 2) return;
    setCreatingFlow(true);
    try {
      const res = await fetch(
        `/api/super-admin/workspaces/${encodeURIComponent(slug)}/flows`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "create_flow",
            name: newFlowName.trim(),
            flowType: "custom",
            triggerEvent: "booking_created",
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        id?: string;
        flows?: CanvasFlow[];
        error?: string;
      };
      if (res.ok && data.flows) {
        setWsFlows(data.flows);
        if (data.id) setSelectedFlowId(data.id);
        setNewFlowName("");
        setNewFlowModalOpen(false);
        showToast("New WhatsApp flow created!");
      } else {
        showToast(data.error ?? `Failed to create flow (HTTP ${res.status}).`);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Network error while creating flow."
      );
    } finally {
      setCreatingFlow(false);
    }
  };

  const handleSaveWabaConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingWaba(true);
    try {
      const res = await fetch(
        `/api/super-admin/workspaces/${encodeURIComponent(slug)}/waba`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            waba_id: wabaId.trim(),
            phone_number_id: phoneNumberId.trim(),
            access_token: accessTokenInput.trim() || undefined,
            verify_token: verifyToken.trim(),
            display_phone: displayPhone.trim(),
          }),
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        has_access_token?: boolean;
        masked_access_token?: string;
        error?: string;
      };
      if (!res.ok) {
        showToast(data.error ?? "Failed to save WABA configuration.");
        return;
      }
      setHasAccessToken(Boolean(data.has_access_token));
      setMaskedAccessToken(data.masked_access_token ?? "");
      setAccessTokenInput("");
      showToast("WABA configuration saved & audited.");
      await fetchAllData();
    } finally {
      setSavingWaba(false);
    }
  };

  const handleTestWabaConnection = async () => {
    setTestingWaba(true);
    setWabaTestResult(null);
    try {
      const res = await fetch(
        `/api/super-admin/workspaces/${encodeURIComponent(slug)}/waba/test`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            phone_number_id: phoneNumberId.trim() || undefined,
            access_token: accessTokenInput.trim() || undefined,
          }),
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        connected?: boolean;
        verified_name?: string | null;
        display_phone_number?: string | null;
        error?: string;
      };
      if (res.ok && data.connected) {
        setWabaTestResult({
          ok: true,
          message: `Connected${data.verified_name ? ` · ${data.verified_name}` : ""}${data.display_phone_number ? ` (${data.display_phone_number})` : ""}`,
        });
      } else {
        setWabaTestResult({
          ok: false,
          message: data.error ?? "Connection test failed.",
        });
      }
    } finally {
      setTestingWaba(false);
    }
  };

  const handleSyncWabaTemplates = async () => {
    setSyncingTemplates(true);
    try {
      const res = await fetch(
        `/api/super-admin/workspaces/${encodeURIComponent(slug)}/waba/sync-templates`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            waba_id: wabaId.trim() || undefined,
            access_token: accessTokenInput.trim() || undefined,
          }),
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        count?: number;
        templates?: Array<{
          id: string;
          name: string;
          status: string;
          category: string;
        }>;
        error?: string;
      };
      if (res.ok && data.ok) {
        setSyncedTemplates(data.templates ?? []);
        showToast(`Synced ${data.count ?? 0} Meta templates.`);
      } else {
        showToast(data.error ?? "Failed to sync templates.");
      }
    } finally {
      setSyncingTemplates(false);
    }
  };

  const purchasedCount = useMemo(
    () =>
      appointments.filter(
        (a) => a.status === "VISITED_PURCHASED" || a.status === "completed"
      ).length,
    [appointments]
  );

  const conversionRate = useMemo(() => {
    if (appointments.length === 0) return 0;
    return Math.round((purchasedCount / appointments.length) * 100);
  }, [appointments.length, purchasedCount]);

  const donutData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of appointments) {
      const key =
        a.status === "scheduled"
          ? "BOOKED"
          : a.status === "completed"
            ? "VISITED_PURCHASED"
            : a.status === "no_show"
              ? "NO_SHOW"
              : a.status === "cancelled"
                ? "CANCELLED"
                : a.status;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const items = Array.from(counts.entries()).map(([key, value]) => {
      const st = statuses.find((s) => s.key === key);
      return {
        key,
        name: st?.label ?? key,
        value,
        color: DONUT_COLORS[key] ?? "#8BA4F9",
      };
    });
    if (items.length === 0) {
      return [{ key: "BOOKED", name: "Booked", value: 1, color: "#8BA4F9" }];
    }
    return items;
  }, [appointments, statuses]);

  const performanceSeries = useMemo(() => {
    const byDate = new Map<
      string,
      { label: string; bookings: number; purchased: number; noPurchase: number }
    >();
    const sorted = [...appointments].sort((a, b) =>
      a.appointment_date.localeCompare(b.appointment_date)
    );
    for (const a of sorted) {
      const d = a.appointment_date.slice(5);
      const entry = byDate.get(d) ?? {
        label: d,
        bookings: 0,
        purchased: 0,
        noPurchase: 0,
      };
      entry.bookings += 1;
      if (a.status === "VISITED_PURCHASED" || a.status === "completed") {
        entry.purchased += 1;
      } else if (a.status === "VISITED_NO_PURCHASE") {
        entry.noPurchase += 1;
      }
      byDate.set(d, entry);
    }
    const arr = Array.from(byDate.values());
    if (arr.length === 0) {
      return [
        { label: "Week 1", bookings: 2, purchased: 1, noPurchase: 0 },
        { label: "Week 2", bookings: 4, purchased: 2, noPurchase: 1 },
        { label: "Week 3", bookings: 3, purchased: 2, noPurchase: 1 },
        { label: "Week 4", bookings: 5, purchased: 3, noPurchase: 1 },
      ];
    }
    return arr;
  }, [appointments]);

  const getStatusSelectStyle = (statusKey: string) => {
    const st = statuses.find(
      (s) => s.key.toUpperCase() === statusKey.toUpperCase()
    );
    if (st) return PASTEL_BADGE[st.color];
    if (statusKey === "completed") return PASTEL_BADGE.emerald;
    if (statusKey === "no_show") return PASTEL_BADGE.rose;
    return PASTEL_BADGE.blue;
  };

  if (checkingAuth) {
    return (
      <div
        className={`${inter.className} min-h-screen bg-[#F9FAFB] flex items-center justify-center text-sm text-[#6B7280]`}
      >
        Checking Super Admin session…
      </div>
    );
  }

  if (!user) {
    return (
      <div
        className={`${inter.className} min-h-screen bg-[#F9FAFB] flex items-center justify-center p-4`}
      >
        <div className="w-full max-w-md rounded-2xl bg-white border border-[#EAECF0] p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-[#F3F0FF] text-[#6E56CF] flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" strokeWidth={1.6} />
            </div>
            <div>
              <h1 className="text-[20px] font-semibold text-[#18181B]">
                Outline
              </h1>
              <p className="text-xs text-[#6B7280]">
                Super Admin · Sign in to inspect customer workspaces
              </p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#18181B] mb-1">
                Email
              </label>
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                className="w-full rounded-xl border border-[#EAECF0] bg-[#F9FAFB] px-3.5 py-2.5 text-sm text-[#18181B] focus:outline-none focus:border-[#6E56CF]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#18181B] mb-1">
                Password
              </label>
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                className="w-full rounded-xl border border-[#EAECF0] bg-[#F9FAFB] px-3.5 py-2.5 text-sm text-[#18181B] focus:outline-none focus:border-[#6E56CF]"
              />
            </div>
            {loginError && (
              <p className="text-xs text-[#D96A6A] bg-[#FEF3F2] border border-[#FCE0DD] rounded-xl px-3 py-2">
                {loginError}
              </p>
            )}
            <button
              type="submit"
              disabled={loggingIn}
              className="w-full rounded-full bg-[#6E56CF] hover:bg-[#5E46BE] text-white text-sm font-medium py-2.5 transition-colors cursor-pointer disabled:opacity-60"
            >
              {loggingIn ? "Signing in…" : "Sign In"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (workspaceNotFound) {
    return (
      <div
        className={`${inter.className} min-h-screen bg-[#F9FAFB] flex items-center justify-center p-4`}
      >
        <div className="max-w-md w-full bg-white rounded-2xl border border-[#EAECF0] p-8 text-center space-y-4">
          <h1 className="text-lg font-semibold text-[#18181B]">
            Customer Workspace Not Found
          </h1>
          <p className="text-xs text-[#6B7280]">
            No workspace matched slug{" "}
            <code className="font-mono text-[#18181B]">{slug}</code>.
          </p>
          <Link
            href="/super-admin"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#6E56CF] hover:bg-[#5E46BE] text-white text-xs font-medium px-4 py-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to All Customers
          </Link>
        </div>
      </div>
    );
  }

  const workspaceMessagesSent = workspace?.messagesSent ?? 0;

  return (
    <div
      className={`${inter.className} min-h-screen bg-[#F9FAFB] text-[#18181B] flex`}
    >
      <SuperAdminSidebar
        mode="level2"
        collapsed={sidebarCollapsed}
        user={{ name: user.name, email: user.email }}
        onLogout={handleLogout}
        workspaceName={workspace?.name ?? slug}
        activeLevel2Tab={activeTab}
        onSelectLevel2Tab={(tab) => {
          if (tab === "contacts") {
            router.push(
              `/super-admin/workspaces/${encodeURIComponent(slug)}/contacts`
            );
            return;
          }
          setActiveTab(tab);
        }}
      />

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Top Utility Bar */}
        <header className="h-16 bg-white/80 backdrop-blur-sm border-b border-[#EAECF0] px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="p-2 rounded-lg text-[#6B7280] hover:text-[#18181B] hover:bg-[#F9FAFB] border border-transparent hover:border-[#EAECF0] transition-colors cursor-pointer shrink-0"
            >
              {sidebarCollapsed ? (
                <PanelLeft className="w-4 h-4" strokeWidth={1.6} />
              ) : (
                <PanelLeftClose className="w-4 h-4" strokeWidth={1.6} />
              )}
            </button>

            <div className="relative w-full max-w-md">
              <Search
                className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2"
                strokeWidth={1.5}
              />
              <input
                type="text"
                placeholder="Search customer, phone, service..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-full bg-[#F9FAFB] border border-[#EAECF0] pl-10 pr-4 py-2 text-[13px] text-[#18181B] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#6E56CF]"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {(user?.role === "SUPER_ADMIN" ||
              (user?.role === "ADMIN" && workspace?.allow_admin_bulk_upload)) && (
              <button
                type="button"
                onClick={() => setBulkUploadModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-[#18181B] text-xs font-medium px-3.5 py-2 transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-[#6E56CF]" strokeWidth={2} />
                Bulk Upload
              </button>
            )}
            <button
              type="button"
              onClick={() => setNewStatusModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#6E56CF] hover:bg-[#5E46BE] text-white text-xs font-medium px-4 py-2 transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2} />
              Add Status
            </button>
          </div>
        </header>

        {toastMsg && (
          <div className="mx-8 mt-4 rounded-xl bg-[#ECFDF3] border border-[#D1F7E3] px-4 py-2.5 text-xs font-medium text-[#2E9E76] flex items-center justify-between">
            <span>{toastMsg}</span>
            <button
              type="button"
              onClick={() => setToastMsg(null)}
              className="text-[#2E9E76] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <main className="px-8 py-6 max-w-7xl w-full mx-auto space-y-6">
          {/* Level 2 Breadcrumb + Title */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs text-[#9CA3AF]">
              <Link
                href="/super-admin"
                className="inline-flex items-center gap-1 text-[#6B7280] hover:text-[#6E56CF] font-medium transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                All Customers
              </Link>
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="text-[#18181B] font-medium">
                {workspace?.name ?? slug}
              </span>
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="text-[#6B7280]">
                {activeTab === "flows"
                  ? "WhatsApp Flows"
                  : activeTab === "audit"
                    ? "Audit Logs"
                    : activeTab.charAt(0).toUpperCase() + activeTab.slice(1)}
              </span>
            </div>

            <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#EAECF0]">
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className="text-[22px] font-semibold tracking-tight text-[#18181B]">
                    {workspace?.name ?? "Loading Workspace…"}
                  </h1>
                  <span
                    title={workspace?.is_active !== false ? "Active" : "Inactive"}
                    aria-label={workspace?.is_active !== false ? "Active" : "Inactive"}
                    className={`h-2 w-2 rounded-full shrink-0 ${
                      workspace?.is_active !== false
                        ? "bg-emerald-500"
                        : "bg-slate-300"
                    }`}
                  />
                  {workspace?.industry && (
                    <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                      {workspace.industry}
                    </span>
                  )}
                </div>
                <p className="text-[13px] text-[#6B7280] mt-1">
                  Customer workspace analytics, appointment statuses, WhatsApp
                  flows, and audit trail.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeTab === "audit" ? (
                  <select
                    value={actionFilter}
                    onChange={(e) => setActionFilter(e.target.value)}
                    className="rounded-full border border-[#EAECF0] bg-white px-3 py-1 text-xs font-medium text-[#6B7280] focus:outline-none focus:border-[#6E56CF]"
                  >
                    <option value="ALL">Action: All</option>
                    <option value="STATUS_CHANGED">STATUS_CHANGED</option>
                    <option value="CUSTOM_STATUS_CREATED">
                      CUSTOM_STATUS_CREATED
                    </option>
                    <option value="FLOW_UPDATED">FLOW_UPDATED</option>
                    <option value="APPOINTMENT_BOOKED">
                      APPOINTMENT_BOOKED
                    </option>
                  </select>
                ) : (
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="rounded-full border border-[#EAECF0] bg-white px-3 py-1 text-xs font-medium text-[#6B7280] focus:outline-none focus:border-[#6E56CF]"
                  >
                    <option value="all">Status: All</option>
                    {statuses.map((st) => (
                      <option key={st.id} value={st.key}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  value={dateRangeLabel}
                  onChange={(e) => setDateRangeLabel(e.target.value)}
                  className="rounded-full border border-[#EAECF0] bg-white px-3 py-1 text-xs font-medium text-[#6B7280] focus:outline-none focus:border-[#6E56CF]"
                >
                  <option value="7d">Last 7 days</option>
                  <option value="30d">Last 30 days</option>
                  <option value="90d">Last 90 days</option>
                </select>
              </div>
            </div>
          </div>

          {activeTab === "overview" && (
            <>
              {/* Top Row: 3 Minimalist KPI Cards with Pastel Sparklines */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {[
                  {
                    label: "Total Leads / Appointments",
                    value: `${wsLeads.length} / ${appointments.length}`,
                    delta: "↗ 18%",
                    deltaBg: "text-emerald-600",
                    color: "#6E56CF",
                    series: [3, 5, 4, 7, 6, Math.max(8, appointments.length)],
                  },
                  {
                    label: "Visited & Purchased Rate",
                    value: `${conversionRate}%`,
                    delta: `${purchasedCount} converted`,
                    deltaBg: "text-emerald-600",
                    color: "#2E9E76",
                    series: [20, 35, 30, 45, 50, Math.max(conversionRate, 25)],
                  },
                  {
                    label: "WhatsApp Messages Sent",
                    value: workspaceMessagesSent,
                    delta: "Active drips",
                    deltaBg: "text-indigo-600",
                    color: "#8BA4F9",
                    series: [2, 4, 6, 5, 9, Math.max(10, workspaceMessagesSent)],
                  },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="bg-white rounded-2xl border border-[#EAECF0] p-5 flex items-end justify-between gap-4"
                  >
                    <div>
                      <p className="text-xs font-medium text-[#6B7280]">
                        {kpi.label}
                      </p>
                      <p className="text-[26px] font-semibold tracking-tight text-[#18181B] tabular-nums mt-1.5">
                        {kpi.value}
                      </p>
                      <div className="flex items-center gap-2 mt-2">
                        <span
                          className={`inline-flex items-center text-[11px] font-medium ${kpi.deltaBg}`}
                        >
                          {kpi.delta}
                        </span>
                        <span className="text-[11px] text-[#9CA3AF]">
                          from last {dateRangeLabel}
                        </span>
                      </div>
                    </div>

                    <div className="w-24 h-12 shrink-0">
                      <KpiSparkline series={kpi.series} color={kpi.color} />
                    </div>
                  </div>
                ))}
              </div>

              {/* Middle Row: 2-Column Analytics (Donut 4 + Multi-line 8) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-4 bg-white rounded-2xl border border-[#EAECF0] p-5 flex flex-col justify-between">
                  <div>
                    <h2 className="text-[15px] font-medium text-[#18181B]">
                      Status Breakdown
                    </h2>
                    <p className="text-xs text-[#9CA3AF] mt-0.5">
                      Distribution for {workspace?.name ?? "this workspace"}
                    </p>
                  </div>

                  <div className="h-52 my-2">
                    <StatusBreakdownChart donutData={donutData} />
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#F2F4F7]">
                    {donutData.map((item) => (
                      <div
                        key={item.key}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="text-[#6B7280] truncate">
                            {item.name}
                          </span>
                        </div>
                        <span className="font-medium tabular-nums text-[#18181B]">
                          {item.value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-8 bg-white rounded-2xl border border-[#EAECF0] p-5 flex flex-col justify-between">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div>
                      <h2 className="text-[15px] font-medium text-[#18181B]">
                        Conversion &amp; Follow-Up Performance
                      </h2>
                      <p className="text-xs text-[#9CA3AF] mt-0.5">
                        Bookings vs. Visited &amp; Purchased vs. No Purchase
                      </p>
                    </div>

                    <div className="flex items-center gap-4 text-xs text-[#6B7280]">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-[#6E56CF]" />
                        Bookings
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-[#2E9E76]" />
                        Purchased
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-[#E7A3D3]" />
                        No Purchase
                      </span>
                    </div>
                  </div>

                  <div className="h-64">
                    <PerformanceLineChart performanceSeries={performanceSeries} />
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Appointments Table */}
          {(activeTab === "overview" || activeTab === "appointments") && (
            <section className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
              <div className="px-6 py-4 border-b border-[#F2F4F7] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-[15px] font-medium text-[#18181B]">
                    Appointments
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[#F3F0FF] text-[#6E56CF] tabular-nums">
                    {appointments.length}
                  </span>
                </div>

                {activeTab === "overview" && (
                  <button
                    type="button"
                    onClick={() => setActiveTab("appointments")}
                    className="text-xs font-medium text-[#6E56CF] hover:text-[#5E46BE] cursor-pointer"
                  >
                    View all →
                  </button>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#F2F4F7] text-[11px] font-medium uppercase tracking-wider text-[#9CA3AF]">
                      <th className="py-3 px-6">Customer</th>
                      <th className="py-3 px-4">Date &amp; Slot</th>
                      <th className="py-3 px-4">Service / Payment</th>
                      <th className="py-3 px-4">Status (Super Admin)</th>
                      <th className="py-3 px-6 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2F4F7] text-[13px]">
                    {loadingData ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-10 text-center text-[#9CA3AF]"
                        >
                          Loading appointments…
                        </td>
                      </tr>
                    ) : appointments.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-10 text-center text-[#9CA3AF]"
                        >
                          No appointments found for this customer workspace.
                        </td>
                      </tr>
                    ) : (
                      (activeTab === "overview"
                        ? appointments.slice(0, 8)
                        : appointments
                      ).map((appt) => (
                        <tr
                          key={appt.id}
                          className="hover:bg-[#F9FAFB] transition-colors"
                        >
                          <td className="py-4 px-6">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-[#F3F0FF] text-[#6E56CF] text-[11px] font-medium flex items-center justify-center shrink-0">
                                {getInitials(appt.patient_name)}
                              </div>
                              <div>
                                <Link
                                  href={`/super-admin/workspaces/${encodeURIComponent(slug)}/customers/${encodeURIComponent(appt.patient_id)}`}
                                  className="font-medium text-[#18181B] hover:text-[#6E56CF] hover:underline"
                                >
                                  {appt.patient_name}
                                </Link>
                                <p className="text-xs text-[#9CA3AF] font-mono">
                                  +{appt.patient_phone}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-4 px-4 whitespace-nowrap">
                            <p className="text-[#18181B]">
                              {appt.appointment_date}
                            </p>
                            <p className="text-xs text-[#9CA3AF]">
                              {appt.slot_time}
                            </p>
                          </td>
                          <td className="py-4 px-4">
                            <p className="text-[#18181B]">
                              {appt.service_name || appt.treatment_reason}
                            </p>
                            {appt.payment_amount !== null && (
                              <p className="text-xs font-medium text-[#2E9E76] tabular-nums">
                                ₹{appt.payment_amount}
                              </p>
                            )}
                          </td>
                          <td className="py-4 px-4">
                            <select
                              aria-label={`Change status for ${appt.patient_name}`}
                              value={appt.status}
                              onChange={(e) =>
                                void handleQuickStatusChange(
                                  appt.id,
                                  e.target.value
                                )
                              }
                              className={`rounded-full border px-3 py-1 text-xs font-medium cursor-pointer focus:outline-none ${getStatusSelectStyle(appt.status)}`}
                            >
                              {!statuses.some(
                                (s) =>
                                  s.key.toUpperCase() ===
                                  appt.status.toUpperCase()
                              ) && (
                                <option value={appt.status}>
                                  {appt.status}
                                </option>
                              )}
                              {statuses.map((st) => (
                                <option key={st.id} value={st.key}>
                                  {st.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-4 px-6 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingAppt(appt);
                                setNextStatus(appt.status);
                                setServiceName(appt.service_name ?? "");
                                setPaymentAmount(
                                  appt.payment_amount !== null
                                    ? String(appt.payment_amount)
                                    : ""
                                );
                                setStatusNote("");
                              }}
                              className="px-3 py-1 rounded-full text-xs font-medium text-[#6B7280] border border-[#EAECF0] hover:border-[#6E56CF] hover:text-[#6E56CF] cursor-pointer"
                            >
                              Manage
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {activeTab === "calendar" && <LeadCalendar slug={slug} />}

          {/* Workspace Leads / Contacts Table (includes Bulk-Uploaded Leads) */}
          {activeTab === "appointments" && (
            <section className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
              <div className="px-6 py-4 border-b border-[#F2F4F7] flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-[15px] font-medium text-[#18181B]">
                    Leads &amp; Contacts Directory
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[#F3F0FF] text-[#6E56CF] tabular-nums">
                    {wsLeads.length}
                  </span>
                </div>
                <span className="text-xs text-[#9CA3AF]">
                  Includes bulk-uploaded &amp; booked leads
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#F2F4F7] text-[11px] font-medium uppercase tracking-wider text-[#9CA3AF]">
                      <th className="py-3 px-6">Name</th>
                      <th className="py-3 px-4">WhatsApp Number</th>
                      <th className="py-3 px-4">Email ID</th>
                      <th className="py-3 px-6 text-right">Added</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2F4F7] text-[13px]">
                    {wsLeads.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="py-10 text-center text-xs text-[#9CA3AF]"
                        >
                          No leads in this workspace yet.
                        </td>
                      </tr>
                    ) : (
                      wsLeads.map((lead) => (
                        <tr key={lead.id} className="hover:bg-[#FAFAFC]">
                          <td className="py-3.5 px-6 font-medium text-[#18181B]">
                            <Link
                              href={`/super-admin/workspaces/${encodeURIComponent(slug)}/customers/${encodeURIComponent(lead.id)}`}
                              className="hover:text-[#6E56CF] hover:underline"
                            >
                              {lead.name}
                            </Link>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-[#4B5563]">
                            +{lead.phone.replace(/^\+/, "")}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#6B7280]">
                            {lead.email || "—"}
                          </td>
                          <td className="py-3.5 px-6 text-right text-xs text-[#9CA3AF] tabular-nums">
                            {lead.created_at
                              ? new Date(lead.created_at).toLocaleDateString()
                              : "—"}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Status Registry Tab */}
          {activeTab === "statuses" && (
            <section className="bg-white rounded-2xl border border-[#EAECF0] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-[15px] font-medium text-[#18181B]">
                    Status Registry · {workspace?.name}
                  </h2>
                  <p className="text-xs text-[#6B7280]">
                    System defaults and custom statuses scoped to{" "}
                    <span className="font-medium text-[#18181B]">
                      {workspace?.name}
                    </span>
                    . Emits <code>status:&lt;KEY&gt;</code> into WhatsApp Flows.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setNewStatusModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#6E56CF] hover:bg-[#5E46BE] text-white text-xs font-medium px-3.5 py-2 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Custom Status
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {statuses.map((st) => (
                  <div
                    key={st.id}
                    className="rounded-xl border border-[#EAECF0] p-4 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium border ${PASTEL_BADGE[st.color]}`}
                        >
                          {st.label}
                        </span>
                        <span className="text-[10px] font-medium text-[#9CA3AF]">
                          {st.is_system
                            ? "System Default"
                            : workspace?.name ?? "Custom"}
                        </span>
                      </div>
                      <p className="text-xs font-mono text-[#6B7280] mt-2">
                        status:{st.key}
                      </p>
                      {st.description && (
                        <p className="text-xs text-[#6B7280] mt-1">
                          {st.description}
                        </p>
                      )}
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleDeleteStatus(st)}
                        className="text-xs text-[#D96A6A] hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Editable Miro-Style WhatsApp Flows Tab (SUPER_ADMIN) */}
          {activeTab === "flows" && (() => {
            const activeFlow =
              wsFlows.find((f) => f.id === selectedFlowId) ?? wsFlows[0];

            const quickAddStep = (opts: {
              nodeType: CanvasStep["node_type"];
              recipientType: CanvasStep["recipient_type"];
              timingMode?: CanvasStep["timing_mode"];
            }) => {
              if (!activeFlow) return;
              const id = `step_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
              const idx = activeFlow.steps.length;
              const newStep: CanvasStep = {
                id,
                flow_id: activeFlow.id,
                step_order: idx + 1,
                node_type: opts.nodeType,
                template_name:
                  opts.nodeType === "MESSAGE"
                    ? availableTemplates[0]?.name ??
                      "appointment_confirmation_patient"
                    : "",
                delay_value: 0,
                delay_unit: "minutes",
                timing_direction: "immediate",
                timing_mode: opts.timingMode ?? "IMMEDIATE",
                recipient_type: opts.recipientType,
                branch_options:
                  opts.nodeType === "BRANCH" || opts.nodeType === "CHOICE"
                    ? [
                        { key: "A", label: "Option A" },
                        { key: "B", label: "Option B" },
                      ]
                    : [],
                position_x: 120 + (idx + 1) * 300,
                position_y: 140,
                enabled: true,
              };
              mutateActiveFlow(
                (f) => ({ ...f, steps: [...f.steps, newStep] }),
                { immediate: true }
              );
              setInspectedNodeId(id);
            };

            const handleAutoArrange = () => {
              if (!activeFlow) return;
              const layout = computeAutoLayoutPositions(activeFlow);
              mutateActiveFlow(
                (f) => ({
                  ...f,
                  trigger_x: layout.trigger.x,
                  trigger_y: layout.trigger.y,
                  flow_edges: (f.flow_edges ?? []).map((e) => ({
                    ...e,
                    sourceHandle: e.branch_key ? `branch-${e.branch_key}` : "right",
                    targetHandle: "left",
                  })),
                  steps: f.steps.map((s) => ({
                    ...s,
                    position_x: layout.steps[s.id]?.x ?? s.position_x,
                    position_y: layout.steps[s.id]?.y ?? s.position_y,
                  })),
                }),
                { immediate: true }
              );
              showToast("Auto-arranged flow nodes left-to-right.");
            };

            return (
            <section className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
              <div className="px-4 py-3 border-b border-[#EAECF0] flex flex-wrap items-center justify-between gap-2.5 bg-white">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#F3F0FF] text-[#6E56CF] border border-[#E4DDFF]">
                    Flows
                  </span>

                  <select
                    aria-label="Select flow to edit"
                    value={selectedFlowId}
                    onChange={(e) => {
                      setSelectedFlowId(e.target.value);
                      setInspectedNodeId(null);
                    }}
                    className="rounded-full border border-[#EAECF0] bg-white px-3 py-1 text-xs font-medium text-[#18181B]"
                  >
                    {wsFlows.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({f.steps.length} nodes)
                      </option>
                    ))}
                  </select>

                  {activeFlow && (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={activeFlow.enabled}
                      onClick={() =>
                        mutateActiveFlow(
                          (f) => ({ ...f, enabled: !f.enabled }),
                          { immediate: true }
                        )
                      }
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium border transition-colors cursor-pointer ${
                        activeFlow.enabled
                          ? "bg-[#F3F0FF] text-[#6E56CF] border-[#E4DDFF]"
                          : "bg-[#F9FAFB] text-[#6B7280] border-[#EAECF0]"
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          activeFlow.enabled ? "bg-[#6E56CF]" : "bg-[#9CA3AF]"
                        }`}
                      />
                      {activeFlow.enabled ? "Active" : "Paused"}
                    </button>
                  )}

                  {activeFlow && (
                    <>
                      <div className="h-4 w-px bg-[#EAECF0] mx-0.5 hidden sm:block" />
                      <button
                        type="button"
                        onClick={() =>
                          quickAddStep({
                            nodeType: "MESSAGE",
                            recipientType: "CUSTOMER",
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-full border border-[#EAECF0] bg-white hover:bg-[#F3F0FF] hover:border-[#E4DDFF] hover:text-[#6E56CF] px-2.5 py-1 text-xs font-medium text-[#18181B] cursor-pointer transition-colors"
                      >
                        <User className="w-3 h-3 text-[#6E56CF]" />
                        + Lead
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          quickAddStep({
                            nodeType: "MESSAGE",
                            recipientType: "ALERT",
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-full border border-[#EAECF0] bg-white hover:bg-[#F3F0FF] hover:border-[#E4DDFF] hover:text-[#6E56CF] px-2.5 py-1 text-xs font-medium text-[#18181B] cursor-pointer transition-colors"
                      >
                        <Stethoscope className="w-3 h-3 text-[#6E56CF]" />
                        + Owner
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          quickAddStep({
                            nodeType: "BRANCH",
                            recipientType: "CUSTOMER",
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-full border border-[#EAECF0] bg-white hover:bg-[#F3F0FF] hover:border-[#E4DDFF] hover:text-[#6E56CF] px-2.5 py-1 text-xs font-medium text-[#18181B] cursor-pointer transition-colors"
                      >
                        <GitBranch className="w-3 h-3 text-[#6E56CF]" />
                        + Branch (A/B)
                      </button>
                      <button
                        type="button"
                        onClick={handleAutoArrange}
                        className="inline-flex items-center gap-1 rounded-full border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] px-2.5 py-1 text-xs font-medium text-[#6B7280] hover:text-[#18181B] cursor-pointer transition-colors"
                      >
                        <LayoutGrid className="w-3 h-3" />
                        Auto-Arrange
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => setNewFlowModalOpen(true)}
                    className="inline-flex items-center gap-1 rounded-full border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] px-3 py-1 text-xs font-medium text-[#6E56CF] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    New Flow
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {activeFlow && (() => {
                    const isPublishedCurrent =
                      Boolean(activeFlow.published_graph_json) &&
                      JSON.stringify(activeFlow.published_graph_json) ===
                        JSON.stringify({
                          trigger_event: activeFlow.trigger_event,
                          trigger_config: activeFlow.trigger_config ?? {},
                          trigger_x: activeFlow.trigger_x ?? null,
                          trigger_y: activeFlow.trigger_y ?? null,
                          flow_edges: activeFlow.flow_edges ?? [],
                          steps: activeFlow.steps,
                        });
                    return (
                      <>
                        <span
                          className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
                            isPublishedCurrent
                              ? "bg-[#ECFDF3] text-[#2E9E76] border-[#D1F7E3]"
                              : "bg-[#FFFBEB] text-[#B47A2A] border-[#FDE68A]"
                          }`}
                        >
                          {isPublishedCurrent ? "Published" : "Draft"}
                        </span>
                        <span
                          title={saveError ?? undefined}
                          className={`text-xs font-medium px-2.5 py-1 rounded-full ${
                            saveStatus === "saving"
                              ? "bg-[#FFFBEB] text-[#B47A2A]"
                              : saveStatus === "saved"
                                ? "bg-[#ECFDF3] text-[#2E9E76]"
                                : saveStatus === "error"
                                  ? "bg-[#FEF3F2] text-[#D96A6A]"
                                  : "text-[#9CA3AF]"
                          }`}
                        >
                          {saveStatus === "saving"
                            ? "Saving…"
                            : saveStatus === "saved"
                              ? "Saved"
                              : saveStatus === "error"
                                ? saveError
                                  ? `Save failed: ${saveError}`
                                  : "Save failed"
                                : "Auto-save ready"}
                        </span>
                        <button
                          type="button"
                          disabled={publishingFlow}
                          onClick={() =>
                            void persistFlow(activeFlow, { publish: true })
                          }
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#6E56CF] hover:bg-[#5E46BE] disabled:opacity-60 text-white px-3.5 py-1 text-xs font-medium cursor-pointer transition-colors"
                        >
                          {publishingFlow ? "Publishing…" : "Publish Live"}
                        </button>
                        <button
                          type="button"
                          disabled={deletingFlow}
                          onClick={() =>
                            setDeleteFlowTarget({
                              id: activeFlow.id,
                              name: activeFlow.name,
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-60 text-rose-700 px-3.5 py-1 text-xs font-medium cursor-pointer transition-colors"
                        >
                          {deletingFlow ? "Deleting…" : "Delete Flow"}
                        </button>
                      </>
                    );
                  })()}
                </div>
              </div>

              {deleteFlowTarget && (
                <div
                  className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
                  onClick={() => setDeleteFlowTarget(null)}
                >
                  <div
                    className="w-full max-w-md rounded-2xl bg-white border border-[#EAECF0] shadow-xl p-6 space-y-4"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <h3 className="text-base font-semibold text-[#18181B]">
                      Delete Flow
                    </h3>
                    <p className="text-xs text-[#6B7280] leading-relaxed">
                      Delete flow{" "}
                      <span className="font-semibold text-[#18181B]">
                        {deleteFlowTarget.name}
                      </span>
                      ? This cannot be undone.
                    </p>
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setDeleteFlowTarget(null)}
                        className="rounded-xl border border-[#D0D5DD] px-3.5 py-2 text-xs font-medium text-[#374151] hover:bg-[#F9FAFB] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={deletingFlow}
                        onClick={async () => {
                          const target = deleteFlowTarget;
                          setDeletingFlow(true);
                          try {
                            const res = await fetch(
                              `/api/workspaces/${encodeURIComponent(slug)}/flows/${encodeURIComponent(target.id)}`,
                              { method: "DELETE", credentials: "include" }
                            );
                            const data = (await res
                              .json()
                              .catch(() => ({}))) as {
                              ok?: boolean;
                              flows?: typeof wsFlows;
                              error?: string;
                            };
                            if (!res.ok || !data.ok) {
                              showToast(
                                data.error ?? "Failed to delete flow."
                              );
                              return;
                            }
                            const nextFlows = Array.isArray(data.flows)
                              ? data.flows
                              : wsFlows.filter((f) => f.id !== target.id);
                            setWsFlows(nextFlows);
                            setSelectedFlowId(nextFlows[0]?.id ?? "");
                            setInspectedNodeId(null);
                            setDeleteFlowTarget(null);
                            showToast(`Deleted flow "${target.name}".`);
                          } finally {
                            setDeletingFlow(false);
                          }
                        }}
                        className="rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white px-4 py-2 text-xs font-medium cursor-pointer"
                      >
                        {deletingFlow ? "Deleting..." : "Delete Flow"}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="relative h-[640px] w-full bg-[#fafafa]">
                {(() => {
                  if (!activeFlow) {
                    return (
                      <div className="h-full flex flex-col items-center justify-center gap-3 text-xs text-[#6B7280]">
                        <p>No flows configured for this workspace yet.</p>
                        <button
                          type="button"
                          disabled={creatingFlow}
                          onClick={() => void handleCreateStarterFlow()}
                          className="rounded-full bg-[#6E56CF] hover:bg-[#5B44B8] disabled:opacity-60 text-white px-4 py-2 text-xs font-medium cursor-pointer transition-colors"
                        >
                          {creatingFlow
                            ? "Creating Starter Flow…"
                            : "+ Create First Flow"}
                        </button>
                      </div>
                    );
                  }
                  const inspectedStep: CanvasStep | undefined =
                    inspectedNodeId && inspectedNodeId !== "trigger"
                      ? activeFlow.steps.find((s) => s.id === inspectedNodeId)
                      : undefined;

                  const addNewStepAt = (
                    pos: { x: number; y: number },
                    opts: {
                      nodeType: CanvasStep["node_type"];
                      recipientType: CanvasStep["recipient_type"];
                      timingMode?: CanvasStep["timing_mode"];
                      delayValue?: number;
                      delayUnit?: CanvasStep["delay_unit"];
                    }
                  ) => {
                    const id = `step_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                    const newStep: CanvasStep = {
                      id,
                      flow_id: activeFlow.id,
                      step_order: activeFlow.steps.length + 1,
                      node_type: opts.nodeType,
                      template_name:
                        opts.nodeType === "MESSAGE"
                          ? availableTemplates[0]?.name ??
                            "appointment_confirmation_patient"
                          : "",
                      delay_value: opts.delayValue ?? 0,
                      delay_unit: opts.delayUnit ?? "minutes",
                      timing_direction:
                        opts.timingMode === "BEFORE_APPOINTMENT"
                          ? "before"
                          : "immediate",
                      timing_mode: opts.timingMode ?? "IMMEDIATE",
                      recipient_type: opts.recipientType,
                      branch_options:
                        opts.nodeType === "BRANCH" || opts.nodeType === "CHOICE"
                          ? [
                              { key: "A", label: "Option A" },
                              { key: "B", label: "Option B" },
                            ]
                          : [],
                      position_x: pos.x,
                      position_y: pos.y,
                      enabled: true,
                    };
                    mutateActiveFlow(
                      (f) => ({ ...f, steps: [...f.steps, newStep] }),
                      { immediate: true }
                    );
                    setInspectedNodeId(id);
                  };

                  const allTemplateNames =
                    wsTemplates.length > 0
                      ? wsTemplates.map((t) => t.name)
                      : Array.from(
                          new Set([
                            ...availableTemplates.map((t) => t.name),
                            ...syncedTemplates.map((t) => t.name),
                          ])
                        ).filter(Boolean);

                  const baseFlowEvents = flowEvents.filter(
                    (e) => !e.key.startsWith("status:")
                  );
                  const liveStatusEvents = statuses.map((st) => ({
                    key: `status:${st.key}`,
                    label: `Status: ${st.label}`,
                    description: st.description ?? undefined,
                  }));
                  const liveEventOptions = [
                    ...baseFlowEvents,
                    ...liveStatusEvents,
                  ];

                  const currentEventKey =
                    activeFlow.trigger_config?.eventKey ||
                    activeFlow.trigger_event ||
                    "appointment_booked";
                  const matchedEvt = liveEventOptions.find(
                    (e) => e.key === currentEventKey
                  );
                  const isMissingTrigger =
                    Boolean(currentEventKey) && !matchedEvt;

                  return (
                    <>
                      <FlowCanvas
                        flow={activeFlow}
                        doctorPhone={displayPhone || "919893130360"}
                        toolMode={toolMode}
                        saveStatus={saveStatus}
                        canUndo={undoStack.length > 0}
                        canRedo={redoStack.length > 0}
                        readOnly={false}
                        triggerLabel={`Event: ${matchedEvt?.label ?? currentEventKey}`}
                        triggerSubtitle={
                          activeFlow.trigger_config?.published
                            ? "Published · Click to edit trigger"
                            : "Draft · Click to configure & publish"
                        }
                        formatTiming={(step) =>
                          step.timing_mode === "BEFORE_APPOINTMENT"
                            ? `⏰ T-${step.delay_value} ${step.delay_unit}`
                            : step.delay_value > 0
                              ? `📅 +${step.delay_value} ${step.delay_unit}`
                              : "⚡ Immediately"
                        }
                        onToolModeChange={setToolMode}
                        onOpenDrawer={(nodeId) => setInspectedNodeId(nodeId)}
                        onAddTriggerNode={(pos) => {
                          mutateActiveFlow(
                            (f) => ({
                              ...f,
                              trigger_x: pos.x,
                              trigger_y: pos.y,
                            }),
                            { immediate: true }
                          );
                          setInspectedNodeId("trigger");
                        }}
                        onAddPatientNode={(pos) =>
                          addNewStepAt(pos, {
                            nodeType: "MESSAGE",
                            recipientType: "CUSTOMER",
                          })
                        }
                        onAddDoctorNode={(pos) =>
                          addNewStepAt(pos, {
                            nodeType: "MESSAGE",
                            recipientType: "ALERT",
                          })
                        }
                        onAddBranchNode={(pos) =>
                          addNewStepAt(pos, {
                            nodeType: "BRANCH",
                            recipientType: "CUSTOMER",
                          })
                        }
                        onAddTimeNode={(pos) =>
                          addNewStepAt(pos, {
                            nodeType: "TIME",
                            recipientType: "CUSTOMER",
                            timingMode: "BEFORE_APPOINTMENT",
                            delayValue: 7,
                            delayUnit: "days",
                          })
                        }
                        onAddEndNode={(pos) =>
                          addNewStepAt(pos, {
                            nodeType: "END",
                            recipientType: "CUSTOMER",
                          })
                        }
                        onAddBranchToNode={(stepId) => {
                          mutateActiveFlow(
                            (f) => {
                              const parent = f.steps.find(
                                (s) => s.id === stepId
                              );
                              if (!parent) return f;
                              const opts = parent.branch_options ?? [];
                              const nextChar = String.fromCharCode(
                                65 + opts.length
                              );
                              const nextOpts: CanvasBranchOption[] = [
                                ...opts,
                                { key: nextChar, label: `Option ${nextChar}` },
                              ];
                              const childId = `step_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                              const childStep: CanvasStep = {
                                id: childId,
                                flow_id: f.id,
                                step_order: f.steps.length + 1,
                                node_type: "MESSAGE",
                                parent_step_id: stepId,
                                branch_key: nextChar,
                                template_name:
                                  allTemplateNames[0] ??
                                  "appointment_confirmation_patient",
                                delay_value: 0,
                                delay_unit: "minutes",
                                timing_direction: "immediate",
                                timing_mode: "IMMEDIATE",
                                recipient_type: "CUSTOMER",
                                position_x:
                                  (parent.position_x ?? 200) +
                                  opts.length * 240 -
                                  120,
                                position_y: (parent.position_y ?? 200) + 190,
                                enabled: true,
                              };
                              const newEdge: CanvasEdgeConfig = {
                                id: `edge_${stepId}_${childId}`,
                                source: stepId,
                                target: childId,
                                branch_key: nextChar,
                                branch_label: `Option ${nextChar}`,
                              };
                              return {
                                ...f,
                                steps: [
                                  ...f.steps.map((s) =>
                                    s.id === stepId
                                      ? { ...s, branch_options: nextOpts }
                                      : s
                                  ),
                                  childStep,
                                ],
                                flow_edges: [...(f.flow_edges ?? []), newEdge],
                              };
                            },
                            { immediate: true }
                          );
                        }}
                        onToggleRecipient={(stepId) => {
                          mutateActiveFlow((f) => ({
                            ...f,
                            steps: f.steps.map((s) =>
                              s.id === stepId
                                ? {
                                    ...s,
                                    recipient_type:
                                      s.recipient_type === "ALERT" ||
                                      s.recipient_type === "DOCTOR"
                                        ? "CUSTOMER"
                                        : "ALERT",
                                  }
                                : s
                            ),
                          }));
                        }}
                        onDuplicateStep={(stepId) => {
                          mutateActiveFlow(
                            (f) => {
                              const orig = f.steps.find((s) => s.id === stepId);
                              if (!orig) return f;
                              const dupId = `step_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                              return {
                                ...f,
                                steps: [
                                  ...f.steps,
                                  {
                                    ...orig,
                                    id: dupId,
                                    step_order: f.steps.length + 1,
                                    position_x: (orig.position_x ?? 200) + 40,
                                    position_y: (orig.position_y ?? 200) + 40,
                                  },
                                ],
                              };
                            },
                            { immediate: true }
                          );
                        }}
                        onDeleteStep={(stepId) => {
                          if (inspectedNodeId === stepId) {
                            setInspectedNodeId(null);
                          }
                          mutateActiveFlow(
                            (f) => ({
                              ...f,
                              steps: f.steps
                                .filter((s) => s.id !== stepId)
                                .map((s, idx) => ({
                                  ...s,
                                  step_order: idx + 1,
                                })),
                              flow_edges: (f.flow_edges ?? []).filter(
                                (e) =>
                                  e.source !== stepId && e.target !== stepId
                              ),
                            }),
                            { immediate: true }
                          );
                        }}
                        onUndo={() => {
                          const prevFlow = undoStack[undoStack.length - 1];
                          if (!prevFlow) return;
                          const currFlow = wsFlows.find(
                            (f) => f.id === prevFlow.id
                          );
                          setUndoStack((u) => u.slice(0, -1));
                          if (currFlow) {
                            setRedoStack((r) => [...r, currFlow]);
                          }
                          setWsFlows((list) =>
                            list.map((f) =>
                              f.id === prevFlow.id ? prevFlow : f
                            )
                          );
                          void persistFlow(prevFlow);
                        }}
                        onRedo={() => {
                          const nextFlow = redoStack[redoStack.length - 1];
                          if (!nextFlow) return;
                          const currFlow = wsFlows.find(
                            (f) => f.id === nextFlow.id
                          );
                          setRedoStack((r) => r.slice(0, -1));
                          if (currFlow) {
                            setUndoStack((u) => [...u, currFlow]);
                          }
                          setWsFlows((list) =>
                            list.map((f) =>
                              f.id === nextFlow.id ? nextFlow : f
                            )
                          );
                          void persistFlow(nextFlow);
                        }}
                        onNodePositionsChange={(triggerPos, stepPositions) => {
                          mutateActiveFlow((f) => ({
                            ...f,
                            trigger_x: triggerPos ? triggerPos.x : f.trigger_x,
                            trigger_y: triggerPos ? triggerPos.y : f.trigger_y,
                            steps: f.steps.map((s) =>
                              stepPositions[s.id]
                                ? {
                                    ...s,
                                    position_x: stepPositions[s.id].x,
                                    position_y: stepPositions[s.id].y,
                                  }
                                : s
                            ),
                          }));
                        }}
                        onEdgesUpdate={(edges) => {
                          mutateActiveFlow((f) => ({
                            ...f,
                            flow_edges: edges,
                          }));
                        }}
                      />

                      {inspectedNodeId && (
                        <aside className="absolute top-3 right-3 bottom-3 z-20 w-84 bg-white/95 backdrop-blur-md rounded-2xl border border-[#EAECF0] shadow-sm p-4 space-y-4 overflow-y-auto">
                          <div className="flex items-center justify-between border-b border-[#F2F4F7] pb-2.5">
                            <span className="text-xs font-semibold text-[#18181B]">
                              {inspectedNodeId === "trigger"
                                ? "Trigger Settings"
                                : "Node Inspector"}
                            </span>
                            <button
                              type="button"
                              onClick={() => setInspectedNodeId(null)}
                              className="p-1 rounded-lg text-[#9CA3AF] hover:text-[#18181B] cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>

                          {inspectedNodeId === "trigger" ? (
                            <div className="space-y-4 text-xs">
                              <div>
                                <label className="block text-[#6B7280] font-medium mb-1">
                                  Event Source
                                </label>
                                <select
                                  value={isMissingTrigger ? "" : currentEventKey}
                                  onChange={(e) => {
                                    const nextKey = e.target.value;
                                    if (!nextKey) return;
                                    mutateActiveFlow((f) => ({
                                      ...f,
                                      trigger_event: nextKey,
                                      trigger_config: {
                                        ...f.trigger_config,
                                        eventKey: nextKey,
                                        triggerType: "EVENT",
                                      },
                                    }));
                                  }}
                                  className="w-full rounded-xl border border-[#EAECF0] bg-white px-3 py-2 text-xs text-[#18181B]"
                                >
                                  {isMissingTrigger && (
                                    <option value="" disabled>
                                      Deleted/missing trigger ({currentEventKey}) — select one…
                                    </option>
                                  )}
                                  {liveEventOptions.map((ev) => (
                                    <option key={ev.key} value={ev.key}>
                                      {ev.label} ({ev.key})
                                    </option>
                                  ))}
                                </select>
                                {isMissingTrigger && (
                                  <p className="mt-1.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] px-2.5 py-1.5 text-[11px] text-[#B45309]">
                                    Saved trigger{" "}
                                    <code className="font-mono">
                                      {currentEventKey}
                                    </code>{" "}
                                    was removed from Status Registry. Select a
                                    valid active trigger above.
                                  </p>
                                )}
                              </div>

                              {currentEventKey === "keyword_match" && (
                                <div>
                                  <label className="block text-[#6B7280] font-medium mb-1">
                                    Keyword Filter
                                  </label>
                                  <input
                                    type="text"
                                    placeholder="e.g. MENU, BOOK"
                                    value={
                                      activeFlow.trigger_config?.keyword ?? ""
                                    }
                                    onChange={(e) =>
                                      mutateActiveFlow((f) => ({
                                        ...f,
                                        trigger_config: {
                                          ...f.trigger_config,
                                          keyword: e.target.value,
                                        },
                                      }))
                                    }
                                    className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs"
                                  />
                                </div>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  mutateActiveFlow(
                                    (f) => ({
                                      ...f,
                                      trigger_config: {
                                        ...f.trigger_config,
                                        eventKey:
                                          f.trigger_config?.eventKey ||
                                          f.trigger_event,
                                        published: true,
                                      },
                                    }),
                                    { immediate: true }
                                  );
                                  setInspectedNodeId(null);
                                  showToast("Trigger published to canvas!");
                                }}
                                className="w-full rounded-full bg-[#6E56CF] hover:bg-[#5E46BE] text-white text-xs font-medium py-2 transition-colors cursor-pointer"
                              >
                                Publish Trigger
                              </button>
                            </div>
                          ) : inspectedStep ? (
                            <div className="space-y-3.5 text-xs">
                              <div className="flex items-center justify-between">
                                <span className="inline-flex px-2.5 py-0.5 rounded-full bg-[#F3F0FF] text-[#6E56CF] font-medium">
                                  {inspectedStep.recipient_type === "DOCTOR" ||
                                  inspectedStep.recipient_type === "ALERT"
                                    ? "OWNER ALERT"
                                    : inspectedStep.node_type === "MESSAGE" ||
                                        !inspectedStep.node_type
                                      ? "LEAD MESSAGE"
                                      : inspectedStep.node_type}
                                </span>
                                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={inspectedStep.enabled}
                                    onChange={(e) =>
                                      mutateActiveFlow((f) => ({
                                        ...f,
                                        steps: f.steps.map((s) =>
                                          s.id === inspectedStep.id
                                            ? { ...s, enabled: e.target.checked }
                                            : s
                                        ),
                                      }))
                                    }
                                  />
                                  <span className="text-[#6B7280]">Active</span>
                                </label>
                              </div>

                              <div>
                                <label className="block text-[#6B7280] font-medium mb-1">
                                  Recipient
                                </label>
                                <select
                                  value={
                                    inspectedStep.recipient_type === "DOCTOR" ||
                                    inspectedStep.recipient_type === "ALERT"
                                      ? "ALERT"
                                      : "CUSTOMER"
                                  }
                                  onChange={(e) =>
                                    mutateActiveFlow((f) => ({
                                      ...f,
                                      steps: f.steps.map((s) =>
                                        s.id === inspectedStep.id
                                          ? {
                                              ...s,
                                              recipient_type: e.target.value as
                                                | "CUSTOMER"
                                                | "ALERT",
                                            }
                                          : s
                                      ),
                                    }))
                                  }
                                  className="w-full rounded-xl border border-[#EAECF0] bg-white px-3 py-2 text-xs text-[#18181B]"
                                >
                                  <option value="CUSTOMER">
                                    Customer (Booked Number)
                                  </option>
                                  <option value="ALERT">
                                    Alert ({displayPhone || "919893130360"})
                                  </option>
                                </select>
                              </div>

                              <div>
                                <label className="block text-[#6B7280] font-medium mb-1">
                                  Meta Template
                                </label>
                                <select
                                  value={inspectedStep.template_name || ""}
                                  onChange={(e) =>
                                    mutateActiveFlow((f) => ({
                                      ...f,
                                      steps: f.steps.map((s) =>
                                        s.id === inspectedStep.id
                                          ? {
                                              ...s,
                                              template_name: e.target.value,
                                            }
                                          : s
                                      ),
                                    }))
                                  }
                                  className="w-full rounded-xl border border-[#EAECF0] bg-white px-3 py-2 text-xs font-mono text-[#18181B]"
                                >
                                  <option value="">Select template…</option>
                                  {wsTemplates.length > 0
                                    ? wsTemplates.map((tpl) => {
                                        const isApproved =
                                          tpl.status === "APPROVED";
                                        return (
                                          <option
                                            key={`${tpl.id}_${tpl.language}`}
                                            value={tpl.name}
                                            disabled={!isApproved}
                                          >
                                            {isApproved
                                              ? `✓ ${tpl.name} (${tpl.language})`
                                              : `[${tpl.status}] ${tpl.name} (${tpl.language})`}
                                          </option>
                                        );
                                      })
                                    : allTemplateNames.map((name) => (
                                        <option key={name} value={name}>
                                          {name}
                                        </option>
                                      ))}
                                </select>
                                {wsTemplates.length === 0 && (
                                  <p className="mt-1 text-[11px] text-[#9CA3AF]">
                                    Sync templates in the Templates tab to load
                                    Meta-approved templates.
                                  </p>
                                )}
                              </div>

                              {(() => {
                                const selectedTpl = wsTemplates.find(
                                  (t) => t.name === inspectedStep.template_name
                                );
                                const combinedTplText = `${selectedTpl?.header_text ?? ""}\n${selectedTpl?.body_text ?? ""}`;
                                const detectedVars = Array.from(
                                  new Set(
                                    Array.from(
                                      combinedTplText.matchAll(/\{\{(\d+)\}\}/g)
                                    ).map((m) => Number(m[1]))
                                  )
                                ).sort((a, b) => a - b);

                                if (detectedVars.length === 0) return null;

                                const currentMappings =
                                  inspectedStep.variable_mappings ?? {};

                                return (
                                  <div className="rounded-xl bg-[#F9FAFB] border border-[#EAECF0] p-3 space-y-2.5">
                                    <div>
                                      <p className="text-[11px] font-semibold text-[#18181B]">
                                        Variable Mapping
                                      </p>
                                      <p className="text-[10px] text-[#6B7280]">
                                        Map each template placeholder to a CRM
                                        field or static value.
                                      </p>
                                    </div>
                                    {detectedVars.map((varNum) => {
                                      const keyStr = String(varNum);
                                      const rawVal =
                                        currentMappings[keyStr] ?? "lead.name";
                                      const isStatic =
                                        rawVal.startsWith("static:");
                                      const staticText = isStatic
                                        ? rawVal.slice("static:".length)
                                        : "";

                                      return (
                                        <div
                                          key={keyStr}
                                          className="space-y-1.5"
                                        >
                                          <div className="flex items-center gap-2">
                                            <span className="px-2 py-1 rounded-md bg-[#F3F0FF] text-[#6E56CF] font-mono text-[11px] shrink-0">
                                              {`{{${varNum}}}`}
                                            </span>
                                            <select
                                              value={
                                                isStatic ? "__static__" : rawVal
                                              }
                                              onChange={(e) => {
                                                const nextChoice =
                                                  e.target.value;
                                                const nextVal =
                                                  nextChoice === "__static__"
                                                    ? `static:${staticText || workspace?.name || ""}`
                                                    : nextChoice;
                                                mutateActiveFlow((f) => ({
                                                  ...f,
                                                  steps: f.steps.map((s) =>
                                                    s.id === inspectedStep.id
                                                      ? {
                                                          ...s,
                                                          variable_mappings: {
                                                            ...(s.variable_mappings ??
                                                              {}),
                                                            [keyStr]: nextVal,
                                                          },
                                                        }
                                                      : s
                                                  ),
                                                }));
                                              }}
                                              className="flex-1 rounded-lg border border-[#EAECF0] bg-white px-2.5 py-1.5 text-xs text-[#18181B]"
                                            >
                                              <option value="lead.name">
                                                lead.name
                                              </option>
                                              <option value="lead.phone">
                                                lead.phone
                                              </option>
                                              <option value="lead.email">
                                                lead.email
                                              </option>
                                              <option value="lead.service">
                                                lead.service
                                              </option>
                                              <option value="appointment.date">
                                                appointment.date
                                              </option>
                                              <option value="appointment.slot">
                                                appointment.slot
                                              </option>
                                              <option value="status.label">
                                                status.label
                                              </option>
                                              <option value="workspace.name">
                                                workspace.name
                                              </option>
                                              <option value="__static__">
                                                Custom / Static value…
                                              </option>
                                            </select>
                                          </div>
                                          {isStatic && (
                                            <input
                                              type="text"
                                              placeholder="e.g. The Outline"
                                              value={staticText}
                                              onChange={(e) =>
                                                mutateActiveFlow((f) => ({
                                                  ...f,
                                                  steps: f.steps.map((s) =>
                                                    s.id === inspectedStep.id
                                                      ? {
                                                          ...s,
                                                          variable_mappings: {
                                                            ...(s.variable_mappings ??
                                                              {}),
                                                            [keyStr]: `static:${e.target.value}`,
                                                          },
                                                        }
                                                      : s
                                                  ),
                                                }))
                                              }
                                              className="w-full rounded-lg border border-[#EAECF0] bg-white px-2.5 py-1.5 text-xs"
                                            />
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                );
                              })()}

                              <div>
                                <label className="block text-[#6B7280] font-medium mb-1">
                                  Timing Rule
                                </label>
                                <select
                                  value={
                                    inspectedStep.timing_mode ?? "IMMEDIATE"
                                  }
                                  onChange={(e) => {
                                    const mode = e.target.value as NonNullable<
                                      CanvasStep["timing_mode"]
                                    >;
                                    mutateActiveFlow((f) => ({
                                      ...f,
                                      steps: f.steps.map((s) =>
                                        s.id === inspectedStep.id
                                          ? {
                                              ...s,
                                              timing_mode: mode,
                                              timing_direction:
                                                mode === "BEFORE_APPOINTMENT"
                                                  ? "before"
                                                  : mode === "IMMEDIATE"
                                                    ? "immediate"
                                                    : "after",
                                            }
                                          : s
                                      ),
                                    }));
                                  }}
                                  className="w-full rounded-xl border border-[#EAECF0] bg-white px-3 py-2 text-xs text-[#18181B] mb-2"
                                >
                                  <option value="IMMEDIATE">Immediate</option>
                                  <option value="BEFORE_APPOINTMENT">
                                    Before Appointment (T-minus)
                                  </option>
                                  <option value="DELAY_AFTER_TRIGGER">
                                    Delay After Trigger
                                  </option>
                                  <option value="AFTER_PARENT">
                                    After Parent Node
                                  </option>
                                </select>

                                {inspectedStep.timing_mode !== "IMMEDIATE" && (
                                  <div className="grid grid-cols-2 gap-2">
                                    <input
                                      type="number"
                                      min={0}
                                      value={inspectedStep.delay_value}
                                      onChange={(e) =>
                                        mutateActiveFlow((f) => ({
                                          ...f,
                                          steps: f.steps.map((s) =>
                                            s.id === inspectedStep.id
                                              ? {
                                                  ...s,
                                                  delay_value: Math.max(
                                                    0,
                                                    Number(e.target.value)
                                                  ),
                                                }
                                              : s
                                          ),
                                        }))
                                      }
                                      className="rounded-xl border border-[#EAECF0] px-3 py-1.5 text-xs"
                                    />
                                    <select
                                      value={inspectedStep.delay_unit}
                                      onChange={(e) =>
                                        mutateActiveFlow((f) => ({
                                          ...f,
                                          steps: f.steps.map((s) =>
                                            s.id === inspectedStep.id
                                              ? {
                                                  ...s,
                                                  delay_unit: e.target
                                                    .value as CanvasStep["delay_unit"],
                                                }
                                              : s
                                          ),
                                        }))
                                      }
                                      className="rounded-xl border border-[#EAECF0] bg-white px-2.5 py-1.5 text-xs"
                                    >
                                      <option value="minutes">minutes</option>
                                      <option value="hours">hours</option>
                                      <option value="days">days</option>
                                    </select>
                                  </div>
                                )}
                              </div>

                              {(inspectedStep.node_type === "MESSAGE" ||
                                inspectedStep.node_type === "BRANCH" ||
                                inspectedStep.node_type === "CHOICE" ||
                                (inspectedStep.branch_options?.length ?? 0) >
                                  0) && (
                                <div className="space-y-2 pt-2 border-t border-[#F2F4F7]">
                                  <div className="flex items-center justify-between">
                                    <span className="font-medium text-[#18181B]">
                                      Quick-Reply Options (A / B)
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        mutateActiveFlow((f) => ({
                                          ...f,
                                          steps: f.steps.map((s) => {
                                            if (s.id !== inspectedStep.id)
                                              return s;
                                            const opts = s.branch_options ?? [];
                                            if (opts.length === 0) {
                                              return {
                                                ...s,
                                                branch_options: [
                                                  { key: "A", label: "Option A" },
                                                  { key: "B", label: "Option B" },
                                                ],
                                              };
                                            }
                                            const nextChar =
                                              String.fromCharCode(
                                                65 + opts.length
                                              );
                                            return {
                                              ...s,
                                              branch_options: [
                                                ...opts,
                                                {
                                                  key: nextChar,
                                                  label: `Option ${nextChar}`,
                                                },
                                              ],
                                            };
                                          }),
                                        }))
                                      }
                                      className="text-[11px] font-medium text-[#6E56CF] cursor-pointer"
                                    >
                                      {(inspectedStep.branch_options?.length ?? 0) === 0
                                        ? "+ Enable Option A / B"
                                        : "+ Add Option"}
                                    </button>
                                  </div>
                                  {(inspectedStep.branch_options ?? []).map(
                                    (opt) => (
                                      <div
                                        key={opt.key}
                                        className="flex items-center gap-2"
                                      >
                                        <span className="px-2 py-1 rounded-md bg-[#F3F0FF] text-[#6E56CF] font-mono text-[11px]">
                                          {opt.key}
                                        </span>
                                        <input
                                          type="text"
                                          value={opt.label}
                                          onChange={(e) => {
                                            const nextLabel = e.target.value;
                                            mutateActiveFlow((f) => ({
                                              ...f,
                                              steps: f.steps.map((s) =>
                                                s.id === inspectedStep.id
                                                  ? {
                                                      ...s,
                                                      branch_options: (
                                                        s.branch_options ?? []
                                                      ).map((o) =>
                                                        o.key === opt.key
                                                          ? {
                                                              ...o,
                                                              label: nextLabel,
                                                            }
                                                          : o
                                                      ),
                                                    }
                                                  : s
                                              ),
                                              flow_edges: (
                                                f.flow_edges ?? []
                                              ).map((edge) =>
                                                edge.source ===
                                                  inspectedStep.id &&
                                                edge.branch_key === opt.key
                                                  ? {
                                                      ...edge,
                                                      branch_label: nextLabel,
                                                    }
                                                  : edge
                                              ),
                                            }));
                                          }}
                                          className="flex-1 rounded-lg border border-[#EAECF0] px-2.5 py-1 text-xs"
                                        />
                                        <button
                                          type="button"
                                          onClick={() =>
                                            mutateActiveFlow((f) => ({
                                              ...f,
                                              steps: f.steps.map((s) =>
                                                s.id === inspectedStep.id
                                                  ? {
                                                      ...s,
                                                      branch_options: (
                                                        s.branch_options ?? []
                                                      ).filter(
                                                        (o) => o.key !== opt.key
                                                      ),
                                                    }
                                                  : s
                                              ),
                                            }))
                                          }
                                          className="text-[11px] text-[#9CA3AF] hover:text-[#D96A6A] px-1 cursor-pointer"
                                          title="Remove option"
                                        >
                                          ×
                                        </button>
                                      </div>
                                    )
                                  )}
                                </div>
                              )}
                            </div>
                          ) : null}
                        </aside>
                      )}
                    </>
                  );
                })()}
              </div>
            </section>
            );
          })()}

          {/* New Flow Modal */}
          {newFlowModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/25 backdrop-blur-xs p-4">
              <div className="w-full max-w-sm rounded-2xl bg-white border border-[#EAECF0] shadow-lg overflow-hidden">
                <div className="px-5 py-4 border-b border-[#F2F4F7] flex items-center justify-between">
                  <h3 className="text-[15px] font-medium text-[#18181B]">
                    + New WhatsApp Flow
                  </h3>
                  <button
                    type="button"
                    onClick={() => setNewFlowModalOpen(false)}
                    className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-[#18181B] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <form onSubmit={handleCreateNewFlow} className="p-5 space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-[#18181B] mb-1">
                      Flow Name
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Post-Visit Follow Up"
                      value={newFlowName}
                      onChange={(e) => setNewFlowName(e.target.value)}
                      className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs focus:outline-none focus:border-[#6E56CF]"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setNewFlowModalOpen(false)}
                      className="px-4 py-2 rounded-full text-xs font-medium text-[#6B7280] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={creatingFlow}
                      className="px-4 py-2 rounded-full text-xs font-medium text-white bg-[#6E56CF] hover:bg-[#5E46BE] cursor-pointer disabled:opacity-60"
                    >
                      {creatingFlow ? "Creating…" : "Create Flow"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Templates Management Tab */}
          {activeTab === "templates" && (
            <section className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
              <div className="px-6 py-4 border-b border-[#EAECF0] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-[15px] font-medium text-[#18181B]">
                      WhatsApp Message Templates
                    </h2>
                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[#F3F0FF] text-[#6E56CF] tabular-nums">
                      {wsTemplates.length}
                    </span>
                    {user?.role !== "SUPER_ADMIN" && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#F9FAFB] text-[#6B7280] border border-[#EAECF0]">
                        Read-Only
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#6B7280] mt-0.5">
                    Synced from {workspace?.name ?? slug}&apos;s Meta WABA. Only{" "}
                    <span className="font-medium text-emerald-700">
                      APPROVED
                    </span>{" "}
                    templates can fire in live Drip Builder flows.
                  </p>
                </div>

                {user?.role === "SUPER_ADMIN" && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={syncingWorkspaceTemplates}
                      onClick={() => void handleSyncWorkspaceTemplates()}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] px-3.5 py-2 text-xs font-medium text-[#18181B] cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 text-[#6E56CF] ${
                          syncingWorkspaceTemplates ? "animate-spin" : ""
                        }`}
                      />
                      {syncingWorkspaceTemplates
                        ? "Syncing…"
                        : "Sync Status from Meta"}
                    </button>
                    <button
                      type="button"
                      onClick={openCreateTemplateModal}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#6E56CF] hover:bg-[#5E46BE] text-white px-4 py-2 text-xs font-medium cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Create Template
                    </button>
                  </div>
                )}
              </div>

              {wsTemplates.length === 0 ? (
                <div className="p-12 text-center space-y-3">
                  <p className="text-sm font-medium text-[#18181B]">
                    No WhatsApp templates synced yet
                  </p>
                  <p className="text-xs text-[#6B7280] max-w-md mx-auto">
                    Click &ldquo;Sync Status from Meta&rdquo; to pull existing
                    templates from this workspace&apos;s WABA ID, or create a
                    new template and submit it for Meta approval.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-6">
                  {wsTemplates.map((tpl) => {
                    const statusBadge =
                      tpl.status === "APPROVED"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : tpl.status === "PENDING"
                          ? "bg-amber-50 text-amber-700 border-amber-200"
                          : tpl.status === "REJECTED"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : "bg-slate-100 text-slate-600 border-slate-200";

                    const bodyParts = (tpl.body_text || "").split(
                      /(\{\{\d+\}\})/g
                    );

                    return (
                      <div
                        key={`${tpl.id}_${tpl.language}`}
                        className="rounded-xl border border-[#EAECF0] p-4 flex flex-col justify-between gap-3 bg-white hover:border-[#D0D5DD] transition-colors"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-mono font-semibold text-[#18181B] truncate">
                                {tpl.name}
                              </p>
                              <div className="flex items-center gap-1.5 mt-1">
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#F3F0FF] text-[#6E56CF]">
                                  {tpl.category}
                                </span>
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#F9FAFB] text-[#6B7280] border border-[#EAECF0]">
                                  {tpl.language}
                                </span>
                              </div>
                            </div>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${statusBadge}`}
                            >
                              {tpl.status}
                            </span>
                          </div>

                          {tpl.header_text && (
                            <p className="text-[11px] font-semibold text-[#18181B]">
                              {tpl.header_text}
                            </p>
                          )}

                          <p className="text-xs text-[#4B5563] leading-relaxed bg-[#F9FAFB] rounded-lg p-3 border border-[#F2F4F7] whitespace-pre-wrap">
                            {bodyParts.map((part, idx) =>
                              /^\{\{\d+\}\}$/.test(part) ? (
                                <span
                                  key={idx}
                                  className="inline-block px-1 py-0.2 rounded bg-[#EDE9FE] text-[#6E56CF] font-mono text-[11px] font-semibold mx-0.5"
                                >
                                  {part}
                                </span>
                              ) : (
                                <React.Fragment key={idx}>
                                  {part}
                                </React.Fragment>
                              )
                            )}
                          </p>

                          {tpl.footer_text && (
                            <p className="text-[11px] text-[#9CA3AF]">
                              {tpl.footer_text}
                            </p>
                          )}

                          {tpl.buttons && tpl.buttons.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {tpl.buttons.map((btn, idx) => (
                                <span
                                  key={idx}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[#F5F3FF] text-[#6E56CF] border border-[#E4DDFF]"
                                >
                                  {btn.type === "QUICK_REPLY"
                                    ? "Quick Reply: "
                                    : `${btn.type}: `}
                                  {btn.text}
                                </span>
                              ))}
                            </div>
                          )}

                          {tpl.status === "REJECTED" && tpl.rejected_reason && (
                            <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                              Rejection reason: {tpl.rejected_reason}
                            </p>
                          )}
                        </div>

                        {user?.role === "SUPER_ADMIN" && (
                          <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#F2F4F7]">
                            <button
                              type="button"
                              onClick={() => openEditTemplateModal(tpl)}
                              className="text-xs font-medium text-[#6E56CF] hover:underline cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleDeleteWorkspaceTemplate(tpl)
                              }
                              className="text-xs font-medium text-[#D96A6A] hover:underline cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Create / Edit Template Modal (2-Column Split with Live WhatsApp Preview) */}
          {templateModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/30 backdrop-blur-xs p-4">
              <div className="w-full max-w-4xl rounded-2xl bg-white border border-[#EAECF0] shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
                <div className="px-6 py-4 border-b border-[#F2F4F7] flex items-center justify-between shrink-0">
                  <div>
                    <h3 className="text-[15px] font-medium text-[#18181B]">
                      {editingMetaTemplateId
                        ? `Edit Template: ${tplName}`
                        : "+ Create & Submit Meta Template"}
                    </h3>
                    <p className="text-[11px] text-[#9CA3AF] mt-0.5">
                      Configure template components on the left and verify the
                      live WhatsApp rendering on the right.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTemplateModalOpen(false)}
                    className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-[#18181B] hover:bg-[#F9FAFB] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form
                  onSubmit={handleSubmitWorkspaceTemplate}
                  className="grid grid-cols-1 lg:grid-cols-[1fr_340px] flex-1 min-h-0 overflow-y-auto"
                >
                  {/* Left Column: Template Form */}
                  <div className="p-6 space-y-4 text-xs border-b lg:border-b-0 lg:border-r border-[#F2F4F7]">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-1">
                        <label className="block font-medium text-[#6B7280] mb-1">
                          Template Name
                        </label>
                        <input
                          type="text"
                          required
                          disabled={Boolean(editingMetaTemplateId)}
                          placeholder="e.g. followup_check"
                          value={tplName}
                          onChange={(e) =>
                            setTplName(
                              e.target.value
                                .toLowerCase()
                                .replace(/[^a-z0-9_]/g, "_")
                            )
                          }
                          className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 font-mono text-xs disabled:bg-[#F9FAFB]"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-[#6B7280] mb-1">
                          Category
                        </label>
                        <select
                          value={tplCategory}
                          onChange={(e) =>
                            setTplCategory(
                              e.target.value as
                                | "UTILITY"
                                | "MARKETING"
                                | "AUTHENTICATION"
                            )
                          }
                          className="w-full rounded-xl border border-[#EAECF0] bg-white px-3 py-2 text-xs"
                        >
                          <option value="UTILITY">UTILITY</option>
                          <option value="MARKETING">MARKETING</option>
                          <option value="AUTHENTICATION">AUTHENTICATION</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-medium text-[#6B7280] mb-1">
                          Language
                        </label>
                        <input
                          type="text"
                          required
                          disabled={Boolean(editingMetaTemplateId)}
                          placeholder="en"
                          value={tplLanguage}
                          onChange={(e) => setTplLanguage(e.target.value)}
                          className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs disabled:bg-[#F9FAFB]"
                        />
                      </div>
                    </div>

                    {(() => {
                      const bodyVarNums = Array.from(
                        new Set(
                          Array.from(tplBody.matchAll(/\{\{(\d+)\}\}/g)).map(
                            (m) => Number(m[1])
                          )
                        )
                      ).sort((a, b) => a - b);
                      const hasHeaderVar = /\{\{1\}\}/.test(tplHeader);
                      const isOutOfSequence =
                        bodyVarNums.length > 0 &&
                        bodyVarNums.some((num, idx) => num !== idx + 1);

                      const insertBodyVariable = () => {
                        const nextNum =
                          bodyVarNums.length > 0
                            ? Math.max(...bodyVarNums) + 1
                            : 1;
                        const token = `{{${nextNum}}}`;
                        const el = tplBodyTextareaRef.current;
                        if (el) {
                          const start = el.selectionStart ?? tplBody.length;
                          const end = el.selectionEnd ?? tplBody.length;
                          const updated =
                            tplBody.slice(0, start) +
                            token +
                            tplBody.slice(end);
                          setTplBody(updated);
                          requestAnimationFrame(() => {
                            el.focus();
                            const caret = start + token.length;
                            el.setSelectionRange(caret, caret);
                          });
                        } else {
                          setTplBody((prev) =>
                            prev ? `${prev} ${token}` : token
                          );
                        }
                      };

                      return (
                        <>
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="font-medium text-[#6B7280]">
                                Header (Optional plain text)
                              </label>
                              {!hasHeaderVar && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTplHeader((prev) =>
                                      prev ? `${prev} {{1}}` : "{{1}}"
                                    )
                                  }
                                  className="text-[11px] font-medium text-[#6E56CF] hover:underline cursor-pointer"
                                >
                                  + Add {"{{1}}"}
                                </button>
                              )}
                            </div>
                            <input
                              type="text"
                              placeholder="e.g. Appointment Reminder"
                              value={tplHeader}
                              onChange={(e) => setTplHeader(e.target.value)}
                              className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs"
                            />
                          </div>

                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="font-medium text-[#6B7280]">
                                Body (use {"{{1}}"}, {"{{2}}"} for variables)
                              </label>
                              <button
                                type="button"
                                onClick={insertBodyVariable}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6E56CF] hover:text-[#5E46BE] cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                Add variable
                              </button>
                            </div>
                            <textarea
                              ref={tplBodyTextareaRef}
                              required
                              rows={5}
                              placeholder="Hi {{1}}, your appointment at {{2}} is confirmed."
                              value={tplBody}
                              onChange={(e) => setTplBody(e.target.value)}
                              className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs leading-relaxed"
                            />
                            {isOutOfSequence && (
                              <p className="mt-1.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] px-2.5 py-1.5 text-[11px] text-[#B45309]">
                                Variables should be sequential starting from{" "}
                                <code className="font-mono">{"{{1}}"}</code>{" "}
                                (e.g. <code className="font-mono">{"{{1}}"}</code>
                                , <code className="font-mono">{"{{2}}"}</code>)
                                for Meta approval.
                              </p>
                            )}
                          </div>

                          {(bodyVarNums.length > 0 || hasHeaderVar) && (
                            <div className="rounded-xl bg-[#F9FAFB] border border-[#EAECF0] p-3 space-y-2.5">
                              <div>
                                <p className="text-[11px] font-semibold text-[#18181B]">
                                  Variable samples
                                </p>
                                <p className="text-[10px] text-[#6B7280]">
                                  Meta requires sample values for review. They
                                  also preview live on the right.
                                </p>
                              </div>
                              {hasHeaderVar && (
                                <div className="flex items-center gap-2">
                                  <span className="px-2 py-1 rounded-md bg-[#F3F0FF] text-[#6E56CF] font-mono text-[11px] shrink-0">
                                    Header {"{{1}}"}
                                  </span>
                                  <input
                                    type="text"
                                    placeholder="e.g. Dental Clinic"
                                    value={tplHeaderSample}
                                    onChange={(e) =>
                                      setTplHeaderSample(e.target.value)
                                    }
                                    className="flex-1 rounded-lg border border-[#EAECF0] bg-white px-2.5 py-1.5 text-xs"
                                  />
                                </div>
                              )}
                              {bodyVarNums.map((num) => (
                                <div
                                  key={num}
                                  className="flex items-center gap-2"
                                >
                                  <span className="px-2 py-1 rounded-md bg-[#F3F0FF] text-[#6E56CF] font-mono text-[11px] shrink-0">
                                    {`{{${num}}}`}
                                  </span>
                                  <input
                                    type="text"
                                    placeholder={
                                      num === 1
                                        ? "e.g. Rahul"
                                        : num === 2
                                          ? "e.g. Riva"
                                          : `e.g. Sample ${num}`
                                    }
                                    value={tplBodySamples[num] ?? ""}
                                    onChange={(e) =>
                                      setTplBodySamples((prev) => ({
                                        ...prev,
                                        [num]: e.target.value,
                                      }))
                                    }
                                    className="flex-1 rounded-lg border border-[#EAECF0] bg-white px-2.5 py-1.5 text-xs"
                                  />
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      );
                    })()}

                    <div>
                      <label className="block font-medium text-[#6B7280] mb-1">
                        Footer (Optional)
                      </label>
                      <input
                        type="text"
                        placeholder="Reply STOP to opt out"
                        value={tplFooter}
                        onChange={(e) => setTplFooter(e.target.value)}
                        className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs"
                      />
                    </div>

                    <div className="space-y-2 pt-1">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-[#6B7280]">
                          Interactive Buttons (Optional)
                        </span>
                        {tplButtons.length < 3 && (
                          <button
                            type="button"
                            onClick={() =>
                              setTplButtons((prev) => [
                                ...prev,
                                {
                                  type: "QUICK_REPLY",
                                  text: `Option ${String.fromCharCode(65 + prev.length)}`,
                                },
                              ])
                            }
                            className="text-[11px] font-medium text-[#6E56CF] cursor-pointer"
                          >
                            + Add Button
                          </button>
                        )}
                      </div>
                      {tplButtons.map((btn, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-2.5 space-y-2"
                        >
                          <div className="flex items-center gap-2">
                            <select
                              value={btn.type}
                              onChange={(e) => {
                                const nextType = e.target
                                  .value as WorkspaceTemplateButton["type"];
                                setTplButtons((prev) =>
                                  prev.map((b, i) =>
                                    i === idx
                                      ? {
                                          ...b,
                                          type: nextType,
                                          ...(nextType === "PHONE_NUMBER"
                                            ? { phone_number: b.phone_number ?? "" }
                                            : {}),
                                          ...(nextType === "URL"
                                            ? { url: b.url ?? "" }
                                            : {}),
                                        }
                                      : b
                                  )
                                );
                              }}
                              className="rounded-lg border border-[#EAECF0] bg-white px-2 py-1.5 text-xs"
                            >
                              <option value="QUICK_REPLY">Quick Reply</option>
                              <option value="URL">Visit Website (URL)</option>
                              <option value="PHONE_NUMBER">Call (Phone)</option>
                            </select>
                            <input
                              type="text"
                              value={btn.text}
                              onChange={(e) =>
                                setTplButtons((prev) =>
                                  prev.map((b, i) =>
                                    i === idx
                                      ? { ...b, text: e.target.value }
                                      : b
                                  )
                                )
                              }
                              placeholder="Button label"
                              className="flex-1 rounded-lg border border-[#EAECF0] bg-white px-2.5 py-1.5 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setTplButtons((prev) =>
                                  prev.filter((_, i) => i !== idx)
                                )
                              }
                              className="text-[#9CA3AF] hover:text-[#D96A6A] px-1 cursor-pointer"
                            >
                              ×
                            </button>
                          </div>

                          {btn.type === "PHONE_NUMBER" && (
                            <input
                              type="tel"
                              required
                              value={btn.phone_number ?? ""}
                              onChange={(e) =>
                                setTplButtons((prev) =>
                                  prev.map((b, i) =>
                                    i === idx
                                      ? { ...b, phone_number: e.target.value }
                                      : b
                                  )
                                )
                              }
                              placeholder="Phone number with country code (e.g. +919893130360)"
                              className="w-full rounded-lg border border-[#EAECF0] bg-white px-2.5 py-1.5 text-xs font-mono"
                            />
                          )}

                          {btn.type === "URL" && (
                            <input
                              type="url"
                              required
                              value={btn.url ?? ""}
                              onChange={(e) =>
                                setTplButtons((prev) =>
                                  prev.map((b, i) =>
                                    i === idx
                                      ? { ...b, url: e.target.value }
                                      : b
                                  )
                                )
                              }
                              placeholder="Website URL (must start with https://)"
                              className="w-full rounded-lg border border-[#EAECF0] bg-white px-2.5 py-1.5 text-xs font-mono"
                            />
                          )}
                        </div>
                      ))}
                    </div>

                    {(() => {
                      const inlineBtnErr = tplButtons.reduce<string | null>(
                        (acc, b) => {
                          if (acc || !b.text.trim()) return acc;
                          if (
                            b.type === "PHONE_NUMBER" &&
                            (b.phone_number ?? "").replace(/\D/g, "").length < 8
                          ) {
                            return `Call button "${b.text.trim()}" requires a valid phone number (e.g. +919893130360).`;
                          }
                          if (
                            b.type === "URL" &&
                            !(b.url ?? "").trim().startsWith("https://")
                          ) {
                            return `URL button "${b.text.trim()}" requires a valid https:// URL.`;
                          }
                          return null;
                        },
                        null
                      );
                      const activeErr = inlineBtnErr || tplFormError;
                      return (
                        <>
                          {activeErr && (
                            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                              {activeErr}
                            </div>
                          )}
                          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#F2F4F7]">
                            <button
                              type="button"
                              onClick={() => setTemplateModalOpen(false)}
                              className="px-4 py-2 rounded-full text-xs font-medium text-[#6B7280] cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={submittingTemplate || Boolean(inlineBtnErr)}
                              className="px-4 py-2 rounded-full text-xs font-medium text-white bg-[#6E56CF] hover:bg-[#5E46BE] cursor-pointer disabled:opacity-60"
                            >
                              {submittingTemplate
                                ? "Submitting to Meta…"
                                : editingMetaTemplateId
                                  ? "Save & Resubmit to Meta"
                                  : "Submit to Meta for Approval"}
                            </button>
                          </div>
                        </>
                      );
                    })()}
                  </div>

                  {/* Right Column: Live WhatsApp Template Preview */}
                  <div className="bg-[#F9FAFB] p-5 flex flex-col justify-between">
                    <div className="lg:sticky lg:top-0 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#18181B]">
                          Template preview
                        </span>
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-white border border-[#EAECF0] text-[#6B7280]">
                          {tplCategory} · {tplLanguage || "en"}
                        </span>
                      </div>

                      <div
                        className="rounded-2xl border border-[#E5DDD5] p-4 min-h-[280px] flex flex-col justify-center"
                        style={{
                          backgroundColor: "#efeae2",
                          backgroundImage:
                            "radial-gradient(rgba(17, 27, 33, 0.045) 1px, transparent 1px)",
                          backgroundSize: "16px 16px",
                        }}
                      >
                        <div className="max-w-[280px] w-full mx-auto">
                          {/* Incoming WhatsApp Message Bubble */}
                          <div
                            className={`bg-white shadow-sm px-3 py-2.5 text-[#111b21] ${
                              tplButtons.filter((b) => b.text.trim()).length > 0
                                ? "rounded-t-lg rounded-br-lg rounded-bl-sm"
                                : "rounded-lg"
                            }`}
                          >
                            {tplHeader.trim() && (
                              <p className="text-[13px] font-semibold text-[#111b21] mb-1 leading-snug">
                                {tplHeader
                                  .trim()
                                  .split(/(\{\{1\}\})/g)
                                  .map((part, idx) =>
                                    part === "{{1}}" ? (
                                      tplHeaderSample.trim() ? (
                                        <span key={idx}>
                                          {tplHeaderSample.trim()}
                                        </span>
                                      ) : (
                                        <span
                                          key={idx}
                                          className="inline-block px-1 py-0.2 rounded bg-[#EDE9FE] text-[#6E56CF] font-mono text-[11px] font-semibold mx-0.5"
                                        >
                                          {part}
                                        </span>
                                      )
                                    ) : (
                                      <React.Fragment key={idx}>
                                        {part}
                                      </React.Fragment>
                                    )
                                  )}
                              </p>
                            )}

                            <p className="text-[13px] leading-[1.42] text-[#111b21] whitespace-pre-wrap break-words">
                              {(
                                tplBody ||
                                "Hi {{1}}, your appointment at {{2}} is confirmed."
                              )
                                .split(/(\{\{\d+\}\})/g)
                                .map((part, idx) => {
                                  const match = part.match(/^\{\{(\d+)\}\}$/);
                                  if (!match) {
                                    return (
                                      <React.Fragment key={idx}>
                                        {part}
                                      </React.Fragment>
                                    );
                                  }
                                  const varNum = Number(match[1]);
                                  const sampleVal =
                                    tplBodySamples[varNum]?.trim();
                                  if (sampleVal) {
                                    return (
                                      <span
                                        key={idx}
                                        className="font-medium text-[#111b21]"
                                      >
                                        {sampleVal}
                                      </span>
                                    );
                                  }
                                  return (
                                    <span
                                      key={idx}
                                      className="inline-block px-1 py-0.2 rounded bg-[#EDE9FE] text-[#6E56CF] font-mono text-[11px] font-semibold mx-0.5"
                                    >
                                      {part}
                                    </span>
                                  );
                                })}
                            </p>

                            <div className="flex items-end justify-between gap-2 mt-1.5">
                              {tplFooter.trim() ? (
                                <p className="text-[11px] text-[#667781] leading-tight">
                                  {tplFooter.trim()}
                                </p>
                              ) : (
                                <span />
                              )}
                              <span className="text-[10px] text-[#667781] tabular-nums shrink-0 leading-none">
                                {new Intl.DateTimeFormat("en-GB", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                  hour12: false,
                                }).format(new Date())}
                              </span>
                            </div>
                          </div>

                          {/* Interactive Quick-Reply / CTA Buttons Stacked Underneath */}
                          {tplButtons.filter((b) => b.text.trim()).length >
                            0 && (
                            <div className="mt-1 bg-white rounded-lg shadow-sm overflow-hidden divide-y divide-[#EFEFEF]">
                              {tplButtons
                                .filter((b) => b.text.trim())
                                .map((btn, idx) => (
                                  <div
                                    key={idx}
                                    className="px-3 py-2 flex items-center justify-center gap-1.5 text-[12px] font-medium text-[#00a884]"
                                  >
                                    {btn.type === "URL" ? (
                                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                    ) : btn.type === "PHONE_NUMBER" ? (
                                      <Phone className="w-3.5 h-3.5 shrink-0" />
                                    ) : (
                                      <CornerUpLeft className="w-3.5 h-3.5 shrink-0" />
                                    )}
                                    <span className="truncate">{btn.text}</span>
                                  </div>
                                ))}
                            </div>
                          )}
                        </div>
                      </div>

                      <p className="text-[11px] text-[#9CA3AF] leading-relaxed">
                        Meta reviews submitted templates before they can be
                        triggered in live WhatsApp Flows.
                      </p>
                    </div>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Audit Logs Tab */}
          {activeTab === "audit" && (
            <section className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
              <div className="px-6 py-4 border-b border-[#F2F4F7] flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-[15px] font-medium text-[#18181B]">
                    Audit Logs
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[#F3F0FF] text-[#6E56CF] tabular-nums">
                    {auditLogs.length}
                  </span>
                </div>
                <span className="text-xs text-[#9CA3AF]">
                  Scoped to {workspace?.name ?? slug}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#F2F4F7] text-[11px] font-medium uppercase tracking-wider text-[#9CA3AF]">
                      <th className="py-3 px-6">Timestamp</th>
                      <th className="py-3 px-4">Who</th>
                      <th className="py-3 px-4">Action</th>
                      <th className="py-3 px-4">Change Summary</th>
                      <th className="py-3 px-6 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2F4F7] text-[13px]">
                    {auditLogs.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-10 text-center text-[#9CA3AF]"
                        >
                          No audit logs recorded for these filters yet.
                        </td>
                      </tr>
                    ) : (
                      auditLogs.map((log) => (
                        <tr
                          key={log.id}
                          className="hover:bg-[#F9FAFB] transition-colors"
                        >
                          <td className="py-3.5 px-6 text-xs text-[#6B7280] whitespace-nowrap">
                            {new Date(log.created_at).toLocaleString()}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-[#18181B]">
                                {log.actor_name || "System"}
                              </span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#F3F0FF] text-[#6E56CF] border border-[#E4DDFF]">
                                {log.actor_role}
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <span className="inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#ECFDF3] text-[#2E9E76] border border-[#D1F7E3]">
                              {log.action}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-[#18181B] max-w-md truncate">
                            {log.summary}
                          </td>
                          <td className="py-3.5 px-6 text-right">
                            <button
                              type="button"
                              onClick={() => setSelectedAuditLog(log)}
                              className="px-3 py-1 rounded-full text-xs font-medium text-[#6B7280] border border-[#EAECF0] hover:border-[#6E56CF] hover:text-[#6E56CF] cursor-pointer"
                            >
                              Diff
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {activeTab === "calendar" && <LeadCalendar slug={slug} />}

          {/* Workspace Leads / Contacts Table (includes Bulk-Uploaded Leads) */}
          {activeTab === "appointments" && (
            <section className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
              <div className="px-6 py-4 border-b border-[#F2F4F7] flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-[15px] font-medium text-[#18181B]">
                    Leads &amp; Contacts Directory
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[#F3F0FF] text-[#6E56CF] tabular-nums">
                    {wsLeads.length}
                  </span>
                </div>
                <span className="text-xs text-[#9CA3AF]">
                  Includes bulk-uploaded &amp; booked leads
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#F2F4F7] text-[11px] font-medium uppercase tracking-wider text-[#9CA3AF]">
                      <th className="py-3 px-6">Name</th>
                      <th className="py-3 px-4">WhatsApp Number</th>
                      <th className="py-3 px-4">Email ID</th>
                      <th className="py-3 px-6 text-right">Added</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2F4F7] text-[13px]">
                    {wsLeads.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="py-10 text-center text-xs text-[#9CA3AF]"
                        >
                          No leads in this workspace yet.
                        </td>
                      </tr>
                    ) : (
                      wsLeads.map((lead) => (
                        <tr key={lead.id} className="hover:bg-[#FAFAFC]">
                          <td className="py-3.5 px-6 font-medium text-[#18181B]">
                            <Link
                              href={`/super-admin/workspaces/${encodeURIComponent(slug)}/customers/${encodeURIComponent(lead.id)}`}
                              className="hover:text-[#6E56CF] hover:underline"
                            >
                              {lead.name}
                            </Link>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-[#4B5563]">
                            +{lead.phone.replace(/^\+/, "")}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#6B7280]">
                            {lead.email || "—"}
                          </td>
                          <td className="py-3.5 px-6 text-right text-xs text-[#9CA3AF] tabular-nums">
                            {lead.created_at
                              ? new Date(lead.created_at).toLocaleDateString()
                              : "—"}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Settings Tab */}
          {activeTab === "settings" && workspace && (
            <div className="space-y-6">
              <section className="bg-white rounded-2xl border border-[#EAECF0] p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-[15px] font-medium text-[#18181B]">
                    Workspace Profile
                  </h2>
                  <span
                    title={workspace.is_active ? "Active" : "Inactive"}
                    aria-label={workspace.is_active ? "Active" : "Inactive"}
                    className={`h-2 w-2 rounded-full ${
                      workspace.is_active ? "bg-emerald-500" : "bg-slate-300"
                    }`}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="rounded-xl border border-[#EAECF0] p-4">
                    <p className="text-[#9CA3AF]">Customer Name</p>
                    <p className="text-sm font-medium text-[#18181B] mt-1">
                      {workspace.name}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#EAECF0] p-4">
                    <p className="text-[#9CA3AF]">Public Booking URL</p>
                    <p className="text-sm font-mono text-[#6E56CF] mt-1">
                      /book/{workspace.slug}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#EAECF0] p-4">
                    <p className="text-[#9CA3AF]">Industry Preset</p>
                    <p className="text-sm font-medium text-[#18181B] mt-1">
                      {workspace.industry}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#EAECF0] p-4">
                    <p className="text-[#9CA3AF]">Workspace ID</p>
                    <p className="text-sm font-mono text-[#18181B] mt-1">
                      {workspace.id}
                    </p>
                  </div>
                </div>
              </section>

              {/* SUPER_ADMIN-only Workspace Admin Login Credentials */}
              {user?.role === "SUPER_ADMIN" && (
                <WorkspaceCredentialsCard slug={slug} />
              )}

              {/* SUPER_ADMIN-only Workspace Permissions */}
              {user?.role === "SUPER_ADMIN" && (
                <section className="bg-white rounded-2xl border border-[#EAECF0] p-6 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-[15px] font-medium text-[#18181B]">
                        Workspace Admin Permissions
                      </h2>
                      <p className="text-xs text-[#6B7280] mt-0.5">
                        Control whether client Admins in{" "}
                        <span className="font-medium text-[#18181B]">
                          {workspace.name}
                        </span>{" "}
                        can access Bulk Data Upload.
                      </p>
                    </div>
                  </div>
                  <label className="flex items-center gap-3 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] px-4 py-3 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={savingBulkPerm}
                      checked={Boolean(workspace.allow_admin_bulk_upload)}
                      onChange={(e) =>
                        void handleToggleAdminBulkUpload(e.target.checked)
                      }
                      className="h-4 w-4 rounded border-[#D0D5DD] accent-[#6E56CF] cursor-pointer"
                    />
                    <span className="text-xs font-medium text-[#18181B]">
                      Allow Workspace Admin to use Bulk Data Upload
                    </span>
                  </label>
                </section>
              )}

              {/* SUPER_ADMIN-only Meta WABA Configuration */}
              <section className="bg-white rounded-2xl border border-[#EAECF0] p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-[15px] font-medium text-[#18181B]">
                        WhatsApp Business API (WABA)
                      </h2>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#F3F0FF] text-[#6E56CF] border border-[#E4DDFF]">
                        Super Admin Only
                      </span>
                    </div>
                    <p className="text-xs text-[#6B7280] mt-1">
                      Dedicated Meta WABA credentials for {workspace.name}.
                      Access tokens are stored server-side and never exposed to
                      client users.
                    </p>
                  </div>

                  {wabaTestResult && (
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${
                        wabaTestResult.ok
                          ? "bg-[#ECFDF3] text-[#2E9E76] border-[#D1F7E3]"
                          : "bg-[#FEF3F2] text-[#D96A6A] border-[#FCE0DD]"
                      }`}
                    >
                      {wabaTestResult.message}
                    </span>
                  )}
                </div>

                <form onSubmit={handleSaveWabaConfig} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#18181B] mb-1">
                        WABA ID
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. 1557284909602928"
                        value={wabaId}
                        onChange={(e) => setWabaId(e.target.value)}
                        className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#6E56CF]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#18181B] mb-1">
                        Phone Number ID
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. 1501687799702931"
                        value={phoneNumberId}
                        onChange={(e) => setPhoneNumberId(e.target.value)}
                        className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#6E56CF]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#18181B] mb-1">
                        Permanent Access Token{" "}
                        {hasAccessToken && (
                          <span className="text-[11px] font-normal text-[#2E9E76]">
                            (Stored: {maskedAccessToken})
                          </span>
                        )}
                      </label>
                      <input
                        type="password"
                        placeholder={
                          hasAccessToken
                            ? maskedAccessToken || "EAAG•••••••"
                            : "Paste permanent Meta token (EAAG...)"
                        }
                        value={accessTokenInput}
                        onChange={(e) => setAccessTokenInput(e.target.value)}
                        className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#6E56CF]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#18181B] mb-1">
                        Display Phone Number
                      </label>
                      <input
                        type="text"
                        placeholder="+91 98931 30360"
                        value={displayPhone}
                        onChange={(e) => setDisplayPhone(e.target.value)}
                        className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#6E56CF]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#18181B] mb-1">
                        Webhook Verify Token
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          placeholder="waba_verify_..."
                          value={verifyToken}
                          onChange={(e) => setVerifyToken(e.target.value)}
                          className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#6E56CF]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setVerifyToken(
                              `waba_${Math.random().toString(36).slice(2, 12)}`
                            )
                          }
                          className="px-3 py-2 rounded-xl border border-[#EAECF0] text-xs font-medium text-[#6E56CF] hover:bg-[#F3F0FF] cursor-pointer shrink-0"
                        >
                          Generate
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#18181B] mb-1">
                        Meta Webhook Callback URL
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          readOnly
                          value={`/api/webhook/whatsapp?workspace=${workspace.slug}`}
                          className="w-full rounded-xl border border-[#EAECF0] bg-[#F9FAFB] px-3 py-2 text-xs font-mono text-[#6B7280]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const fullUrl =
                              typeof window !== "undefined"
                                ? `${window.location.origin}/api/webhook/whatsapp?workspace=${workspace.slug}`
                                : `/api/webhook/whatsapp?workspace=${workspace.slug}`;
                            void navigator.clipboard.writeText(fullUrl);
                            setCopiedWebhook(true);
                            setTimeout(() => setCopiedWebhook(false), 2000);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#EAECF0] text-xs font-medium text-[#4B5563] hover:bg-[#F9FAFB] cursor-pointer shrink-0"
                        >
                          {copiedWebhook ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[#2E9E76]" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copy
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-2">
                    <button
                      type="submit"
                      disabled={savingWaba}
                      className="rounded-full bg-[#6E56CF] hover:bg-[#5E46BE] text-white text-xs font-medium px-4 py-2 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {savingWaba ? "Saving…" : "Save WABA Config"}
                    </button>

                    <button
                      type="button"
                      disabled={testingWaba}
                      onClick={handleTestWabaConnection}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-xs font-medium text-[#18181B] px-4 py-2 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <Wifi className="w-3.5 h-3.5 text-[#6E56CF]" />
                      {testingWaba ? "Testing…" : "Test Connection"}
                    </button>

                    <button
                      type="button"
                      disabled={syncingTemplates}
                      onClick={handleSyncWabaTemplates}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-xs font-medium text-[#18181B] px-4 py-2 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 text-[#6E56CF] ${
                          syncingTemplates ? "animate-spin" : ""
                        }`}
                      />
                      {syncingTemplates ? "Syncing…" : "Sync Templates"}
                    </button>
                  </div>
                </form>

                {syncedTemplates.length > 0 && (
                  <div className="rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-4 space-y-2">
                    <p className="text-xs font-medium text-[#18181B]">
                      Synced Meta Templates ({syncedTemplates.length})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {syncedTemplates.map((tpl) => (
                        <span
                          key={tpl.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-[#EAECF0] text-[11px] font-mono text-[#18181B]"
                        >
                          <span>{tpl.name}</span>
                          <span className="text-[10px] text-[#2E9E76]">
                            {tpl.status}
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}
        </main>
      </div>

      {/* Audit Log JSON Diff Modal */}
      {selectedAuditLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/25 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-[#EAECF0] shadow-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#F2F4F7] flex items-center justify-between">
              <div>
                <h3 className="text-[15px] font-medium text-[#18181B]">
                  Audit Log Diff · {selectedAuditLog.action}
                </h3>
                <p className="text-xs text-[#6B7280]">
                  {selectedAuditLog.summary}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAuditLog(null)}
                className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-[#18181B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <pre className="rounded-xl bg-[#F9FAFB] border border-[#EAECF0] p-3.5 text-[11px] font-mono text-[#18181B] overflow-x-auto max-h-80">
                {JSON.stringify(selectedAuditLog.metadata_json, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* Update Status Details Modal */}
      {editingAppt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/25 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-[#EAECF0] shadow-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#F2F4F7] flex items-center justify-between">
              <div>
                <h3 className="text-[15px] font-medium text-[#18181B]">
                  Update Appointment Status
                </h3>
                <p className="text-xs text-[#6B7280]">
                  {editingAppt.patient_name} · {editingAppt.workspace_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingAppt(null)}
                className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-[#18181B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveStatusUpdate} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#18181B] mb-1">
                  New Status (Emits <code>status:{nextStatus}</code>)
                </label>
                <select
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value)}
                  className="w-full rounded-xl border border-[#EAECF0] bg-white px-3 py-2 text-xs font-medium text-[#18181B]"
                >
                  {statuses.map((st) => (
                    <option key={st.id} value={st.key}>
                      {st.label} ({st.key})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#18181B] mb-1">
                    Service Name (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Dental Implant"
                    value={serviceName}
                    onChange={(e) => setServiceName(e.target.value)}
                    className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#18181B] mb-1">
                    Payment Amount ₹ (Optional)
                  </label>
                  <input
                    type="number"
                    placeholder="e.g. 15000"
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value)}
                    className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#18181B] mb-1">
                  Audit Note (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Purchased implant package"
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs"
                />
              </div>

              {editingAppt.statusLogs.length > 0 && (
                <div className="rounded-xl bg-[#F9FAFB] border border-[#EAECF0] p-3 space-y-1.5 max-h-32 overflow-y-auto">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-[#9CA3AF]">
                    Status Audit History
                  </p>
                  {editingAppt.statusLogs.map((log) => (
                    <div
                      key={log.id}
                      className="text-[11px] text-[#18181B] flex items-center justify-between gap-2"
                    >
                      <span>
                        {log.old_status ?? "—"} →{" "}
                        <span className="font-medium">{log.new_status}</span>
                        {log.service_name ? ` (${log.service_name})` : ""}
                      </span>
                      <span className="text-[10px] text-[#9CA3AF]">
                        {new Date(log.created_at).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingAppt(null)}
                  className="px-4 py-2 rounded-full text-xs font-medium text-[#6B7280] hover:bg-[#F9FAFB] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updatingStatus}
                  className="px-4 py-2 rounded-full text-xs font-medium text-white bg-[#6E56CF] hover:bg-[#5E46BE] cursor-pointer disabled:opacity-60"
                >
                  {updatingStatus ? "Saving…" : "Save & Trigger Flow"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Custom Status Modal (Auto-bound to current workspace) */}
      {newStatusModalOpen && workspace && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/25 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#EAECF0] shadow-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#F2F4F7] flex items-center justify-between">
              <div>
                <h3 className="text-[15px] font-medium text-[#18181B]">
                  + Add Custom Status
                </h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Adding status for:{" "}
                  <span className="font-medium text-[#6E56CF]">
                    {workspace.name}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNewStatusModalOpen(false)}
                className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-[#18181B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateStatus} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[#18181B] mb-1">
                  Status Label
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Follow-Up Scheduled"
                  value={newStatusLabel}
                  onChange={(e) => setNewStatusLabel(e.target.value)}
                  className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs focus:outline-none focus:border-[#6E56CF]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#18181B] mb-1">
                  Pastel Color
                </label>
                <select
                  value={newStatusColor}
                  onChange={(e) =>
                    setNewStatusColor(e.target.value as StatusItem["color"])
                  }
                  className="w-full rounded-xl border border-[#EAECF0] bg-white px-3 py-2 text-xs"
                >
                  <option value="purple">Lavender (#6E56CF)</option>
                  <option value="emerald">Soft Emerald (#2E9E76)</option>
                  <option value="blue">Soft Slate Blue (#8BA4F9)</option>
                  <option value="amber">Warm Sand (#E8C284)</option>
                  <option value="rose">Muted Coral (#D96A6A)</option>
                  <option value="slate">Neutral Slate</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#18181B] mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  placeholder="When should this status be used?"
                  value={newStatusDesc}
                  onChange={(e) => setNewStatusDesc(e.target.value)}
                  className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setNewStatusModalOpen(false)}
                  className="px-4 py-2 rounded-full text-xs font-medium text-[#6B7280] hover:bg-[#F9FAFB] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingStatus}
                  className="px-4 py-2 rounded-full text-xs font-medium text-white bg-[#6E56CF] hover:bg-[#5E46BE] cursor-pointer disabled:opacity-60"
                >
                  {creatingStatus ? "Creating…" : "Create Status"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Data Upload Modal */}
      {bulkUploadModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/25 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-[#EAECF0] shadow-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#F2F4F7] flex items-center justify-between">
              <h3 className="text-[15px] font-medium text-[#18181B]">
                Bulk Data Upload · {workspace?.name ?? slug}
              </h3>
              <button
                type="button"
                onClick={() => setBulkUploadModalOpen(false)}
                className="p-1 text-[#9CA3AF] hover:text-[#18181B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={handleSubmitBulkUpload}
              className="p-5 space-y-4 text-xs"
            >
              <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F9FAFB] border border-[#EAECF0] p-3">
                <div>
                  <p className="font-medium text-[#18181B]">
                    Need the exact format?
                  </p>
                  <p className="text-[11px] text-[#6B7280] mt-0.5">
                    3 columns: <code className="font-mono">Name</code>,{" "}
                    <code className="font-mono">WhatsApp Number</code>,{" "}
                    <code className="font-mono">Email ID</code>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={downloadBulkUploadSampleXlsx}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#E4DDFF] bg-[#F3F0FF] hover:bg-[#EAE4FF] text-[#6E56CF] px-3 py-1.5 text-[11px] font-medium cursor-pointer shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Sample Excel (.xlsx)
                </button>
              </div>

              <div>
                <label className="block font-medium text-[#6B7280] mb-1.5">
                  Upload CSV or Excel (.xlsx) File
                </label>
                <input
                  type="file"
                  required
                  accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  onChange={(e) => setBulkFile(e.target.files?.[0] ?? null)}
                  className="w-full rounded-xl border border-[#EAECF0] bg-[#F9FAFB] px-3 py-2 text-xs"
                />
                <p className="text-[11px] text-[#9CA3AF] mt-2">
                  Exact 3-field deduplication: rows are skipped only when Name +
                  WhatsApp Number + Email ID all match.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBulkUploadModalOpen(false)}
                  className="px-4 py-2 rounded-full text-xs font-medium text-[#6B7280] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploadingBulk}
                  className="px-4 py-2 rounded-full text-xs font-medium text-white bg-[#6E56CF] hover:bg-[#5E46BE] cursor-pointer disabled:opacity-60"
                >
                  {uploadingBulk ? "Uploading…" : "Import Leads"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
