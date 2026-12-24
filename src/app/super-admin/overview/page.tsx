"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Inter } from "next/font/google";
import {
  ArrowRight,
  PanelLeft,
  PanelLeftClose,
  Search,
  ShieldCheck,
} from "lucide-react";
import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { SuperAdminSidebar } from "@/components/super-admin/SuperAdminSidebar";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

interface SuperAdminUser {
  id: string;
  email: string;
  name: string;
  role: "SUPER_ADMIN" | "ADMIN" | "STAFF";
  workspace_id: string | null;
}

interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  industry: string;
  is_active: boolean;
  appointmentsCount: number;
  purchasedCount: number;
  conversionRate: number;
  messagesSent: number;
  lastActivityAt: string | null;
}

interface OverviewPayload {
  workspacesCount: number;
  totalAppointments: number;
  messagesSent: number;
  statusesCount: number;
  workspaces: WorkspaceSummary[];
}

interface StatusItem {
  id: string;
  key: string;
  label: string;
  color: "blue" | "emerald" | "amber" | "rose" | "slate" | "purple";
}

interface SuperAdminAppointment {
  id: string;
  workspace_id: string;
  workspace_name: string;
  patient_name: string;
  patient_phone: string;
  appointment_date: string;
  slot_time: string;
  status: string;
  treatment_reason: string;
  service_name: string | null;
  payment_amount: number | null;
}

const DONUT_COLORS: Record<string, string> = {
  BOOKED: "#8BA4F9",
  scheduled: "#8BA4F9",
  VISITED_PURCHASED: "#2E9E76",
  completed: "#2E9E76",
  VISITED_NO_PURCHASE: "#E8C284",
  NO_SHOW: "#D96A6A",
  no_show: "#D96A6A",
  CANCELLED: "#9CA3AF",
  cancelled: "#9CA3AF",
};

