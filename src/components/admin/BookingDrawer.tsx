"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CheckCheck,
  Clock,
  Mail,
  MessageCircle,
  Phone,
  RefreshCw,
  Save,
  X,
} from "lucide-react";
import { HolidayInfo } from "@/data/holidays";
import {
  AppointmentStatus,
  BookingRecord,
  DateOverridesMap,
  WeeklyScheduleMap,
  formatDisplayDate,
  getDayStatus,
  getSlotsForDate,
  updateBooking,
} from "@/lib/slots";
import { StatusBadge } from "./StatusBadge";
import {
  CampaignTrackerCard,
  TrackerCampaign,
} from "./CampaignTrackerCard";

interface BookingDrawerProps {
  booking: BookingRecord | null;
  allBookings: BookingRecord[];
  holidaysMap: Record<string, HolidayInfo>;
  blockedSlotsMap: Record<string, string[]>;
  weeklySchedule: WeeklyScheduleMap;
  dateOverrides: DateOverridesMap;
  onClose: () => void;
}

const ALL_STATUSES: AppointmentStatus[] = [
  "Scheduled",
  "Checked In",
  "Completed",
  "Cancelled",
  "No-Show",
];

export function BookingDrawer(props: BookingDrawerProps) {
  if (!props.booking) return null;
  return <BookingDrawerContent key={props.booking.id} {...props} booking={props.booking} />;
}

