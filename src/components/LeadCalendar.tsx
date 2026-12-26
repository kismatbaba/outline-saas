"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, Calendar as CalendarIcon, X } from "lucide-react";
import {
  DateLeadPickerModal,
  type CalendarEntryItem,
  type CalendarStatusOption,
} from "@/components/DateLeadPickerModal";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function toMonthStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function getStatusDotClass(color: string): string {
  switch (color) {
    case "emerald":
      return "bg-emerald-500";
    case "amber":
      return "bg-amber-500";
    case "rose":
      return "bg-rose-500";
    case "purple":
      return "bg-purple-500";
    case "slate":
      return "bg-slate-400";
    default:
      return "bg-[#6E56CF]";
  }
}

export function LeadCalendar({ slug }: { slug: string }) {
  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [entries, setEntries] = useState<CalendarEntryItem[]>([]);
  const [statuses, setStatuses] = useState<CalendarStatusOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const monthKey = toMonthStr(currentMonth);
  const todayStr = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }, []);

  const loadMonth = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/workspaces/${encodeURIComponent(slug)}/calendar?month=${encodeURIComponent(monthKey)}&t=${Date.now()}`,
        { cache: "no-store", credentials: "include" }
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        entries?: CalendarEntryItem[];
        statuses?: CalendarStatusOption[];
      };
      setEntries(Array.isArray(data.entries) ? data.entries : []);
      setStatuses(Array.isArray(data.statuses) ? data.statuses : []);
    } finally {
      setLoading(false);
    }
  }, [slug, monthKey]);

  useEffect(() => {
    void loadMonth();
  }, [loadMonth]);

  const entriesByDate = useMemo(() => {
    const map = new Map<string, CalendarEntryItem[]>();
    for (const entry of entries) {
      const list = map.get(entry.appointment_date) ?? [];
      list.push(entry);
      map.set(entry.appointment_date, list);
    }
    return map;
  }, [entries]);

  const statusColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of statuses) {
      map.set(s.key.toUpperCase(), s.color);
    }
    return map;
  }, [statuses]);

  const calendarCells = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ dateStr: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      cells.push({ dateStr, dayNum: d });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ dateStr: null, dayNum: null });
    }
    return cells;
  }, [currentMonth]);

  const monthTitle = currentMonth.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  const handleSuccess = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
    void loadMonth();
  };

  return (
    <div className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
      {/* Toolbar */}
      <div className="px-5 py-4 border-b border-[#EAECF0] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#F3F0FF] text-[#6E56CF] flex items-center justify-center">
            <CalendarIcon className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-[15px] font-semibold text-[#18181B]">
              Lead Scheduling Calendar
            </h2>
            <p className="text-xs text-[#6B7280]">
              Click any date to pick and schedule leads.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {loading && <Loader2 className="w-4 h-4 animate-spin text-[#6E56CF]" />}
          <button
            type="button"
            onClick={() => {
              const now = new Date();
              setCurrentMonth(new Date(now.getFullYear(), now.getMonth(), 1));
            }}
            className="rounded-xl border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] px-3 py-1.5 text-xs font-medium text-[#18181B] cursor-pointer"
          >
            Today
          </button>
          <div className="flex items-center rounded-xl border border-[#EAECF0] bg-white overflow-hidden">
            <button
              type="button"
              onClick={() =>
                setCurrentMonth(
                  (d) => new Date(d.getFullYear(), d.getMonth() - 1, 1)
                )
              }
              aria-label="Previous month"
              className="p-1.5 hover:bg-[#F9FAFB] text-[#4B5563] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 text-xs font-semibold text-[#18181B] min-w-[125px] text-center">
              {monthTitle}
            </span>
            <button
              type="button"
              onClick={() =>
                setCurrentMonth(
                  (d) => new Date(d.getFullYear(), d.getMonth() + 1, 1)
                )
              }
              aria-label="Next month"
              className="p-1.5 hover:bg-[#F9FAFB] text-[#4B5563] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {toast && (
        <div className="mx-5 mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800 flex items-center justify-between">
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-emerald-600 hover:text-emerald-900 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Weekday Header */}
      <div className="grid grid-cols-7 border-b border-[#EAECF0] bg-[#F9FAFB] mt-2">
        {WEEKDAYS.map((day) => (
          <div
            key={day}
            className="py-2 text-center text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]"
          >
            {day}
          </div>
        ))}
      </div>

      {/* Month Grid */}
      <div className="grid grid-cols-7 divide-x divide-y divide-[#F2F4F7]">
        {calendarCells.map((cell, idx) => {
          if (!cell.dateStr || !cell.dayNum) {
            return (
              <div
                key={`empty-${idx}`}
                className="min-h-[92px] bg-[#FAFAFB]"
              />
            );
          }

          const dayEntries = entriesByDate.get(cell.dateStr) ?? [];
          const isToday = cell.dateStr === todayStr;

          return (
            <button
              key={cell.dateStr}
              type="button"
              onClick={() => setSelectedDate(cell.dateStr)}
              className={`min-h-[92px] p-2 text-left flex flex-col justify-between transition-colors hover:bg-[#F8F7FF] cursor-pointer ${
                isToday ? "bg-[#F5F3FF]/60" : "bg-white"
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span
                  className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-medium ${
                    isToday
                      ? "bg-[#6E56CF] text-white"
                      : "text-[#18181B]"
                  }`}
                >
                  {cell.dayNum}
                </span>

                {dayEntries.length > 0 && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#F3F0FF] text-[#6E56CF] tabular-nums">
                    {dayEntries.length}
                  </span>
                )}
              </div>

              {dayEntries.length > 0 && (
                <div className="space-y-1 mt-1.5 w-full">
                  {dayEntries.slice(0, 2).map((entry) => {
                    const color =
                      statusColorMap.get(entry.status.toUpperCase()) ?? "blue";
                    return (
                      <div
                        key={entry.id}
                        className="flex items-center gap-1.5 rounded-md bg-[#F9FAFB] border border-[#EAECF0] px-1.5 py-0.5 text-[10px] text-[#374151] truncate"
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${getStatusDotClass(color)}`}
                        />
                        <span className="truncate">{entry.patient_name}</span>
                      </div>
                    );
                  })}
                  {dayEntries.length > 2 && (
                    <p className="text-[10px] text-[#6B7280] pl-1">
                      +{dayEntries.length - 2} more
                    </p>
                  )}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {selectedDate && (
        <DateLeadPickerModal
          slug={slug}
          date={selectedDate}
          scheduledForDate={entriesByDate.get(selectedDate) ?? []}
          statuses={statuses}
          onClose={() => setSelectedDate(null)}
          onSuccess={handleSuccess}
        />
      )}
    </div>
  );
}
