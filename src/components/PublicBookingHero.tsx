"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  X,
} from "lucide-react";

const WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

const SERVICE_OPTIONS = [
  "Brand Identity & Positioning",
  "Performance Marketing & Growth",
  "Web Design & Conversion",
  "WhatsApp & CRM Automation",
  "Strategy Consultation",
];

const TIME_SLOTS = ["10:00 AM", "11:30 AM", "02:00 PM", "04:00 PM", "05:30 PM"];

function isPublicHoliday(monthZeroBased: number, day: number): string | null {
  if (monthZeroBased === 0 && day === 1) return "New Year's Day";
  if (monthZeroBased === 0 && day === 26) return "Republic Day";
  if (monthZeroBased === 7 && day === 15) return "Independence Day";
  if (monthZeroBased === 9 && day === 2) return "Gandhi Jayanti";
  if (monthZeroBased === 11 && day === 25) return "Christmas Day";
  return null;
}

function toIsoDate(year: number, monthZeroBased: number, day: number): string {
  return `${year}-${String(monthZeroBased + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function formatHumanDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export function PublicBookingHero() {
  const [today, setToday] = useState<Date | null>(null);

  useEffect(() => {
    const now = new Date();
    setToday(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
  }, []);

  // Automatically track current month (0) and upcoming month (1)
  const [monthOffset, setMonthOffset] = useState<0 | 1>(0);
  const activeMonthDate = useMemo(
    () =>
      today
        ? new Date(today.getFullYear(), today.getMonth() + monthOffset, 1)
        : null,
    [today, monthOffset]
  );

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("+91");
  const [email, setEmail] = useState("");
  const [service, setService] = useState(SERVICE_OPTIONS[0]);
  const [timeSlot, setTimeSlot] = useState(TIME_SLOTS[1]);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<{
    date: string;
    timeSlot: string;
    name: string;
  } | null>(null);

  const calendarCells = useMemo(() => {
    if (!activeMonthDate || !today) return [];
    const year = activeMonthDate.getFullYear();
    const month = activeMonthDate.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: Array<{
      day: number | null;
      isoDate: string | null;
      isSunday: boolean;
      isPast: boolean;
      holidayName: string | null;
      isAvailable: boolean;
    }> = [];

    for (let i = 0; i < firstWeekday; i++) {
      cells.push({
        day: null,
        isoDate: null,
        isSunday: false,
        isPast: false,
        holidayName: null,
        isAvailable: false,
      });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const cellDate = new Date(year, month, d);
      const isSunday = cellDate.getDay() === 0;
      const isPast = cellDate.getTime() < today.getTime();
      const holidayName = isPublicHoliday(month, d);
      const isAvailable = !isSunday && !isPast && !holidayName;

      cells.push({
        day: d,
        isoDate: toIsoDate(year, month, d),
        isSunday,
        isPast,
        holidayName,
        isAvailable,
      });
    }

    while (cells.length % 7 !== 0) {
      cells.push({
        day: null,
        isoDate: null,
        isSunday: false,
        isPast: false,
        holidayName: null,
        isAvailable: false,
      });
    }
    return cells;
  }, [activeMonthDate, today]);

  const monthTitle = activeMonthDate
    ? activeMonthDate.toLocaleDateString("en-US", {
        month: "long",
        year: "numeric",
      })
    : "Loading...";

  const openModalForDate = (isoDate: string) => {
    setSelectedDate(isoDate);
    setConfirmed(null);
    setError(null);
  };

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDate) return;
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: fullName.trim(),
          phone: phone.trim(),
          email: email.trim() || undefined,
          service,
          date: selectedDate,
          timeSlot,
          note: note.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        booking?: { date: string; timeSlot: string };
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Unable to confirm booking.");
        return;
      }

      setConfirmed({
        date: selectedDate,
        timeSlot,
        name: fullName.trim(),
      });
      setFullName("");
      setPhone("+91");
      setEmail("");
      setNote("");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#18181B] relative overflow-hidden flex flex-col justify-between">
      {/* Subtle Architectural Grid Lines */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.4]"
        style={{
          backgroundImage:
            "linear-gradient(to right, #EAE7E1 1px, transparent 1px), linear-gradient(to bottom, #EAE7E1 1px, transparent 1px)",
          backgroundSize: "56px 56px",
        }}
      />

      {/* Soft Lavender / Indigo Accent Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 left-1/3 w-[640px] h-[420px] rounded-full bg-[#EDE9FE]/65 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 right-1/4 w-[420px] h-[320px] rounded-full bg-[#E0E7FF]/45 blur-3xl"
      />

      {/* Top Bar */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-6 sm:px-10 pt-8 pb-4 flex items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <span className="text-[18px] font-semibold tracking-tight text-[#18181B]">
            Outline
          </span>
          <span className="hidden sm:inline text-xs text-[#6B7280]">
            Branding &amp; Marketing Agency
          </span>
        </div>

        <Link
          href="/login"
          className="text-xs font-medium text-[#4B5563] hover:text-[#6E56CF] transition-colors"
        >
          Client Login →
        </Link>
      </header>

      {/* Main 2-Column Hero */}
      <main className="relative z-10 flex-1 flex items-center px-6 sm:px-10 py-10 lg:py-16">
        <div className="w-full max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
          {/* Left Column: Minimalist Brand Copy */}
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#6E56CF]">
              <span className="w-2 h-2 rounded-full bg-[#6E56CF]" />
              <span>The Outline · Studio &amp; Strategy</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-[54px] font-semibold tracking-[-0.03em] leading-[1.08] text-[#18181B]">
              Sharp brands.
              <br />
              Built to convert.
            </h1>

            <p className="text-[15px] sm:text-base text-[#6B7280] max-w-md leading-relaxed">
              Book a 1-on-1 discovery session with The Outline to align on
              brand positioning, performance growth, and automated customer
              workflows.
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-6 text-xs text-[#6B7280]">
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                <span>30-min focused consultation</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span>Instant WhatsApp confirmation</span>
              </div>
            </div>
          </div>

          {/* Right Column: Schedule Your Visit Calendar Card */}
          <div className="lg:col-span-6">
            <div className="bg-white rounded-2xl border border-[#EAECF0] shadow-[0_12px_40px_rgba(24,24,27,0.06)] p-6 sm:p-7">
              <div className="flex items-center justify-between gap-3 mb-5">
                <div>
                  <h2 className="text-[17px] font-semibold text-[#18181B]">
                    Schedule Your Visit
                  </h2>
                  <p className="text-xs text-[#6B7280] mt-0.5">
                    Select an available date to book your session
                  </p>
                </div>

                {/* Month Toggle (Current vs Upcoming Month) */}
                <div className="flex items-center gap-1 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-1">
                  <button
                    type="button"
                    disabled={monthOffset === 0}
                    onClick={() => setMonthOffset(0)}
                    aria-label="Current month"
                    className="p-1.5 rounded-lg text-[#4B5563] hover:bg-white disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="px-2.5 text-xs font-semibold text-[#18181B] min-w-[118px] text-center">
                    {monthTitle}
                  </span>
                  <button
                    type="button"
                    disabled={monthOffset === 1}
                    onClick={() => setMonthOffset(1)}
                    aria-label="Upcoming month"
                    className="p-1.5 rounded-lg text-[#4B5563] hover:bg-white disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed transition-colors"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* SUN - SAT Header */}
              <div className="grid grid-cols-7 gap-1.5 mb-2">
                {WEEKDAYS.map((day) => (
                  <div
                    key={day}
                    className={`text-center text-[10px] font-semibold tracking-wider py-1 ${
                      day === "SUN" ? "text-[#9CA3AF]" : "text-[#6B7280]"
                    }`}
                  >
                    {day}
                  </div>
                ))}
              </div>

              {/* Calendar Grid */}
              <div className="grid grid-cols-7 gap-1.5">
                {calendarCells.map((cell, idx) => {
                  if (!cell.day || !cell.isoDate) {
                    return <div key={`blank-${idx}`} className="h-12" />;
                  }

                  const isDisabled = !cell.isAvailable;
                  const isSelected = selectedDate === cell.isoDate;

                  return (
                    <button
                      key={cell.isoDate}
                      type="button"
                      disabled={isDisabled}
                      title={
                        cell.holidayName
                          ? `Holiday: ${cell.holidayName}`
                          : cell.isSunday
                            ? "Sunday (Closed)"
                            : cell.isPast
                              ? "Past date"
                              : `Book ${cell.isoDate}`
                      }
                      onClick={() => {
                        if (cell.isoDate && cell.isAvailable) {
                          openModalForDate(cell.isoDate);
                        }
                      }}
                      className={`h-12 rounded-xl border flex flex-col items-center justify-center gap-1 transition-all ${
                        isSelected
                          ? "border-[#6E56CF] bg-[#F3F0FF] text-[#6E56CF] font-semibold"
                          : cell.isAvailable
                            ? "border-[#EAECF0] bg-white hover:border-[#6E56CF]/60 hover:bg-[#FAF9FF] text-[#18181B] cursor-pointer"
                            : "border-transparent bg-[#F9FAFB] text-[#9CA3AF] cursor-not-allowed"
                      }`}
                    >
                      <span className="text-xs font-medium leading-none">
                        {cell.day}
                      </span>
                      {cell.holidayName ? (
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                      ) : cell.isSunday || cell.isPast ? (
                        <span className="w-1.5 h-1.5 rounded-full bg-slate-300" />
                      ) : (
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Bottom Legend */}
              <div className="mt-5 pt-4 border-t border-[#F2F4F7] flex flex-wrap items-center justify-center gap-5 text-[11px] text-[#6B7280]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-blue-500" />
                  Available
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  Holiday
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-slate-300" />
                  Sunday (Closed)
                </span>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Minimal Footer */}
      <footer className="relative z-10 w-full max-w-6xl mx-auto px-6 sm:px-10 py-6 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9CA3AF]">
        <span>© {today ? today.getFullYear() : 2026} The Outline</span>
        <span>Branding · Marketing · Automation</span>
      </footer>

      {/* Lead & Booking Form Modal */}
      {selectedDate && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setSelectedDate(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white border border-[#EAECF0] shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[#EAECF0] bg-[#F9FAFB] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#F3F0FF] text-[#6E56CF] flex items-center justify-center">
                  <CalendarIcon className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#18181B]">
                    Confirm Your Session
                  </h3>
                  <p className="text-xs text-[#6B7280]">
                    {formatHumanDate(selectedDate)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDate(null)}
                className="text-[#9CA3AF] hover:text-[#18181B] p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {confirmed ? (
              <div className="p-6 text-center space-y-4">
                <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-base font-semibold text-[#18181B]">
                    Booking Confirmed
                  </h4>
                  <p className="text-xs text-[#6B7280] leading-relaxed">
                    Thank you,{" "}
                    <span className="font-medium text-[#18181B]">
                      {confirmed.name}
                    </span>
                    . Your session is scheduled for{" "}
                    <span className="font-medium text-[#18181B]">
                      {formatHumanDate(confirmed.date)}
                    </span>{" "}
                    at{" "}
                    <span className="font-medium text-[#18181B]">
                      {confirmed.timeSlot}
                    </span>
                    .
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDate(null)}
                  className="w-full rounded-xl bg-[#6E56CF] hover:bg-[#5B44B8] text-white text-xs font-semibold py-2.5 cursor-pointer"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleConfirmBooking} className="p-6 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#374151] mb-1">
                    Full Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full rounded-xl border border-[#EAECF0] px-3.5 py-2 text-sm focus:outline-none focus:border-[#6E56CF]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#374151] mb-1">
                    WhatsApp Number <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full rounded-xl border border-[#EAECF0] px-3.5 py-2 text-sm font-mono focus:outline-none focus:border-[#6E56CF]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#374151] mb-1">
                    Email ID
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="w-full rounded-xl border border-[#EAECF0] px-3.5 py-2 text-sm focus:outline-none focus:border-[#6E56CF]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#374151] mb-1">
                    Business / Service Interest
                  </label>
                  <select
                    value={service}
                    onChange={(e) => setService(e.target.value)}
                    className="w-full rounded-xl border border-[#EAECF0] bg-white px-3.5 py-2 text-sm focus:outline-none focus:border-[#6E56CF]"
                  >
                    {SERVICE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#374151] mb-1.5">
                    Preferred Time Slot
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {TIME_SLOTS.map((slot) => (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setTimeSlot(slot)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                          timeSlot === slot
                            ? "border-[#6E56CF] bg-[#F3F0FF] text-[#6E56CF]"
                            : "border-[#EAECF0] bg-white text-[#4B5563] hover:bg-[#F9FAFB]"
                        }`}
                      >
                        <Clock className="w-3 h-3" />
                        {slot}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#374151] mb-1">
                    Short Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Tell us briefly about your project..."
                    className="w-full rounded-xl border border-[#EAECF0] px-3.5 py-2 text-sm focus:outline-none focus:border-[#6E56CF]"
                  />
                </div>

                {error && (
                  <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-[#6E56CF] hover:bg-[#5B44B8] disabled:opacity-60 text-white text-sm font-medium py-2.5 cursor-pointer transition-colors"
                >
                  {submitting ? "Confirming..." : "Confirm Booking"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
