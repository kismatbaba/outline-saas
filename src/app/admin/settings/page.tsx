"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  Ban,
  CalendarCog,
  CalendarOff,
  Check,
  Clock,
  MessageSquare,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  ALL_30MIN_SLOTS,
  DEMO_TODAY_DATE,
  addCustomHoliday,
  clearDateOverride,
  formatDisplayDate,
  formatShortDate,
  getBlockedSlotsServerSnapshot,
  getBlockedSlotsSnapshot,
  getDateOverridesServerSnapshot,
  getDateOverridesSnapshot,
  getDayStatus,
  getMergedHolidaysServerSnapshot,
  getMergedHolidaysSnapshot,
  getSlotsForDate,
  getWeeklyScheduleServerSnapshot,
  getWeeklyScheduleSnapshot,
  removeHoliday,
  setDateOverrideSlot,
  subscribeToStore,
  toggleBlockedSlot,
  updateWeeklyScheduleSlot,
} from "@/lib/slots";

const WEEKDAY_ROWS = [
  { weekday: 1, label: "Monday" },
  { weekday: 2, label: "Tuesday" },
  { weekday: 3, label: "Wednesday" },
  { weekday: 4, label: "Thursday" },
  { weekday: 5, label: "Friday" },
  { weekday: 6, label: "Saturday" },
] as const;

