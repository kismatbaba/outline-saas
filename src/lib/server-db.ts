import { HOLIDAYS } from "@/data/holidays";
import {
  ALL_30MIN_SLOTS,
  DEFAULT_WEEKLY_SCHEDULE,
  SEEDED_BOOKINGS,
  isSundayDate,
  parseDateKey,
} from "@/lib/slots";
import { normalizeWhatsAppPhone } from "@/lib/whatsapp";

export type RecipientType = "PATIENT" | "DOCTOR" | "CUSTOMER" | "ALERT";

export function isAlertRecipient(r?: string | null): boolean {
  return r === "DOCTOR" || r === "ALERT";
}

export interface DbPatient {
  id: string;
  workspace_id?: string;
  name: string;
  phone: string;
  email: string;
  referral_code: string;
  drip_opt_in?: boolean;
  custom_fields?: Record<string, unknown>;
  last_visit_at?: string | null;
  created_at: string;
}

export interface DbReferralCard {
  code: string;
  owner_patient_id: string | null;
  status: "unassigned" | "assigned" | "claimed" | "converted";
  claimed_by_phone: string | null;
  created_at: string;
}

export interface DbAppointment {
  id: string;
  workspace_id?: string;
  patient_id: string;
  appointment_date: string; // YYYY-MM-DD
  slot_time: string;
  status: string;
  treatment_reason?: string | null;
  service_name?: string | null;
  payment_amount?: number | null;
  status_updated_at?: string | null;
  referred_by_code: string | null;
  notes: string | null;
  drip_notes?: string | null;
  custom_fields?: Record<string, unknown>;
  created_at: string;
}

export type StatusColor =
  | "blue"
  | "emerald"
  | "amber"
  | "rose"
  | "slate"
  | "purple";

export interface AppointmentStatusItem {
  id: string;
  workspace_id: string | null;
  workspace_name?: string | null;
  key: string;
  label: string;
  color: StatusColor;
  description?: string | null;
  is_system: boolean;
  sort_order: number;
  created_at: string;
}

export interface AppointmentStatusLogItem {
  id: string;
  appointment_id: string;
  workspace_id: string;
  old_status: string | null;
  new_status: string;
  service_name?: string | null;
  payment_amount?: number | null;
  note?: string | null;
  changed_by_user_id?: string | null;
  changed_by_email?: string | null;
  created_at: string;
}

export const SYSTEM_APPOINTMENT_STATUSES: Omit<
  AppointmentStatusItem,
  "created_at"
>[] = [
  {
    id: "st_booked",
    workspace_id: null,
    key: "BOOKED",
    label: "Booked",
    color: "blue",
    description: "Initial appointment booked online or at front desk.",
    is_system: true,
    sort_order: 1,
  },
  {
    id: "st_visited_purchased",
    workspace_id: null,
    key: "VISITED_PURCHASED",
    label: "Visited · Purchased",
    color: "emerald",
    description:
      "Customer visited and completed treatment/package purchase. Triggers post-purchase care flow.",
    is_system: true,
    sort_order: 2,
  },
  {
    id: "st_visited_no_purchase",
    workspace_id: null,
    key: "VISITED_NO_PURCHASE",
    label: "Visited · No Purchase",
    color: "amber",
    description:
      "Customer visited for consultation without purchasing yet. Triggers follow-up re-engagement flow.",
    is_system: true,
    sort_order: 3,
  },
  {
    id: "st_no_show",
    workspace_id: null,
    key: "NO_SHOW",
    label: "No-Show",
    color: "rose",
    description: "Customer did not attend the scheduled appointment.",
    is_system: true,
    sort_order: 4,
  },
  {
    id: "st_cancelled",
    workspace_id: null,
    key: "CANCELLED",
    label: "Cancelled",
    color: "slate",
    description: "Appointment was cancelled.",
    is_system: true,
    sort_order: 5,
  },
];

