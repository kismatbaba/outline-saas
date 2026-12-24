"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Calendar, Filter, Loader2, Search, X } from "lucide-react";
import {
  AppointmentStatus,
  BookingRecord,
  formatShortDate,
  getBlockedSlotsServerSnapshot,
  getBlockedSlotsSnapshot,
  getDateOverridesServerSnapshot,
  getDateOverridesSnapshot,
  getMergedHolidaysServerSnapshot,
  getMergedHolidaysSnapshot,
  getWeeklyScheduleServerSnapshot,
  getWeeklyScheduleSnapshot,
  subscribeToStore,
} from "@/lib/slots";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { BookingDrawer } from "@/components/admin/BookingDrawer";

const STATUS_FILTERS: ("All" | AppointmentStatus)[] = [
  "All",
  "Scheduled",
  "Completed",
  "Cancelled",
  "No-Show",
];

interface ApiAppointmentRow {
  id: string;
  patient_id: string;
  appointment_date: string;
  slot_time: string;
  status: "scheduled" | "completed" | "cancelled" | "no_show";
  treatment_reason: string;
  notes: string;
  drip_notes: string;
  created_at: string;
  patient_name: string;
  patient_phone: string;
  patient_email: string;
  dripSummary: {
    sentCount: number;
    pendingCount: number;
    failedCount: number;
  };
}

function mapStatus(st: ApiAppointmentRow["status"]): AppointmentStatus {
  if (st === "completed") return "Completed";
  if (st === "cancelled") return "Cancelled";
  if (st === "no_show") return "No-Show";
  return "Scheduled";
}

export default function AdminAppointmentsPage() {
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

  const [rows, setRows] = useState<ApiAppointmentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | AppointmentStatus>(
    "All"
  );
  const [dateFilter, setDateFilter] = useState("");
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(
    null
  );

  const fetchAppointments = useCallback(async () => {
    try {
      const res = await fetch("/api/appointments", { cache: "no-store" });
      const data = (await res.json()) as { appointments?: ApiAppointmentRow[] };
      if (res.ok && Array.isArray(data.appointments)) {
        setRows(data.appointments);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAppointments();
  }, [fetchAppointments]);

  const bookings: BookingRecord[] = useMemo(() => {
    return rows.map((r) => ({
      id: r.id,
      dateKey: r.appointment_date,
      slotId: r.slot_time,
      slotLabel: r.slot_time,
      fullName: r.patient_name,
      phone: r.patient_phone,
      email: r.patient_email,
      status: mapStatus(r.status),
      notes: r.notes || undefined,
      source: "Online",
      createdAt: r.created_at,
    }));
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows
      .filter((r) => {
        const uiStatus = mapStatus(r.status);
        if (statusFilter !== "All" && uiStatus !== statusFilter) return false;
        if (dateFilter && r.appointment_date !== dateFilter) return false;
        if (q) {
          const matchesName = r.patient_name.toLowerCase().includes(q);
          const matchesPhone = r.patient_phone.includes(q);
          const matchesEmail = r.patient_email.toLowerCase().includes(q);
          if (!matchesName && !matchesPhone && !matchesEmail) return false;
        }
        return true;
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }, [rows, searchQuery, statusFilter, dateFilter]);

  const selectedBooking = useMemo(
    () => bookings.find((b) => b.id === selectedBookingId) ?? null,
    [bookings, selectedBookingId]
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#0F172A]">
          Appointments Manager
        </h1>
        <p className="text-sm text-[#64748B] mt-0.5">
          Persisted in Neon Postgres · latest booked appointments appear on top
        </p>
      </div>

      {/* Filters Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col md:flex-row gap-3 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            placeholder="Search by patient name, phone, or email..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-xl border border-slate-200 pl-10 pr-3.5 py-2 text-sm focus:outline-none focus:border-[#0049C2] focus:ring-2 focus:ring-blue-500/20"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Filter className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as "All" | AppointmentStatus)
              }
              className="rounded-xl border border-slate-200 pl-8 pr-3 py-2 text-sm bg-white focus:outline-none focus:border-[#0049C2]"
            >
              {STATUS_FILTERS.map((st) => (
                <option key={st} value={st}>
                  {st === "All" ? "All Statuses" : st}
                </option>
              ))}
            </select>
          </div>

          <div className="relative flex items-center">
            <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="date"
              aria-label="Filter by date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="rounded-xl border border-slate-200 pl-8 pr-3 py-2 text-sm bg-white focus:outline-none focus:border-[#0049C2]"
            />
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter("")}
                aria-label="Clear date filter"
                className="ml-1.5 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Appointments Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                <th className="py-3 px-4 sm:px-5">Patient</th>
                <th className="py-3 px-4">Date &amp; Slot</th>
                <th className="py-3 px-4">Contact</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Drip Progress</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-10 text-center text-[#64748B] text-sm"
                  >
                    <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-[#0049C2]" />
                    Loading appointments from database…
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-10 text-center text-[#64748B] text-sm"
                  >
                    No appointments found.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => setSelectedBookingId(row.id)}
                    className="hover:bg-blue-50/30 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-4 sm:px-5">
                      <p className="font-semibold text-[#0F172A]">
                        {row.patient_name}
                      </p>
                      <p className="text-[11px] text-[#64748B]">
                        {row.treatment_reason}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <p className="font-medium text-[#0F172A]">
                        {formatShortDate(row.appointment_date)}
                      </p>
                      <p className="text-xs text-[#64748B]">{row.slot_time}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-mono text-xs text-[#0F172A]">
                        +{row.patient_phone.replace(/^\+/, "")}
                      </p>
                      <p className="text-xs text-[#64748B] truncate max-w-[180px]">
                        {row.patient_email}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <StatusBadge status={mapStatus(row.status)} />
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                        <span className="text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-full">
                          {row.dripSummary.sentCount} Sent
                        </span>
                        <span className="text-amber-700 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-full">
                          {row.dripSummary.pendingCount} Left
                        </span>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <BookingDrawer
        booking={selectedBooking}
        allBookings={bookings}
        holidaysMap={holidaysMap}
        blockedSlotsMap={blockedSlotsMap}
        weeklySchedule={weeklySchedule}
        dateOverrides={dateOverrides}
        onClose={() => {
          setSelectedBookingId(null);
          void fetchAppointments();
        }}
      />
    </div>
  );
}