export default function AdminSettingsPage() {
  const holidaysMap = useSyncExternalStore(
    subscribeToStore,
    getMergedHolidaysSnapshot,
    getMergedHolidaysServerSnapshot
  );
  const blockedSlotsMap = useSyncExternalStore(
    subscribeToStore,
    getBlockedSlotsSnapshot,
    getBlockedSlotsServerSnapshot
  );
  const weeklySchedule = useSyncExternalStore(
    subscribeToStore,
    getWeeklyScheduleSnapshot,
    getWeeklyScheduleServerSnapshot
  );
  const dateOverrides = useSyncExternalStore(
    subscribeToStore,
    getDateOverridesSnapshot,
    getDateOverridesServerSnapshot
  );

  // Add Holiday state
  const [holidayDate, setHolidayDate] = useState("2027-01-15");
  const [holidayName, setHolidayName] = useState("");
  const [holidayError, setHolidayError] = useState("");

  // Day-Wise Slot Manager tab state
  const [slotTab, setSlotTab] = useState<"weekly" | "override">("weekly");
  const [overrideDate, setOverrideDate] = useState(DEMO_TODAY_DATE);

  // Read-only WABA status managed by Platform Super Admin
  const [wabaConnected, setWabaConnected] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    fetch("/api/whatsapp/settings", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { connected?: boolean } | null) => {
        if (active && d) setWabaConnected(Boolean(d.connected));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const sortedHolidays = useMemo(() => {
    return Object.entries(holidaysMap).sort(([a], [b]) =>
      a.localeCompare(b)
    );
  }, [holidaysMap]);

  const overrideDayStatus = useMemo(
    () => getDayStatus(overrideDate, holidaysMap),
    [overrideDate, holidaysMap]
  );

  const overrideSlots = useMemo(
    () => getSlotsForDate(overrideDate, weeklySchedule, dateOverrides),
    [overrideDate, weeklySchedule, dateOverrides]
  );

  const hasCustomOverride = Boolean(dateOverrides[overrideDate]);
  const blockedForDate = useMemo(
    () => new Set(blockedSlotsMap[overrideDate] ?? []),
    [blockedSlotsMap, overrideDate]
  );

  const handleAddHoliday = (e: React.FormEvent) => {
    e.preventDefault();
    if (!holidayDate) {
      setHolidayError("Please select a date.");
      return;
    }
    if (holidayName.trim().length < 2) {
      setHolidayError("Please enter a holiday or celebration name.");
      return;
    }
    setHolidayError("");
    addCustomHoliday(holidayDate, holidayName.trim());
    setHolidayName("");
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#0F172A]">
            Holidays &amp; Day-Wise Slot Manager
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            Configure the 2 daily appointment slots and clinic holidays —
            changes sync immediately to the public calendar
          </p>
        </div>

        <div
          className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium ${
            wabaConnected
              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
              : "bg-slate-50 text-slate-600 border-slate-200"
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>
            {wabaConnected
              ? "WhatsApp Connected · Managed by Platform Admin"
              : "WhatsApp Not Configured · Managed by Platform Admin"}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Holiday Manager */}
        <section className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.03)] p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200/80 flex items-center justify-center text-amber-600">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Holiday Manager
              </h2>
              <p className="text-xs text-[#64748B]">
                Add or remove clinic holidays
              </p>
            </div>
          </div>

          <form onSubmit={handleAddHoliday} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="holiday-date"
                  className="block text-xs font-semibold text-[#0F172A] mb-1"
                >
                  Date
                </label>
                <input
                  id="holiday-date"
                  type="date"
                  value={holidayDate}
                  onChange={(e) => setHolidayDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0D9488]"
                />
              </div>
              <div>
                <label
                  htmlFor="holiday-name"
                  className="block text-xs font-semibold text-[#0F172A] mb-1"
                >
                  Celebration / Reason
                </label>
                <input
                  id="holiday-name"
                  type="text"
                  placeholder="e.g. Pongal"
                  value={holidayName}
                  onChange={(e) => setHolidayName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0D9488]"
                />
              </div>
            </div>

            {holidayError && (
              <p className="text-xs text-rose-600">{holidayError}</p>
            )}

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-[#0D9488] hover:bg-[#0F766E] transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Custom Holiday</span>
            </button>
          </form>

          <div className="pt-3 border-t border-slate-100 space-y-2 max-h-[360px] overflow-y-auto pr-1">
            {sortedHolidays.length === 0 ? (
              <p className="text-xs text-[#64748B] py-4 text-center">
                No holidays configured.
              </p>
            ) : (
              sortedHolidays.map(([dateKey, info]) => (
                <div
                  key={dateKey}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-slate-200/70 bg-slate-50/50"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#0F172A] truncate">
                      {info.name}
                    </p>
                    <p className="text-xs text-[#64748B]">
                      {formatShortDate(dateKey)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeHoliday(dateKey)}
                    aria-label={`Delete ${info.name}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Day-Wise Slot Manager (2 Slots Per Day) */}
        <section className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.03)] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-teal-50 border border-teal-200/70 flex items-center justify-center text-[#0D9488]">
                <CalendarCog className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#0F172A]">
                  Day-Wise Slot Manager (2 Slots / Day)
                </h2>
                <p className="text-xs text-[#64748B]">
                  Set default weekday slots or override a specific date
                </p>
              </div>
            </div>
          </div>

          {/* Tabs */}
          <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200/70">
            <button
              type="button"
              onClick={() => setSlotTab("weekly")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                slotTab === "weekly"
                  ? "bg-white text-[#0F172A] shadow-xs"
                  : "text-[#64748B] hover:text-[#0F172A]"
              }`}
            >
              Default Weekly Schedule (Mon–Sat)
            </button>
            <button
              type="button"
              onClick={() => setSlotTab("override")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                slotTab === "override"
                  ? "bg-white text-[#0F172A] shadow-xs"
                  : "text-[#64748B] hover:text-[#0F172A]"
              }`}
            >
              Specific Date Override
            </button>
          </div>

          {/* Tab 1: Default Weekly Schedule (Mon–Sat) */}
          {slotTab === "weekly" && (
            <div className="space-y-3">
              {WEEKDAY_ROWS.map(({ weekday, label }) => {
                const pair = weeklySchedule[weekday] ?? ["slot-0", "slot-12"];
                return (
                  <div
                    key={weekday}
                    className="rounded-xl border border-slate-200/80 p-3.5 bg-slate-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <span className="text-sm font-semibold text-[#0F172A] w-28 shrink-0">
                      {label}
                    </span>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1">
                      <select
                        aria-label={`${label} Slot 1`}
                        value={pair[0]}
                        onChange={(e) =>
                          updateWeeklyScheduleSlot(weekday, 0, e.target.value)
                        }
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-[#0F172A] focus:outline-none focus:border-[#0D9488]"
                      >
                        {ALL_30MIN_SLOTS.map((s) => (
                          <option
                            key={s.id}
                            value={s.id}
                            disabled={s.id === pair[1]}
                          >
                            Slot 1: {s.label}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label={`${label} Slot 2`}
                        value={pair[1]}
                        onChange={(e) =>
                          updateWeeklyScheduleSlot(weekday, 1, e.target.value)
                        }
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-[#0F172A] focus:outline-none focus:border-[#0D9488]"
                      >
                        {ALL_30MIN_SLOTS.map((s) => (
                          <option
                            key={s.id}
                            value={s.id}
                            disabled={s.id === pair[0]}
                          >
                            Slot 2: {s.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Tab 2: Specific Date Override */}
          {slotTab === "override" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <p className="text-xs font-semibold text-[#0F172A]">
                    {formatDisplayDate(overrideDate)}
                  </p>
                  <p className="text-[11px] text-[#64748B]">
                    {hasCustomOverride
                      ? "Using custom slots for this date"
                      : "Inheriting from Default Weekly Schedule"}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    aria-label="Select date to customize"
                    value={overrideDate}
                    onChange={(e) => setOverrideDate(e.target.value)}
                    className="rounded-xl border border-slate-200 px-3 py-1.5 text-sm focus:outline-none focus:border-[#0D9488]"
                  />
                  {hasCustomOverride && (
                    <button
                      type="button"
                      onClick={() => clearDateOverride(overrideDate)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-[#0F172A] bg-slate-100 hover:bg-slate-200/80 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>
              </div>

              {overrideDayStatus.type !== "working" ? (
                <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-6 text-center space-y-1.5">
                  <CalendarOff className="w-6 h-6 text-amber-600 mx-auto" />
                  <p className="text-sm font-semibold text-[#0F172A]">
                    {overrideDayStatus.type === "sunday"
                      ? "Sunday — Clinic Closed"
                      : `Holiday — ${overrideDayStatus.name}`}
                  </p>
                  <p className="text-xs text-[#64748B]">
                    Select a working day (Mon–Sat) to customize its 2 slots or
                    block availability.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {overrideSlots.map((slot, index) => {
                    const isBlocked = blockedForDate.has(slot.id);
                    const otherSlotId = overrideSlots[index === 0 ? 1 : 0]?.id;

                    return (
                      <div
                        key={`${overrideDate}-${index}`}
                        className="rounded-xl border border-slate-200/80 p-4 bg-slate-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 flex-1">
                          <Clock className="w-4 h-4 text-[#0D9488] shrink-0" />
                          <select
                            aria-label={`Override Slot ${index + 1}`}
                            value={slot.id}
                            onChange={(e) =>
                              setDateOverrideSlot(
                                overrideDate,
                                index as 0 | 1,
                                e.target.value
                              )
                            }
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm font-medium text-[#0F172A] focus:outline-none focus:border-[#0D9488]"
                          >
                            {ALL_30MIN_SLOTS.map((opt) => (
                              <option
                                key={opt.id}
                                value={opt.id}
                                disabled={opt.id === otherSlotId}
                              >
                                Slot {index + 1}: {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            toggleBlockedSlot(overrideDate, slot.id)
                          }
                          className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer shrink-0 ${
                            isBlocked
                              ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                              : "border-teal-200 bg-teal-50 text-[#0F766E] hover:bg-teal-100"
                          }`}
                        >
                          {isBlocked ? (
                            <>
                              <Ban className="w-3.5 h-3.5" />
                              <span>Blocked (Click to Open)</span>
                            </>
                          ) : (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>Open (Click to Block)</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
