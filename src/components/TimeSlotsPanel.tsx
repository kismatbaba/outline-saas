"use client";

import { useState } from "react";
import {
  ArrowRight,
  CalendarOff,
  Clock,
  Coffee,
  Moon,
  Sparkles,
  Sun,
  Sunset,
} from "lucide-react";
import { HolidayInfo } from "@/data/holidays";
import {
  TIME_SLOTS,
  TimeSlot,
  formatDisplayDate,
  getDayStatus,
} from "@/lib/slots";

interface TimeSlotsPanelProps {
  selectedDate: string;
  holidaysMap?: Record<string, HolidayInfo>;
  bookedSlotIds: Set<string>;
  blockedSlotIds?: Set<string>;
  userBookedSlotIds: Set<string>;
  onSelectSlot: (slot: TimeSlot) => void;
  onJumpToNextAvailable?: () => void;
}

const SLOT_GROUPS = [
  {
    key: "morning",
    title: "Morning",
    subtitle: "11:00 AM – 1:00 PM",
    icon: Sun,
    slots: TIME_SLOTS.slice(0, 4),
  },
  {
    key: "afternoon",
    title: "Afternoon",
    subtitle: "1:00 PM – 5:00 PM",
    icon: Sunset,
    slots: TIME_SLOTS.slice(4, 12),
  },
  {
    key: "evening",
    title: "Evening",
    subtitle: "5:00 PM – 8:00 PM",
    icon: Moon,
    slots: TIME_SLOTS.slice(12, 18),
  },
] as const;

