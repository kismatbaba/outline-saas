"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, Clock, Loader2, X } from "lucide-react";
import { HolidayInfo } from "@/data/holidays";
import {
  BookingRecord,
  DEMO_TODAY_DATE,
  DateOverridesMap,
  WeeklyScheduleMap,
  getDayStatus,
  getSlotsForDate,
  saveUserBooking,
} from "@/lib/slots";

interface WalkInModalProps {
  isOpen: boolean;
  existingBookings: BookingRecord[];
  holidaysMap: Record<string, HolidayInfo>;
  blockedSlotsMap: Record<string, string[]>;
  weeklySchedule: WeeklyScheduleMap;
  dateOverrides: DateOverridesMap;
  onClose: () => void;
  onCreated: (booking: BookingRecord) => void;
}

export function WalkInModal({
  isOpen,
  existingBookings,
  holidaysMap,
  blockedSlotsMap,
  weeklySchedule,
  dateOverrides,
  onClose,
  onCreated,
}: WalkInModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [dateKey, setDateKey] = useState(DEMO_TODAY_DATE);
  const [slotId, setSlotId] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const dayStatus = useMemo(
    () => getDayStatus(dateKey, holidaysMap),
    [dateKey, holidaysMap]
  );

  const availableSlots = useMemo(() => {
    if (dayStatus.type !== "working") return [];
    const daySlots = getSlotsForDate(dateKey, weeklySchedule, dateOverrides);
    const blocked = new Set(blockedSlotsMap[dateKey] ?? []);
    const bookedByPatients = new Set(
      existingBookings
        .filter((b) => b.dateKey === dateKey && b.status !== "Cancelled")
        .map((b) => b.slotId)
    );
    return daySlots.filter(
      (s) => !blocked.has(s.id) && !bookedByPatients.has(s.id)
    );
  }, [
    dateKey,
    dayStatus.type,
    weeklySchedule,
    dateOverrides,
    blockedSlotsMap,
    existingBookings,
  ]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      setDateKey(DEMO_TODAY_DATE);
      setFullName("");
      setPhone("");
      setEmail("");
      setNotes("");
      setError("");
      setIsSubmitting(false);
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Keep selected slotId synced with available slots for the chosen date
  const effectiveSlotId = useMemo(() => {
    if (availableSlots.some((s) => s.id === slotId)) return slotId;
    return availableSlots[0]?.id ?? "";
  }, [availableSlots, slotId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (dayStatus.type !== "working") {
      setError(
        dayStatus.type === "sunday"
          ? "Selected date is a Sunday (clinic closed)."
          : `Selected date is a holiday (${dayStatus.name}).`
      );
      return;
    }
    const chosenSlot = availableSlots.find((s) => s.id === effectiveSlotId);
    if (!chosenSlot) {
      setError("No available slots on this date.");
      return;
    }
    if (fullName.trim().length < 2) {
      setError("Please enter the patient's full name.");
      return;
    }
    const cleanPhone = phone.replace(/\D/g, "");
    if (!/^\d{10}$/.test(cleanPhone)) {
      setError("Please enter a valid 10-digit Indian mobile number.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Please enter a valid email address.");
      return;
    }

    setError("");
    setIsSubmitting(true);

    window.setTimeout(async () => {
      let serverId: string | undefined;
      try {
        const res = await fetch("/api/book", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: fullName.trim(),
            phone: cleanPhone,
            email: email.trim(),
            date: dateKey,
            slotTime: chosenSlot.label,
          }),
        });
        if (res.ok) {
          const json = (await res.json()) as {
            appointment?: { id?: string };
          };
          serverId = json.appointment?.id;
        }
      } catch {
        // Keep local walk-in resilient
      }

      const newBooking: BookingRecord = {
        id: serverId ?? `walkin-${dateKey}-${chosenSlot.id}-${Date.now()}`,
        dateKey,
        slotId: chosenSlot.id,
        slotLabel: chosenSlot.label,
        fullName: fullName.trim(),
        phone: cleanPhone,
        email: email.trim(),
        status: "Scheduled",
        notes: notes.trim() || undefined,
        source: "Walk-in",
        createdAt: new Date().toISOString(),
      };
      saveUserBooking(newBooking);
      setIsSubmitting(false);
      onCreated(newBooking);
    }, 450);
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: isSubmitting ? "none" : "any" } as Record<
        string,
        string
      >)}
      aria-labelledby="walkin-modal-title"
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
      className="w-[calc(100%-2rem)] max-w-lg rounded-2xl bg-white p-0 text-[#0F172A] shadow-2xl border border-slate-200/90"
    >
      <div className="p-6">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h1
              id="walkin-modal-title"
              className="text-lg font-semibold tracking-tight text-[#0F172A]"
            >
              Add Walk-in Appointment
            </h1>
            <p className="text-xs text-[#64748B] mt-0.5">
              Instantly locks the slot across the CRM and public calendar
            </p>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            disabled={isSubmitting}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="walkin-date"
                className="block text-xs font-semibold text-[#0F172A] mb-1.5"
              >
                Date
              </label>
              <div className="relative">
                <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="walkin-date"
                  type="date"
                  value={dateKey}
                  onChange={(e) => setDateKey(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm focus:outline-none focus:border-[#0D9488] focus:ring-2 focus:ring-teal-500/20"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="walkin-slot"
                className="block text-xs font-semibold text-[#0F172A] mb-1.5"
              >
                Available Slot
              </label>
              <div className="relative">
                <Clock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  id="walkin-slot"
                  value={effectiveSlotId}
                  onChange={(e) => setSlotId(e.target.value)}
                  disabled={availableSlots.length === 0}
                  className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm bg-white focus:outline-none focus:border-[#0D9488] focus:ring-2 focus:ring-teal-500/20 disabled:bg-slate-50 disabled:text-slate-400"
                >
                  {availableSlots.length === 0 ? (
                    <option value="">
                      {dayStatus.type === "sunday"
                        ? "Sunday — Closed"
                        : dayStatus.type === "holiday"
                          ? `Holiday — ${dayStatus.name}`
                          : "No slots available"}
                    </option>
                  ) : (
                    availableSlots.map((slot) => (
                      <option key={slot.id} value={slot.id}>
                        {slot.label}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="walkin-name"
              className="block text-xs font-semibold text-[#0F172A] mb-1.5"
            >
              Patient Full Name <span className="text-rose-500">*</span>
            </label>
            <input
              id="walkin-name"
              type="text"
              required
              placeholder="e.g. Neha Kapoor"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:border-[#0D9488] focus:ring-2 focus:ring-teal-500/20"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="walkin-phone"
                className="block text-xs font-semibold text-[#0F172A] mb-1.5"
              >
                Phone Number <span className="text-rose-500">*</span>
              </label>
              <div className="flex">
                <span className="inline-flex items-center px-2.5 rounded-l-xl border border-r-0 border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  +91
                </span>
                <input
                  id="walkin-phone"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  required
                  placeholder="9876543210"
                  value={phone}
                  onChange={(e) =>
                    setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))
                  }
                  className="w-full rounded-r-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0D9488] focus:ring-2 focus:ring-teal-500/20"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="walkin-email"
                className="block text-xs font-semibold text-[#0F172A] mb-1.5"
              >
                Email ID <span className="text-rose-500">*</span>
              </label>
              <input
                id="walkin-email"
                type="email"
                required
                placeholder="neha@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0D9488] focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="walkin-notes"
              className="block text-xs font-semibold text-[#0F172A] mb-1.5"
            >
              Doctor&apos;s Initial Notes (optional)
            </label>
            <textarea
              id="walkin-notes"
              rows={2}
              placeholder="e.g. Walk-in for sudden toothache on upper right"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:border-[#0D9488] focus:ring-2 focus:ring-teal-500/20 resize-none"
            />
          </div>

          {error && (
            <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || availableSlots.length === 0}
              className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl text-sm font-semibold text-white bg-[#0D9488] hover:bg-[#0F766E] transition-colors cursor-pointer disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving…</span>
                </>
              ) : (
                <span>Confirm Walk-in</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