export type DripTriggerEvent =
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

export type CanonicalTriggerEvent =
  | "BOOKING_CREATED"
  | "BEFORE_APPOINTMENT"
  | "STATUS_COMPLETED"
  | "STATUS_NO_SHOW"
  | "STATUS_CANCELLED"
  | "PATIENT_KEYWORD"
  | "MANUAL";

export interface TriggerConfig {
  keyword?: string;
  eventKey?: string;
  triggerType?: TriggerType;
  published?: boolean;
  timingMode?: TimingMode;
  offsetValue?: number;
  offsetUnit?: "minutes" | "hours" | "days";
  fixedDatetime?: string | null;
}

export type TriggerType = "EVENT" | "TIME" | "OPTION_REPLY";

export type TimingMode =
  | "IMMEDIATE"
  | "AFTER_PARENT"
  | "BEFORE_APPOINTMENT"
  | "FIXED_DATETIME"
  | "DELAY_AFTER_TRIGGER";

export interface FlowEventItem {
  id: string;
  key: string;
  label: string;
  description?: string | null;
  is_system: boolean;
  created_at: string;
}

export interface PatientFlowSession {
  id: string;
  appointment_id?: string | null;
  patient_id: string;
  patient_phone: string;
  flow_id: string;
  current_node_id: string;
  status: "WAITING_REPLY" | "COMPLETED";
  context_json?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export const SYSTEM_FLOW_EVENTS: Omit<FlowEventItem, "created_at">[] = [
  {
    id: "evt_appointment_booked",
    key: "appointment_booked",
    label: "Appointment Booked",
    description: "Fires when a patient or walk-in books an appointment.",
    is_system: true,
  },
  {
    id: "evt_appointment_completed",
    key: "appointment_completed",
    label: "Appointment Completed",
    description: "Fires when staff marks an appointment as Completed.",
    is_system: true,
  },
  {
    id: "evt_no_show",
    key: "no_show",
    label: "No-Show",
    description: "Fires when an appointment is marked as No-Show.",
    is_system: true,
  },
  {
    id: "evt_cancelled",
    key: "cancelled",
    label: "Appointment Cancelled",
    description: "Fires when an appointment is cancelled.",
    is_system: true,
  },
  {
    id: "evt_manual_followup",
    key: "manual_followup",
    label: "Manual Follow-Up",
    description: "Triggered manually from a patient's CRM profile.",
    is_system: true,
  },
];

export type SendWindowMode = "ANYTIME" | "QUIET_HOURS_9AM_9PM";

export type FlowCategoryType =
  | "welcome"
  | "message"
  | "participation"
  | "menu"
  | "custom";

export interface MenuShortcutItem {
  id: string;
  label: string;
  targetFlowId: string;
}

export type VariableFieldKey =
  | "patient_name"
  | "patient_phone"
  | "patient_email"
  | "appointment_date"
  | "slot_time"
  | "clinic_name"
  | "doctor_name"
  | "referral_code"
  | "lead.name"
  | "lead.phone"
  | "lead.email"
  | "lead.service"
  | "appointment.date"
  | "appointment.slot"
  | "status.label"
  | "workspace.name"
  | (string & {});

export type DripStepNodeType =
  | "TRIGGER"
  | "MESSAGE"
  | "CHOICE"
  | "TIME"
  | "END"
  | "BRANCH";

export interface BranchOptionConfig {
  key: string;
  label: string;
}

export interface DbDripStep {
  id: string;
  workspace_id?: string;
  flow_id: string;
  step_order: number;
  node_type?: DripStepNodeType;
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
  recipient_type: RecipientType;
  variable_mappings: Record<string, VariableFieldKey>;
  position_x?: number | null;
  position_y?: number | null;
  enabled: boolean;
  created_at: string;
}

export interface FlowEdgeConfig {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  branch_key?: string | null;
  branch_label?: string | null;
  trigger_type?: TriggerType | null;
  triggerType?: TriggerType | null;
  delay?: {
    value: number;
    unit: "minutes" | "hours" | "days";
    mode: TimingMode;
  } | null;
}

export interface FlowGraphSnapshot {
  trigger_event?: DripTriggerEvent;
  trigger_config?: TriggerConfig;
  trigger_x?: number | null;
  trigger_y?: number | null;
  flow_edges?: FlowEdgeConfig[];
  steps?: DbDripStep[];
}

export interface DbDripFlow {
  id: string;
  workspace_id?: string;
  trigger_event: DripTriggerEvent;
  trigger_config?: TriggerConfig;
  trigger_x?: number | null;
  trigger_y?: number | null;
  flow_edges?: FlowEdgeConfig[];
  draft_graph_json?: FlowGraphSnapshot | null;
  published_graph_json?: FlowGraphSnapshot | null;
  published_at?: string | null;
  flow_type?: FlowCategoryType;
  name: string;
  description?: string | null;
  is_core?: boolean;
  menu_shortcuts?: MenuShortcutItem[];
  enabled: boolean;
  steps: DbDripStep[];
  created_at: string;
}

export interface DbWhatsAppQueueItem {
  id: string;
  workspace_id?: string;
  appointment_id: string;
  patient_id?: string | null;
  flow_id?: string | null;
  drip_step_id?: string | null;
  recipient_type?: RecipientType;
  patient_name?: string;
  phone: string;
  template_name: string;
  template_params: string[];
  scheduled_at: string;
  sent_at?: string | null;
  status: "pending" | "sent" | "cancelled" | "failed";
  delivery_status?: "sent" | "delivered" | "read" | "failed" | null;
  meta_message_id?: string | null;
  error_message: string | null;
  admin_note?: string | null;
  created_at: string;
}

export interface ServerWhatsAppSettings {
  wabaId?: string;
  phoneNumberId?: string;
  doctorAlertNumber?: string;
  defaultCountryCode?: string;
}

interface ServerStore {
  patients: Map<string, DbPatient>;
  patientsByPhone: Map<string, string>;
  referralCards: Map<string, DbReferralCard>;
  appointments: Map<string, DbAppointment>;
  holidays: Map<string, string>;
  blockedSlots: Map<string, Set<string>>;
  dripFlows: Map<string, DbDripFlow>;
  flowEvents: Map<string, FlowEventItem>;
  patientFlowSessions: Map<string, PatientFlowSession>;
  whatsappQueue: Map<string, DbWhatsAppQueueItem>;
  whatsappSettings: ServerWhatsAppSettings;
}

const globalForDb = globalThis as unknown as {
  __bhatnagarServerDb?: ServerStore;
};

function generateReferralCode(name: string, phone: string): string {
  const prefix = name
    .replace(/[^a-zA-Z]/g, "")
    .slice(0, 3)
    .toUpperCase()
    .padEnd(3, "X");
  const suffix = phone.slice(-4);
  return `VIP-Card-${prefix}${suffix}`;
}

function createInitialDripFlows(): Map<string, DbDripFlow> {
  const now = new Date().toISOString();
  const flows: DbDripFlow[] = [
    {
      id: "flow_booking_created",
      trigger_event: "booking_created",
      flow_type: "welcome",
      name: "Welcome Flow",
      description:
        "Instant greeting & booking confirmation triggered when a patient books.",
      is_core: true,
      menu_shortcuts: [],
      enabled: true,
      steps: [],
      created_at: now,
    },
    {
      id: "flow_pre_appointment",
      trigger_event: "pre_appointment",
      flow_type: "message",
      name: "Message Flow",
      description:
        "Multi-step automated countdown reminders, tips, and follow-up sequences.",
      is_core: true,
      menu_shortcuts: [],
      enabled: true,
      steps: [],
      created_at: now,
    },
    {
      id: "flow_completed",
      trigger_event: "completed",
      flow_type: "participation",
      name: "Participation Flow (Completed)",
      description:
        "Event-triggered post-visit review & VIP referral pass branch.",
      is_core: true,
      menu_shortcuts: [],
      enabled: true,
      steps: [],
      created_at: now,
    },
    {
      id: "flow_no_show",
      trigger_event: "no_show",
      flow_type: "participation",
      name: "Participation Flow (No-Show)",
      description: "Action-triggered rebooking branch when a patient misses a slot.",
      is_core: true,
      menu_shortcuts: [],
      enabled: true,
      steps: [],
      created_at: now,
    },
    {
      id: "flow_menu",
      trigger_event: "menu",
      flow_type: "menu",
      name: "Menu Flow",
      description:
        "Quick-reply shortcut buttons that route patients directly to a flow.",
      is_core: true,
      menu_shortcuts: [
        { id: "sc_1", label: "Book Slot", targetFlowId: "flow_booking_created" },
        { id: "sc_2", label: "Reschedule", targetFlowId: "flow_pre_appointment" },
        { id: "sc_3", label: "Clinic Location", targetFlowId: "" },
        { id: "sc_4", label: "Services", targetFlowId: "" },
        { id: "sc_5", label: "Talk to Doctor", targetFlowId: "" },
      ],
      enabled: true,
      steps: [],
      created_at: now,
    },
  ];

  return new Map(flows.map((f) => [f.id, f]));
}

function initStore(): ServerStore {
  const store: ServerStore = {
    patients: new Map(),
    patientsByPhone: new Map(),
    referralCards: new Map(),
    appointments: new Map(),
    holidays: new Map(
      Object.entries(HOLIDAYS).map(([date, info]) => [date, info.name])
    ),
    blockedSlots: new Map(),
    dripFlows: createInitialDripFlows(),
    flowEvents: new Map(
      SYSTEM_FLOW_EVENTS.map((e) => [
        e.key,
        { ...e, created_at: new Date().toISOString() },
      ])
    ),
    patientFlowSessions: new Map(),
    whatsappQueue: new Map(),
    whatsappSettings: {},
  };

  for (const seed of SEEDED_BOOKINGS) {
    let patientId = store.patientsByPhone.get(seed.phone);
    if (!patientId) {
      patientId = `pat_${seed.phone}`;
      const referralCode = generateReferralCode(seed.fullName, seed.phone);
      store.patients.set(patientId, {
        id: patientId,
        name: seed.fullName,
        phone: seed.phone,
        email: seed.email,
        referral_code: referralCode,
        created_at: seed.createdAt,
      });
      store.patientsByPhone.set(seed.phone, patientId);
      store.referralCards.set(referralCode, {
        code: referralCode,
        owner_patient_id: patientId,
        status: "assigned",
        claimed_by_phone: null,
        created_at: seed.createdAt,
      });
    }

    const mappedStatus: DbAppointment["status"] =
      seed.status === "Completed"
        ? "completed"
        : seed.status === "Cancelled"
          ? "cancelled"
          : seed.status === "No-Show"
            ? "no_show"
            : "scheduled";

    store.appointments.set(seed.id, {
      id: seed.id,
      patient_id: patientId,
      appointment_date: seed.dateKey,
      slot_time: seed.slotLabel,
      status: mappedStatus,
      referred_by_code: null,
      notes: seed.notes ?? null,
      created_at: seed.createdAt,
    });
  }

  return store;
}

export function getServerDb(): ServerStore {
  if (!globalForDb.__bhatnagarServerDb) {
    globalForDb.__bhatnagarServerDb = initStore();
  }
  return globalForDb.__bhatnagarServerDb;
}

export function computeStepDelayMs(
  value: number,
  unit: DbDripStep["delay_unit"]
): number {
  if (unit === "minutes") return value * 60 * 1000;
  if (unit === "hours") return value * 60 * 60 * 1000;
  return value * 24 * 60 * 60 * 1000;
}

export function resolveStepParams(
  mappings: Record<string, VariableFieldKey>,
  context: Record<string, string>
): string[] {
  const keys = Object.keys(mappings).sort((a, b) => Number(a) - Number(b));
  return keys.map((k) => {
    const raw = String(mappings[k] ?? "");
    if (raw.startsWith("static:")) {
      return raw.slice("static:".length).trim() || "—";
    }
    const val = context[raw]?.trim();
    return val || "—";
  });
}

export function normalizeTriggerEvent(
  raw: string | undefined | null
): CanonicalTriggerEvent {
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
    case "MANUAL":
    case "menu":
    case "custom":
    default:
      return "MANUAL";
  }
}

