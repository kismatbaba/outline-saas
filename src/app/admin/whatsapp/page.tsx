"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Edit3,
  FileText,
  GitBranch,
  LayoutGrid,
  ListChecks,
  Loader2,
  Maximize2,
  Menu as MenuIcon,
  MessageCircle,
  MessageSquare,
  Minus,
  PanelLeft,
  PanelLeftClose,
  Plus,
  RefreshCw,
  Save,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Trash2,
  User,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import { WhatsAppTemplateItem, WaTemplateStatus } from "@/lib/slots";
import { CreateTemplateModal } from "@/components/admin/CreateTemplateModal";
import {
  CampaignTrackerCard,
  TrackerCampaign,
} from "@/components/admin/CampaignTrackerCard";
import {
  CanvasEdgeConfig,
  FlowCanvas,
} from "@/components/admin/FlowCanvas";

type DripTriggerEvent =
  | "BOOKING_CREATED"
  | "BEFORE_APPOINTMENT"
  | "STATUS_COMPLETED"
  | "STATUS_NO_SHOW"
  | "STATUS_CANCELLED"
  | "PATIENT_KEYWORD"
  | "MANUAL"
  | "booking_created"
  | "pre_appointment"
  | "completed"
  | "no_show"
  | "menu"
  | "custom";

type CanonicalTriggerEvent =
  | "BOOKING_CREATED"
  | "BEFORE_APPOINTMENT"
  | "STATUS_COMPLETED"
  | "STATUS_NO_SHOW"
  | "STATUS_CANCELLED"
  | "PATIENT_KEYWORD"
  | "MANUAL";

type TimingMode =
  | "IMMEDIATE"
  | "AFTER_PARENT"
  | "DELAY_AFTER_TRIGGER"
  | "BEFORE_APPOINTMENT"
  | "FIXED_DATETIME";
type SendWindowMode = "ANYTIME" | "QUIET_HOURS_9AM_9PM";
type TriggerType = "EVENT" | "TIME" | "OPTION_REPLY";

interface FlowEventUI {
  id: string;
  key: string;
  label: string;
  description?: string | null;
  is_system: boolean;
  created_at: string;
}