const STATUS_BADGE: Record<string, string> = {
  BOOKED: "bg-[#EEF2FF] text-[#4F6AF5] border-[#DCE3FF]",
  scheduled: "bg-[#EEF2FF] text-[#4F6AF5] border-[#DCE3FF]",
  VISITED_PURCHASED: "bg-[#ECFDF3] text-[#2E9E76] border-[#D1F7E3]",
  completed: "bg-[#ECFDF3] text-[#2E9E76] border-[#D1F7E3]",
  VISITED_NO_PURCHASE: "bg-[#FFFBEB] text-[#B47A2A] border-[#FDECC8]",
  NO_SHOW: "bg-[#FEF3F2] text-[#D96A6A] border-[#FCE0DD]",
  no_show: "bg-[#FEF3F2] text-[#D96A6A] border-[#FCE0DD]",
  CANCELLED: "bg-[#F3F4F6] text-[#6B7280] border-[#E5E7EB]",
  cancelled: "bg-[#F3F4F6] text-[#6B7280] border-[#E5E7EB]",
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "C";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

export default function SuperAdminGlobalOverviewPage() {
  const [user, setUser] = useState<SuperAdminUser | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [loginEmail, setLoginEmail] = useState("superadmin@saas.local");
  const [loginPassword, setLoginPassword] = useState("super1234");
  const [loginError, setLoginError] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);

  const [overview, setOverview] = useState<OverviewPayload>({
    workspacesCount: 0,
    totalAppointments: 0,
    messagesSent: 0,
    statusesCount: 0,
    workspaces: [],
  });
  const [statuses, setStatuses] = useState<StatusItem[]>([]);
  const [appointments, setAppointments] = useState<SuperAdminAppointment[]>([]);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((data: { user?: SuperAdminUser | null }) => {
        if (!active) return;
        if (data.user && data.user.role === "SUPER_ADMIN") {
          setUser(data.user);
        }
      })
      .finally(() => {
        if (active) setCheckingAuth(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (user?.role !== "SUPER_ADMIN") return;
    let active = true;
    Promise.all([
      fetch("/api/super-admin/overview", { cache: "no-store" }).then((r) =>
        r.ok ? r.json() : null
      ),
      fetch("/api/super-admin/statuses?workspaceId=all", {
        cache: "no-store",
      }).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/super-admin/appointments?workspaceId=all", {
        cache: "no-store",
      }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(
        ([ovData, stData, apData]: [
          OverviewPayload | null,
          { statuses?: StatusItem[] } | null,
          { appointments?: SuperAdminAppointment[] } | null,
        ]) => {
          if (!active) return;
          if (ovData) setOverview(ovData);
          if (stData?.statuses) setStatuses(stData.statuses);
          if (apData?.appointments) setAppointments(apData.appointments);
        }
      )
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    setLoggingIn(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      const data = (await res.json()) as {
        user?: SuperAdminUser;
        error?: string;
      };
      if (!res.ok || !data.user) {
        setLoginError(data.error ?? "Login failed.");
        return;
      }
      if (data.user.role !== "SUPER_ADMIN") {
        setLoginError("403 Forbidden: Only SUPER_ADMIN accounts can enter.");
        return;
      }
      setUser(data.user);
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
  };

  const activeCustomersCount = useMemo(
    () => overview.workspaces.filter((w) => w.is_active).length,
    [overview.workspaces]
  );

  const purchasedCount = useMemo(
    () =>
      appointments.filter(
        (a) =>
          a.status === "VISITED_PURCHASED" || a.status === "completed"
      ).length,
    [appointments]
  );

  const conversionRate = useMemo(() => {
    if (appointments.length === 0) return 0;
    return Math.round((purchasedCount / appointments.length) * 100);
  }, [appointments.length, purchasedCount]);

  const donutData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of appointments) {
      const key =
        a.status === "scheduled"
          ? "BOOKED"
          : a.status === "completed"
            ? "VISITED_PURCHASED"
            : a.status === "no_show"
              ? "NO_SHOW"
              : a.status === "cancelled"
                ? "CANCELLED"
                : a.status;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const items = Array.from(counts.entries()).map(([key, value]) => {
      const st = statuses.find((s) => s.key === key);
      return {
        key,
        name: st?.label ?? key,
        value,
        color: DONUT_COLORS[key] ?? "#8BA4F9",
      };
    });
    if (items.length === 0) {
      return [{ key: "BOOKED", name: "Booked", value: 1, color: "#8BA4F9" }];
    }
    return items;
  }, [appointments, statuses]);

  const performanceSeries = useMemo(() => {
    const byDate = new Map<
      string,
      { label: string; bookings: number; purchased: number; noPurchase: number }
    >();
    const sorted = [...appointments].sort((a, b) =>
      a.appointment_date.localeCompare(b.appointment_date)
    );
    for (const a of sorted) {
      const d = a.appointment_date.slice(5);
      const entry = byDate.get(d) ?? {
        label: d,
        bookings: 0,
        purchased: 0,
        noPurchase: 0,
      };
      entry.bookings += 1;
      if (a.status === "VISITED_PURCHASED" || a.status === "completed") {
        entry.purchased += 1;
      } else if (a.status === "VISITED_NO_PURCHASE") {
        entry.noPurchase += 1;
      }
      byDate.set(d, entry);
    }
    const arr = Array.from(byDate.values());
    if (arr.length === 0) {
      return [
        { label: "Week 1", bookings: 2, purchased: 1, noPurchase: 0 },
        { label: "Week 2", bookings: 4, purchased: 2, noPurchase: 1 },
        { label: "Week 3", bookings: 3, purchased: 2, noPurchase: 1 },
        { label: "Week 4", bookings: 5, purchased: 3, noPurchase: 1 },
      ];
    }
    return arr;
  }, [appointments]);

  const workspaceSlugById = useMemo(() => {
    const map = new Map<string, string>();
    for (const ws of overview.workspaces) {
      map.set(ws.id, ws.slug);
    }
    return map;
  }, [overview.workspaces]);

  const filteredAppointments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? appointments.filter(
          (a) =>
            a.patient_name.toLowerCase().includes(q) ||
            a.patient_phone.toLowerCase().includes(q) ||
            a.workspace_name.toLowerCase().includes(q) ||
            (a.service_name || a.treatment_reason).toLowerCase().includes(q)
        )
      : appointments;
    return list.slice(0, 10);
  }, [appointments, searchQuery]);

  if (checkingAuth) {
    return (
      <div
        className={`${inter.className} min-h-screen bg-[#F9FAFB] flex items-center justify-center text-sm text-[#6B7280]`}
      >
        Checking Super Admin session…
      </div>
    );
  }

  if (!user) {
    return (
      <div
        className={`${inter.className} min-h-screen bg-[#F9FAFB] flex items-center justify-center p-4`}
      >
        <div className="w-full max-w-md rounded-2xl bg-white border border-[#EAECF0] p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-[#F3F0FF] text-[#6E56CF] flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" strokeWidth={1.6} />
            </div>
            <div>
              <h1 className="text-[20px] font-semibold text-[#18181B]">
                Outline
              </h1>
              <p className="text-xs text-[#6B7280]">
                Super Admin · Sign in to view Global Overview
              </p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#18181B] mb-1">
                Email
              </label>
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                className="w-full rounded-xl border border-[#EAECF0] bg-[#F9FAFB] px-3.5 py-2.5 text-sm text-[#18181B] focus:outline-none focus:border-[#6E56CF]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#18181B] mb-1">
                Password
              </label>
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                className="w-full rounded-xl border border-[#EAECF0] bg-[#F9FAFB] px-3.5 py-2.5 text-sm text-[#18181B] focus:outline-none focus:border-[#6E56CF]"
              />
            </div>
            {loginError && (
              <p className="text-xs text-[#D96A6A] bg-[#FEF3F2] border border-[#FCE0DD] rounded-xl px-3 py-2">
                {loginError}
              </p>
            )}
            <button
              type="submit"
              disabled={loggingIn}
              className="w-full rounded-full bg-[#6E56CF] hover:bg-[#5E46BE] text-white text-sm font-medium py-2.5 transition-colors cursor-pointer disabled:opacity-60"
            >
              {loggingIn ? "Signing in…" : "Sign In"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`${inter.className} min-h-screen bg-[#F9FAFB] text-[#18181B] flex`}
    >
      <SuperAdminSidebar
        mode="level1"
        collapsed={sidebarCollapsed}
        user={{ name: user.name, email: user.email }}
        onLogout={handleLogout}
        activeLevel1Tab="overview"
      />

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white/80 backdrop-blur-sm border-b border-[#EAECF0] px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              aria-label={
                sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"
              }
              title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="p-2 rounded-lg text-[#6B7280] hover:text-[#18181B] hover:bg-[#F9FAFB] border border-transparent hover:border-[#EAECF0] transition-colors cursor-pointer shrink-0"
            >
              {sidebarCollapsed ? (
                <PanelLeft className="w-4 h-4" strokeWidth={1.6} />
              ) : (
                <PanelLeftClose className="w-4 h-4" strokeWidth={1.6} />
              )}
            </button>

            <div className="relative w-full max-w-md">
              <Search
                className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2"
                strokeWidth={1.5}
              />
              <input
                type="text"
                placeholder="Filter recent activity across workspaces..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-full bg-[#F9FAFB] border border-[#EAECF0] pl-10 pr-4 py-2 text-[13px] text-[#18181B] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#6E56CF]"
              />
            </div>
          </div>

          <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-[#F3F0FF] text-[#6E56CF] border border-[#E4DDFF] shrink-0">
            Outline · Global Analytics
          </span>
        </header>

        <main className="px-8 py-7 max-w-7xl w-full mx-auto space-y-6">
          <div>
            <h1 className="text-[22px] font-semibold tracking-tight text-[#18181B]">
              Global Overview
            </h1>
            <p className="text-[13px] text-[#6B7280] mt-1">
              Platform-wide appointment conversions, status breakdown, and
              WhatsApp delivery across all customer workspaces.
            </p>
          </div>

          {/* Top Compact KPI Row (py-3.5 px-4, no vector icons) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white rounded-xl border border-[#EAECF0] py-3.5 px-4">
              <p className="text-xs font-medium text-[#6B7280]">
                Active Customers
              </p>
              <p className="text-xl font-semibold text-[#18181B] tabular-nums mt-0.5">
                {activeCustomersCount}
              </p>
            </div>
            <div className="bg-white rounded-xl border border-[#EAECF0] py-3.5 px-4">
              <p className="text-xs font-medium text-[#6B7280]">
                Total Appointments
              </p>
              <p className="text-xl font-semibold text-[#18181B] tabular-nums mt-0.5">
                {overview.totalAppointments}
              </p>
            </div>
            <div className="bg-white rounded-xl border border-[#EAECF0] py-3.5 px-4">
              <p className="text-xs font-medium text-[#6B7280]">
                Visited &amp; Purchased %
              </p>
              <p className="text-xl font-semibold text-[#2E9E76] tabular-nums mt-0.5">
                {conversionRate}%
              </p>
            </div>
            <div className="bg-white rounded-xl border border-[#EAECF0] py-3.5 px-4">
              <p className="text-xs font-medium text-[#6B7280]">
                Total Messages Sent
              </p>
              <p className="text-xl font-semibold text-[#6E56CF] tabular-nums mt-0.5">
                {overview.messagesSent}
              </p>
            </div>
          </div>

          {/* Aggregated Analytics Row (Donut 4 + Multi-line 8) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-4 bg-white rounded-2xl border border-[#EAECF0] p-5 flex flex-col justify-between">
              <div>
                <h2 className="text-[15px] font-medium text-[#18181B]">
                  Status Breakdown
                </h2>
                <p className="text-xs text-[#9CA3AF] mt-0.5">
                  Aggregated across all workspaces
                </p>
              </div>

              <div className="h-52 my-2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={76}
                      paddingAngle={3}
                      stroke="none"
                    >
                      {donutData.map((entry) => (
                        <Cell key={entry.key} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#F2F4F7]">
                {donutData.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="text-[#6B7280] truncate">
                        {item.name}
                      </span>
                    </div>
                    <span className="font-medium tabular-nums text-[#18181B]">
                      {item.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-8 bg-white rounded-2xl border border-[#EAECF0] p-5 flex flex-col justify-between">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-[15px] font-medium text-[#18181B]">
                    Conversion &amp; Follow-Up Performance
                  </h2>
                  <p className="text-xs text-[#9CA3AF] mt-0.5">
                    Platform-wide bookings vs. purchased vs. no purchase
                  </p>
                </div>

                <div className="flex items-center gap-4 text-xs text-[#6B7280]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#6E56CF]" />
                    Bookings
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#2E9E76]" />
                    Purchased
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#E7A3D3]" />
                    No Purchase
                  </span>
                </div>
              </div>

              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={performanceSeries}>
                    <CartesianGrid
                      strokeDasharray="4 4"
                      vertical={false}
                      stroke="#EAECF0"
                    />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: "#9CA3AF", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fill: "#9CA3AF", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip />
                    <Line
                      type="monotone"
                      dataKey="bookings"
                      stroke="#6E56CF"
                      strokeWidth={2}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="purchased"
                      stroke="#2E9E76"
                      strokeWidth={2}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="noPurchase"
                      stroke="#E7A3D3"
                      strokeWidth={2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Compact Recent Activity / Appointments Table */}
          <section className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#F2F4F7] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <h2 className="text-[15px] font-medium text-[#18181B]">
                  Recent Activity &amp; Appointments
                </h2>
                <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[#F3F0FF] text-[#6E56CF] tabular-nums">
                  {filteredAppointments.length}
                </span>
              </div>
              <Link
                href="/super-admin"
                className="text-xs font-medium text-[#6E56CF] hover:text-[#5E46BE]"
              >
                All Customers →
              </Link>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#F2F4F7] text-[11px] font-medium uppercase tracking-wider text-[#9CA3AF]">
                    <th className="py-3 px-6">Customer</th>
                    <th className="py-3 px-4">Workspace</th>
                    <th className="py-3 px-4">Date &amp; Slot</th>
                    <th className="py-3 px-4">Service</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-6 text-right">Workspace</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F4F7] text-[13px]">
                  {loading ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-10 text-center text-[#9CA3AF]"
                      >
                        Loading platform activity…
                      </td>
                    </tr>
                  ) : filteredAppointments.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-10 text-center text-[#9CA3AF]"
                      >
                        No recent appointments across workspaces.
                      </td>
                    </tr>
                  ) : (
                    filteredAppointments.map((appt) => {
                      const wsSlug = workspaceSlugById.get(appt.workspace_id);
                      const badgeCls =
                        STATUS_BADGE[appt.status] ??
                        "bg-[#EEF2FF] text-[#4F6AF5] border-[#DCE3FF]";
                      return (
                        <tr
                          key={appt.id}
                          className="hover:bg-[#F9FAFB] transition-colors"
                        >
                          <td className="py-3.5 px-6">
                            <div className="flex items-center gap-3">
                              <div className="w-7 h-7 rounded-full bg-[#F3F0FF] text-[#6E56CF] text-[11px] font-medium flex items-center justify-center shrink-0">
                                {getInitials(appt.patient_name)}
                              </div>
                              <div>
                                <p className="font-medium text-[#18181B]">
                                  {appt.patient_name}
                                </p>
                                <p className="text-[11px] text-[#9CA3AF] font-mono">
                                  +{appt.patient_phone}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-[#6B7280]">
                            {appt.workspace_name}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <p className="text-[#18181B]">
                              {appt.appointment_date}
                            </p>
                            <p className="text-[11px] text-[#9CA3AF]">
                              {appt.slot_time}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 text-[#18181B]">
                            {appt.service_name || appt.treatment_reason}
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${badgeCls}`}
                            >
                              {appt.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-6 text-right">
                            {wsSlug ? (
                              <Link
                                href={`/super-admin/workspaces/${wsSlug}`}
                                className="inline-flex items-center gap-1 text-xs font-medium text-[#6E56CF] hover:text-[#5E46BE]"
                              >
                                Open
                                <ArrowRight className="w-3 h-3" />
                              </Link>
                            ) : (
                              <span className="text-xs text-[#9CA3AF]">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