export function applyQuietHoursIst(
  isoTimestamp: string,
  sendWindow?: SendWindowMode | string | null
): string {
  if (sendWindow !== "QUIET_HOURS_9AM_9PM") return isoTimestamp;

  const utcMs = new Date(isoTimestamp).getTime();
  if (Number.isNaN(utcMs)) return isoTimestamp;

  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
  const istDate = new Date(utcMs + IST_OFFSET_MS);
  const istHour = istDate.getUTCHours();

  if (istHour >= 9 && istHour < 21) {
    return isoTimestamp;
  }

  // Outside 9 AM - 9 PM IST: schedule for 9:00 AM IST
  const targetIst = new Date(istDate.getTime());
  if (istHour >= 21) {
    targetIst.setUTCDate(targetIst.getUTCDate() + 1);
  }
  targetIst.setUTCHours(9, 0, 0, 0);

  return new Date(targetIst.getTime() - IST_OFFSET_MS).toISOString();
}

export function computeStepScheduledAt(
  step: Pick<
    DbDripStep,
    | "timing_mode"
    | "timing_direction"
    | "delay_value"
    | "delay_unit"
    | "send_window"
    | "fixed_datetime"
  >,
  appointmentDate?: string,
  slotTime?: string,
  parentTimestampMs?: number
): { scheduledAt: string; isImmediateNow: boolean } {
  const nowMs = Date.now();
  const baseMs = parentTimestampMs ?? nowMs;
  const nowIso = new Date(nowMs).toISOString();
  const mode: TimingMode =
    step.timing_mode ??
    (step.timing_direction === "before"
      ? "BEFORE_APPOINTMENT"
      : step.timing_direction === "after"
        ? "AFTER_PARENT"
        : "IMMEDIATE");

  let rawScheduledAt = new Date(baseMs).toISOString();
  if (
    mode === "IMMEDIATE" ||
    ((mode === "DELAY_AFTER_TRIGGER" || mode === "AFTER_PARENT") &&
      step.delay_value === 0)
  ) {
    rawScheduledAt = parentTimestampMs ? new Date(baseMs).toISOString() : nowIso;
  } else if (mode === "BEFORE_APPOINTMENT" && appointmentDate && slotTime) {
    const delayMs = computeStepDelayMs(step.delay_value, step.delay_unit);
    rawScheduledAt = computeSlotTimestamp(appointmentDate, slotTime, -delayMs);
  } else if (mode === "FIXED_DATETIME" && step.fixed_datetime) {
    const rawDt = step.fixed_datetime.trim();
    const withTz =
      /[zZ]|[+-]\d{2}:\d{2}$/.test(rawDt) ? rawDt : `${rawDt}:00+05:30`;
    const parsed = new Date(withTz);
    rawScheduledAt = Number.isNaN(parsed.getTime())
      ? nowIso
      : parsed.toISOString();
  } else {
    const delayMs = computeStepDelayMs(step.delay_value, step.delay_unit);
    rawScheduledAt = new Date(baseMs + delayMs).toISOString();
  }

  const finalScheduledAt = applyQuietHoursIst(rawScheduledAt, step.send_window);
  const isImmediateNow =
    (mode === "IMMEDIATE" ||
      ((mode === "DELAY_AFTER_TRIGGER" || mode === "AFTER_PARENT") &&
        step.delay_value === 0)) &&
    new Date(finalScheduledAt).getTime() <= nowMs + 1000;

  return { scheduledAt: finalScheduledAt, isImmediateNow };
}