function createClientStepId(): string {
  return `step_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

type FlowCategoryType =
  | "welcome"
  | "message"
  | "participation"
  | "menu"
  | "custom";

type VariableFieldKey =
  | "patient_name"
  | "patient_phone"
  | "patient_email"
  | "appointment_date"
  | "slot_time"
  | "clinic_name"
  | "doctor_name"
  | "referral_code";

interface MenuShortcutItem {
  id: string;
  label: string;
  targetFlowId: string;
}

interface StepStats {
  sent: number;
  delivered: number;
  read: number;
  failed: number;
}

interface BranchOptionConfig {
  key: string;
  label: string;
}

interface FlowStepUI {
  id: string;
  flow_id: string;
  step_order: number;
  node_type?: "TRIGGER" | "MESSAGE" | "CHOICE" | "TIME" | "END" | "BRANCH";
  trigger_type?: TriggerType | null;
  event_key?: string | null;
  keyword?: string | null;
  fixed_datetime?: string | null;
  prompt_text?: string | null;
  parent_step_id?: string | null;
  branch_key?: string | null;
  branch_options?: BranchOptionConfig[];
  template_name: string;
  delay_value: number;
  delay_unit: "minutes" | "hours" | "days";
  timing_direction: "immediate" | "before" | "after";
  timing_mode?: TimingMode;
  send_window?: SendWindowMode;
  recipient_type: "PATIENT" | "DOCTOR" | "CUSTOMER" | "ALERT";
  variable_mappings: Record<string, VariableFieldKey>;
  position_x?: number | null;
  position_y?: number | null;
  enabled: boolean;
  created_at: string;
  stats?: StepStats;
}

interface DripFlowUI {
  id: string;
  trigger_event: DripTriggerEvent;
  trigger_config?: {
    keyword?: string;
    eventKey?: string;
    triggerType?: TriggerType;
    published?: boolean;
  };
  trigger_x?: number | null;
  trigger_y?: number | null;
  flow_edges?: CanvasEdgeConfig[];
  flow_type?: FlowCategoryType;
  name: string;
  description?: string | null;
  is_core?: boolean;
  menu_shortcuts?: MenuShortcutItem[];
  enabled: boolean;
  steps: FlowStepUI[];
  created_at: string;
}

interface ServerQueueItem {
  id: string;
  appointment_id: string;
  drip_step_id?: string | null;
  recipient_type?: "PATIENT" | "DOCTOR";
  patient_name?: string;
  phone: string;
  template_name: string;
  template_params: string[];
  scheduled_at: string;
  status: "pending" | "sent" | "cancelled" | "failed";
  delivery_status?: "sent" | "delivered" | "read" | "failed" | null;
  meta_message_id?: string | null;
  error_message: string | null;
  created_at: string;
}

interface ServerSettingsResponse {
  demoMode: boolean;
  connected: boolean;
  hasAccessToken: boolean;
  apiVersion: string;
  appId?: string;
  wabaId: string;
  phoneNumberId: string;
  doctorAlertNumber: string;
  defaultCountryCode: string;
}

interface MetaErrorBanner {
  code?: number;
  subcode?: number;
  fbtraceId?: string;
  message: string;
  details?: string;
}

interface DebugTokenResult {
  ok: boolean;
  is_valid: boolean;
  app_id: string | null;
  expected_app_id?: string | null;
  waba_id_present: boolean;
  phone_id_present: boolean;
  token_prefix: string | null;
  error?: string;
  errorCode?: number;
  fbtraceId?: string;
}

const VARIABLE_OPTIONS: { value: VariableFieldKey; label: string }[] = [
  { value: "patient_name", label: "Patient Name" },
  { value: "patient_phone", label: "Patient Phone" },
  { value: "patient_email", label: "Patient Email" },
  { value: "appointment_date", label: "Appointment Date" },
  { value: "slot_time", label: "Slot Time" },
  { value: "clinic_name", label: "Clinic Name" },
  { value: "doctor_name", label: "Doctor Name" },
  { value: "referral_code", label: "VIP Referral Code" },
];

const QUEUE_STATUS_STYLES: Record<ServerQueueItem["status"], string> = {
  pending: "bg-amber-50 text-amber-700 border-amber-200/80",
  sent: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
  cancelled: "bg-slate-100 text-slate-500 border-slate-200",
  failed: "bg-rose-50 text-rose-700 border-rose-200/80",
};

const TEMPLATE_STATUS_STYLES: Record<WaTemplateStatus, string> = {
  APPROVED: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
  PENDING: "bg-amber-50 text-amber-700 border-amber-200/80",
  REJECTED: "bg-rose-50 text-rose-700 border-rose-200/80",
};

function extractBodyVariables(body: string): string[] {
  const matches = body.match(/\{\{(\d+)\}\}/g) ?? [];
  return Array.from(new Set(matches.map((m) => m.replace(/[{}]/g, "")))).sort(
    (a, b) => Number(a) - Number(b)
  );
}

const TRIGGER_OPTIONS: {
  value: CanonicalTriggerEvent;
  label: string;
  description: string;
}[] = [
  {
    value: "BOOKING_CREATED",
    label: "Appointment Booked",
    description: "When a patient or walk-in books an appointment",
  },
  {
    value: "BEFORE_APPOINTMENT",
    label: "Before Appointment",
    description: "Relative to the scheduled appointment date/time",
  },
  {
    value: "STATUS_COMPLETED",
    label: "Status: Completed",
    description: "When an appointment is marked Completed",
  },
  {
    value: "STATUS_NO_SHOW",
    label: "Status: No-Show",
    description: "When an appointment is marked No-Show",
  },
  {
    value: "STATUS_CANCELLED",
    label: "Status: Cancelled",
    description: "When an appointment is marked Cancelled",
  },
  {
    value: "PATIENT_KEYWORD",
    label: "Patient Keyword Reply",
    description: "When a patient replies a keyword (e.g., MENU, BOOK, START)",
  },
  {
    value: "MANUAL",
    label: "Manual / Menu Shortcut",
    description: "Triggered manually from CRM or a Menu shortcut",
  },
];

function normalizeUiTriggerEvent(raw?: string): CanonicalTriggerEvent {
  switch (raw) {
    case "BOOKING_CREATED":
    case "booking_created":
      return "BOOKING_CREATED";
    case "BEFORE_APPOINTMENT":
    case "pre_appointment":
      return "BEFORE_APPOINTMENT";
    case "STATUS_COMPLETED":
    case "completed":
      return "STATUS_COMPLETED";
    case "STATUS_NO_SHOW":
    case "no_show":
      return "STATUS_NO_SHOW";
    case "STATUS_CANCELLED":
    case "cancelled":
      return "STATUS_CANCELLED";
    case "PATIENT_KEYWORD":
      return "PATIENT_KEYWORD";
    default:
      return "MANUAL";
  }
}

function getEffectiveTimingMode(step: FlowStepUI): TimingMode {
  if (step.timing_mode) return step.timing_mode;
  if (step.timing_direction === "before") return "BEFORE_APPOINTMENT";
  if (step.timing_direction === "after") return "DELAY_AFTER_TRIGGER";
  return "IMMEDIATE";
}

function formatTimingBadge(step: FlowStepUI, flow?: DripFlowUI): string {
  const mode = getEffectiveTimingMode(step);
  const canonicalTrigger = normalizeUiTriggerEvent(flow?.trigger_event);
  if (mode === "FIXED_DATETIME" && step.fixed_datetime) {
    return `📅 ${step.fixed_datetime.replace("T", " ")} IST`;
  }
  if (mode === "IMMEDIATE" || step.delay_value === 0) {
    if (
      canonicalTrigger === "PATIENT_KEYWORD" &&
      flow?.trigger_config?.keyword?.trim()
    ) {
      const firstKw = flow.trigger_config.keyword.split(",")[0]?.trim();
      return `💬 On reply: "${firstKw}"`;
    }
    return "⚡ Immediately";
  }
  const unitShort =
    step.delay_unit === "minutes"
      ? "m"
      : step.delay_unit === "hours"
        ? "h"
        : " days";
  if (mode === "BEFORE_APPOINTMENT") {
    return `⏰ T-${step.delay_value}${unitShort}`;
  }
  return `📅 +${step.delay_value}${unitShort} after ${
    canonicalTrigger === "STATUS_COMPLETED" ||
    canonicalTrigger === "STATUS_NO_SHOW"
      ? "visit"
      : "parent"
  }`;
}

function getTriggerBadgeLabel(
  flow: DripFlowUI,
  flowEvents: FlowEventUI[] = []
): string {
  const triggerType = flow.trigger_config?.triggerType;
  if (triggerType === "OPTION_REPLY") {
    return flow.trigger_config?.keyword?.trim()
      ? `Reply "${flow.trigger_config.keyword.trim()}"`
      : "Patient Keyword Reply";
  }
  if (triggerType === "TIME") {
    return "Time / T-Minus Schedule";
  }

  const rawKey = flow.trigger_config?.eventKey || flow.trigger_event;
  const matchedEvent = flowEvents.find((e) => e.key === rawKey);
  if (matchedEvent) {
    return `Event: ${matchedEvent.label}`;
  }

  const canonical = normalizeUiTriggerEvent(rawKey);
  switch (canonical) {
    case "BOOKING_CREATED":
      return "Event: Appointment Booked";
    case "BEFORE_APPOINTMENT":
      return "Time: Before Appointment";
    case "STATUS_COMPLETED":
      return "Event: Appointment Completed";
    case "STATUS_NO_SHOW":
      return "Event: No-Show";
    case "STATUS_CANCELLED":
      return "Event: Appointment Cancelled";
    case "PATIENT_KEYWORD":
      return flow.trigger_config?.keyword?.trim()
        ? `Reply "${flow.trigger_config.keyword.trim()}"`
        : "Patient Keyword Reply";
    case "MANUAL":
    default:
      return flow.flow_type === "menu"
        ? "Patient Taps Menu Item"
        : `Event: ${rawKey}`;
  }
}

function getTriggerSubtitle(
  flow: DripFlowUI,
  flowEvents: FlowEventUI[] = []
): string {
  const rawKey = flow.trigger_config?.eventKey || flow.trigger_event;
  const matchedEvent = flowEvents.find((e) => e.key === rawKey);
  if (matchedEvent?.description) {
    return matchedEvent.description;
  }
  if (matchedEvent) {
    return `Event key: ${matchedEvent.key}`;
  }
  const legacyOpt = TRIGGER_OPTIONS.find(
    (o) => o.value === normalizeUiTriggerEvent(rawKey)
  );
  return legacyOpt?.description ?? "Automated workflow trigger";
}

function getFlowIcon(flow: DripFlowUI) {
  switch (flow.flow_type) {
    case "welcome":
      return Zap;
    case "message":
      return MessageSquare;
    case "participation":
      return GitBranch;
    case "menu":
      return MenuIcon;
    default:
      return Sparkles;
  }
}

export default function AdminWhatsAppPage() {
  const [activeTab, setActiveTab] = useState<
    "flows" | "tracker" | "templates"
  >("flows");
  const [settingsDrawerOpen, setSettingsDrawerOpen] = useState(false);
  const [toolMode, setToolMode] = useState<"select" | "pan">("select");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [undoStack, setUndoStack] = useState<DripFlowUI[]>([]);
  const [redoStack, setRedoStack] = useState<DripFlowUI[]>([]);

  const [settings, setSettings] = useState<ServerSettingsResponse>({
    demoMode: true,
    connected: false,
    hasAccessToken: false,
    apiVersion: "v25.0",
    wabaId: "",
    phoneNumberId: "",
    doctorAlertNumber: "919893130360",
    defaultCountryCode: "+91",
  });

  const [templates, setTemplates] = useState<WhatsAppTemplateItem[]>([]);
  const [flowEvents, setFlowEvents] = useState<FlowEventUI[]>([]);
  const [eventsModalOpen, setEventsModalOpen] = useState(false);
  const [newEventLabel, setNewEventLabel] = useState("");
  const [newEventDescription, setNewEventDescription] = useState("");
  const [flows, setFlows] = useState<DripFlowUI[]>([]);
  const [selectedFlowId, setSelectedFlowId] = useState<string>(
    "flow_booking_created"
  );
  const [expandedStepId, setExpandedStepId] = useState<string | null>(null);
  const [newFlowModalOpen, setNewFlowModalOpen] = useState(false);
  const [newFlowName, setNewFlowName] = useState("");
  const [renamingFlowId, setRenamingFlowId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const [queue, setQueue] = useState<ServerQueueItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<
    "all" | ServerQueueItem["status"]
  >("all");
  const [trackerCampaigns, setTrackerCampaigns] = useState<TrackerCampaign[]>(
    []
  );
  const [trackerFilter, setTrackerFilter] = useState<
    "all" | "pending_left" | "completed_all" | "has_failed"
  >("all");

  const [isLoadingInitial, setIsLoadingInitial] = useState(true);
  const [isSyncingTemplates, setIsSyncingTemplates] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [saveStatus, setSaveStatus] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [lastFailedFlow, setLastFailedFlow] = useState<DripFlowUI | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isDebugging, setIsDebugging] = useState(false);
  const [debugResult, setDebugResult] = useState<DebugTokenResult | null>(null);
  const [actionQueueId, setActionQueueId] = useState<string | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [userRole, setUserRole] = useState<string>("ADMIN");

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [metaError, setMetaError] = useState<MetaErrorBanner | null>(null);

  // Add Step / Branch Chooser + Canvas Zoom & Pan
  const [addChooserTarget, setAddChooserTarget] = useState<{
    insertIndex: number;
    parentStepId?: string | null;
    branchKey?: string | null;
    recipientType?: "PATIENT" | "DOCTOR";
  } | null>(null);
  const [flowsSidebarOpen, setFlowsSidebarOpen] = useState(true);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [isTriggerDrawerOpen, setIsTriggerDrawerOpen] = useState(false);
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{
    clientX: number;
    clientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const clampZoom = useCallback((val: number) => {
    return Math.min(1.5, Math.max(0.4, Math.round(val * 100) / 100));
  }, []);

  const handleResetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => setToastMessage(null), 3200);
  }, []);

  const fetchTemplates = useCallback(async (wabaId?: string) => {
    const qs = wabaId?.trim()
      ? `?wabaId=${encodeURIComponent(wabaId.trim())}`
      : "";
    const res = await fetch(`/api/whatsapp/templates${qs}`, {
      cache: "no-store",
    });
    const data = (await res.json()) as {
      mode?: string;
      templates?: WhatsAppTemplateItem[];
      error?: string;
      errorCode?: number;
      errorSubcode?: number;
      fbtraceId?: string;
      errorDetails?: string;
    };
    if (!res.ok) {
      setMetaError({
        code: data.errorCode,
        subcode: data.errorSubcode,
        fbtraceId: data.fbtraceId,
        message: data.error ?? "Failed to load templates from Meta.",
        details: data.errorDetails,
      });
      return [];
    }
    const list = Array.isArray(data.templates) ? data.templates : [];
    setTemplates(list);
    return list;
  }, []);

  const fetchFlows = useCallback(async () => {
    const res = await fetch("/api/whatsapp/flows", { cache: "no-store" });
    const data = (await res.json()) as { flows?: DripFlowUI[] };
    if (res.ok && Array.isArray(data.flows)) {
      setFlows(data.flows);
    }
  }, []);

  const fetchQueue = useCallback(async () => {
    const res = await fetch("/api/whatsapp/queue", { cache: "no-store" });
    const data = (await res.json()) as { queue?: ServerQueueItem[] };
    if (res.ok && Array.isArray(data.queue)) {
      setQueue(data.queue);
    }
  }, []);

  const fetchTracker = useCallback(async () => {
    const res = await fetch("/api/whatsapp/tracker", { cache: "no-store" });
    const data = (await res.json()) as { campaigns?: TrackerCampaign[] };
    if (res.ok && Array.isArray(data.campaigns)) {
      setTrackerCampaigns(data.campaigns);
    }
  }, []);

  const fetchEvents = useCallback(async () => {
    const res = await fetch("/api/whatsapp/events", { cache: "no-store" });
    const data = (await res.json()) as { events?: FlowEventUI[] };
    if (res.ok && Array.isArray(data.events)) {
      setFlowEvents(data.events);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const settingsRes = await fetch("/api/whatsapp/settings", {
          cache: "no-store",
        });
        const meRes = await fetch("/api/auth/me", { cache: "no-store" }).catch(
          () => null
        );
        if (meRes && meRes.ok) {
          const meData = (await meRes.json()) as {
            user?: { role?: string } | null;
          };
          if (active && meData.user?.role) {
            setUserRole(meData.user.role);
          }
        }
        const settingsData =
          (await settingsRes.json()) as ServerSettingsResponse;
        if (active) {
          setSettings(settingsData);
        }
        await Promise.all([
          fetchTemplates(settingsData.wabaId),
          fetchFlows(),
          fetchQueue(),
          fetchTracker(),
          fetchEvents(),
        ]);
      } catch {
        if (active) {
          setMetaError({
            message: "Failed to load WhatsApp CRM data from server.",
          });
        }
      } finally {
        if (active) setIsLoadingInitial(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchTemplates, fetchFlows, fetchQueue, fetchTracker]);

  const approvedTemplates = useMemo(
    () => templates.filter((t) => t.status === "APPROVED"),
    [templates]
  );

  const coreFlows = useMemo(
    () => flows.filter((f) => f.is_core !== false && f.flow_type !== "custom"),
    [flows]
  );

  const customFlows = useMemo(
    () => flows.filter((f) => f.is_core === false || f.flow_type === "custom"),
    [flows]
  );

  const selectedFlow = useMemo(
    () => flows.find((f) => f.id === selectedFlowId) ?? flows[0] ?? null,
    [flows, selectedFlowId]
  );

  const filteredQueue = useMemo(() => {
    if (statusFilter === "all") return queue;
    return queue.filter((item) => item.status === statusFilter);
  }, [queue, statusFilter]);

  const filteredTrackerCampaigns = useMemo(() => {
    if (trackerFilter === "pending_left") {
      return trackerCampaigns.filter((c) => c.summary.pendingCount > 0);
    }
    if (trackerFilter === "completed_all") {
      return trackerCampaigns.filter(
        (c) =>
          c.steps.length > 0 &&
          c.summary.pendingCount === 0 &&
          c.summary.failedCount === 0
      );
    }
    if (trackerFilter === "has_failed") {
      return trackerCampaigns.filter((c) => c.summary.failedCount > 0);
    }
    return trackerCampaigns;
  }, [trackerCampaigns, trackerFilter]);

  const queueCounts = useMemo(() => {
    return {
      pending: queue.filter((q) => q.status === "pending").length,
      sent: queue.filter((q) => q.status === "sent").length,
      failed: queue.filter((q) => q.status === "failed").length,
      cancelled: queue.filter((q) => q.status === "cancelled").length,
    };
  }, [queue]);

  /* --- Meta Settings & Diagnostics --- */

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingSettings(true);
    setMetaError(null);
    try {
      const res = await fetch("/api/whatsapp/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        settings?: ServerSettingsResponse;
        error?: string;
      };
      if (!res.ok || !data.settings) {
        setMetaError({ message: data.error ?? "Failed to save settings." });
      } else {
        setSettings(data.settings);
        setSettingsDrawerOpen(false);
        showToast("Meta API & Numbers settings saved.");
      }
    } catch {
      setMetaError({ message: "Network error while saving settings." });
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleSyncTemplates = async () => {
    setIsSyncingTemplates(true);
    setMetaError(null);
    try {
      const list = await fetchTemplates(settings.wabaId);
      showToast(`Synced ${list.length} templates from Meta Cloud API.`);
    } finally {
      setIsSyncingTemplates(false);
    }
  };

  const handleDebugToken = async () => {
    setIsDebugging(true);
    setMetaError(null);
    try {
      const res = await fetch("/api/whatsapp/debug", { cache: "no-store" });
      const data = (await res.json()) as DebugTokenResult;
      setDebugResult(data);
      if (!res.ok || !data.ok) {
        setMetaError({
          code: data.errorCode,
          fbtraceId: data.fbtraceId,
          message: data.error ?? "Token verification failed.",
        });
      }
    } catch {
      setMetaError({ message: "Network error while running debug_token." });
    } finally {
      setIsDebugging(false);
    }
  };

  /* --- Auto-Save (500ms Debounced) --- */

  const persistFlowNow = useCallback(
    async (flowToSave: DripFlowUI) => {
      setSaveStatus("saving");
      setLastFailedFlow(null);
      setSaveError(null);
      try {
        const res = await fetch("/api/whatsapp/flows", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            flowId: flowToSave.id,
            triggerEvent: flowToSave.trigger_event,
            triggerConfig: flowToSave.trigger_config ?? {},
            triggerX: flowToSave.trigger_x ?? null,
            triggerY: flowToSave.trigger_y ?? null,
            flowEdges: flowToSave.flow_edges ?? [],
            name: flowToSave.name,
            enabled: flowToSave.enabled,
            menuShortcuts: flowToSave.menu_shortcuts ?? [],
            steps: flowToSave.steps,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
        };
        if (!res.ok || !data.ok) {
          const errMsg = data.error ?? `Save failed (HTTP ${res.status})`;
          setSaveStatus("error");
          setSaveError(errMsg);
          setLastFailedFlow(flowToSave);
          showToast(errMsg);
        } else {
          setSaveStatus("saved");
          setSaveError(null);
          setLastSavedAt(
            new Intl.DateTimeFormat("en-IN", {
              hour: "numeric",
              minute: "2-digit",
              second: "2-digit",
              hour12: true,
            }).format(new Date())
          );
        }
      } catch (err) {
        const errMsg =
          err instanceof Error ? err.message : "Network error while saving flow.";
        setSaveStatus("error");
        setSaveError(errMsg);
        setLastFailedFlow(flowToSave);
        showToast(errMsg);
      }
    },
    [showToast]
  );

  const scheduleAutoSave = useCallback(
    (updatedFlow: DripFlowUI) => {
      setSaveStatus("saving");
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
      autoSaveTimerRef.current = setTimeout(() => {
        void persistFlowNow(updatedFlow);
      }, 500);
    },
    [persistFlowNow]
  );

  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "v" || e.key === "V") setToolMode("select");
      if (e.key === "h" || e.key === "H") setToolMode("pan");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const updateFlowById = (
    flowId: string,
    updater: (flow: DripFlowUI) => DripFlowUI,
    recordHistory = true
  ) => {
    setFlows((prev) =>
      prev.map((f) => {
        if (f.id !== flowId) return f;
        if (recordHistory) {
          setUndoStack((u) => [...u.slice(-29), f]);
          setRedoStack([]);
        }
        const next = updater(f);
        scheduleAutoSave(next);
        return next;
      })
    );
  };

  const handleUndo = () => {
    if (!selectedFlow || undoStack.length === 0) return;
    const prevSnapshot = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, selectedFlow]);
    setFlows((prev) =>
      prev.map((f) => (f.id === selectedFlow.id ? prevSnapshot : f))
    );
    scheduleAutoSave(prevSnapshot);
  };

  const handleRedo = () => {
    if (!selectedFlow || redoStack.length === 0) return;
    const nextSnapshot = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, selectedFlow]);
    setFlows((prev) =>
      prev.map((f) => (f.id === selectedFlow.id ? nextSnapshot : f))
    );
    scheduleAutoSave(nextSnapshot);
  };

  /* --- Custom Flow CRUD --- */

  const handleCreateCustomFlow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newFlowName.trim().length < 2) return;
    try {
      const res = await fetch("/api/whatsapp/flows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_flow",
          name: newFlowName.trim(),
          flowType: "custom",
          triggerEvent: "custom",
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        id?: string;
        flows?: DripFlowUI[];
        error?: string;
      };
      if (res.ok && Array.isArray(data.flows)) {
        setFlows(data.flows);
        if (data.id) setSelectedFlowId(data.id);
        setNewFlowName("");
        setNewFlowModalOpen(false);
        showToast(`Created flow "${newFlowName.trim()}"`);
      } else {
        showToast(data.error ?? `Failed to create flow (HTTP ${res.status}).`);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Network error while creating flow."
      );
    }
  };

  const handleDuplicateFlow = async (flow: DripFlowUI) => {
    try {
      const res = await fetch("/api/whatsapp/flows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_flow",
          name: `${flow.name} (Copy)`,
          flowType: "custom",
          triggerEvent: "custom",
          duplicateFromFlowId: flow.id,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        id?: string;
        flows?: DripFlowUI[];
        error?: string;
      };
      if (res.ok && Array.isArray(data.flows)) {
        setFlows(data.flows);
        if (data.id) setSelectedFlowId(data.id);
        showToast(`Duplicated "${flow.name}"`);
      } else {
        showToast(data.error ?? `Failed to duplicate flow (HTTP ${res.status}).`);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Network error while duplicating flow."
      );
    }
  };

  const handleDeleteCustomFlow = async (flowId: string) => {
    try {
      const res = await fetch(
        `/api/whatsapp/flows?flowId=${encodeURIComponent(flowId)}`,
        { method: "DELETE" }
      );
      const data = (await res.json().catch(() => ({}))) as {
        flows?: DripFlowUI[];
        error?: string;
      };
      if (res.ok && Array.isArray(data.flows)) {
        setFlows(data.flows);
        if (selectedFlowId === flowId) {
          setSelectedFlowId(data.flows[0]?.id ?? "flow_booking_created");
        }
        showToast("Deleted custom flow.");
      } else {
        showToast(data.error ?? `Failed to delete flow (HTTP ${res.status}).`);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Network error while deleting flow."
      );
    }
  };

  /* --- Step & Branch Node Actions (Add / Insert / Reorder / Edit / Delete) --- */

  const buildNewStep = (
    order: number,
    options?: {
      nodeType?: "MESSAGE" | "BRANCH";
      parentStepId?: string | null;
      branchKey?: string | null;
      recipientType?: "PATIENT" | "DOCTOR";
    }
  ): FlowStepUI | null => {
    if (!selectedFlow || approvedTemplates.length === 0) return null;
    const recipientType = options?.recipientType ?? "PATIENT";
    const defaultTpl =
      recipientType === "DOCTOR"
        ? (approvedTemplates.find((t) =>
            t.name.toLowerCase().includes("doctor")
          ) ?? approvedTemplates[0])
        : (approvedTemplates.find(
            (t) => !t.name.toLowerCase().includes("doctor")
          ) ?? approvedTemplates[0]);

    const vars = extractBodyVariables(defaultTpl.body);
    const defaultMappings: Record<string, VariableFieldKey> = {};
    const defaultsOrder: VariableFieldKey[] = [
      "patient_name",
      "appointment_date",
      "slot_time",
      "clinic_name",
      "patient_phone",
    ];
    vars.forEach((v, idx) => {
      defaultMappings[v] = defaultsOrder[idx] ?? "patient_name";
    });

    const nodeType = options?.nodeType ?? "MESSAGE";

    return {
      id: createClientStepId(),
      flow_id: selectedFlow.id,
      step_order: order,
      node_type: nodeType,
      parent_step_id: options?.parentStepId ?? null,
      branch_key: options?.branchKey ?? null,
      branch_options:
        nodeType === "BRANCH"
          ? [
              { key: "A", label: "Option A: Confirm Visit" },
              { key: "B", label: "Option B: Reschedule" },
            ]
          : [],
      template_name: defaultTpl.name,
      delay_value:
        selectedFlow.trigger_event === "booking_created" &&
        !options?.parentStepId
          ? 0
          : 1,
      delay_unit:
        selectedFlow.trigger_event === "booking_created" ? "minutes" : "hours",
      timing_direction:
        selectedFlow.trigger_event === "booking_created" &&
        !options?.parentStepId
          ? "immediate"
          : selectedFlow.trigger_event === "pre_appointment"
            ? "before"
            : "after",
      recipient_type: recipientType,
      variable_mappings: defaultMappings,
      enabled: true,
      created_at: new Date().toISOString(),
      stats: { sent: 0, delivered: 0, read: 0, failed: 0 },
    };
  };

  const handleInsertStepAt = (
    insertIndex: number,
    options?: {
      nodeType?: "MESSAGE" | "BRANCH";
      parentStepId?: string | null;
      branchKey?: string | null;
      recipientType?: "PATIENT" | "DOCTOR";
    }
  ) => {
    if (!selectedFlow) return;
    const newStep = buildNewStep(insertIndex + 1, options);
    if (!newStep) return;

    updateFlowById(selectedFlow.id, (f) => {
      if (options?.parentStepId && options?.branchKey) {
        const siblings = f.steps.filter(
          (s) =>
            s.parent_step_id === options.parentStepId &&
            s.branch_key === options.branchKey
        );
        const others = f.steps.filter(
          (s) =>
            !(
              s.parent_step_id === options.parentStepId &&
              s.branch_key === options.branchKey
            )
        );
        const nextSiblings = [...siblings];
        nextSiblings.splice(insertIndex, 0, newStep);
        const merged = [...others, ...nextSiblings];
        return {
          ...f,
          steps: merged.map((s, idx) => ({ ...s, step_order: idx + 1 })),
        };
      }

      const laneRecipient = options?.recipientType ?? "PATIENT";
      const laneSteps = f.steps.filter(
        (s) =>
          !s.parent_step_id &&
          (laneRecipient === "DOCTOR"
            ? s.recipient_type === "DOCTOR"
            : s.recipient_type !== "DOCTOR")
      );
      const otherTopSteps = f.steps.filter(
        (s) =>
          !s.parent_step_id &&
          (laneRecipient === "DOCTOR"
            ? s.recipient_type !== "DOCTOR"
            : s.recipient_type === "DOCTOR")
      );
      const branchChildren = f.steps.filter((s) => Boolean(s.parent_step_id));
      const nextLane = [...laneSteps];
      nextLane.splice(insertIndex, 0, newStep);
      const merged =
        laneRecipient === "DOCTOR"
          ? [...otherTopSteps, ...nextLane, ...branchChildren]
          : [...nextLane, ...otherTopSteps, ...branchChildren];
      return {
        ...f,
        steps: merged.map((s, idx) => ({ ...s, step_order: idx + 1 })),
      };
    });
    setExpandedStepId(newStep.id);
    setAddChooserTarget(null);
  };

  const handleStepChange = (stepId: string, patch: Partial<FlowStepUI>) => {
    if (!selectedFlow) return;
    updateFlowById(selectedFlow.id, (f) => ({
      ...f,
      steps: f.steps.map((s) => (s.id === stepId ? { ...s, ...patch } : s)),
    }));
  };

  const handleTemplateSelect = (stepId: string, templateName: string) => {
    if (!selectedFlow) return;
    const tpl = templates.find((t) => t.name === templateName);
    const vars = tpl ? extractBodyVariables(tpl.body) : [];
    const currentStep = selectedFlow.steps.find((s) => s.id === stepId);
    const nextMappings: Record<string, VariableFieldKey> = {};
    const defaultsOrder: VariableFieldKey[] = [
      "patient_name",
      "appointment_date",
      "slot_time",
      "clinic_name",
      "patient_phone",
    ];
    vars.forEach((v, idx) => {
      nextMappings[v] =
        currentStep?.variable_mappings[v] ??
        defaultsOrder[idx] ??
        "patient_name";
    });
    handleStepChange(stepId, {
      template_name: templateName,
      variable_mappings: nextMappings,
    });
  };

  const handleMoveStepInLane = (stepId: string, direction: -1 | 1) => {
    if (!selectedFlow) return;
    const step = selectedFlow.steps.find((s) => s.id === stepId);
    if (!step) return;
    const isDoctor = step.recipient_type === "DOCTOR";
    const laneSteps = selectedFlow.steps.filter(
      (s) =>
        !s.parent_step_id &&
        (isDoctor
          ? s.recipient_type === "DOCTOR"
          : s.recipient_type !== "DOCTOR")
    );
    const currentIndex = laneSteps.findIndex((s) => s.id === stepId);
    const target = currentIndex + direction;
    if (currentIndex < 0 || target < 0 || target >= laneSteps.length) return;

    const otherLaneSteps = selectedFlow.steps.filter(
      (s) =>
        !s.parent_step_id &&
        (isDoctor
          ? s.recipient_type !== "DOCTOR"
          : s.recipient_type === "DOCTOR")
    );
    const branchChildren = selectedFlow.steps.filter((s) =>
      Boolean(s.parent_step_id)
    );

    const reorderedLane = [...laneSteps];
    const [moved] = reorderedLane.splice(currentIndex, 1);
    reorderedLane.splice(target, 0, moved);

    const merged = isDoctor
      ? [...otherLaneSteps, ...reorderedLane, ...branchChildren]
      : [...reorderedLane, ...otherLaneSteps, ...branchChildren];

    updateFlowById(selectedFlow.id, (f) => ({
      ...f,
      steps: merged.map((s, idx) => ({ ...s, step_order: idx + 1 })),
    }));
  };

  const handleDeleteStep = (stepId: string) => {
    if (!selectedFlow) return;
    updateFlowById(selectedFlow.id, (f) => ({
      ...f,
      steps: f.steps
        .filter((s) => s.id !== stepId && s.parent_step_id !== stepId)
        .map((s, idx) => ({ ...s, step_order: idx + 1 })),
    }));
    if (expandedStepId === stepId) setExpandedStepId(null);
    if (selectedNodeId === stepId) {
      setSelectedNodeId(null);
      setDrawerOpen(false);
    }
  };

  const handleDuplicateStep = (stepId: string) => {
    if (!selectedFlow) return;
    const src = selectedFlow.steps.find((s) => s.id === stepId);
    if (!src) return;
    const copyId = `step_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const duplicated: FlowStepUI = {
      ...src,
      id: copyId,
      position_x: (src.position_x ?? 380) + 40,
      position_y: (src.position_y ?? 160) + 40,
      created_at: new Date().toISOString(),
      stats: { sent: 0, delivered: 0, read: 0, failed: 0 },
    };
    updateFlowById(selectedFlow.id, (f) => ({
      ...f,
      steps: [...f.steps, duplicated].map((s, idx) => ({
        ...s,
        step_order: idx + 1,
      })),
    }));
  };

  const handleToggleRecipient = (stepId: string) => {
    if (!selectedFlow) return;
    const src = selectedFlow.steps.find((s) => s.id === stepId);
    if (!src) return;
    handleStepChange(stepId, {
      recipient_type: src.recipient_type === "DOCTOR" ? "PATIENT" : "DOCTOR",
    });
  };

  const handleSelectTriggerType = (triggerType: TriggerType) => {
    if (!selectedFlow) return;
    updateFlowById(selectedFlow.id, (f) => ({
      ...f,
      trigger_event:
        triggerType === "OPTION_REPLY"
          ? "PATIENT_KEYWORD"
          : triggerType === "TIME"
            ? "BEFORE_APPOINTMENT"
            : f.trigger_event === "PATIENT_KEYWORD" ||
                f.trigger_event === "BEFORE_APPOINTMENT"
              ? "BOOKING_CREATED"
              : f.trigger_event,
      trigger_config: {
        ...(f.trigger_config ?? {}),
        triggerType,
      },
    }));
    setSelectedNodeId("trigger");
    setDrawerOpen(true);
  };

  const handleAddTriggerNode = (pos: { x: number; y: number }) => {
    if (!selectedFlow) return;
    const id = createClientStepId();
    const defaultEventKey =
      flowEvents[0]?.key ?? "appointment_booked";
    const newStep: FlowStepUI = {
      id,
      flow_id: selectedFlow.id,
      step_order: selectedFlow.steps.length + 1,
      node_type: "TRIGGER",
      trigger_type: "EVENT",
      event_key: defaultEventKey,
      template_name: "",
      delay_value: 0,
      delay_unit: "minutes",
      timing_direction: "immediate",
      timing_mode: "IMMEDIATE",
      send_window: "ANYTIME",
      recipient_type: "PATIENT",
      variable_mappings: {},
      position_x: pos.x,
      position_y: pos.y,
      enabled: true,
      created_at: new Date().toISOString(),
    };
    updateFlowById(selectedFlow.id, (f) => ({
      ...f,
      steps: [...f.steps, newStep],
    }));
    setSelectedNodeId(id);
    setDrawerOpen(true);
  };

  const handleAddNodeAtPos = (
    pos: { x: number; y: number },
    options: {
      nodeType: "MESSAGE" | "BRANCH";
      recipientType: "PATIENT" | "DOCTOR";
    }
  ) => {
    if (!selectedFlow) return;
    const id = createClientStepId();
    const defaultTpl =
      options.recipientType === "DOCTOR"
        ? approvedTemplates.find((t) => t.name.includes("doctor"))?.name ??
          approvedTemplates[0]?.name ??
          ""
        : approvedTemplates[0]?.name ?? "";
    const tplVars = defaultTpl
      ? extractBodyVariables(
          templates.find((t) => t.name === defaultTpl)?.body ?? ""
        )
      : ["1", "2", "3"];
    const defaultMappings: Record<string, VariableFieldKey> = {};
    const defaultsOrder: VariableFieldKey[] = [
      "patient_name",
      "appointment_date",
      "slot_time",
      "clinic_name",
      "patient_phone",
    ];
    tplVars.forEach((v, idx) => {
      defaultMappings[v] = defaultsOrder[idx] ?? "patient_name";
    });

    const newStep: FlowStepUI = {
      id,
      flow_id: selectedFlow.id,
      step_order: selectedFlow.steps.length + 1,
      node_type: options.nodeType,
      branch_options:
        options.nodeType === "BRANCH"
          ? [
              { key: "A", label: "Option A: Confirm Visit" },
              { key: "B", label: "Option B: Reschedule" },
            ]
          : [],
      template_name: defaultTpl,
      delay_value: 0,
      delay_unit: "minutes",
      timing_direction: "immediate",
      timing_mode: "IMMEDIATE",
      send_window: "ANYTIME",
      recipient_type: options.recipientType,
      variable_mappings: defaultMappings,
      position_x: pos.x,
      position_y: pos.y,
      enabled: true,
      created_at: new Date().toISOString(),
      stats: { sent: 0, delivered: 0, read: 0, failed: 0 },
    };
    updateFlowById(selectedFlow.id, (f) => ({
      ...f,
      steps: [...f.steps, newStep],
    }));
    setSelectedNodeId(id);
    setDrawerOpen(true);
  };

  const handleAddTimeNode = (pos?: { x: number; y: number }) => {
    if (!selectedFlow) return;
    const id = createClientStepId();
    const count = selectedFlow.steps.length;
    const newStep: FlowStepUI = {
      id,
      flow_id: selectedFlow.id,
      step_order: count + 1,
      node_type: "TIME",
      trigger_type: "TIME",
      template_name: "",
      delay_value: 7,
      delay_unit: "days",
      timing_direction: "before",
      timing_mode: "BEFORE_APPOINTMENT",
      send_window: "ANYTIME",
      recipient_type: "PATIENT",
      variable_mappings: {},
      position_x: pos?.x ?? 420 + (count % 3) * 280,
      position_y: pos?.y ?? 220,
      enabled: true,
      created_at: new Date().toISOString(),
    };
    updateFlowById(selectedFlow.id, (f) => ({
      ...f,
      steps: [...f.steps, newStep],
    }));
    setSelectedNodeId(id);
    setDrawerOpen(true);
  };

  const handleAddEndNode = (pos?: { x: number; y: number }) => {
    if (!selectedFlow) return;
    const id = createClientStepId();
    const count = selectedFlow.steps.length;
    const newStep: FlowStepUI = {
      id,
      flow_id: selectedFlow.id,
      step_order: count + 1,
      node_type: "END",
      template_name: "",
      delay_value: 0,
      delay_unit: "minutes",
      timing_direction: "immediate",
      timing_mode: "IMMEDIATE",
      recipient_type: "PATIENT",
      variable_mappings: {},
      position_x: pos?.x ?? 720,
      position_y: pos?.y ?? 220,
      enabled: true,
      created_at: new Date().toISOString(),
    };
    updateFlowById(selectedFlow.id, (f) => ({
      ...f,
      steps: [...f.steps, newStep],
    }));
    setSelectedNodeId(id);
    setDrawerOpen(true);
  };

  const handleAddBranchToNode = (parentNodeId: string) => {
    if (!selectedFlow) return;
    const parentNode = selectedFlow.steps.find((s) => s.id === parentNodeId);
    if (!parentNode) return;

    const existingEdges = selectedFlow.flow_edges ?? [];
    const existingBranchEdges = existingEdges.filter(
      (e) => e.source === parentNodeId && Boolean(e.branch_key)
    );
    const parentPrefix = parentNode.branch_key ? parentNode.branch_key : "";
    const nextIdx = existingBranchEdges.length;
    const nextKey = parentPrefix
      ? `${parentPrefix}${nextIdx + 1}`
      : String.fromCharCode(65 + nextIdx);
    const nextLabel = `Option ${nextKey}`;

    const childId = createClientStepId();
    const defaultTpl =
      approvedTemplates[0]?.name ?? parentNode.template_name ?? "";
    const parentX = parentNode.position_x ?? 420;
    const parentY = parentNode.position_y ?? 160;

    const childStep: FlowStepUI = {
      id: childId,
      flow_id: selectedFlow.id,
      step_order: selectedFlow.steps.length + 1,
      node_type: "MESSAGE",
      parent_step_id: parentNodeId,
      branch_key: nextKey,
      template_name: defaultTpl,
      delay_value: 0,
      delay_unit: "minutes",
      timing_direction: "immediate",
      timing_mode: "IMMEDIATE",
      recipient_type: "PATIENT",
      variable_mappings: {
        "1": "patient_name",
        "2": "appointment_date",
        "3": "slot_time",
      },
      position_x: parentX + (nextIdx - 0.5) * 280,
      position_y: parentY + 210,
      enabled: true,
      created_at: new Date().toISOString(),
      stats: { sent: 0, delivered: 0, read: 0, failed: 0 },
    };

    const newEdge: CanvasEdgeConfig = {
      id: `edge_${parentNodeId}_${nextKey}_${childId}`,
      source: parentNodeId,
      target: childId,
      sourceHandle: `branch-${nextKey}`,
      targetHandle: "top",
      branch_key: nextKey,
      branch_label: nextLabel,
      trigger_type: "OPTION_REPLY",
    };

    updateFlowById(selectedFlow.id, (f) => ({
      ...f,
      steps: [
        ...f.steps.map((s) =>
          s.id === parentNodeId
            ? {
                ...s,
                node_type:
                  s.node_type === "MESSAGE" ? ("CHOICE" as const) : s.node_type,
                branch_options: [
                  ...(s.branch_options ?? []),
                  { key: nextKey, label: nextLabel },
                ],
              }
            : s
        ),
        childStep,
      ],
      flow_edges: [...(f.flow_edges ?? []), newEdge],
    }));
    setSelectedNodeId(parentNodeId);
    setDrawerOpen(true);
  };

  const handleCreateCustomEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newEventLabel.trim().length < 2) return;
    const res = await fetch("/api/whatsapp/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        label: newEventLabel.trim(),
        description: newEventDescription.trim() || undefined,
      }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      events?: FlowEventUI[];
      error?: string;
    };
    if (res.ok && Array.isArray(data.events)) {
      setFlowEvents(data.events);
      setNewEventLabel("");
      setNewEventDescription("");
      showToast("Custom event created");
    } else if (data.error) {
      setMetaError({ message: data.error });
    }
  };

  const handleDeleteCustomEvent = async (eventId: string) => {
    const res = await fetch(
      `/api/whatsapp/events?id=${encodeURIComponent(eventId)}`,
      { method: "DELETE" }
    );
    const data = (await res.json()) as { events?: FlowEventUI[] };
    if (res.ok && Array.isArray(data.events)) {
      setFlowEvents(data.events);
      showToast("Custom event deleted");
    }
  };

  /* --- Queue Actions --- */

  const handleQueueAction = async (
    item: ServerQueueItem,
    action: "send_now" | "cancel"
  ) => {
    setActionQueueId(item.id);
    setMetaError(null);
    try {
      const res = await fetch("/api/whatsapp/queue", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, action }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        simulated?: boolean;
        error?: string;
        errorCode?: number;
        errorSubcode?: number;
        fbtraceId?: string;
      };

      if (!res.ok || !data.ok) {
        setMetaError({
          code: data.errorCode,
          subcode: data.errorSubcode,
          fbtraceId: data.fbtraceId,
          message: data.error ?? "Queue action failed.",
        });
      } else {
        showToast(
          action === "cancel"
            ? `Cancelled message for ${item.patient_name ?? item.phone}`
            : data.simulated
              ? `Simulated send: ${item.template_name}`
              : `Sent ${item.template_name} via Meta Cloud API`
        );
      }
      await Promise.all([fetchQueue(), fetchFlows()]);
    } catch {
      setMetaError({ message: "Network error while updating queue." });
    } finally {
      setActionQueueId(null);
    }
  };

  const formatScheduleTime = (iso: string) => {
    try {
      return new Intl.DateTimeFormat("en-IN", {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  return (
    <div className="flex flex-col">
      {/* Clean Miro-Style Top Bar (h-14) */}
      <header className="h-14 px-4 bg-white border-b border-slate-200/80 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {/* Flow Switcher Dropdown */}
          <div className="relative flex items-center gap-2">
            <select
              aria-label="Select WhatsApp flow"
              value={selectedFlow?.id ?? ""}
              onChange={(e) => {
                if (e.target.value === "__new__") {
                  setNewFlowModalOpen(true);
                  return;
                }
                setSelectedFlowId(e.target.value);
                setSelectedNodeId(null);
                setDrawerOpen(false);
                setUndoStack([]);
                setRedoStack([]);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50/80 hover:bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#0049C2] cursor-pointer"
            >
              <optgroup label="Core Flows">
                {coreFlows.map((flow) => (
                  <option key={flow.id} value={flow.id}>
                    {flow.name} ({flow.steps.length})
                  </option>
                ))}
              </optgroup>
              {customFlows.length > 0 && (
                <optgroup label="Custom Flows">
                  {customFlows.map((flow) => (
                    <option key={flow.id} value={flow.id}>
                      {flow.name} ({flow.steps.length})
                    </option>
                  ))}
                </optgroup>
              )}
              <option value="__new__">+ New Flow…</option>
            </select>

            {selectedFlow && (
              <button
                type="button"
                role="switch"
                aria-checked={selectedFlow.enabled}
                aria-label={`Toggle ${selectedFlow.name}`}
                title={selectedFlow.enabled ? "Flow Active" : "Flow Paused"}
                onClick={() =>
                  updateFlowById(selectedFlow.id, (f) => ({
                    ...f,
                    enabled: !f.enabled,
                  }))
                }
                className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 cursor-pointer ${
                  selectedFlow.enabled ? "bg-[#0049C2]" : "bg-slate-200"
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition duration-200 ${
                    selectedFlow.enabled ? "translate-x-4" : "translate-x-0"
                  }`}
                />
              </button>
            )}

            {selectedFlow?.flow_type === "custom" && (
              <button
                type="button"
                title="Delete custom flow"
                onClick={() => handleDeleteCustomFlow(selectedFlow.id)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}

            {newFlowModalOpen && (
              <form
                onSubmit={handleCreateCustomFlow}
                className="absolute left-0 top-10 z-30 w-64 rounded-xl border border-slate-200 bg-white p-3 shadow-lg space-y-2"
              >
                <input
                  type="text"
                  autoFocus
                  placeholder="e.g. Root Canal Follow-up"
                  value={newFlowName}
                  onChange={(e) => setNewFlowName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#0049C2]"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="flex-1 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#0049C2] hover:bg-[#003B9E] cursor-pointer"
                  >
                    Create
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewFlowModalOpen(false)}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>

          {saveStatus === "error" && lastFailedFlow && (
            <button
              type="button"
              title={saveError ?? undefined}
              onClick={() => void persistFlowNow(lastFailedFlow)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-1 rounded-md cursor-pointer max-w-[260px] truncate"
            >
              <AlertTriangle className="w-3 h-3 shrink-0" />
              <span className="truncate">
                {saveError ? `Save failed: ${saveError} · Retry` : "Save failed · Retry"}
              </span>
            </button>
          )}
        </div>

        {/* Center Segmented Tabs */}
        <div className="inline-flex p-1 rounded-xl bg-slate-100/80 border border-slate-200/70">
          <button
            type="button"
            onClick={() => setActiveTab("flows")}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeTab === "flows"
                ? "bg-white text-[#0F172A] shadow-2xs"
                : "text-[#64748B] hover:text-[#0F172A]"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#0049C2]" />
            <span>Canvas</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("tracker")}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeTab === "tracker"
                ? "bg-white text-[#0F172A] shadow-2xs"
                : "text-[#64748B] hover:text-[#0F172A]"
            }`}
          >
            <ListChecks className="w-3.5 h-3.5 text-[#0049C2]" />
            <span>Campaign Tracker ({trackerCampaigns.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("templates")}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeTab === "templates"
                ? "bg-white text-[#0F172A] shadow-2xs"
                : "text-[#64748B] hover:text-[#0F172A]"
            }`}
          >
            <FileText className="w-3.5 h-3.5 text-[#0049C2]" />
            <span>Meta Templates ({templates.length})</span>
          </button>
        </div>

        {/* Right: Toast + Live Meta Connection Pill */}
        <div className="flex items-center gap-2.5">
          {toastMessage && (
            <div className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-medium text-emerald-800">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>{toastMessage}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setEventsModalOpen(true)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-[#0F172A] transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#0049C2]" />
            <span>Events</span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsDrawerOpen(true)}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium bg-white border border-slate-200/90 shadow-2xs hover:border-[#0049C2] transition-colors cursor-pointer"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                settings.connected ? "bg-emerald-500" : "bg-amber-500"
              }`}
            />
            <span className="text-[#0F172A] font-semibold">
              {settings.connected ? "Connected" : "Demo Mode"}
            </span>
            <span className="text-slate-300">·</span>
            <span className="font-mono text-[#64748B]">
              {settings.doctorAlertNumber || "919893130360"}
            </span>
            <span className="text-[#0049C2] font-semibold ml-0.5">
              Configure
            </span>
          </button>
        </div>
      </header>

      {/* Prominent Meta API Error Banner */}
      {metaError && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50/90 p-4 flex items-start justify-between gap-3 text-rose-900 shadow-xs"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <p className="font-semibold text-sm text-rose-950">
                Meta WhatsApp API Error
                {metaError.code ? ` (Code ${metaError.code}` : ""}
                {metaError.subcode ? `, Subcode ${metaError.subcode}` : ""}
                {metaError.code ? ")" : ""}
              </p>
              <p className="font-mono text-rose-800">{metaError.message}</p>
              {metaError.fbtraceId && (
                <p className="font-mono text-[11px] text-rose-700">
                  fbtrace_id: {metaError.fbtraceId}
                </p>
              )}
              {metaError.details && (
                <p className="text-rose-700">{metaError.details}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMetaError(null)}
            aria-label="Dismiss error"
            className="p-1 rounded-lg text-rose-500 hover:text-rose-800 hover:bg-rose-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* TAB 1: Full-Page Miro-Style Freeform Canvas */}
      {activeTab === "flows" && (
        <div className="relative">
          {isLoadingInitial ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-10 text-center text-sm text-[#64748B]">
              <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-[#0049C2]" />
              Loading flows and live Meta templates…
            </div>
          ) : (
            <div className="relative h-[calc(100vh-56px)] w-full overflow-hidden bg-[#fafafa]">
              {/* Empty Approved Templates Notice */}
              {selectedFlow &&
                approvedTemplates.length === 0 &&
                selectedFlow.flow_type !== "menu" && (
                  <div className="absolute bottom-16 left-1/2 -translate-x-1/2 z-20 rounded-xl border border-amber-200 bg-amber-50/95 px-4 py-2 text-xs text-amber-900 shadow-md flex items-center gap-3">
                    <span>
                      No approved templates found — create one or sync from
                      Meta.
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab("templates")}
                      className="font-semibold text-[#0049C2] hover:underline cursor-pointer"
                    >
                      Meta Templates →
                    </button>
                  </div>
                )}

              {/* Main Full-Page Miro Canvas OR Menu Shortcuts Editor */}
              {selectedFlow &&
                (selectedFlow.flow_type === "menu" ? (
                  <div className="w-full h-full flex items-center justify-center p-6">
                    <div className="w-full max-w-xl bg-white rounded-2xl border border-slate-200/90 p-6 shadow-md space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-sm font-semibold text-[#0F172A]">
                            Quick-Reply Menu Shortcuts (up to 5)
                          </h3>
                          <p className="text-xs text-[#64748B]">
                            Route incoming menu taps directly to a configured
                            flow.
                          </p>
                        </div>
                        {(selectedFlow.menu_shortcuts?.length ?? 0) < 5 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateFlowById(selectedFlow.id, (f) => ({
                                ...f,
                                menu_shortcuts: [
                                  ...(f.menu_shortcuts ?? []),
                                  {
                                    id: `sc_${Date.now()}`,
                                    label: "New Shortcut",
                                    targetFlowId: "",
                                  },
                                ],
                              }))
                            }
                            className="text-xs font-semibold text-[#0049C2] hover:underline cursor-pointer"
                          >
                            + Add Shortcut
                          </button>
                        )}
                      </div>

                      <div className="space-y-2.5">
                        {(selectedFlow.menu_shortcuts ?? []).map((sc, idx) => (
                          <div
                            key={sc.id}
                            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 bg-slate-50/70 border border-slate-200/80 rounded-xl p-2.5"
                          >
                            <span className="text-[11px] font-bold text-[#0049C2] px-1.5">
                              #{idx + 1}
                            </span>
                            <input
                              type="text"
                              value={sc.label}
                              onChange={(e) =>
                                updateFlowById(selectedFlow.id, (f) => ({
                                  ...f,
                                  menu_shortcuts: (
                                    f.menu_shortcuts ?? []
                                  ).map((item) =>
                                    item.id === sc.id
                                      ? { ...item, label: e.target.value }
                                      : item
                                  ),
                                }))
                              }
                              className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium"
                            />
                            <select
                              value={sc.targetFlowId}
                              onChange={(e) =>
                                updateFlowById(selectedFlow.id, (f) => ({
                                  ...f,
                                  menu_shortcuts: (
                                    f.menu_shortcuts ?? []
                                  ).map((item) =>
                                    item.id === sc.id
                                      ? {
                                          ...item,
                                          targetFlowId: e.target.value,
                                        }
                                      : item
                                  ),
                                }))
                              }
                              className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                            >
                              <option value="">No target flow linked</option>
                              {flows
                                .filter((f) => f.id !== selectedFlow.id)
                                .map((f) => (
                                  <option key={f.id} value={f.id}>
                                    Route → {f.name}
                                  </option>
                                ))}
                            </select>
                            <button
                              type="button"
                              onClick={() =>
                                updateFlowById(selectedFlow.id, (f) => ({
                                  ...f,
                                  menu_shortcuts: (
                                    f.menu_shortcuts ?? []
                                  ).filter((x) => x.id !== sc.id),
                                }))
                              }
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <FlowCanvas
                    flow={selectedFlow}
                    readOnly={true}
                    doctorPhone={settings.doctorAlertNumber || "919893130360"}
                    toolMode={toolMode}
                    saveStatus={saveStatus}
                    canUndo={undoStack.length > 0}
                    canRedo={redoStack.length > 0}
                    triggerLabel={getTriggerBadgeLabel(
                      selectedFlow,
                      flowEvents
                    )}
                    triggerSubtitle={getTriggerSubtitle(
                      selectedFlow,
                      flowEvents
                    )}
                    formatTiming={(step) =>
                      formatTimingBadge(step as FlowStepUI, selectedFlow)
                    }
                    onToolModeChange={setToolMode}
                    onOpenDrawer={(nodeId) => {
                      setSelectedNodeId(nodeId);
                      setDrawerOpen(true);
                    }}
                    onAddTriggerNode={handleAddTriggerNode}
                    onAddPatientNode={(pos) =>
                      handleAddNodeAtPos(pos, {
                        nodeType: "MESSAGE",
                        recipientType: "PATIENT",
                      })
                    }
                    onAddDoctorNode={(pos) =>
                      handleAddNodeAtPos(pos, {
                        nodeType: "MESSAGE",
                        recipientType: "DOCTOR",
                      })
                    }
                    onAddBranchNode={(pos) =>
                      handleAddNodeAtPos(pos, {
                        nodeType: "BRANCH",
                        recipientType: "PATIENT",
                      })
                    }
                    onAddTimeNode={handleAddTimeNode}
                    onAddEndNode={handleAddEndNode}
                    onAddBranchToNode={handleAddBranchToNode}
                    onToggleRecipient={handleToggleRecipient}
                    onDuplicateStep={handleDuplicateStep}
                    onDeleteStep={handleDeleteStep}
                    onUndo={handleUndo}
                    onRedo={handleRedo}
                    onNodePositionsChange={(triggerPos, stepPositions) => {
                      updateFlowById(selectedFlow.id, (f) => ({
                        ...f,
                        trigger_x: triggerPos
                          ? triggerPos.x
                          : (f.trigger_x ?? null),
                        trigger_y: triggerPos
                          ? triggerPos.y
                          : (f.trigger_y ?? null),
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
                    onEdgesUpdate={(nextEdges) => {
                      updateFlowById(selectedFlow.id, (f) => ({
                        ...f,
                        flow_edges: nextEdges,
                      }));
                    }}
                  />
                ))}

              {/* Compact Right-Hand Node Inspector Drawer */}
              {selectedFlow && selectedNodeId && drawerOpen && (
                <aside className="absolute top-3 right-3 bottom-3 z-20 w-80 sm:w-96 bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/90 shadow-xl flex flex-col overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                      {selectedNodeId === "trigger"
                        ? "Trigger Settings"
                        : "Node Inspector"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDrawerOpen(false)}
                      className="p-1 rounded-lg text-slate-400 hover:text-[#0F172A] hover:bg-slate-100 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto p-4 space-y-4">
                    {selectedNodeId === "trigger" ? (
                      <div className="space-y-4">
                        <div>
                          <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
                            Trigger Type
                          </label>
                          <select
                            value={
                              selectedFlow.trigger_config?.triggerType ??
                              (normalizeUiTriggerEvent(
                                selectedFlow.trigger_event
                              ) === "PATIENT_KEYWORD"
                                ? "OPTION_REPLY"
                                : normalizeUiTriggerEvent(
                                      selectedFlow.trigger_event
                                    ) === "BEFORE_APPOINTMENT"
                                  ? "TIME"
                                  : "EVENT")
                            }
                            onChange={(e) =>
                              handleSelectTriggerType(
                                e.target.value as TriggerType
                              )
                            }
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#0049C2]"
                          >
                            <option value="EVENT">⚡ Event Trigger</option>
                            <option value="TIME">⏰ Time / T-Minus Trigger</option>
                            <option value="OPTION_REPLY">
                              💬 Option / Keyword Reply
                            </option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
                            Event Source (System &amp; Custom Events)
                          </label>
                          <select
                            value={
                              selectedFlow.trigger_config?.eventKey ??
                              selectedFlow.trigger_event
                            }
                            onChange={(e) =>
                              updateFlowById(selectedFlow.id, (f) => ({
                                ...f,
                                trigger_event: e.target
                                  .value as DripTriggerEvent,
                                trigger_config: {
                                  ...(f.trigger_config ?? {}),
                                  triggerType: "EVENT",
                                  eventKey: e.target.value,
                                },
                              }))
                            }
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-[#0F172A] focus:outline-none focus:border-[#0049C2]"
                          >
                            <optgroup label="Events Registry">
                              {flowEvents.map((evt) => (
                                <option key={evt.id} value={evt.key}>
                                  {evt.label} ({evt.key})
                                </option>
                              ))}
                            </optgroup>
                            <optgroup label="Legacy Triggers">
                              {TRIGGER_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </optgroup>
                          </select>
                          <button
                            type="button"
                            onClick={() => setEventsModalOpen(true)}
                            className="mt-1.5 text-[11px] font-semibold text-[#0049C2] hover:underline cursor-pointer"
                          >
                            + Manage / Create Custom Event
                          </button>
                        </div>

                        {(selectedFlow.trigger_config?.triggerType ===
                          "OPTION_REPLY" ||
                          normalizeUiTriggerEvent(
                            selectedFlow.trigger_event
                          ) === "PATIENT_KEYWORD") && (
                          <div>
                            <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
                              Trigger Keywords (comma-separated)
                            </label>
                            <input
                              type="text"
                              placeholder="e.g., MENU, BOOK, START, OPTION A"
                              value={selectedFlow.trigger_config?.keyword ?? ""}
                              onChange={(e) =>
                                updateFlowById(selectedFlow.id, (f) => ({
                                  ...f,
                                  trigger_config: {
                                    ...(f.trigger_config ?? {}),
                                    keyword: e.target.value,
                                  },
                                }))
                              }
                              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#0049C2]"
                            />
                          </div>
                        )}

                        {/* Publish Trigger to Canvas */}
                        <div className="pt-2">
                          <button
                            type="button"
                            onClick={async () => {
                              if (autoSaveTimerRef.current) {
                                clearTimeout(autoSaveTimerRef.current);
                              }
                              const publishedFlow: DripFlowUI = {
                                ...selectedFlow,
                                enabled: true,
                                trigger_x: selectedFlow.trigger_x ?? 80,
                                trigger_y: selectedFlow.trigger_y ?? 180,
                                trigger_config: {
                                  ...(selectedFlow.trigger_config ?? {}),
                                  eventKey:
                                    selectedFlow.trigger_config?.eventKey ||
                                    selectedFlow.trigger_event,
                                  published: true,
                                },
                              };
                              setFlows((prev) =>
                                prev.map((f) =>
                                  f.id === selectedFlow.id ? publishedFlow : f
                                )
                              );
                              setDrawerOpen(false);
                              await persistFlowNow(publishedFlow);
                              showToast(
                                `Published "${getTriggerBadgeLabel(publishedFlow, flowEvents)}" to canvas`
                              );
                            }}
                            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-semibold text-white bg-[#0049C2] hover:bg-[#003B9E] shadow-xs cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Publish Trigger</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      (() => {
                        const step = selectedFlow.steps.find(
                          (s) => s.id === selectedNodeId
                        );
                        if (!step) return null;
                        if (step.node_type === "TRIGGER") {
                          return (
                            <div className="space-y-4">
                              <div>
                                <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
                                  Event Source (System &amp; Custom Events)
                                </label>
                                <select
                                  value={
                                    step.event_key ??
                                    flowEvents[0]?.key ??
                                    "appointment_booked"
                                  }
                                  onChange={(e) =>
                                    handleStepChange(step.id, {
                                      trigger_type: "EVENT",
                                      event_key: e.target.value,
                                    })
                                  }
                                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-[#0F172A] focus:outline-none focus:border-[#0049C2]"
                                >
                                  {flowEvents.map((evt) => (
                                    <option key={evt.id} value={evt.key}>
                                      {evt.label} ({evt.key})
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => setEventsModalOpen(true)}
                                  className="mt-1.5 text-[11px] font-semibold text-[#0049C2] hover:underline cursor-pointer"
                                >
                                  + Manage / Create Custom Event
                                </button>
                              </div>

                              <button
                                type="button"
                                onClick={async () => {
                                  if (autoSaveTimerRef.current) {
                                    clearTimeout(autoSaveTimerRef.current);
                                  }
                                  const nextFlow: DripFlowUI = {
                                    ...selectedFlow,
                                    enabled: true,
                                    steps: selectedFlow.steps.map((s) =>
                                      s.id === step.id
                                        ? { ...s, enabled: true }
                                        : s
                                    ),
                                  };
                                  setFlows((prev) =>
                                    prev.map((f) =>
                                      f.id === selectedFlow.id ? nextFlow : f
                                    )
                                  );
                                  setDrawerOpen(false);
                                  await persistFlowNow(nextFlow);
                                  showToast("Published Event Trigger to canvas");
                                }}
                                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-semibold text-white bg-[#0049C2] hover:bg-[#003B9E] shadow-xs cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Publish Trigger</span>
                              </button>

                              <div className="pt-2 border-t border-slate-100">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteStep(step.id)}
                                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Delete Trigger Node</span>
                                </button>
                              </div>
                            </div>
                          );
                        }
                        const tplObj = templates.find(
                          (t) => t.name === step.template_name
                        );
                        const vars = tplObj
                          ? extractBodyVariables(tplObj.body)
                          : Object.keys(step.variable_mappings);

                        return (
                          <div className="space-y-4">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-[#0F172A]">
                                {step.node_type === "BRANCH"
                                  ? "Branch Choice Active"
                                  : "Step Active"}
                              </span>
                              <button
                                type="button"
                                role="switch"
                                aria-checked={step.enabled}
                                onClick={() =>
                                  handleStepChange(step.id, {
                                    enabled: !step.enabled,
                                  })
                                }
                                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                                  step.enabled ? "bg-[#0049C2]" : "bg-slate-200"
                                }`}
                              >
                                <span
                                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition ${
                                    step.enabled
                                      ? "translate-x-4"
                                      : "translate-x-0"
                                  }`}
                                />
                              </button>
                            </div>

                            <div>
                              <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
                                {step.node_type === "BRANCH"
                                  ? "Question / Prompt Template"
                                  : "Approved Meta Template"}
                              </label>
                              <select
                                value={step.template_name}
                                onChange={(e) =>
                                  handleTemplateSelect(step.id, e.target.value)
                                }
                                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono text-[#0F172A] focus:outline-none focus:border-[#0049C2]"
                              >
                                {approvedTemplates.map((tpl) => (
                                  <option key={tpl.id} value={tpl.name}>
                                    {tpl.name}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
                                Send to
                              </label>
                              <select
                                value={
                                  step.recipient_type === "DOCTOR" ||
                                  step.recipient_type === "ALERT"
                                    ? "DOCTOR"
                                    : "PATIENT"
                                }
                                onChange={(e) =>
                                  handleStepChange(step.id, {
                                    recipient_type: e.target.value as
                                      | "PATIENT"
                                      | "DOCTOR",
                                  })
                                }
                                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                              >
                                <option value="PATIENT">
                                  Customer (Booked Number)
                                </option>
                                <option value="DOCTOR">
                                  Alert ({settings.doctorAlertNumber || "919893130360"})
                                </option>
                              </select>
                            </div>

                            <div className="space-y-2">
                              <label className="block text-[11px] font-semibold text-[#64748B]">
                                Timing &amp; Quiet Hours
                              </label>
                              <select
                                value={getEffectiveTimingMode(step)}
                                onChange={(e) => {
                                  const mode = e.target.value as TimingMode;
                                  const dir =
                                    mode === "BEFORE_APPOINTMENT"
                                      ? "before"
                                      : mode === "DELAY_AFTER_TRIGGER"
                                        ? "after"
                                        : "immediate";
                                  handleStepChange(step.id, {
                                    timing_mode: mode,
                                    timing_direction: dir,
                                    delay_value:
                                      mode === "IMMEDIATE"
                                        ? 0
                                        : Math.max(1, step.delay_value),
                                  });
                                }}
                                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                              >
                                <option value="IMMEDIATE">
                                  Immediate (0 min)
                                </option>
                                <option value="BEFORE_APPOINTMENT">
                                  Before Appointment (T-Minus)
                                </option>
                                <option value="AFTER_PARENT">
                                  After Parent Node
                                </option>
                                <option value="FIXED_DATETIME">
                                  Fixed Date &amp; Time (IST)
                                </option>
                              </select>

                              {getEffectiveTimingMode(step) ===
                              "FIXED_DATETIME" ? (
                                <input
                                  type="datetime-local"
                                  value={step.fixed_datetime ?? ""}
                                  onChange={(e) =>
                                    handleStepChange(step.id, {
                                      fixed_datetime: e.target.value,
                                    })
                                  }
                                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                                />
                              ) : (
                                getEffectiveTimingMode(step) !==
                                  "IMMEDIATE" && (
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="number"
                                      min={1}
                                      max={365}
                                      value={step.delay_value}
                                      onChange={(e) =>
                                        handleStepChange(step.id, {
                                          delay_value: Math.max(
                                            1,
                                            Number(e.target.value) || 1
                                          ),
                                        })
                                      }
                                      className="w-20 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-center"
                                    />
                                    <select
                                      value={step.delay_unit}
                                      onChange={(e) =>
                                        handleStepChange(step.id, {
                                          delay_unit: e.target
                                            .value as FlowStepUI["delay_unit"],
                                        })
                                      }
                                      className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                                    >
                                      <option value="minutes">Minutes</option>
                                      <option value="hours">Hours</option>
                                      <option value="days">Days</option>
                                    </select>
                                  </div>
                                )
                              )}

                              <select
                                value={step.send_window ?? "ANYTIME"}
                                onChange={(e) =>
                                  handleStepChange(step.id, {
                                    send_window: e.target
                                      .value as SendWindowMode,
                                  })
                                }
                                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-[#475569]"
                              >
                                <option value="ANYTIME">
                                  Send Anytime (24/7)
                                </option>
                                <option value="QUIET_HOURS_9AM_9PM">
                                  Quiet Hours: 9:00 AM – 9:00 PM IST only
                                </option>
                              </select>
                            </div>

                            {step.node_type !== "TIME" &&
                              step.node_type !== "END" && (
                                <div className="space-y-2.5 rounded-xl border border-amber-200/80 bg-amber-50/40 p-3">
                                  <div className="flex items-center justify-between">
                                    <p className="text-[11px] font-semibold text-amber-900">
                                      Branch Options (A, B, C, D… → Nested)
                                    </p>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleAddBranchToNode(step.id)
                                      }
                                      className="text-[11px] font-semibold text-amber-800 hover:underline cursor-pointer"
                                    >
                                      + Add Branch
                                    </button>
                                  </div>

                                  {(step.branch_options?.length ?? 0) > 0 && (
                                    <div>
                                      <label className="block text-[10px] font-semibold text-amber-900/80 mb-1">
                                        Interactive Prompt Text (
                                        {(step.branch_options?.length ?? 0) <= 3
                                          ? "1–3 Reply Buttons"
                                          : "4+ List Message"}
                                        )
                                      </label>
                                      <textarea
                                        rows={2}
                                        placeholder="e.g. Please confirm your visit or choose an option below:"
                                        value={step.prompt_text ?? ""}
                                        onChange={(e) =>
                                          handleStepChange(step.id, {
                                            prompt_text: e.target.value,
                                          })
                                        }
                                        className="w-full rounded-lg border border-amber-200/80 bg-white px-2.5 py-1.5 text-xs text-[#0F172A] focus:outline-none focus:border-[#0049C2]"
                                      />
                                    </div>
                                  )}

                                  <div className="space-y-2">
                                    {(step.branch_options ?? []).map((opt) => (
                                      <div
                                        key={opt.key}
                                        className="flex items-center gap-1.5 bg-white border border-amber-200/80 rounded-lg px-2 py-1.5"
                                      >
                                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 shrink-0">
                                          {opt.key}
                                        </span>
                                        <input
                                          type="text"
                                          value={opt.label}
                                          onChange={(e) => {
                                            const nextLabel = e.target.value;
                                            updateFlowById(
                                              selectedFlow.id,
                                              (f) => ({
                                                ...f,
                                                steps: f.steps.map((s) =>
                                                  s.id === step.id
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
                                                ).map((ed) =>
                                                  ed.source === step.id &&
                                                  ed.branch_key === opt.key
                                                    ? {
                                                        ...ed,
                                                        branch_label: nextLabel,
                                                      }
                                                    : ed
                                                ),
                                              })
                                            );
                                          }}
                                          className="w-full text-xs text-[#0F172A] focus:outline-none"
                                        />
                                      </div>
                                    ))}
                                </div>
                              </div>
                            )}

                            {vars.length > 0 && (
                              <div className="space-y-2">
                                <p className="text-[11px] font-semibold text-[#64748B]">
                                  Variable Mappings
                                </p>
                                <div className="space-y-2">
                                  {vars.map((v) => (
                                    <div
                                      key={v}
                                      className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5"
                                    >
                                      <span className="text-xs font-mono font-semibold text-[#0049C2]">
                                        {`{{${v}}}`}
                                      </span>
                                      <select
                                        value={
                                          step.variable_mappings[v] ??
                                          "patient_name"
                                        }
                                        onChange={(e) =>
                                          handleStepChange(step.id, {
                                            variable_mappings: {
                                              ...step.variable_mappings,
                                              [v]: e.target
                                                .value as VariableFieldKey,
                                            },
                                          })
                                        }
                                        className="w-full text-xs bg-transparent text-[#0F172A] focus:outline-none"
                                      >
                                        {VARIABLE_OPTIONS.map((opt) => (
                                          <option
                                            key={opt.value}
                                            value={opt.value}
                                          >
                                            {opt.label}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            <div className="pt-3 border-t border-slate-100">
                              <button
                                type="button"
                                onClick={() => {
                                  handleDeleteStep(step.id);
                                  setSelectedNodeId(null);
                                  setDrawerOpen(false);
                                }}
                                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>
                                  {step.node_type === "BRANCH"
                                    ? "Delete Branch"
                                    : "Delete Step"}
                                </span>
                              </button>
                            </div>
                          </div>
                        );
                      })()
                    )}
                  </div>
                </aside>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Campaign Tracker + Live Message Queue */}
      {activeTab === "tracker" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap p-1 rounded-xl bg-white border border-slate-200/80 shadow-2xs gap-1">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "pending_left", label: "Has Pending Left" },
                  { id: "completed_all", label: "Completed All" },
                  { id: "has_failed", label: "Has Failed" },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setTrackerFilter(chip.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    trackerFilter === chip.id
                      ? "bg-[#0049C2] text-white shadow-xs"
                      : "text-[#64748B] hover:text-[#0F172A]"
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={fetchTracker}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#0049C2]" />
              <span>Refresh Tracker</span>
            </button>
          </div>

          {filteredTrackerCampaigns.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-10 text-center space-y-2">
              <ListChecks className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-[#0F172A]">
                No matching drip campaigns
              </p>
              <p className="text-xs text-[#64748B]">
                Book an appointment or configure active steps in the Drip
                Builder to track per-patient progress here.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredTrackerCampaigns.map((campaign) => (
                <CampaignTrackerCard
                  key={campaign.appointment_id}
                  campaign={campaign}
                  onRefresh={async () => {
                    await Promise.all([
                      fetchTracker(),
                      fetchQueue(),
                      fetchFlows(),
                    ]);
                  }}
                  onError={(err) => setMetaError(err)}
                  onToast={showToast}
                />
              ))}
            </div>
          )}

          {/* Live Message Queue Table (Moved into Campaign Tracker Tab) */}
          <section className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.03)] overflow-hidden">
            <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200/70 flex items-center justify-center text-[#0049C2]">
                  <MessageCircle className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-[#0F172A]">
                    Live Message Queue
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    {queueCounts.pending} pending · {queueCounts.sent} sent ·{" "}
                    {queueCounts.failed} failed · {queueCounts.cancelled}{" "}
                    cancelled
                  </p>
                </div>
              </div>

              <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200/70">
                {(
                  ["all", "pending", "sent", "failed", "cancelled"] as const
                ).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize transition-all cursor-pointer ${
                      statusFilter === st
                        ? "bg-white text-[#0F172A] shadow-xs"
                        : "text-[#64748B] hover:text-[#0F172A]"
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                    <th className="py-3 px-4 sm:px-6">Recipient</th>
                    <th className="py-3 px-4">Phone</th>
                    <th className="py-3 px-4">Template</th>
                    <th className="py-3 px-4">Scheduled For</th>
                    <th className="py-3 px-4">Status / Delivery</th>
                    <th className="py-3 px-4 sm:px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredQueue.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-10 text-center text-sm text-[#64748B]"
                      >
                        No queued messages yet. Book an appointment or trigger a
                        status change to enqueue messages from your active flows.
                      </td>
                    </tr>
                  ) : (
                    filteredQueue.map((item) => (
                      <tr
                        key={item.id}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="py-3.5 px-4 sm:px-6 font-semibold text-[#0F172A]">
                          <div className="flex items-center gap-2">
                            <span>{item.patient_name ?? "Customer"}</span>
                            <span
                              className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                                item.recipient_type === "DOCTOR" ||
                                (item.recipient_type as string) === "ALERT"
                                  ? "bg-purple-50 text-purple-700 border-purple-200/80"
                                  : "bg-blue-50 text-[#0049C2] border-blue-200/80"
                              }`}
                            >
                              {item.recipient_type === "DOCTOR" ||
                              (item.recipient_type as string) === "ALERT"
                                ? "Alert"
                                : "Customer"}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-[#0F172A] whitespace-nowrap">
                          +{item.phone.replace(/^\+/, "")}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="font-mono text-xs text-[#64748B] bg-slate-100 px-2 py-0.5 rounded-md">
                            {item.template_name}
                          </span>
                          {item.error_message && (
                            <p className="text-[11px] text-rose-600 mt-1 max-w-xs">
                              {item.error_message}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#64748B] whitespace-nowrap">
                          {formatScheduleTime(item.scheduled_at)}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize border ${
                                QUEUE_STATUS_STYLES[item.status]
                              }`}
                            >
                              {item.status}
                            </span>
                            {item.delivery_status &&
                              item.delivery_status !== item.status && (
                                <span className="text-[11px] font-medium text-[#0049C2] capitalize">
                                  ({item.delivery_status})
                                </span>
                              )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 sm:px-6 text-right whitespace-nowrap">
                          {item.status === "pending" ||
                          item.status === "failed" ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={actionQueueId === item.id}
                                onClick={() =>
                                  handleQueueAction(item, "send_now")
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#0049C2] hover:bg-[#003B9E] transition-colors cursor-pointer disabled:opacity-60"
                              >
                                {actionQueueId === item.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Send className="w-3 h-3" />
                                )}
                                <span>
                                  {item.status === "failed"
                                    ? "Retry"
                                    : "Send Now"}
                                </span>
                              </button>
                              {item.status === "pending" && (
                                <button
                                  type="button"
                                  disabled={actionQueueId === item.id}
                                  onClick={() =>
                                    handleQueueAction(item, "cancel")
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                                >
                                  <XCircle className="w-3 h-3" />
                                  <span>Cancel</span>
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                              <Ban className="w-3 h-3" />
                              <span>—</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: Live Meta Templates */}
      {activeTab === "templates" && (
        <div className="space-y-4 p-5">
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={handleSyncTemplates}
              disabled={isSyncingTemplates}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60"
            >
              {isSyncingTemplates ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0049C2]" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5 text-[#0049C2]" />
              )}
              <span>Sync from Meta</span>
            </button>

            {userRole === "SUPER_ADMIN" ? (
              <button
                type="button"
                onClick={() => setCreateModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-[#0049C2] hover:bg-[#003B9E] shadow-sm shadow-blue-900/15 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Template</span>
              </button>
            ) : (
              <span className="inline-flex items-center px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
                Read-Only · Managed by Super Admin
              </span>
            )}
          </div>

          {templates.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-10 text-center space-y-3">
              <FileText className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-[#0F172A]">
                No templates found on this WABA
              </p>
              <p className="text-xs text-[#64748B]">
                Click <strong>Sync from Meta</strong> or{" "}
                <strong>Create Template</strong> to submit a new WhatsApp
                template.
              </p>
            </div>
          ) : (
            <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {templates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-mono font-semibold text-[#0F172A] truncate">
                          {tpl.name}
                        </h3>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                            {tpl.category}
                          </span>
                          <span className="text-[11px] text-[#64748B]">
                            lang: {tpl.language}
                          </span>
                        </div>
                      </div>

                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${
                          TEMPLATE_STATUS_STYLES[tpl.status]
                        }`}
                      >
                        {tpl.status}
                      </span>
                    </div>

                    <div className="rounded-xl bg-[#EFEAE2] p-3">
                      <div className="bg-white rounded-xl rounded-tl-none p-3 shadow-2xs border border-black/5 space-y-1 text-xs text-[#111B21]">
                        {tpl.header && (
                          <p className="font-semibold text-[#0F172A]">
                            {tpl.header}
                          </p>
                        )}
                        <p className="leading-relaxed whitespace-pre-line">
                          {tpl.body}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </section>
          )}
        </div>
      )}

      {/* Meta API & Numbers Configure Slide-Over Drawer */}
      {settingsDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px]"
            onClick={() => setSettingsDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-full max-w-md bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200/80 flex items-center justify-between bg-[#FAFAFA]">
              <div className="flex items-center gap-2.5">
                <Settings2 className="w-4 h-4 text-[#0049C2]" />
                <h2 className="text-base font-semibold text-[#0F172A]">
                  Meta API &amp; Numbers
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSettingsDrawerOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveSettings}
              className="flex-1 overflow-y-auto p-6 space-y-4"
            >
              <div>
                <label
                  htmlFor="meta-waba-id"
                  className="block text-xs font-semibold text-[#0F172A] mb-1"
                >
                  WABA ID
                </label>
                <input
                  id="meta-waba-id"
                  type="text"
                  value={settings.wabaId}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, wabaId: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#0049C2]"
                />
              </div>

              <div>
                <label
                  htmlFor="meta-phone-id"
                  className="block text-xs font-semibold text-[#0F172A] mb-1"
                >
                  Phone Number ID
                </label>
                <input
                  id="meta-phone-id"
                  type="text"
                  value={settings.phoneNumberId}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      phoneNumberId: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#0049C2]"
                />
              </div>

              <div>
                <label
                  htmlFor="meta-doctor-phone"
                  className="block text-xs font-semibold text-[#0F172A] mb-1"
                >
                  Doctor Alert WhatsApp Number
                </label>
                <input
                  id="meta-doctor-phone"
                  type="tel"
                  placeholder="919893130360"
                  value={settings.doctorAlertNumber}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      doctorAlertNumber: e.target.value
                        .replace(/\D/g, "")
                        .slice(0, 15),
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#0049C2]"
                />
              </div>

              <div>
                <label
                  htmlFor="meta-country-code"
                  className="block text-xs font-semibold text-[#0F172A] mb-1"
                >
                  Default Country Code
                </label>
                <input
                  id="meta-country-code"
                  type="text"
                  value={settings.defaultCountryCode}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      defaultCountryCode: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#0049C2]"
                />
              </div>

              <div className="flex items-center gap-2 text-xs text-[#64748B] bg-slate-50 border border-slate-200/70 rounded-xl px-3.5 py-2.5">
                <ShieldCheck className="w-4 h-4 text-[#0049C2] shrink-0" />
                <span>
                  <code className="font-mono">WHATSAPP_ACCESS_TOKEN</code> stays
                  server-side in <code className="font-mono">.env.local</code> /
                  Vercel secrets.
                </span>
              </div>

              {debugResult && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs font-mono text-[#0F172A] space-y-1">
                  <p className="font-sans font-semibold text-[#0F172A]">
                    Token Diagnostic
                  </p>
                  <p>
                    is_valid: {String(debugResult.is_valid)} · app_id:{" "}
                    {debugResult.app_id ?? "null"} · token_prefix:{" "}
                    {debugResult.token_prefix ?? "null"}
                  </p>
                </div>
              )}

              <div className="pt-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleDebugToken}
                  disabled={isDebugging}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50 cursor-pointer disabled:opacity-60"
                >
                  {isDebugging ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0049C2]" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5 text-[#0049C2]" />
                  )}
                  <span>Verify Token</span>
                </button>

                <button
                  type="submit"
                  disabled={isSavingSettings}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-[#0049C2] hover:bg-[#003B9E] cursor-pointer disabled:opacity-60"
                >
                  {isSavingSettings ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>Save Settings</span>
                </button>
              </div>
            </form>
          </aside>
        </div>
      )}

      <CreateTemplateModal
        isOpen={createModalOpen}
        wabaId={settings.wabaId}
        onClose={() => setCreateModalOpen(false)}
        onCreated={async (tpl) => {
          setCreateModalOpen(false);
          showToast(`Submitted template "${tpl.name}" (${tpl.status})`);
          await fetchTemplates(settings.wabaId);
        }}
      />

      {/* Custom Events Manager Modal */}
      {eventsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  Flow Events Registry
                </h3>
                <p className="text-xs text-[#64748B]">
                  Create custom events to trigger WhatsApp flows via API.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEventsModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-[#0F172A] hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[65vh] overflow-y-auto">
              <form
                onSubmit={handleCreateCustomEvent}
                className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
              >
                <p className="text-xs font-semibold text-[#0F172A]">
                  + Add Custom Event
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Label (e.g. Treatment Plan Sent)"
                    value={newEventLabel}
                    onChange={(e) => setNewEventLabel(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:outline-none focus:border-[#0049C2]"
                  />
                  <input
                    type="text"
                    placeholder="Optional description"
                    value={newEventDescription}
                    onChange={(e) => setNewEventDescription(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:outline-none focus:border-[#0049C2]"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#0049C2] hover:bg-[#003B9E] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create Event</span>
                </button>
              </form>

              <div className="space-y-2">
                {flowEvents.map((evt) => (
                  <div
                    key={evt.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 px-3.5 py-2.5 bg-white"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-[#0F172A]">
                          {evt.label}
                        </span>
                        <code className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                          {evt.key}
                        </code>
                        {evt.is_system && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700">
                            System
                          </span>
                        )}
                      </div>
                      {evt.description && (
                        <p className="text-[11px] text-[#64748B] truncate mt-0.5">
                          {evt.description}
                        </p>
                      )}
                    </div>
                    {!evt.is_system && (
                      <button
                        type="button"
                        onClick={() => handleDeleteCustomEvent(evt.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
