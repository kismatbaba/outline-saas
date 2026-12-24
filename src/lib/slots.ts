import { HOLIDAYS, HolidayInfo } from "@/data/holidays";

export type AppointmentStatus =
  | "Scheduled"
  | "Checked In"
  | "Completed"
  | "Cancelled"
  | "No-Show";

export interface TimeSlot {
  id: string;
  label: string;
  startTime: string;
  endTime: string;
}

export interface BookingRecord {
  id: string;
  dateKey: string;
  slotId: string;
  slotLabel: string;
  fullName: string;
  phone: string; // 10 digits without +91
  email: string;
  status: AppointmentStatus;
  notes?: string;
  source?: "Online" | "Walk-in" | "Seeded";
  createdAt: string;
}

export type DayStatus =
  | { type: "sunday" }
  | { type: "holiday"; name: string }
  | { type: "working" };

/**
 * Full catalog of 30-minute clinic slots (11:00 AM – 8:00 PM)
 * used as selectable options in the Admin Day-Wise Slot Manager.
 */
export const ALL_30MIN_SLOTS: TimeSlot[] = Array.from(
  { length: 18 },
  (_, index) => {
    const startMinutes = 11 * 60 + index * 30;
    const endMinutes = startMinutes + 30;

    const formatTime = (totalMins: number) => {
      const hours24 = Math.floor(totalMins / 60);
      const mins = totalMins % 60;
      const period = hours24 >= 12 ? "PM" : "AM";
      const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
      const minsStr = mins.toString().padStart(2, "0");
      return `${hours12}:${minsStr} ${period}`;
    };

    const startTime = formatTime(startMinutes);
    const endTime = formatTime(endMinutes);

    return {
      id: `slot-${index}`,
      label: `${startTime} – ${endTime}`,
      startTime,
      endTime,
    };
  }
);

// Backward-compatible export name
export const TIME_SLOTS = ALL_30MIN_SLOTS;

export type WeeklyScheduleMap = Record<number, [string, string]>; // weekday 1..6 -> [slotId1, slotId2]
export type DateOverridesMap = Record<string, [string, string]>; // dateKey -> [slotId1, slotId2]

/**
 * Pre-seeded realistic 2-slot schedules for Monday (1) through Saturday (6).
 */
export const DEFAULT_WEEKLY_SCHEDULE: WeeklyScheduleMap = {
  1: ["slot-0", "slot-12"], // Mon: 11:00 AM – 11:30 AM, 5:00 PM – 5:30 PM
  2: ["slot-2", "slot-14"], // Tue: 12:00 PM – 12:30 PM, 6:00 PM – 6:30 PM
  3: ["slot-1", "slot-11"], // Wed: 11:30 AM – 12:00 PM, 4:30 PM – 5:00 PM
  4: ["slot-4", "slot-15"], // Thu: 1:00 PM – 1:30 PM, 6:30 PM – 7:00 PM
  5: ["slot-0", "slot-13"], // Fri: 11:00 AM – 11:30 AM, 5:30 PM – 6:00 PM
  6: ["slot-1", "slot-10"], // Sat: 11:30 AM – 12:00 PM, 4:00 PM – 4:30 PM
};

export const STORAGE_KEY = "apex_dental_demo_bookings_v2";
export const SEEDED_FLAG_KEY = "apex_dental_demo_seeded_v2";
export const CUSTOM_HOLIDAYS_KEY = "apex_dental_custom_holidays_v1";
export const DELETED_HOLIDAYS_KEY = "apex_dental_deleted_holidays_v1";
export const BLOCKED_SLOTS_KEY = "apex_dental_blocked_slots_v1";
export const WEEKLY_SCHEDULE_KEY = "apex_dental_weekly_schedule_v1";
export const DATE_OVERRIDES_KEY = "apex_dental_date_overrides_v1";
export const ADMIN_AUTH_KEY = "apex_dental_admin_auth_v1";
export const DRIP_FLOWS_KEY = "bhatnagar_drip_flows_v2";
export const WA_QUEUE_KEY = "bhatnagar_whatsapp_queue_v2";
export const WA_SETTINGS_KEY = "bhatnagar_whatsapp_settings_v1";
export const WA_TEMPLATES_KEY = "bhatnagar_whatsapp_templates_v2";

export interface WhatsAppSettings {
  wabaId: string;
  phoneNumberId: string;
  doctorAlertNumber: string;
  defaultCountryCode: string;
}

export const DEFAULT_WA_SETTINGS: WhatsAppSettings = {
  wabaId: "",
  phoneNumberId: "",
  doctorAlertNumber: "9876543210",
  defaultCountryCode: "+91",
};

export type WaTemplateStatus = "APPROVED" | "PENDING" | "REJECTED";
export type WaTemplateCategory = "UTILITY" | "MARKETING";

export interface WhatsAppTemplateItem {
  id: string;
  name: string;
  status: WaTemplateStatus;
  category: WaTemplateCategory;
  language: string;
  header?: string;
  body: string;
  samples?: string[];
}

export const DEFAULT_WA_TEMPLATES: WhatsAppTemplateItem[] = [];

