"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Inter } from "next/font/google";
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Clock,
  PanelLeft,
  PanelLeftClose,
  Plus,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  SuperAdminSidebar,
  type Level1NavTab,
} from "@/components/super-admin/SuperAdminSidebar";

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
  allow_admin_bulk_upload?: boolean;
  adminEmail?: string | null;
  appointmentsCount: number;
  leadsCount?: number;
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

interface AuditLogItem {
  id: string;
  actor_user_id: string | null;
  actor_name: string | null;
  actor_role: string;
  workspace_id: string | null;
  workspace_name?: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  metadata_json: Record<string, unknown>;
  created_at: string;
}

export default function SuperAdminOverviewPage() {
  const [user, setUser] = useState<SuperAdminUser | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [loginEmail, setLoginEmail] = useState("superadmin@saas.local");
  const [loginPassword, setLoginPassword] = useState("super1234");
  const [loginError, setLoginError] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);

  const [activeTab, setActiveTab] = useState<Level1NavTab>(() => {
    if (typeof window !== "undefined") {
      const tab = new URLSearchParams(window.location.search).get("tab");
      if (tab === "audit" || tab === "settings") return tab;
    }
    return "customers";
  });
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
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [selectedAuditLog, setSelectedAuditLog] =
    useState<AuditLogItem | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // + Add Customer Provisioning Modal
  const [addCustomerOpen, setAddCustomerOpen] = useState(false);
  const [custName, setCustName] = useState("");
  const [custSlug, setCustSlug] = useState("");
  const [slugEditedManually, setSlugEditedManually] = useState(false);
  const [custIndustry, setCustIndustry] = useState("");
  const [custAdminName, setCustAdminName] = useState("");
  const [custEmail, setCustEmail] = useState("");
  const [custPassword, setCustPassword] = useState("");
  const [custAlertPhone, setCustAlertPhone] = useState("");
  const [custActive, setCustActive] = useState(true);
  const [showOptionalWaba, setShowOptionalWaba] = useState(false);
  const [custWabaId, setCustWabaId] = useState("");
  const [custPhoneId, setCustPhoneId] = useState("");
  const [custAccessToken, setCustAccessToken] = useState("");
  const [custVerifyToken, setCustVerifyToken] = useState("");
  const [custDisplayPhone, setCustDisplayPhone] = useState("");
  const [provisioning, setProvisioning] = useState(false);
  const [provisionError, setProvisionError] = useState("");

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
      fetch("/api/super-admin/audit-logs?workspaceId=all&days=30", {
        cache: "no-store",
      }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(
        ([ovData, audData]: [
          OverviewPayload | null,
          { logs?: AuditLogItem[] } | null,
        ]) => {
          if (!active) return;
          if (ovData) setOverview(ovData);
          if (audData?.logs) setAuditLogs(audData.logs);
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

  const refreshSuperAdminData = async () => {
    const [ovRes, audRes] = await Promise.all([
      fetch("/api/super-admin/overview", { cache: "no-store" }),
      fetch("/api/super-admin/audit-logs?workspaceId=all&days=30", {
        cache: "no-store",
      }),
    ]);
    if (ovRes.ok) setOverview((await ovRes.json()) as OverviewPayload);
    if (audRes.ok) {
      const audData = (await audRes.json()) as { logs?: AuditLogItem[] };
      if (audData.logs) setAuditLogs(audData.logs);
    }
  };

  const handleCustNameChange = (val: string) => {
    setCustName(val);
    if (!slugEditedManually) {
      setCustSlug(
        val
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")
      );
    }
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setProvisionError("");
    setProvisioning(true);
    try {
      const res = await fetch("/api/super-admin/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: custName.trim(),
          slug: custSlug.trim(),
          industry: custIndustry.trim() || "General",
          adminName: custAdminName.trim() || undefined,
          adminEmail: custEmail.trim(),
          adminPassword: custPassword,
          alertPhone: custAlertPhone.trim() || undefined,
          isActive: custActive,
          waba: showOptionalWaba
            ? {
                waba_id: custWabaId.trim() || undefined,
                phone_number_id: custPhoneId.trim() || undefined,
                access_token: custAccessToken.trim() || undefined,
                verify_token: custVerifyToken.trim() || undefined,
                display_phone: custDisplayPhone.trim() || undefined,
              }
            : undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        workspace?: WorkspaceSummary;
        adminLoginUrl?: string;
        publicBookingUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setProvisionError(data.error ?? "Failed to provision customer.");
        return;
      }
      const createdSlug = data.workspace?.slug ?? custSlug.trim();
      setAddCustomerOpen(false);
      setCustName("");
      setCustSlug("");
      setSlugEditedManually(false);
      setCustIndustry("");
      setCustAdminName("");
      setCustEmail("");
      setCustPassword("");
      setCustAlertPhone("");
      setCustActive(true);
      setShowOptionalWaba(false);
      setCustWabaId("");
      setCustPhoneId("");
      setCustAccessToken("");
      setCustVerifyToken("");
      setCustDisplayPhone("");
      await refreshSuperAdminData();
      setToastMsg(
        `Customer "${data.workspace?.name ?? custName}" provisioned! Admin URL: /admin/${createdSlug} · Booking URL: /book/${createdSlug}`
      );
      setTimeout(() => setToastMsg(null), 8000);
    } finally {
      setProvisioning(false);
    }
  };

  const handleToggleBulkUploadPerm = async (
    wsSlug: string,
    nextVal: boolean
  ) => {
    const res = await fetch(
      `/api/super-admin/workspaces/${encodeURIComponent(wsSlug)}/settings`,
      {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allow_admin_bulk_upload: nextVal }),
      }
    );
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
    };
    if (res.ok && data.ok) {
      setOverview((prev) => ({
        ...prev,
        workspaces: prev.workspaces.map((w) =>
          w.slug === wsSlug ? { ...w, allow_admin_bulk_upload: nextVal } : w
        ),
      }));
      setToastMsg(
        nextVal
          ? `Enabled Bulk Data Upload for ${wsSlug} Admin.`
          : `Disabled Bulk Data Upload for ${wsSlug} Admin.`
      );
      setTimeout(() => setToastMsg(null), 4000);
    } else {
      setToastMsg(data.error ?? "Failed to update permission.");
      setTimeout(() => setToastMsg(null), 4000);
    }
  };

  const filteredWorkspaces = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return overview.workspaces;
    return overview.workspaces.filter(
      (ws) =>
        ws.name.toLowerCase().includes(q) ||
        ws.slug.toLowerCase().includes(q) ||
        ws.industry.toLowerCase().includes(q)
    );
  }, [overview.workspaces, searchQuery]);

  const filteredAuditLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (log) =>
        log.summary.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        (log.workspace_name ?? "").toLowerCase().includes(q)
    );
  }, [auditLogs, searchQuery]);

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
                Super Admin · Sign in to manage customer workspaces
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
        activeLevel1Tab={activeTab}
        onSelectLevel1Tab={setActiveTab}
      />

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Top Utility Bar */}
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
                placeholder="Search customers, slug, industry..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-full bg-[#F9FAFB] border border-[#EAECF0] pl-10 pr-4 py-2 text-[13px] text-[#18181B] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#6E56CF]"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-[#F3F0FF] text-[#6E56CF] border border-[#E4DDFF]">
              Outline · Super Admin
            </span>
            <button
              type="button"
              onClick={() => {
                setProvisionError("");
                setAddCustomerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#6E56CF] hover:bg-[#5E46BE] text-white text-xs font-medium px-4 py-2 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2} />
              Add Customer
            </button>
          </div>
        </header>

        {toastMsg && (
          <div className="mx-8 mt-4 rounded-xl bg-[#ECFDF3] border border-[#D1F7E3] px-4 py-2.5 text-xs font-medium text-[#2E9E76] flex items-center justify-between">
            <span>{toastMsg}</span>
            <button
              type="button"
              onClick={() => setToastMsg(null)}
              className="text-[#2E9E76] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <main className="px-8 py-7 max-w-6xl w-full mx-auto space-y-6">
          {activeTab === "customers" && (
            <>
              {/* Customer Directory Header */}
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h1 className="text-[22px] font-semibold tracking-tight text-[#18181B]">
                    Customers &amp; Workspaces
                  </h1>
                  <p className="text-[13px] text-[#6B7280] mt-1">
                    Select any customer workspace to open its CRM, status
                    triggers, WhatsApp flows, and audit trail.
                  </p>
                </div>
              </div>

              {/* Level 1 Customers Directory Grid */}
              {loading ? (
                <div className="bg-white rounded-2xl border border-[#EAECF0] p-12 text-center text-sm text-[#9CA3AF]">
                  Loading customer workspaces…
                </div>
              ) : filteredWorkspaces.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[#EAECF0] p-12 text-center text-sm text-[#9CA3AF]">
                  No customer workspaces match &ldquo;{searchQuery}&rdquo;.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {filteredWorkspaces.map((ws) => (
                      <Link
                        key={ws.id}
                        href={`/super-admin/workspaces/${ws.slug}`}
                        className="group bg-white rounded-2xl border border-[#EAECF0] hover:border-[#6E56CF]/50 p-6 transition-all flex flex-col justify-between gap-5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-baseline gap-2.5">
                              <h2 className="text-[16px] font-semibold text-[#18181B] group-hover:text-[#6E56CF] transition-colors">
                                {ws.name}
                              </h2>
                              <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                                {ws.industry}
                              </span>
                            </div>
                            <p className="text-xs font-mono text-[#9CA3AF]">
                              /{ws.slug}
                            </p>
                            {ws.adminEmail && (
                              <p className="text-[11px] text-[#6B7280] truncate">
                                Admin:{" "}
                                <span className="font-mono text-[#374151]">
                                  {ws.adminEmail}
                                </span>
                              </p>
                            )}
                          </div>

                          <span
                            title={ws.is_active ? "Active" : "Inactive"}
                            aria-label={ws.is_active ? "Active" : "Inactive"}
                            className={`h-2 w-2 rounded-full shrink-0 mt-1.5 ${
                              ws.is_active ? "bg-emerald-500" : "bg-slate-300"
                            }`}
                          />
                        </div>

                        {/* 3 Compact Inline KPIs */}
                        <div className="grid grid-cols-3 gap-3 rounded-xl bg-[#F9FAFB] border border-[#F2F4F7] p-3.5">
                          <div>
                            <p className="text-[11px] text-[#6B7280]">
                              Leads / Appts
                            </p>
                            <p className="text-[18px] font-semibold text-[#18181B] tabular-nums mt-0.5">
                              {ws.leadsCount ?? 0}{" "}
                              <span className="text-xs font-normal text-[#9CA3AF]">
                                / {ws.appointmentsCount ?? 0}
                              </span>
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-[#6B7280]">
                              Visited &amp; Purchased
                            </p>
                            <p className="text-[18px] font-semibold text-[#2E9E76] tabular-nums mt-0.5">
                              {ws.conversionRate ?? 0}%
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-[#6B7280]">
                              Messages Sent
                            </p>
                            <p className="text-[18px] font-semibold text-[#6E56CF] tabular-nums mt-0.5">
                              {ws.messagesSent ?? 0}
                            </p>
                          </div>
                        </div>

                        {/* Footer: Quick Bulk Upload Permission + Open Dashboard */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F2F4F7] text-xs">
                          <label
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-2 text-[11px] text-[#4B5563] cursor-pointer select-none"
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(ws.allow_admin_bulk_upload)}
                              onChange={(e) =>
                                void handleToggleBulkUploadPerm(
                                  ws.slug,
                                  e.target.checked
                                )
                              }
                              className="h-3.5 w-3.5 rounded border-[#D0D5DD] accent-[#6E56CF] cursor-pointer"
                            />
                            <span>Allow Admin Bulk Upload</span>
                          </label>
                          <span className="inline-flex items-center gap-1 font-medium text-[#6E56CF] group-hover:translate-x-0.5 transition-transform">
                            Open Dashboard
                            <ArrowRight className="w-3.5 h-3.5" />
                          </span>
                        </div>
                      </Link>
                  ))}
                </div>
              )}
            </>
          )}

          {activeTab === "audit" && (
            <section className="space-y-4">
              <div>
                <h1 className="text-[22px] font-semibold tracking-tight text-[#18181B]">
                  Global Audit Logs
                </h1>
                <p className="text-[13px] text-[#6B7280] mt-1">
                  Platform-wide activity across all customer workspaces (last 30
                  days).
                </p>
              </div>

              <div className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#F2F4F7] text-[11px] font-medium uppercase tracking-wider text-[#9CA3AF]">
                        <th className="py-3 px-6">Timestamp</th>
                        <th className="py-3 px-4">Who</th>
                        <th className="py-3 px-4">Workspace</th>
                        <th className="py-3 px-4">Action</th>
                        <th className="py-3 px-4">Change Summary</th>
                        <th className="py-3 px-6 text-right">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F2F4F7] text-[13px]">
                      {filteredAuditLogs.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="py-10 text-center text-[#9CA3AF]"
                          >
                            No audit logs recorded yet.
                          </td>
                        </tr>
                      ) : (
                        filteredAuditLogs.map((log) => (
                          <tr
                            key={log.id}
                            className="hover:bg-[#F9FAFB] transition-colors"
                          >
                            <td className="py-3.5 px-6 text-xs text-[#6B7280] whitespace-nowrap">
                              {new Date(log.created_at).toLocaleString()}
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-2">
                                <span className="font-medium text-[#18181B]">
                                  {log.actor_name || "System"}
                                </span>
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#F3F0FF] text-[#6E56CF] border border-[#E4DDFF]">
                                  {log.actor_role}
                                </span>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-xs text-[#6B7280]">
                              {log.workspace_name ||
                                log.workspace_id ||
                                "Global"}
                            </td>
                            <td className="py-3.5 px-4">
                              <span className="inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#ECFDF3] text-[#2E9E76] border border-[#D1F7E3]">
                                {log.action}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-[#18181B] max-w-md truncate">
                              {log.summary}
                            </td>
                            <td className="py-3.5 px-6 text-right">
                              <button
                                type="button"
                                onClick={() => setSelectedAuditLog(log)}
                                className="px-3 py-1 rounded-full text-xs font-medium text-[#6B7280] border border-[#EAECF0] hover:border-[#6E56CF] hover:text-[#6E56CF] cursor-pointer"
                              >
                                Diff
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {activeTab === "settings" && (
            <section className="space-y-4">
              <div>
                <h1 className="text-[22px] font-semibold tracking-tight text-[#18181B]">
                  Platform Settings
                </h1>
                <p className="text-[13px] text-[#6B7280] mt-1">
                  Super Admin account and active customer workspaces.
                </p>
              </div>

              <div className="bg-white rounded-2xl border border-[#EAECF0] p-6 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="rounded-xl border border-[#EAECF0] p-4">
                    <p className="text-[#9CA3AF]">Signed In As</p>
                    <p className="text-sm font-medium text-[#18181B] mt-1">
                      {user.name}
                    </p>
                    <p className="text-xs text-[#6B7280] mt-0.5">
                      {user.email}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#EAECF0] p-4">
                    <p className="text-[#9CA3AF]">Role</p>
                    <p className="text-sm font-medium text-[#6E56CF] mt-1">
                      SUPER_ADMIN
                    </p>
                    <p className="text-xs text-[#6B7280] mt-0.5">
                      {overview.workspacesCount} workspaces ·{" "}
                      {overview.statusesCount} statuses
                    </p>
                  </div>
                </div>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* + Add Customer Provisioning Modal */}
      {addCustomerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/25 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-[#EAECF0] shadow-lg overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-[#F2F4F7] flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-[15px] font-semibold text-[#18181B]">
                  + Add Customer Workspace
                </h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Provision an isolated workspace, admin login, and default
                  statuses
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddCustomerOpen(false)}
                className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-[#18181B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleCreateCustomer}
              className="p-6 space-y-4 overflow-y-auto"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#18181B] mb-1">
                    Customer / Business Name{" "}
                    <span className="text-[#D96A6A]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Apex Dental Studio"
                    value={custName}
                    onChange={(e) => handleCustNameChange(e.target.value)}
                    className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs focus:outline-none focus:border-[#6E56CF]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#18181B] mb-1">
                    Slug <span className="text-[#D96A6A]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="apex-dental-studio"
                    value={custSlug}
                    onChange={(e) => {
                      setSlugEditedManually(true);
                      setCustSlug(e.target.value.toLowerCase());
                    }}
                    className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#6E56CF]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#18181B] mb-1">
                    Industry <span className="text-[#D96A6A]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Dental Clinic, Coaching Institute, Real Estate"
                    value={custIndustry}
                    onChange={(e) => setCustIndustry(e.target.value)}
                    className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs focus:outline-none focus:border-[#6E56CF]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#18181B] mb-1">
                    Status
                  </label>
                  <select
                    value={custActive ? "ACTIVE" : "INACTIVE"}
                    onChange={(e) => setCustActive(e.target.value === "ACTIVE")}
                    className="w-full rounded-xl border border-[#EAECF0] bg-white px-3 py-2 text-xs focus:outline-none focus:border-[#6E56CF]"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="INACTIVE">INACTIVE</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#18181B] mb-1">
                    Admin Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Dr. Mehta"
                    value={custAdminName}
                    onChange={(e) => setCustAdminName(e.target.value)}
                    className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs focus:outline-none focus:border-[#6E56CF]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#18181B] mb-1">
                    Admin Login Email <span className="text-[#D96A6A]">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="admin@client.com"
                    value={custEmail}
                    onChange={(e) => setCustEmail(e.target.value)}
                    className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs focus:outline-none focus:border-[#6E56CF]"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-[#18181B]">
                      Initial Password <span className="text-[#D96A6A]">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$";
                        let pwd = "";
                        for (let i = 0; i < 12; i++) {
                          pwd += chars[Math.floor(Math.random() * chars.length)];
                        }
                        setCustPassword(pwd);
                      }}
                      className="text-[11px] font-medium text-[#6E56CF] hover:underline cursor-pointer"
                    >
                      Generate
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    minLength={6}
                    placeholder="Min 6 characters"
                    value={custPassword}
                    onChange={(e) => setCustPassword(e.target.value)}
                    className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#6E56CF]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#18181B] mb-1">
                  Alert Phone Number (for internal Alert notifications)
                </label>
                <input
                  type="text"
                  placeholder="919893130360"
                  value={custAlertPhone}
                  onChange={(e) => setCustAlertPhone(e.target.value)}
                  className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#6E56CF]"
                />
              </div>

              {/* Optional Collapsible Meta WABA Config */}
              <div className="rounded-xl border border-[#EAECF0] bg-[#F9FAFB] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowOptionalWaba((prev) => !prev)}
                  className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-medium text-[#18181B] cursor-pointer"
                >
                  <span>Meta WABA Configuration (Optional)</span>
                  {showOptionalWaba ? (
                    <ChevronDown className="w-4 h-4 text-[#6B7280]" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-[#6B7280]" />
                  )}
                </button>
                {showOptionalWaba && (
                  <div className="p-4 pt-1 space-y-3 border-t border-[#EAECF0] bg-white">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-[#6B7280] mb-1">
                          WABA ID
                        </label>
                        <input
                          type="text"
                          value={custWabaId}
                          onChange={(e) => setCustWabaId(e.target.value)}
                          className="w-full rounded-lg border border-[#EAECF0] px-2.5 py-1.5 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-[#6B7280] mb-1">
                          Phone Number ID
                        </label>
                        <input
                          type="text"
                          value={custPhoneId}
                          onChange={(e) => setCustPhoneId(e.target.value)}
                          className="w-full rounded-lg border border-[#EAECF0] px-2.5 py-1.5 text-xs font-mono"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#6B7280] mb-1">
                        Permanent Access Token
                      </label>
                      <input
                        type="password"
                        placeholder="EAAG..."
                        value={custAccessToken}
                        onChange={(e) => setCustAccessToken(e.target.value)}
                        className="w-full rounded-lg border border-[#EAECF0] px-2.5 py-1.5 text-xs font-mono"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-[#6B7280] mb-1">
                          Verify Token
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={custVerifyToken}
                            onChange={(e) => setCustVerifyToken(e.target.value)}
                            className="w-full rounded-lg border border-[#EAECF0] px-2.5 py-1.5 text-xs font-mono"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setCustVerifyToken(
                                `waba_${Math.random().toString(36).slice(2, 10)}`
                              )
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-[#EAECF0] text-[11px] font-medium text-[#6E56CF] hover:bg-[#F3F0FF] cursor-pointer shrink-0"
                          >
                            Generate
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-[#6B7280] mb-1">
                          Display Phone Number
                        </label>
                        <input
                          type="text"
                          placeholder="+91 98931 30360"
                          value={custDisplayPhone}
                          onChange={(e) => setCustDisplayPhone(e.target.value)}
                          className="w-full rounded-lg border border-[#EAECF0] px-2.5 py-1.5 text-xs font-mono"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {provisionError && (
                <p className="text-xs text-[#D96A6A] bg-[#FEF3F2] border border-[#FCE0DD] rounded-xl px-3 py-2">
                  {provisionError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddCustomerOpen(false)}
                  className="px-4 py-2 rounded-full text-xs font-medium text-[#6B7280] hover:bg-[#F9FAFB] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={provisioning}
                  className="px-4 py-2 rounded-full text-xs font-medium text-white bg-[#6E56CF] hover:bg-[#5E46BE] cursor-pointer disabled:opacity-60"
                >
                  {provisioning ? "Provisioning…" : "Create Customer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Audit Log JSON Diff Modal */}
      {selectedAuditLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/25 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-[#EAECF0] shadow-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#F2F4F7] flex items-center justify-between">
              <div>
                <h3 className="text-[15px] font-medium text-[#18181B]">
                  Audit Log Diff · {selectedAuditLog.action}
                </h3>
                <p className="text-xs text-[#6B7280]">
                  {selectedAuditLog.summary}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAuditLog(null)}
                className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-[#18181B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5">
              <pre className="rounded-xl bg-[#F9FAFB] border border-[#EAECF0] p-3.5 text-[11px] font-mono text-[#18181B] overflow-x-auto max-h-80">
                {JSON.stringify(selectedAuditLog.metadata_json, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