export function TimeSlotsPanel({
  selectedDate,
  holidaysMap,
  bookedSlotIds,
  blockedSlotIds,
  userBookedSlotIds,
  onSelectSlot,
  onJumpToNextAvailable,
}: TimeSlotsPanelProps) {
  const [hoveredSlot, setHoveredSlot] = useState<TimeSlot | null>(null);

  const dayStatus = getDayStatus(selectedDate, holidaysMap);
  const displayDate = formatDisplayDate(selectedDate);

  if (dayStatus.type === "sunday") {
    return (
      <section
        aria-label="Time slots"
        className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.04),0_8px_24px_rgba(15,23,42,0.03)] p-6 sm:p-10 flex flex-col items-center justify-center text-center min-h-[460px] transition-all duration-200"
      >
        <div className="w-14 h-14 rounded-2xl bg-slate-100 border border-slate-200/80 flex items-center justify-center text-slate-500 mb-4 shadow-xs">
          <Coffee className="w-6 h-6" />
        </div>
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
          {displayDate}
        </span>
        <h2 className="text-lg font-semibold text-[#0F172A] mb-2">
          Sunday — Clinic Closed
        </h2>
        <p className="text-sm text-[#64748B] max-w-md leading-relaxed">
          We would be busy enjoying the weekend! Please pick a weekday or
          Saturday to book your slot.
        </p>
        {onJumpToNextAvailable && (
          <button
            type="button"
            onClick={onJumpToNextAvailable}
            className="mt-6 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-[#0D9488] hover:bg-[#0F766E] shadow-sm shadow-teal-900/15 transition-all duration-200 cursor-pointer active:scale-[0.98]"
          >
            <span>Jump to Next Available Day</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </section>
    );
  }

  if (dayStatus.type === "holiday") {
    return (
      <section
        aria-label="Time slots"
        className="bg-white rounded-2xl border border-amber-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.04),0_8px_24px_rgba(15,23,42,0.03)] p-6 sm:p-10 flex flex-col items-center justify-center text-center min-h-[460px] transition-all duration-200"
      >
        <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 mb-4 shadow-xs">
          <Sparkles className="w-6 h-6" />
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-700 bg-amber-50 border border-amber-200/80 px-3 py-1 rounded-full mb-2.5">
          <CalendarOff className="w-3.5 h-3.5" />
          Public Holiday
        </span>
        <h2 className="text-lg font-semibold text-[#0F172A] mb-2">
          {dayStatus.name}
        </h2>
        <p className="text-sm text-[#64748B] max-w-md leading-relaxed">
          We would be busy celebrating {dayStatus.name}! Please choose another
          available day.
        </p>
        <p className="text-xs text-slate-400 mt-3">{displayDate}</p>
        {onJumpToNextAvailable && (
          <button
            type="button"
            onClick={onJumpToNextAvailable}
            className="mt-6 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-[#0D9488] hover:bg-[#0F766E] shadow-sm shadow-teal-900/15 transition-all duration-200 cursor-pointer active:scale-[0.98]"
          >
            <span>Jump to Next Available Day</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </section>
    );
  }

  const availableCount = TIME_SLOTS.filter(
    (slot) => !bookedSlotIds.has(slot.id) && !blockedSlotIds?.has(slot.id)
  ).length;
  const availabilityPct = Math.round(
    (availableCount / TIME_SLOTS.length) * 100
  );

  return (
    <section
      aria-label="Available time slots"
      className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.04),0_8px_24px_rgba(15,23,42,0.03)] p-5 sm:p-6 transition-all duration-200"
    >
      {/* Live Summary Top Strip */}
      <div className="pb-4 mb-5 border-b border-slate-100 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-[#0F172A]">
              {displayDate}
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#0D9488] shrink-0" />
              <span>
                {hoveredSlot
                  ? `Selected preview: ${hoveredSlot.label}`
                  : "Clinic Hours: 11:00 AM – 8:00 PM · 30-min consultations"}
              </span>
            </p>
          </div>

          <span className="inline-flex items-center text-xs font-semibold px-2.5 py-1 rounded-full bg-teal-50 text-[#0F766E] border border-teal-200/70 whitespace-nowrap shrink-0">
            {availableCount} of {TIME_SLOTS.length} available
          </span>
        </div>

        {/* Subtle Emerald Availability Progress Bar */}
        <div
          className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden"
          aria-hidden="true"
        >
          <div
            className="h-full rounded-full bg-[#0D9488] transition-all duration-300"
            style={{ width: `${availabilityPct}%` }}
          />
        </div>
      </div>

      {/* Grouped Time Slots: Morning / Afternoon / Evening */}
      <div className="space-y-6">
        {SLOT_GROUPS.map((group) => {
          const GroupIcon = group.icon;
          return (
            <div key={group.key} className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  <GroupIcon className="w-3.5 h-3.5 text-[#0D9488]" />
                  <span>{group.title}</span>
                </h3>
                <span className="text-[11px] text-slate-400">
                  {group.subtitle}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {group.slots.map((slot) => {
                  const isBlocked = blockedSlotIds?.has(slot.id) ?? false;
                  const isBooked = bookedSlotIds.has(slot.id);
                  const isUserBooked = userBookedSlotIds.has(slot.id);

                  if (isBlocked || isBooked) {
                    return (
                      <button
                        key={slot.id}
                        type="button"
                        disabled
                        aria-label={`${slot.label} — ${isBlocked ? "Unavailable" : "Booked"}`}
                        className="min-h-[56px] flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-slate-200/70 bg-slate-50/90 text-slate-400 cursor-not-allowed text-left"
                      >
                        <span className="text-[13px] font-medium line-through decoration-slate-300 whitespace-nowrap tabular-nums">
                          {slot.label}
                        </span>
                        <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-200/75 text-slate-500 whitespace-nowrap shrink-0">
                          {isBlocked
                            ? "Unavailable"
                            : isUserBooked
                              ? "Booked • You"
                              : "Booked"}
                        </span>
                      </button>
                    );
                  }

                  return (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => onSelectSlot(slot)}
                      onMouseEnter={() => setHoveredSlot(slot)}
                      onMouseLeave={() => setHoveredSlot(null)}
                      className="group min-h-[56px] flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-[#0F172A] hover:border-[#0D9488] hover:bg-teal-50/40 hover:shadow-sm active:scale-[0.99] transition-all duration-200 cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D9488]"
                    >
                      <span className="text-[13px] font-medium group-hover:text-[#0F766E] transition-colors whitespace-nowrap tabular-nums">
                        {slot.label}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0D9488] bg-teal-50 group-hover:bg-[#0D9488] group-hover:text-white px-2.5 py-1 rounded-md transition-all duration-200 whitespace-nowrap shrink-0">
                        <span>Book</span>
                        <ArrowRight className="w-3 h-3 opacity-0 -ml-2 group-hover:opacity-100 group-hover:ml-0 transition-all duration-200" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