export type DripStepId =
  | "immediate_confirmation"
  | "reminder_24h"
  | "headsup_2h"
  | "post_visit_review_3h"
  | "referral_pass_2d"
  | "no_show_rebook_1h";

export interface DripFlowStep {
  id: DripStepId;
  title: string;
  templateName: string;
  triggerLabel: string;
  delayValue: number;
  delayUnit: "minutes" | "hours" | "days";
  timingDirection: "immediate" | "before" | "after";
  enabled: boolean;
  description: string;
}

export type WaQueueStatus = "pending" | "sent" | "cancelled" | "failed";

export interface WhatsAppQueueItem {
  id: string;
  appointmentId: string;
  patientName: string;
  phone: string;
  templateName: string;
  scheduledAt: string;
  status: WaQueueStatus;
  errorMessage?: string;
}

export const DEFAULT_DRIP_FLOWS: DripFlowStep[] = [];

export const SEEDED_WA_QUEUE: WhatsAppQueueItem[] = [];

/**
 * Demo "Today" date so the January 2027 presentation has a live schedule out of the box.
 */
export const DEMO_TODAY_DATE = "2027-01-02";

export const SEEDED_BOOKINGS: BookingRecord[] = [
  {
    id: "seed-1",
    dateKey: "2027-01-02", // Saturday: slot-1 & slot-10
    slotId: "slot-1",
    slotLabel: "11:30 AM – 12:00 PM",
    fullName: "Ananya Deshmukh",
    phone: "9820112233",
    email: "ananya.deshmukh@example.com",
    status: "Completed",
    notes: "Routine scaling & polishing completed. Advised soft-bristle brush.",
    source: "Seeded",
    createdAt: "2026-12-28T09:15:00.000Z",
  },
  {
    id: "seed-2",
    dateKey: "2027-01-04", // Monday: slot-0 & slot-12
    slotId: "slot-0",
    slotLabel: "11:00 AM – 11:30 AM",
    fullName: "Rohan Malhotra",
    phone: "9819445566",
    email: "rohan.malhotra@example.com",
    status: "Checked In",
    notes: "Follow-up for clear aligners — check upper tray fit.",
    source: "Seeded",
    createdAt: "2026-12-29T11:30:00.000Z",
  },
  {
    id: "seed-3",
    dateKey: "2027-01-04", // Monday
    slotId: "slot-12",
    slotLabel: "5:00 PM – 5:30 PM",
    fullName: "Priya Nair",
    phone: "9820778899",
    email: "priya.nair@example.com",
    status: "Scheduled",
    notes: "Sensitive to cold on lower left molar. Check for hairline crack.",
    source: "Seeded",
    createdAt: "2026-12-30T14:20:00.000Z",
  },
  {
    id: "seed-4",
    dateKey: "2027-01-05", // Tuesday: slot-2 & slot-14
    slotId: "slot-2",
    slotLabel: "12:00 PM – 12:30 PM",
    fullName: "Vikramaditya Joshi",
    phone: "9920334455",
    email: "vikram.joshi@example.com",
    status: "Scheduled",
    notes: "Ceramic crown shade matching.",
    source: "Seeded",
    createdAt: "2026-12-31T10:05:00.000Z",
  },
  {
    id: "seed-5",
    dateKey: "2027-01-06", // Wednesday: slot-1 & slot-11
    slotId: "slot-1",
    slotLabel: "11:30 AM – 12:00 PM",
    fullName: "Rohan Malhotra",
    phone: "9819445566",
    email: "rohan.malhotra@example.com",
    status: "Scheduled",
    notes: "Deliver next set of aligner trays (Stage 4 & 5).",
    source: "Seeded",
    createdAt: "2026-12-29T11:35:00.000Z",
  },
  {
    id: "seed-6",
    dateKey: "2027-01-07", // Thursday: slot-4 & slot-15
    slotId: "slot-4",
    slotLabel: "1:00 PM – 1:30 PM",
    fullName: "Meera Krishnan",
    phone: "9833556677",
    email: "meera.k@example.com",
    status: "No-Show",
    notes: "Did not arrive for root canal assessment; follow up via WhatsApp.",
    source: "Seeded",
    createdAt: "2026-12-30T16:40:00.000Z",
  },
  {
    id: "seed-7",
    dateKey: "2027-01-08", // Friday: slot-0 & slot-13
    slotId: "slot-0",
    slotLabel: "11:00 AM – 11:30 AM",
    fullName: "Siddharth Kulkarni",
    phone: "9769112244",
    email: "siddharth.k@example.com",
    status: "Cancelled",
    notes: "Patient rescheduled due to outstation travel.",
    source: "Seeded",
    createdAt: "2027-01-01T08:10:00.000Z",
  },
  {
    id: "seed-8",
    dateKey: "2027-01-08", // Friday
    slotId: "slot-13",
    slotLabel: "5:30 PM – 6:00 PM",
    fullName: "Ananya Deshmukh",
    phone: "9820112233",
    email: "ananya.deshmukh@example.com",
    status: "Scheduled",
    notes: "Teeth whitening consultation (VIP repeat patient).",
    source: "Seeded",
    createdAt: "2027-01-01T12:00:00.000Z",
  },
  {
    id: "seed-9",
    dateKey: "2027-01-12", // Tuesday
    slotId: "slot-14",
    slotLabel: "6:00 PM – 6:30 PM",
    fullName: "Kabir Bhatia",
    phone: "9821990011",
    email: "kabir.bhatia@example.com",
    status: "Completed",
    notes: "Composite filling on #16 completed smoothly.",
    source: "Seeded",
    createdAt: "2027-01-01T15:45:00.000Z",
  },
  {
    id: "seed-10",
    dateKey: "2027-01-18", // Monday
    slotId: "slot-12",
    slotLabel: "5:00 PM – 5:30 PM",
    fullName: "Ananya Deshmukh",
    phone: "9820112233",
    email: "ananya.deshmukh@example.com",
    status: "Scheduled",
    notes: "Post-whitening sensitivity check.",
    source: "Seeded",
    createdAt: "2027-01-01T17:30:00.000Z",
  },
];