/**
 * Computes an ISO UTC timestamp relative to an appointment date + slot start time.
 */
export function computeSlotTimestamp(
  dateKey: string,
  slotTime: string,
  offsetMs: number
): string {
  const startPart = slotTime.split("–")[0]?.trim() ?? "11:00 AM";
  const match = startPart.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  let hours = 11;
  let minutes = 0;
  if (match) {
    hours = Number(match[1]);
    minutes = Number(match[2]);
    const period = match[3].toUpperCase();
    if (period === "PM" && hours !== 12) hours += 12;
    if (period === "AM" && hours === 12) hours = 0;
  }
  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  const istDate = new Date(`${dateKey}T${hh}:${mm}:00+05:30`);
  return new Date(istDate.getTime() + offsetMs).toISOString();
}

export function getServerSlotsForDate(dateKey: string) {
  const db = getServerDb();
  if (isSundayDate(dateKey)) {
    return { status: "sunday" as const, slots: [] };
  }
  const holidayName = db.holidays.get(dateKey);
  if (holidayName) {
    return { status: "holiday" as const, holidayName, slots: [] };
  }

  const { year, monthIndex, day } = parseDateKey(dateKey);
  const weekday = new Date(year, monthIndex, day).getDay();
  const pair = DEFAULT_WEEKLY_SCHEDULE[weekday] ?? ["slot-0", "slot-12"];
  const slotMap = new Map(ALL_30MIN_SLOTS.map((s) => [s.id, s]));
  const blocked = db.blockedSlots.get(dateKey) ?? new Set<string>();

  const bookedTimes = new Set<string>();
  for (const appt of db.appointments.values()) {
    if (appt.appointment_date === dateKey && appt.status !== "cancelled") {
      bookedTimes.add(appt.slot_time);
    }
  }

  const slots = pair
    .map((id) => slotMap.get(id))
    .filter((s): s is NonNullable<typeof s> => Boolean(s))
    .map((s) => {
      const isBooked = bookedTimes.has(s.label);
      const isBlocked = blocked.has(s.id);
      return {
        id: s.id,
        label: s.label,
        booked: isBooked,
        blocked: isBlocked,
        available: !isBooked && !isBlocked,
      };
    });

  return { status: "working" as const, slots };
}

export function upsertPatient(input: {
  name: string;
  phone: string;
  email: string;
}): DbPatient {
  const db = getServerDb();
  const normalizedPhone = normalizeWhatsAppPhone(input.phone);
  const existingId = db.patientsByPhone.get(normalizedPhone);
  const now = new Date().toISOString();

  if (existingId) {
    const existing = db.patients.get(existingId)!;
    const updated: DbPatient = {
      ...existing,
      name: input.name.trim(),
      email: input.email.trim(),
      last_visit_at: now,
    };
    db.patients.set(existingId, updated);
    return updated;
  }

  const id = `pat_${normalizedPhone}_${Date.now()}`;
  const referralCode = generateReferralCode(input.name, normalizedPhone);

  const patient: DbPatient = {
    id,
    name: input.name.trim(),
    phone: normalizedPhone,
    email: input.email.trim(),
    referral_code: referralCode,
    last_visit_at: now,
    created_at: now,
  };

  db.patients.set(id, patient);
  db.patientsByPhone.set(normalizedPhone, id);
  db.referralCards.set(referralCode, {
    code: referralCode,
    owner_patient_id: id,
    status: "assigned",
    claimed_by_phone: null,
    created_at: now,
  });

  return patient;
}
