"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  CheckCircle2,
  Columns3,
  Eye,
  Loader2,
  Plus,
  Search,
  TrendingDown,
  TrendingUp,
  UserX,
} from "lucide-react";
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
import { WalkInModal } from "@/components/admin/WalkInModal";
import { BookingDrawer } from "@/components/admin/BookingDrawer";

interface AnalyticsSeriesPoint {
  label: string;
  bookings: number;
  completed: number;
  whatsappDelivered: number;
  newPatients: number;
  pending: number;
}

interface AnalyticsDonutSlice {
  name: string;
  value: number;
  pct: number;
  color: string;
}

interface RecentApptRow {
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

interface AnalyticsResponse {
  days: number;
  kpis: {
    totalBookings: { value: number; trend: number };
    newPatients: { value: number; trend: number };
    whatsappSent: { value: number; trend: number };
    pendingInDrip: { value: number; trend: number };
  };
  failedWhatsappCount: number;
  series: AnalyticsSeriesPoint[];
  donut: AnalyticsDonutSlice[];
  recentAppointments: RecentApptRow[];
}

const AVATAR_COLORS = [
  "bg-blue-100 text-[#0049C2]",
  "bg-emerald-100 text-emerald-700",
  "bg-amber-100 text-amber-800",
  "bg-purple-100 text-purple-700",
  "bg-sky-100 text-sky-700",
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function getAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function mapRowStatusLabel(
  row: RecentApptRow
): "Completed" | "Confirmed" | "No-Show" | "Pending" {
  if (row.status === "completed") return "Completed";
  if (row.status === "no_show" || row.status === "cancelled") return "No-Show";
  if (row.dripSummary.pendingCount > 0) return "Pending";
  return "Confirmed";
}

function mapToDrawerStatus(
  st: RecentApptRow["status"]
): AppointmentStatus {
  if (st === "completed") return "Completed";
  if (st === "cancelled") return "Cancelled";
  if (st === "no_show") return "No-Show";
  return "Scheduled";
}

export default function AdminOverviewPage() {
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

  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const [tableSearch, setTableSearch] = useState("");
  const [statusPill, setStatusPill] = useState<
    "All" | "Confirmed" | "Completed" | "No-Show" | "Pending"
  >("All");
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [visibleCols, setVisibleCols] = useState({
    appointment: true,
    treatment: true,
    drip: true,
    status: true,
  });

  const [walkInOpen, setWalkInOpen] = useState(false);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(
    null
  );
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const fetchAnalytics = useCallback(async (periodDays: 7 | 30 | 90) => {
    try {
      const res = await fetch(`/api/admin/analytics?days=${periodDays}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as AnalyticsResponse;
      if (res.ok && data.kpis) {
        setAnalytics(data);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`/api/admin/analytics?days=${days}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((data: AnalyticsResponse) => {
        if (active && data.kpis) {
          setAnalytics(data);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [days]);

  const drawerBookings: BookingRecord[] = useMemo(() => {
    return (analytics?.recentAppointments ?? []).map((r) => ({
      id: r.id,
      dateKey: r.appointment_date,
      slotId: r.slot_time,
      slotLabel: r.slot_time,
      fullName: r.patient_name,
      phone: r.patient_phone,
      email: r.patient_email,
      status: mapToDrawerStatus(r.status),
      notes: r.notes || undefined,
      source: "Online",
      createdAt: r.created_at,
    }));
  }, [analytics]);

  const selectedBooking = useMemo(
    () => drawerBookings.find((b) => b.id === selectedBookingId) ?? null,
    [drawerBookings, selectedBookingId]
  );

  const filteredRows = useMemo(() => {
    const list = analytics?.recentAppointments ?? [];
    const q = tableSearch.trim().toLowerCase();
    return list.filter((row) => {
      const label = mapRowStatusLabel(row);
      if (statusPill !== "All" && label !== statusPill) return false;
      if (q) {
        const mName = row.patient_name.toLowerCase().includes(q);
        const mPhone = row.patient_phone.includes(q);
        const mReason = row.treatment_reason.toLowerCase().includes(q);
        if (!mName && !mPhone && !mReason) return false;
      }
      return true;
    });
  }, [analytics, tableSearch, statusPill]);

  const handleQuickStatus = async (
    id: string,
    nextStatus: "completed" | "no_show"
  ) => {
    setUpdatingId(id);
    try {
      await fetch(`/api/appointments/${encodeURIComponent(id)}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      await fetchAnalytics(days);
    } finally {
      setUpdatingId(null);
    }
  };

  const kpiCards = [
    {
      key: "bookings",
      title: "Total Bookings",
      value: analytics?.kpis.totalBookings.value ?? 0,
      trend: analytics?.kpis.totalBookings.trend ?? 0,
      dataKey: "bookings" as const,
      color: "#0049C2",
    },
    {
      key: "patients",
      title: "New Patients",
      value: analytics?.kpis.newPatients.value ?? 0,
      trend: analytics?.kpis.newPatients.trend ?? 0,
      dataKey: "newPatients" as const,
      color: "#0EA5E9",
    },
    {
      key: "sent",
      title: "WhatsApp Sent",
      value: analytics?.kpis.whatsappSent.value ?? 0,
      trend: analytics?.kpis.whatsappSent.trend ?? 0,
      dataKey: "whatsappDelivered" as const,
      color: "#10B981",
    },
    {
      key: "pending",
      title: "Pending / Left in Drip",
      value: analytics?.kpis.pendingInDrip.value ?? 0,
      trend: analytics?.kpis.pendingInDrip.trend ?? 0,
      dataKey: "pending" as const,
      color: "#F59E0B",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header + Period Toggle + Walk-in CTA */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#0F172A]">
            Analytics Overview
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            Real-time bookings, customer growth, and WhatsApp drip performance
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Period Toggle */}
          <div className="inline-flex p-1 rounded-xl bg-white border border-slate-200/80 shadow-2xs">
            {([7, 30, 90] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setLoading(true);
                  setDays(d);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  days === d
                    ? "bg-[#0F172A] text-white shadow-xs"
                    : "text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                {d}d
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setWalkInOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white bg-[#0049C2] hover:bg-[#003B9E] shadow-sm shadow-blue-900/15 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Walk-in</span>
          </button>
        </div>
      </div>

      {/* 1. Top KPI Sparkline Row (4 Equal-Width Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpiCards.map((card) => {
          const isPositive = card.trend >= 0;
          return (
            <div
              key={card.key}
              className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-col justify-between gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-[#64748B]">
                    {card.title}
                  </p>
                  <p className="text-2xl font-bold tracking-tight text-[#0F172A] mt-1">
                    {loading ? "—" : card.value}
                  </p>
                </div>

                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                    isPositive
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-rose-50 text-rose-700"
                  }`}
                >
                  {isPositive ? (
                    <TrendingUp className="w-3 h-3" />
                  ) : (
                    <TrendingDown className="w-3 h-3" />
                  )}
                  <span>
                    {isPositive ? "+" : ""}
                    {card.trend}%
                  </span>
                </span>
              </div>

              <div className="h-12 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={analytics?.series ?? []}>
                    <defs>
                      <linearGradient
                        id={`grad-${card.key}`}
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="5%"
                          stopColor={card.color}
                          stopOpacity={0.25}
                        />
                        <stop
                          offset="95%"
                          stopColor={card.color}
                          stopOpacity={0}
                        />
                      </linearGradient>
                    </defs>
                    <Area
                      type="monotone"
                      dataKey={card.dataKey}
                      stroke={card.color}
                      strokeWidth={2}
                      fill={`url(#grad-${card.key})`}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          );
        })}
      </div>

      {/* 2. Middle Analytics Row (65% Area Chart | 35% Donut Chart) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Smooth Area/Line Chart */}
        <section className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Appointments &amp; WhatsApp Delivery Overview
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Bookings vs. Completed Visits vs. WhatsApp Delivered ({days}d)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#64748B]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0049C2]" />
                Bookings
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#10B981]" />
                WhatsApp Delivered
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0EA5E9]" />
                Completed
              </span>
            </div>
          </div>

          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={analytics?.series ?? []}
                margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="ov-bookings" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0049C2" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#0049C2" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="ov-wa" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid #E2E8F0",
                    fontSize: "12px",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="bookings"
                  name="Bookings"
                  stroke="#0049C2"
                  strokeWidth={2.2}
                  fill="url(#ov-bookings)"
                />
                <Area
                  type="monotone"
                  dataKey="whatsappDelivered"
                  name="WhatsApp Delivered"
                  stroke="#10B981"
                  strokeWidth={2.2}
                  fill="url(#ov-wa)"
                />
                <Area
                  type="monotone"
                  dataKey="completed"
                  name="Completed Visits"
                  stroke="#0EA5E9"
                  strokeWidth={2}
                  fillOpacity={0}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Right: Donut Chart */}
        <section className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">
              Drip Campaign &amp; Visit Status
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Overall appointment &amp; message breakdown
            </p>
          </div>

          <div className="h-[190px] w-full my-2">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={analytics?.donut ?? []}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={52}
                  outerRadius={76}
                  paddingAngle={3}
                >
                  {(analytics?.donut ?? []).map((slice) => (
                    <Cell key={slice.name} fill={slice.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid #E2E8F0",
                    fontSize: "12px",
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-100">
            {(analytics?.donut ?? []).map((slice) => (
              <div
                key={slice.name}
                className="flex items-center justify-between text-xs"
              >
                <div className="flex items-center gap-2 text-[#0F172A]">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: slice.color }}
                  />
                  <span>{slice.name}</span>
                </div>
                <span className="font-semibold text-[#0F172A] tabular-nums">
                  {slice.value} ({slice.pct}%)
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* 3. Bottom Section: Searchable Recent Patients & Appointments Table */}
      <section className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">
              Recent Patients &amp; Appointments
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Live database records · click View Notes for full drip checklist
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                placeholder="Filter table..."
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                className="rounded-xl border border-slate-200 pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:border-[#0049C2]"
              />
            </div>

            {/* Status Filter Pills */}
            <div className="inline-flex flex-wrap p-1 rounded-xl bg-slate-100 border border-slate-200/70 gap-0.5">
              {(
                ["All", "Confirmed", "Completed", "No-Show", "Pending"] as const
              ).map((pill) => (
                <button
                  key={pill}
                  type="button"
                  onClick={() => setStatusPill(pill)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                    statusPill === pill
                      ? "bg-white text-[#0F172A] shadow-xs"
                      : "text-[#64748B] hover:text-[#0F172A]"
                  }`}
                >
                  {pill}
                </button>
              ))}
            </div>

            {/* Columns Visibility Toggle */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setColumnsOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#0F172A] hover:bg-slate-50 cursor-pointer"
              >
                <Columns3 className="w-3.5 h-3.5 text-[#0049C2]" />
                <span>Columns</span>
              </button>

              {columnsOpen && (
                <div className="absolute right-0 mt-1.5 w-44 rounded-xl border border-slate-200 bg-white shadow-lg p-2 z-20 space-y-1">
                  {(
                    [
                      ["appointment", "Appointment"],
                      ["treatment", "Treatment / Reason"],
                      ["drip", "Drip Progress"],
                      ["status", "Status"],
                    ] as const
                  ).map(([key, label]) => (
                    <label
                      key={key}
                      className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-slate-50 text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={visibleCols[key]}
                        onChange={() =>
                          setVisibleCols((prev) => ({
                            ...prev,
                            [key]: !prev[key],
                          }))
                        }
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                <th className="py-3 px-4 sm:px-6">Patient</th>
                {visibleCols.appointment && (
                  <th className="py-3 px-4">Appointment</th>
                )}
                {visibleCols.treatment && (
                  <th className="py-3 px-4">Treatment / Reason</th>
                )}
                {visibleCols.drip && (
                  <th className="py-3 px-4">Drip Progress</th>
                )}
                {visibleCols.status && <th className="py-3 px-4">Status</th>}
                <th className="py-3 px-4 sm:px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-10 text-center text-sm text-[#64748B]"
                  >
                    <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-[#0049C2]" />
                    Loading live CRM data…
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-10 text-center text-sm text-[#64748B]"
                  >
                    No appointments match your current filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const statusLabel = mapRowStatusLabel(row);
                  const badgeStyle =
                    statusLabel === "Completed"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                      : statusLabel === "Pending"
                        ? "bg-amber-50 text-amber-700 border-amber-200/80"
                        : statusLabel === "Confirmed"
                          ? "bg-blue-50 text-[#0049C2] border-blue-200/80"
                          : "bg-rose-50 text-rose-700 border-rose-200/80";

                  return (
                    <tr
                      key={row.id}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3.5 px-4 sm:px-6">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-8 h-8 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${getAvatarColor(
                              row.patient_name
                            )}`}
                          >
                            {getInitials(row.patient_name)}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-[#0F172A] truncate">
                              {row.patient_name}
                            </p>
                            <p className="text-[11px] font-mono text-[#64748B]">
                              +{row.patient_phone.replace(/^\+/, "")}
                            </p>
                          </div>
                        </div>
                      </td>

                      {visibleCols.appointment && (
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <p className="font-medium text-[#0F172A]">
                            {formatShortDate(row.appointment_date)}
                          </p>
                          <p className="text-xs text-[#64748B]">
                            {row.slot_time}
                          </p>
                        </td>
                      )}

                      {visibleCols.treatment && (
                        <td className="py-3.5 px-4 text-xs text-[#475569]">
                          {row.treatment_reason}
                        </td>
                      )}

                      {visibleCols.drip && (
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold bg-slate-100 text-[#0F172A] px-2.5 py-1 rounded-full">
                            <span className="text-emerald-700">
                              {row.dripSummary.sentCount} Sent
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="text-amber-700">
                              {row.dripSummary.pendingCount} Left
                            </span>
                          </span>
                        </td>
                      )}

                      {visibleCols.status && (
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${badgeStyle}`}
                          >
                            {statusLabel}
                          </span>
                        </td>
                      )}

                      <td className="py-3.5 px-4 sm:px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={
                              updatingId === row.id ||
                              row.status === "completed"
                            }
                            onClick={() =>
                              handleQuickStatus(row.id, "completed")
                            }
                            title="Mark Completed"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Complete</span>
                          </button>

                          <button
                            type="button"
                            disabled={
                              updatingId === row.id || row.status === "no_show"
                            }
                            onClick={() => handleQuickStatus(row.id, "no_show")}
                            title="Mark No-Show"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-amber-200 bg-amber-50/70 text-amber-700 hover:bg-amber-100 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <UserX className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">No-Show</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setSelectedBookingId(row.id)}
                            title="View Notes & Drip Checklist"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-100 transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#0049C2]" />
                            <span>View Notes</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <WalkInModal
        isOpen={walkInOpen}
        existingBookings={drawerBookings}
        holidaysMap={holidaysMap}
        blockedSlotsMap={blockedSlotsMap}
        weeklySchedule={weeklySchedule}
        dateOverrides={dateOverrides}
        onClose={() => setWalkInOpen(false)}
        onCreated={() => {
          setWalkInOpen(false);
          void fetchAnalytics(days);
        }}
      />

      <BookingDrawer
        booking={selectedBooking}
        allBookings={drawerBookings}
        holidaysMap={holidaysMap}
        blockedSlotsMap={blockedSlotsMap}
        weeklySchedule={weeklySchedule}
        dateOverrides={dateOverrides}
        onClose={() => {
          setSelectedBookingId(null);
          void fetchAnalytics(days);
        }}
      />
    </div>
  );
}