export function formatDateKey(
  year: number,
  monthIndex: number,
  day: number
): string {
  const m = String(monthIndex + 1).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${year}-${m}-${d}`;
}

export function parseDateKey(dateKey: string): {
  year: number;
  monthIndex: number;
  day: number;
} {
  const [y, m, d] = dateKey.split("-").map(Number);
  return { year: y, monthIndex: m - 1, day: d };
}

export function isSundayDate(dateKey: string): boolean {
  const { year, monthIndex, day } = parseDateKey(dateKey);
  return new Date(year, monthIndex, day).getDay() === 0;
}

export function formatDisplayDate(dateKey: string): string {
  const { year, monthIndex, day } = parseDateKey(dateKey);
  const date = new Date(year, monthIndex, day);
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

export function formatShortDate(dateKey: string): string {
  const { year, monthIndex, day } = parseDateKey(dateKey);
  const date = new Date(year, monthIndex, day);
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

/* -------------------------------------------------------------------------- */
/* Reactive localStorage Store (shared between / and /admin)                  */
/* -------------------------------------------------------------------------- */

const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeToStore(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window === "undefined") {
    return () => listeners.delete(listener);
  }
  const onStorage = (e: StorageEvent) => {
    if (
      e.key === null ||
      e.key === STORAGE_KEY ||
      e.key === CUSTOM_HOLIDAYS_KEY ||
      e.key === DELETED_HOLIDAYS_KEY ||
      e.key === BLOCKED_SLOTS_KEY ||
      e.key === WEEKLY_SCHEDULE_KEY ||
      e.key === DATE_OVERRIDES_KEY ||
      e.key === DRIP_FLOWS_KEY ||
      e.key === WA_QUEUE_KEY ||
      e.key === WA_SETTINGS_KEY ||
      e.key === WA_TEMPLATES_KEY
    ) {
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export const subscribeToBookings = subscribeToStore;

/* --- Bookings Snapshot --- */

const EMPTY_BOOKINGS: BookingRecord[] = [];
let cachedBookingsRaw: string | null | undefined = undefined;
let cachedBookings: BookingRecord[] = EMPTY_BOOKINGS;

function ensureSeeded(): void {
  if (typeof window === "undefined") return;
  try {
    const isSeeded = window.localStorage.getItem(SEEDED_FLAG_KEY);
    if (!isSeeded) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(SEEDED_BOOKINGS));
      window.localStorage.setItem(SEEDED_FLAG_KEY, "1");
    }
  } catch {
    // Ignore storage errors
  }
}

export function getBookingsSnapshot(): BookingRecord[] {
  if (typeof window === "undefined") return EMPTY_BOOKINGS;
  ensureSeeded();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedBookingsRaw) {
      return cachedBookings;
    }
    cachedBookingsRaw = raw;
    if (!raw) {
      cachedBookings = EMPTY_BOOKINGS;
      return cachedBookings;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      cachedBookings = EMPTY_BOOKINGS;
      return cachedBookings;
    }
    cachedBookings = parsed.map((item: BookingRecord) => ({
      ...item,
      status: item.status ?? "Scheduled",
    }));
    return cachedBookings;
  } catch {
    return EMPTY_BOOKINGS;
  }
}

export function getBookingsServerSnapshot(): BookingRecord[] {
  return EMPTY_BOOKINGS;
}

export function loadUserBookings(): BookingRecord[] {
  return getBookingsSnapshot();
}

function writeBookings(updated: BookingRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(updated);
    window.localStorage.setItem(STORAGE_KEY, serialized);
    window.localStorage.setItem(SEEDED_FLAG_KEY, "1");
    cachedBookingsRaw = serialized;
    cachedBookings = updated;
    notifyListeners();
  } catch {
    // Ignore storage quota errors
  }
}

export function saveUserBooking(
  booking: Omit<BookingRecord, "status"> & { status?: AppointmentStatus }
): BookingRecord[] {
  const existing = getBookingsSnapshot();
  const normalized: BookingRecord = {
    ...booking,
    status: booking.status ?? "Scheduled",
  };
  const updated = [...existing, normalized];
  writeBookings(updated);
  enqueueClientDripsForBooking(normalized);
  return updated;
}

export function updateBooking(
  id: string,
  patch: Partial<
    Pick<
      BookingRecord,
      "status" | "notes" | "dateKey" | "slotId" | "slotLabel"
    >
  >
): BookingRecord[] {
  const existing = getBookingsSnapshot();
  const updated = existing.map((b) => (b.id === id ? { ...b, ...patch } : b));
  writeBookings(updated);

  if (patch.status) {
    const target = updated.find((b) => b.id === id);
    if (target) {
      syncClientQueueOnStatusChange(target, patch.status);
    }
  }
  return updated;
}

/* --- Weekly Schedule Snapshot --- */

let cachedWeeklyRaw: string | null | undefined = undefined;
let cachedWeekly: WeeklyScheduleMap = DEFAULT_WEEKLY_SCHEDULE;

export function getWeeklyScheduleSnapshot(): WeeklyScheduleMap {
  if (typeof window === "undefined") return DEFAULT_WEEKLY_SCHEDULE;
  try {
    const raw = window.localStorage.getItem(WEEKLY_SCHEDULE_KEY);
    if (raw === cachedWeeklyRaw) return cachedWeekly;
    cachedWeeklyRaw = raw;
    if (!raw) {
      cachedWeekly = DEFAULT_WEEKLY_SCHEDULE;
      return cachedWeekly;
    }
    const parsed = JSON.parse(raw);
    cachedWeekly = { ...DEFAULT_WEEKLY_SCHEDULE, ...parsed };
    return cachedWeekly;
  } catch {
    return DEFAULT_WEEKLY_SCHEDULE;
  }
}

export function getWeeklyScheduleServerSnapshot(): WeeklyScheduleMap {
  return DEFAULT_WEEKLY_SCHEDULE;
}

export function updateWeeklyScheduleSlot(
  weekday: number,
  slotIndex: 0 | 1,
  slotId: string
): void {
  if (typeof window === "undefined") return;
  try {
    const current = { ...getWeeklyScheduleSnapshot() };
    const pair: [string, string] = [...(current[weekday] ?? ["slot-0", "slot-12"])] as [
      string,
      string,
    ];
    pair[slotIndex] = slotId;
    current[weekday] = pair;
    const serialized = JSON.stringify(current);
    window.localStorage.setItem(WEEKLY_SCHEDULE_KEY, serialized);
    cachedWeeklyRaw = serialized;
    cachedWeekly = current;
    notifyListeners();
  } catch {
    // Ignore storage errors
  }
}

/* --- Specific Date Overrides Snapshot --- */

const EMPTY_OVERRIDES: DateOverridesMap = {};
let cachedOverridesRaw: string | null | undefined = undefined;
let cachedOverrides: DateOverridesMap = EMPTY_OVERRIDES;

export function getDateOverridesSnapshot(): DateOverridesMap {
  if (typeof window === "undefined") return EMPTY_OVERRIDES;
  try {
    const raw = window.localStorage.getItem(DATE_OVERRIDES_KEY);
    if (raw === cachedOverridesRaw) return cachedOverrides;
    cachedOverridesRaw = raw;
    if (!raw) {
      cachedOverrides = EMPTY_OVERRIDES;
      return cachedOverrides;
    }
    const parsed = JSON.parse(raw);
    cachedOverrides =
      parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed
        : EMPTY_OVERRIDES;
    return cachedOverrides;
  } catch {
    return EMPTY_OVERRIDES;
  }
}

export function getDateOverridesServerSnapshot(): DateOverridesMap {
  return EMPTY_OVERRIDES;
}

export function setDateOverrideSlot(
  dateKey: string,
  slotIndex: 0 | 1,
  slotId: string
): void {
  if (typeof window === "undefined") return;
  try {
    const current = { ...getDateOverridesSnapshot() };
    const existing = current[dateKey];
    let pair: [string, string];
    if (existing) {
      pair = [...existing] as [string, string];
    } else {
      const { year, monthIndex, day } = parseDateKey(dateKey);
      const weekday = new Date(year, monthIndex, day).getDay();
      const weekly = getWeeklyScheduleSnapshot();
      pair = [...(weekly[weekday] ?? ["slot-0", "slot-12"])] as [
        string,
        string,
      ];
    }
    pair[slotIndex] = slotId;
    current[dateKey] = pair;
    const serialized = JSON.stringify(current);
    window.localStorage.setItem(DATE_OVERRIDES_KEY, serialized);
    cachedOverridesRaw = serialized;
    cachedOverrides = current;
    notifyListeners();
  } catch {
    // Ignore storage errors
  }
}

export function clearDateOverride(dateKey: string): void {
  if (typeof window === "undefined") return;
  try {
    const current = { ...getDateOverridesSnapshot() };
    if (!(dateKey in current)) return;
    delete current[dateKey];
    const serialized = JSON.stringify(current);
    window.localStorage.setItem(DATE_OVERRIDES_KEY, serialized);
    cachedOverridesRaw = serialized;
    cachedOverrides = current;
    notifyListeners();
  } catch {
    // Ignore storage errors
  }
}

/**
 * Resolves the 2 configured TimeSlots for a specific dateKey
 * (checks DateOverride first, then falls back to Default Weekly Schedule).
 */
export function getSlotsForDate(
  dateKey: string,
  weeklySchedule?: WeeklyScheduleMap,
  dateOverrides?: DateOverridesMap
): TimeSlot[] {
  const { year, monthIndex, day } = parseDateKey(dateKey);
  const weekday = new Date(year, monthIndex, day).getDay();
  if (weekday === 0) return [];

  const overrides = dateOverrides ?? EMPTY_OVERRIDES;
  const weekly = weeklySchedule ?? DEFAULT_WEEKLY_SCHEDULE;
  const pair = overrides[dateKey] ?? weekly[weekday] ?? ["slot-0", "slot-12"];

  const slotMap = new Map(ALL_30MIN_SLOTS.map((s) => [s.id, s]));
  return pair
    .map((id) => slotMap.get(id))
    .filter((s): s is TimeSlot => Boolean(s));
}

/* --- Custom Holidays Snapshot --- */

const EMPTY_HOLIDAYS: Record<string, HolidayInfo> = HOLIDAYS;
let cachedHolidaysKey = "";
let cachedHolidays: Record<string, HolidayInfo> = EMPTY_HOLIDAYS;

export function getMergedHolidaysSnapshot(): Record<string, HolidayInfo> {
  if (typeof window === "undefined") return HOLIDAYS;
  try {
    const customRaw = window.localStorage.getItem(CUSTOM_HOLIDAYS_KEY) ?? "";
    const deletedRaw = window.localStorage.getItem(DELETED_HOLIDAYS_KEY) ?? "";
    const compositeKey = `${customRaw}::${deletedRaw}`;
    if (compositeKey === cachedHolidaysKey) {
      return cachedHolidays;
    }
    cachedHolidaysKey = compositeKey;

    const custom: Record<string, HolidayInfo> = customRaw
      ? JSON.parse(customRaw)
      : {};
    const deleted: string[] = deletedRaw ? JSON.parse(deletedRaw) : [];
    const deletedSet = new Set(deleted);

    const merged: Record<string, HolidayInfo> = {};
    for (const [k, v] of Object.entries(HOLIDAYS)) {
      if (!deletedSet.has(k)) {
        merged[k] = v;
      }
    }
    for (const [k, v] of Object.entries(custom)) {
      merged[k] = v;
    }
    cachedHolidays = merged;
    return cachedHolidays;
  } catch {
    return HOLIDAYS;
  }
}

export function getMergedHolidaysServerSnapshot(): Record<string, HolidayInfo> {
  return HOLIDAYS;
}

export function addCustomHoliday(dateKey: string, name: string): void {
  if (typeof window === "undefined") return;
  try {
    const customRaw = window.localStorage.getItem(CUSTOM_HOLIDAYS_KEY);
    const custom: Record<string, HolidayInfo> = customRaw
      ? JSON.parse(customRaw)
      : {};
    custom[dateKey] = { name: name.trim() };
    window.localStorage.setItem(CUSTOM_HOLIDAYS_KEY, JSON.stringify(custom));

    const deletedRaw = window.localStorage.getItem(DELETED_HOLIDAYS_KEY);
    if (deletedRaw) {
      const deleted: string[] = JSON.parse(deletedRaw);
      const nextDeleted = deleted.filter((d) => d !== dateKey);
      window.localStorage.setItem(
        DELETED_HOLIDAYS_KEY,
        JSON.stringify(nextDeleted)
      );
    }

    cachedHolidaysKey = "";
    notifyListeners();
  } catch {
    // Ignore storage errors
  }
}

export function removeHoliday(dateKey: string): void {
  if (typeof window === "undefined") return;
  try {
    const customRaw = window.localStorage.getItem(CUSTOM_HOLIDAYS_KEY);
    if (customRaw) {
      const custom: Record<string, HolidayInfo> = JSON.parse(customRaw);
      if (dateKey in custom) {
        delete custom[dateKey];
        window.localStorage.setItem(
          CUSTOM_HOLIDAYS_KEY,
          JSON.stringify(custom)
        );
      }
    }

    if (dateKey in HOLIDAYS) {
      const deletedRaw = window.localStorage.getItem(DELETED_HOLIDAYS_KEY);
      const deleted: string[] = deletedRaw ? JSON.parse(deletedRaw) : [];
      if (!deleted.includes(dateKey)) {
        deleted.push(dateKey);
        window.localStorage.setItem(
          DELETED_HOLIDAYS_KEY,
          JSON.stringify(deleted)
        );
      }
    }

    cachedHolidaysKey = "";
    notifyListeners();
  } catch {
    // Ignore storage errors
  }
}

/* --- Blocked Slots Snapshot --- */

const EMPTY_BLOCKED: Record<string, string[]> = {};
let cachedBlockedRaw: string | null | undefined = undefined;
let cachedBlocked: Record<string, string[]> = EMPTY_BLOCKED;

export function getBlockedSlotsSnapshot(): Record<string, string[]> {
  if (typeof window === "undefined") return EMPTY_BLOCKED;
  try {
    const raw = window.localStorage.getItem(BLOCKED_SLOTS_KEY);
    if (raw === cachedBlockedRaw) {
      return cachedBlocked;
    }
    cachedBlockedRaw = raw;
    if (!raw) {
      cachedBlocked = EMPTY_BLOCKED;
      return cachedBlocked;
    }
    const parsed = JSON.parse(raw);
    cachedBlocked =
      parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed
        : EMPTY_BLOCKED;
    return cachedBlocked;
  } catch {
    return EMPTY_BLOCKED;
  }
}

export function getBlockedSlotsServerSnapshot(): Record<string, string[]> {
  return EMPTY_BLOCKED;
}

export function toggleBlockedSlot(dateKey: string, slotId: string): void {
  if (typeof window === "undefined") return;
  try {
    const current = { ...getBlockedSlotsSnapshot() };
    const daySlots = new Set(current[dateKey] ?? []);
    if (daySlots.has(slotId)) {
      daySlots.delete(slotId);
    } else {
      daySlots.add(slotId);
    }
    if (daySlots.size === 0) {
      delete current[dateKey];
    } else {
      current[dateKey] = Array.from(daySlots);
    }
    const serialized = JSON.stringify(current);
    window.localStorage.setItem(BLOCKED_SLOTS_KEY, serialized);
    cachedBlockedRaw = serialized;
    cachedBlocked = current;
    notifyListeners();
  } catch {
    // Ignore storage errors
  }
}

/* --- Day Status --- */

export function getDayStatus(
  dateKey: string,
  holidaysMap?: Record<string, HolidayInfo>
): DayStatus {
  if (isSundayDate(dateKey)) {
    return { type: "sunday" };
  }
  const map = holidaysMap ?? HOLIDAYS;
  const holiday = map[dateKey];
  if (holiday) {
    return { type: "holiday", name: holiday.name };
  }
  return { type: "working" };
}

export function getNextAvailableWorkingDate(
  fromDateKey: string,
  holidaysMap?: Record<string, HolidayInfo>
): string {
  const { year, monthIndex, day } = parseDateKey(fromDateKey);
  const cursor = new Date(year, monthIndex, day);

  for (let i = 1; i <= 30; i++) {
    cursor.setDate(cursor.getDate() + 1);
    const candidate = formatDateKey(
      cursor.getFullYear(),
      cursor.getMonth(),
      cursor.getDate()
    );
    if (getDayStatus(candidate, holidaysMap).type === "working") {
      return candidate;
    }
  }
  return fromDateKey;
}

/* --- Drip Flows & WhatsApp Queue (Demo Mode Sync) --- */

let cachedDripRaw: string | null | undefined = undefined;
let cachedDripFlows: DripFlowStep[] = DEFAULT_DRIP_FLOWS;

export function getDripFlowsSnapshot(): DripFlowStep[] {
  if (typeof window === "undefined") return DEFAULT_DRIP_FLOWS;
  try {
    const raw = window.localStorage.getItem(DRIP_FLOWS_KEY);
    if (raw === cachedDripRaw) return cachedDripFlows;
    cachedDripRaw = raw;
    if (!raw) {
      cachedDripFlows = DEFAULT_DRIP_FLOWS;
      return cachedDripFlows;
    }
    const parsed = JSON.parse(raw);
    cachedDripFlows = Array.isArray(parsed) ? parsed : DEFAULT_DRIP_FLOWS;
    return cachedDripFlows;
  } catch {
    return DEFAULT_DRIP_FLOWS;
  }
}

export function getDripFlowsServerSnapshot(): DripFlowStep[] {
  return DEFAULT_DRIP_FLOWS;
}

export function updateDripFlow(
  id: DripStepId,
  patch: Partial<
    Pick<
      DripFlowStep,
      "enabled" | "delayValue" | "delayUnit" | "templateName"
    >
  >
): void {
  if (typeof window === "undefined") return;
  try {
    const current = getDripFlowsSnapshot();
    const updated = current.map((step) =>
      step.id === id ? { ...step, ...patch } : step
    );
    const serialized = JSON.stringify(updated);
    window.localStorage.setItem(DRIP_FLOWS_KEY, serialized);
    cachedDripRaw = serialized;
    cachedDripFlows = updated;
    notifyListeners();
  } catch {
    // Ignore storage errors
  }
}

const EMPTY_WA_QUEUE: WhatsAppQueueItem[] = [];
let cachedWaQueueRaw: string | null | undefined = undefined;
let cachedWaQueue: WhatsAppQueueItem[] = EMPTY_WA_QUEUE;

function ensureWaQueueSeeded(): void {
  if (typeof window === "undefined") return;
  try {
    if (!window.localStorage.getItem(WA_QUEUE_KEY)) {
      window.localStorage.setItem(
        WA_QUEUE_KEY,
        JSON.stringify(SEEDED_WA_QUEUE)
      );
    }
  } catch {
    // Ignore storage errors
  }
}

export function getWaQueueSnapshot(): WhatsAppQueueItem[] {
  if (typeof window === "undefined") return EMPTY_WA_QUEUE;
  ensureWaQueueSeeded();
  try {
    const raw = window.localStorage.getItem(WA_QUEUE_KEY);
    if (raw === cachedWaQueueRaw) return cachedWaQueue;
    cachedWaQueueRaw = raw;
    if (!raw) {
      cachedWaQueue = EMPTY_WA_QUEUE;
      return cachedWaQueue;
    }
    const parsed = JSON.parse(raw);
    cachedWaQueue = Array.isArray(parsed) ? parsed : EMPTY_WA_QUEUE;
    return cachedWaQueue;
  } catch {
    return EMPTY_WA_QUEUE;
  }
}

export function getWaQueueServerSnapshot(): WhatsAppQueueItem[] {
  return EMPTY_WA_QUEUE;
}

function writeWaQueue(updated: WhatsAppQueueItem[]): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(updated);
    window.localStorage.setItem(WA_QUEUE_KEY, serialized);
    cachedWaQueueRaw = serialized;
    cachedWaQueue = updated;
    notifyListeners();
  } catch {
    // Ignore storage errors
  }
}

export function updateWaQueueStatus(
  id: string,
  status: WaQueueStatus,
  errorMessage?: string
): void {
  const current = getWaQueueSnapshot();
  const updated = current.map((item) =>
    item.id === id
      ? { ...item, status, errorMessage: errorMessage ?? undefined }
      : item
  );
  writeWaQueue(updated);
}

function computeDelayMs(value: number, unit: DripFlowStep["delayUnit"]): number {
  if (unit === "minutes") return value * 60 * 1000;
  if (unit === "hours") return value * 60 * 60 * 1000;
  return value * 24 * 60 * 60 * 1000;
}

function computeBookingSlotIso(
  dateKey: string,
  slotLabel: string,
  offsetMs: number
): string {
  const startPart = slotLabel.split("–")[0]?.trim() ?? "11:00 AM";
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

function enqueueClientDripsForBooking(booking: BookingRecord): void {
  if (typeof window === "undefined") return;
  const flows = getDripFlowsSnapshot();
  const current = getWaQueueSnapshot();
  const additions: WhatsAppQueueItem[] = [];

  const reminderStep = flows.find((f) => f.id === "reminder_24h");
  if (reminderStep?.enabled) {
    additions.push({
      id: `waq_24h_${booking.id}`,
      appointmentId: booking.id,
      patientName: booking.fullName,
      phone: booking.phone,
      templateName: reminderStep.templateName,
      scheduledAt: computeBookingSlotIso(
        booking.dateKey,
        booking.slotLabel,
        -computeDelayMs(reminderStep.delayValue, reminderStep.delayUnit)
      ),
      status: "pending",
    });
  }

  const headsupStep = flows.find((f) => f.id === "headsup_2h");
  if (headsupStep?.enabled) {
    additions.push({
      id: `waq_2h_${booking.id}`,
      appointmentId: booking.id,
      patientName: booking.fullName,
      phone: booking.phone,
      templateName: headsupStep.templateName,
      scheduledAt: computeBookingSlotIso(
        booking.dateKey,
        booking.slotLabel,
        -computeDelayMs(headsupStep.delayValue, headsupStep.delayUnit)
      ),
      status: "pending",
    });
  }

  if (additions.length > 0) {
    writeWaQueue([...additions, ...current]);
  }
}

function syncClientQueueOnStatusChange(
  booking: BookingRecord,
  nextStatus: AppointmentStatus
): void {
  if (typeof window === "undefined") return;
  let updated = getWaQueueSnapshot();

  if (
    nextStatus === "Completed" ||
    nextStatus === "No-Show" ||
    nextStatus === "Cancelled"
  ) {
    updated = updated.map((item) =>
      item.appointmentId === booking.id && item.status === "pending"
        ? { ...item, status: "cancelled" as const }
        : item
    );
  }

  const flows = getDripFlowsSnapshot();
  const nowMs = Date.now();
  const additions: WhatsAppQueueItem[] = [];

  if (nextStatus === "Completed") {
    const rev = flows.find((f) => f.id === "post_visit_review_3h");
    if (rev?.enabled) {
      additions.push({
        id: `waq_rev_${booking.id}_${nowMs}`,
        appointmentId: booking.id,
        patientName: booking.fullName,
        phone: booking.phone,
        templateName: rev.templateName,
        scheduledAt: new Date(
          nowMs + computeDelayMs(rev.delayValue, rev.delayUnit)
        ).toISOString(),
        status: "pending",
      });
    }
    const ref = flows.find((f) => f.id === "referral_pass_2d");
    if (ref?.enabled) {
      additions.push({
        id: `waq_ref_${booking.id}_${nowMs}`,
        appointmentId: booking.id,
        patientName: booking.fullName,
        phone: booking.phone,
        templateName: ref.templateName,
        scheduledAt: new Date(
          nowMs + computeDelayMs(ref.delayValue, ref.delayUnit)
        ).toISOString(),
        status: "pending",
      });
    }
  } else if (nextStatus === "No-Show") {
    const noshow = flows.find((f) => f.id === "no_show_rebook_1h");
    if (noshow?.enabled) {
      additions.push({
        id: `waq_noshow_${booking.id}_${nowMs}`,
        appointmentId: booking.id,
        patientName: booking.fullName,
        phone: booking.phone,
        templateName: noshow.templateName,
        scheduledAt: new Date(
          nowMs + computeDelayMs(noshow.delayValue, noshow.delayUnit)
        ).toISOString(),
        status: "pending",
      });
    }
  }

  writeWaQueue([...additions, ...updated]);
}

/* --- Meta WhatsApp Settings & Templates (Demo Mode Sync) --- */

let cachedWaSettingsRaw: string | null | undefined = undefined;
let cachedWaSettings: WhatsAppSettings = DEFAULT_WA_SETTINGS;

export function getWaSettingsSnapshot(): WhatsAppSettings {
  if (typeof window === "undefined") return DEFAULT_WA_SETTINGS;
  try {
    const raw = window.localStorage.getItem(WA_SETTINGS_KEY);
    if (raw === cachedWaSettingsRaw) return cachedWaSettings;
    cachedWaSettingsRaw = raw;
    if (!raw) {
      cachedWaSettings = DEFAULT_WA_SETTINGS;
      return cachedWaSettings;
    }
    const parsed = JSON.parse(raw);
    cachedWaSettings = { ...DEFAULT_WA_SETTINGS, ...parsed };
    return cachedWaSettings;
  } catch {
    return DEFAULT_WA_SETTINGS;
  }
}

export function getWaSettingsServerSnapshot(): WhatsAppSettings {
  return DEFAULT_WA_SETTINGS;
}

export function saveWaSettings(patch: Partial<WhatsAppSettings>): void {
  if (typeof window === "undefined") return;
  try {
    const updated = { ...getWaSettingsSnapshot(), ...patch };
    const serialized = JSON.stringify(updated);
    window.localStorage.setItem(WA_SETTINGS_KEY, serialized);
    cachedWaSettingsRaw = serialized;
    cachedWaSettings = updated;
    notifyListeners();
  } catch {
    // Ignore storage errors
  }
}

let cachedWaTemplatesRaw: string | null | undefined = undefined;
let cachedWaTemplates: WhatsAppTemplateItem[] = DEFAULT_WA_TEMPLATES;

export function getWaTemplatesSnapshot(): WhatsAppTemplateItem[] {
  if (typeof window === "undefined") return DEFAULT_WA_TEMPLATES;
  try {
    const raw = window.localStorage.getItem(WA_TEMPLATES_KEY);
    if (raw === cachedWaTemplatesRaw) return cachedWaTemplates;
    cachedWaTemplatesRaw = raw;
    if (!raw) {
      cachedWaTemplates = DEFAULT_WA_TEMPLATES;
      return cachedWaTemplates;
    }
    const parsed = JSON.parse(raw);
    cachedWaTemplates = Array.isArray(parsed) ? parsed : DEFAULT_WA_TEMPLATES;
    return cachedWaTemplates;
  } catch {
    return DEFAULT_WA_TEMPLATES;
  }
}

export function getWaTemplatesServerSnapshot(): WhatsAppTemplateItem[] {
  return DEFAULT_WA_TEMPLATES;
}

export function setWaTemplates(templates: WhatsAppTemplateItem[]): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(templates);
    window.localStorage.setItem(WA_TEMPLATES_KEY, serialized);
    cachedWaTemplatesRaw = serialized;
    cachedWaTemplates = templates;
    notifyListeners();
  } catch {
    // Ignore storage errors
  }
}

export function addWaTemplate(template: WhatsAppTemplateItem): void {
  const current = getWaTemplatesSnapshot();
  setWaTemplates([template, ...current]);
}

/* --- Reset Demo Data --- */

export function resetUserBookings(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(SEEDED_FLAG_KEY);
    window.localStorage.removeItem(CUSTOM_HOLIDAYS_KEY);
    window.localStorage.removeItem(DELETED_HOLIDAYS_KEY);
    window.localStorage.removeItem(BLOCKED_SLOTS_KEY);
    window.localStorage.removeItem(WEEKLY_SCHEDULE_KEY);
    window.localStorage.removeItem(DATE_OVERRIDES_KEY);
    window.localStorage.removeItem(DRIP_FLOWS_KEY);
    window.localStorage.removeItem(WA_QUEUE_KEY);
    window.localStorage.removeItem(WA_SETTINGS_KEY);
    window.localStorage.removeItem(WA_TEMPLATES_KEY);

    cachedBookingsRaw = undefined;
    cachedHolidaysKey = "";
    cachedBlockedRaw = undefined;
    cachedWeeklyRaw = undefined;
    cachedOverridesRaw = undefined;
    cachedDripRaw = undefined;
    cachedWaQueueRaw = undefined;
    cachedWaSettingsRaw = undefined;
    cachedWaTemplatesRaw = undefined;

    ensureSeeded();
    ensureWaQueueSeeded();
    notifyListeners();
  } catch {
    // Ignore storage errors
  }
}
