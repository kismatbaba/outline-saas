"use client";

import { ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { HolidayInfo } from "@/data/holidays";
import { formatDateKey, getDayStatus } from "@/lib/slots";

interface CalendarViewProps {
  year: number;
  monthIndex: number; // 0-indexed (0 = January)
  selectedDate: string;
  holidaysMap?: Record<string, HolidayInfo>;
  onSelectDate: (dateKey: string) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onResetToDefaultMonth: () => void;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function CalendarView({
  year,
  monthIndex,
  selectedDate,
  holidaysMap,
  onSelectDate,
  onPrevMonth,
  onNextMonth,
  onResetToDefaultMonth,
}: CalendarViewProps) {
  const firstDayOfMonth = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

  const monthLabel = new Intl.DateTimeFormat("en-IN", {
    month: "long",
    year: "numeric",
  }).format(new Date(year, monthIndex, 1));

  const isDefaultMonth = year === 2027 && monthIndex === 0;

  // Build leading empty cells + day numbers
  const cells: (number | null)[] = [
    ...Array.from({ length: firstDayOfMonth }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  // Pad trailing cells to complete the last week row for clean grid alignment
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  return (
    <section
      aria-label="Appointment calendar"
      className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.04),0_8px_24px_rgba(15,23,42,0.03)] p-5 sm:p-6 transition-all duration-200"
    >
      {/* Month Header */}
      <div className="flex items-center justify-between gap-3 mb-5">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-[#0F172A]">
            {monthLabel}
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Select a date to view available 30-min slots
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {!isDefaultMonth && (
            <button
              type="button"
              onClick={onResetToDefaultMonth}
              className="text-xs font-medium text-[#0049C2] hover:text-[#003B9E] bg-blue-50 hover:bg-blue-100/80 px-2.5 py-1.5 rounded-lg transition-all duration-200 mr-1 cursor-pointer whitespace-nowrap"
            >
              Jan 2027
            </button>
          )}
          <button
            type="button"
            onClick={onPrevMonth}
            aria-label="Previous month"
            className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-[#0F172A] hover:bg-slate-50 hover:border-slate-300 transition-all duration-200 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onNextMonth}
            aria-label="Next month"
            className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-[#0F172A] hover:bg-slate-50 hover:border-slate-300 transition-all duration-200 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Weekday Labels */}
      <div className="grid grid-cols-7 gap-1.5 mb-2">
        {WEEKDAYS.map((day, idx) => (
          <div
            key={day}
            className={`text-center text-[11px] font-semibold uppercase tracking-wider py-1.5 ${
              idx === 0 ? "text-slate-400" : "text-[#64748B]"
            }`}
          >
            {day}
          </div>
        ))}
      </div>

      {/* Calendar Grid */}
      <div className="grid grid-cols-7 gap-1.5">
        {cells.map((day, idx) => {
          if (day === null) {
            return <div key={`empty-${idx}`} className="aspect-square" />;
          }

          const dateKey = formatDateKey(year, monthIndex, day);
          const status = getDayStatus(dateKey, holidaysMap);
          const isSelected = selectedDate === dateKey;

          let cellStyle = "";
          let indicatorColor = "";
          let tooltipText = "";
          let statusLabel = "Available";

          if (status.type === "sunday") {
            statusLabel = "Sunday — Closed • Weekend";
            tooltipText = "Closed • Weekend";
            cellStyle = isSelected
              ? "bg-slate-200 text-slate-800 border-slate-400 ring-2 ring-slate-300 shadow-xs"
              : "bg-[repeating-linear-gradient(135deg,#f8fafc,#f8fafc_4px,#f1f5f9_4px,#f1f5f9_8px)] text-slate-400 border-slate-200/70 hover:border-slate-300 hover:text-slate-600";
          } else if (status.type === "holiday") {
            statusLabel = `Holiday: ${status.name}`;
            tooltipText = status.name;
            indicatorColor = isSelected ? "bg-amber-700" : "bg-amber-500";
            cellStyle = isSelected
              ? "bg-amber-100 text-amber-950 border-amber-400 ring-2 ring-amber-300 font-semibold shadow-sm"
              : "bg-amber-50/85 text-amber-800 border-amber-200/80 hover:bg-amber-100/80 hover:border-amber-300 hover:-translate-y-0.5";
          } else {
            indicatorColor = isSelected ? "bg-white" : "bg-[#0049C2]";
            cellStyle = isSelected
              ? "bg-[#0049C2] text-white border-[#0049C2] shadow-md shadow-blue-700/20 font-semibold"
              : "bg-white text-[#0F172A] border-slate-200 hover:border-[#0049C2] hover:bg-blue-50/40 hover:-translate-y-0.5 hover:shadow-xs font-medium";
          }

          return (
            <div key={dateKey} className="relative group/cell">
              <button
                type="button"
                onClick={() => onSelectDate(dateKey)}
                aria-label={`${day} ${monthLabel} — ${statusLabel}`}
                aria-pressed={isSelected}
                className={`relative w-full aspect-square rounded-xl border text-sm flex flex-col items-center justify-center transition-all duration-200 cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0049C2] ${cellStyle}`}
              >
                <span>{day}</span>
                {indicatorColor && (
                  <span
                    aria-hidden="true"
                    className={`w-1.5 h-1.5 rounded-full mt-0.5 transition-colors ${indicatorColor}`}
                  />
                )}
              </button>

              {/* Gentle Hover Tooltip for Sundays & Holidays */}
              {tooltipText && (
                <div
                  role="tooltip"
                  className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 z-20 hidden group-hover/cell:flex items-center gap-1 whitespace-nowrap rounded-lg bg-[#0F172A] text-white text-[10px] font-medium px-2 py-1 shadow-lg"
                >
                  {status.type === "holiday" && (
                    <Sparkles className="w-2.5 h-2.5 text-amber-300 shrink-0" />
                  )}
                  <span>{tooltipText}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Legend */}
      <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#64748B]">
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#0049C2]" />
          <span>Available</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
          <span>Holiday</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-slate-200 border border-slate-300" />
          <span>Sunday (Closed)</span>
        </div>
      </div>
    </section>
  );
}