function BookingDrawerContent({
  booking,
  allBookings,
  holidaysMap,
  blockedSlotsMap,
  weeklySchedule,
  dateOverrides,
  onClose,
}: Omit<BookingDrawerProps, "booking"> & { booking: BookingRecord }) {
  const [notesDraft, setNotesDraft] = useState(booking.notes ?? "");
  const [notesSaved, setNotesSaved] = useState(false);

  const [isRescheduling, setIsRescheduling] = useState(false);
  const [newDateKey, setNewDateKey] = useState(booking.dateKey);
  const [newSlotId, setNewSlotId] = useState(booking.slotId);

  const [waPreviewVisible, setWaPreviewVisible] = useState(false);
  const [trackerCampaign, setTrackerCampaign] =
    useState<TrackerCampaign | null>(null);

  const loadTracker = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/whatsapp/tracker?appointment_id=${encodeURIComponent(booking.id)}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as {
        campaign?: TrackerCampaign | null;
      };
      if (res.ok) {
        setTrackerCampaign(data.campaign ?? null);
      }
    } catch {
      // Ignore tracker fetch errors in drawer
    }
  }, [booking.id]);

  useEffect(() => {
    let active = true;
    fetch(
      `/api/whatsapp/tracker?appointment_id=${encodeURIComponent(booking.id)}`,
      { cache: "no-store" }
    )
      .then((res) => res.json())
      .then((data: { campaign?: TrackerCampaign | null }) => {
        if (active) setTrackerCampaign(data.campaign ?? null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [booking.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const rescheduleDayStatus = useMemo(
    () =>
      newDateKey ? getDayStatus(newDateKey, holidaysMap) : { type: "working" as const },
    [newDateKey, holidaysMap]
  );

  const availableRescheduleSlots = useMemo(() => {
    if (!booking || !newDateKey || rescheduleDayStatus.type !== "working") {
      return [];
    }
    const daySlots = getSlotsForDate(newDateKey, weeklySchedule, dateOverrides);
    const blocked = new Set(blockedSlotsMap[newDateKey] ?? []);
    const bookedByOthers = new Set(
      allBookings
        .filter(
          (b) =>
            b.id !== booking.id &&
            b.dateKey === newDateKey &&
            b.status !== "Cancelled"
        )
        .map((b) => b.slotId)
    );
    return daySlots.filter(
      (s) => !blocked.has(s.id) && !bookedByOthers.has(s.id)
    );
  }, [
    booking,
    newDateKey,
    rescheduleDayStatus.type,
    weeklySchedule,
    dateOverrides,
    blockedSlotsMap,
    allBookings,
  ]);

  if (!booking) return null;

  const handleSaveNotes = async () => {
    const trimmed = notesDraft.trim();
    updateBooking(booking.id, { notes: trimmed });
    try {
      await fetch("/api/appointments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: booking.id, notes: trimmed }),
      });
    } catch {
      // Ignore network errors
    }
    setNotesSaved(true);
    window.setTimeout(() => setNotesSaved(false), 2000);
  };

  const handleApplyReschedule = async () => {
    const chosen =
      availableRescheduleSlots.find((s) => s.id === newSlotId) ??
      availableRescheduleSlots[0];
    if (!chosen) return;
    updateBooking(booking.id, {
      dateKey: newDateKey,
      slotId: chosen.id,
      slotLabel: chosen.label,
    });
    try {
      await fetch("/api/appointments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: booking.id,
          appointment_date: newDateKey,
          slot_time: chosen.label,
        }),
      });
    } catch {
      // Ignore network errors
    }
    setIsRescheduling(false);
  };

  const displayDate = formatDisplayDate(booking.dateKey);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-over Panel */}
      <aside
        aria-label="Appointment details"
        className="relative z-10 w-full max-w-md bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200/80 flex items-center justify-between gap-3 bg-[#FAFAFA]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-[#0F172A] truncate">
                {booking.fullName}
              </h2>
              <StatusBadge status={booking.status} />
            </div>
            <p className="text-xs text-[#64748B] mt-0.5">
              Source: {booking.source ?? "Online"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Contact Info */}
          <div className="rounded-xl border border-slate-200/80 p-4 space-y-2.5 bg-slate-50/50">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              Patient Contact
            </h3>
            <div className="flex items-center gap-2.5 text-sm text-[#0F172A]">
              <Phone className="w-4 h-4 text-[#0D9488] shrink-0" />
              <span className="font-mono">+91 {booking.phone}</span>
            </div>
            <div className="flex items-center gap-2.5 text-sm text-[#0F172A]">
              <Mail className="w-4 h-4 text-[#0D9488] shrink-0" />
              <span className="truncate">{booking.email}</span>
            </div>
          </div>

          {/* Appointment Date, Slot & Status */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Appointment Slot
              </h3>
              <button
                type="button"
                onClick={() => setIsRescheduling((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0D9488] hover:text-[#0F766E] cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>{isRescheduling ? "Cancel Reschedule" : "Reschedule"}</span>
              </button>
            </div>

            <div className="rounded-xl border border-slate-200/80 p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-medium text-[#0F172A]">
                <Calendar className="w-4 h-4 text-[#0D9488]" />
                <span>{displayDate}</span>
              </div>
              <div className="flex items-center gap-2 text-sm text-[#64748B]">
                <Clock className="w-4 h-4 text-slate-400" />
                <span>{booking.slotLabel}</span>
              </div>

              <div className="pt-2 border-t border-slate-100 mt-2 flex items-center justify-between gap-2">
                <div>
                  <span className="block text-xs font-medium text-[#64748B]">
                    Status
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Read-only · Managed by Super Admin
                  </span>
                </div>
                <StatusBadge status={booking.status} />
              </div>
            </div>

            {/* Inline Reschedule Box */}
            {isRescheduling && (
              <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-4 space-y-3">
                <p className="text-xs font-semibold text-[#0F766E]">
                  Move to Another Available Slot
                </p>
                <div className="space-y-2.5">
                  <input
                    type="date"
                    value={newDateKey}
                    onChange={(e) => setNewDateKey(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                  />
                  <select
                    value={
                      availableRescheduleSlots.some((s) => s.id === newSlotId)
                        ? newSlotId
                        : (availableRescheduleSlots[0]?.id ?? "")
                    }
                    onChange={(e) => setNewSlotId(e.target.value)}
                    disabled={availableRescheduleSlots.length === 0}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm disabled:bg-slate-100"
                  >
                    {availableRescheduleSlots.length === 0 ? (
                      <option value="">
                        {rescheduleDayStatus.type === "sunday"
                          ? "Sunday — Closed"
                          : rescheduleDayStatus.type === "holiday"
                            ? `Holiday — ${rescheduleDayStatus.name}`
                            : "No slots available"}
                      </option>
                    ) : (
                      availableRescheduleSlots.map((slot) => (
                        <option key={slot.id} value={slot.id}>
                          {slot.label}
                        </option>
                      ))
                    )}
                  </select>
                  <button
                    type="button"
                    onClick={handleApplyReschedule}
                    disabled={availableRescheduleSlots.length === 0}
                    className="w-full py-2 rounded-lg text-xs font-semibold text-white bg-[#0D9488] hover:bg-[#0F766E] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Confirm New Slot
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Doctor's Internal Notes */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="doctor-notes"
                className="text-xs font-semibold uppercase tracking-wider text-[#64748B]"
              >
                Doctor&apos;s Internal Notes
              </label>
              {notesSaved && (
                <span className="text-xs font-medium text-[#0D9488]">
                  Saved
                </span>
              )}
            </div>
            <textarea
              id="doctor-notes"
              rows={3}
              placeholder="e.g. Follow-up for aligners, Sensitive to cold..."
              value={notesDraft}
              onChange={(e) => {
                setNotesDraft(e.target.value);
                setNotesSaved(false);
              }}
              className="w-full rounded-xl border border-slate-200 p-3 text-sm text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0D9488] focus:ring-2 focus:ring-teal-500/20 resize-none"
            />
            <button
              type="button"
              onClick={handleSaveNotes}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-[#0F172A] bg-slate-100 hover:bg-slate-200/80 transition-colors cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 text-[#0D9488]" />
              <span>Save Notes</span>
            </button>
          </div>

          {/* Drip Campaign Progress & Notes */}
          {trackerCampaign && (
            <div className="pt-2 border-t border-slate-100">
              <CampaignTrackerCard
                campaign={trackerCampaign}
                compact
                onRefresh={loadTracker}
              />
            </div>
          )}

          {/* Simulated Send WhatsApp Reminder */}
          <div className="pt-2 border-t border-slate-100 space-y-3">
            <button
              type="button"
              onClick={() => setWaPreviewVisible(true)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-[#075E54] hover:bg-[#064e46] transition-colors cursor-pointer"
            >
              <MessageCircle className="w-4 h-4 text-emerald-300" />
              <span>Send WhatsApp Reminder</span>
            </button>

            {waPreviewVisible && (
              <div className="rounded-xl border border-emerald-200 bg-[#EFEAE2] p-3.5 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#075E54]">
                  <span>WhatsApp Reminder Sent (Demo Preview)</span>
                  <span>+91 {booking.phone}</span>
                </div>
                <div className="bg-white rounded-xl rounded-tl-none p-3 text-xs text-[#111B21] shadow-xs space-y-1">
                  <p>
                    Hi <span className="font-semibold">{booking.fullName}</span>,
                    this is a friendly reminder for your upcoming dental
                    appointment at{" "}
                    <span className="font-semibold">
                      Apex Dental &amp; Smile Studio
                    </span>{" "}
                    on <span className="font-medium">{displayDate}</span> at{" "}
                    <span className="font-medium">{booking.slotLabel}</span>.
                  </p>
                  <div className="flex items-center justify-end gap-1 text-[10px] text-slate-400">
                    <span>Just now</span>
                    <CheckCheck className="w-3.5 h-3.5 text-sky-500" />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
