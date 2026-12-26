"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Inter } from "next/font/google";
import {
  ArrowLeft,
  CalendarDays,
  Check,
  History,
  MessageSquare,
  PanelLeft,
  PanelLeftClose,
  Save,
  Trash2,
  User,
  X,
} from "lucide-react";
import { SuperAdminSidebar } from "@/components/super-admin/SuperAdminSidebar";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

interface CustomerData {
  id: string;
  workspace_id: string;
  name: string;
  phone: string;
  email: string;
  referral_code: string;
  drip_opt_in: boolean;
  current_status: string;
  source: string;
  tags: string;
  internal_notes: string;
  last_visit_at: string | null;
  created_at: string;
}

interface AppointmentItem {
  id: string;
  appointment_date: string;
  slot_time: string;
  status: string;
  service: string;
  payment_amount: number | null;
  notes: string | null;
  created_at: string;
}

interface MessageItem {
  id: string;
  template_name: string;
  recipient_type: string;
  phone: string;
  status: string;
  delivery_status: string | null;
  scheduled_at: string;
  sent_at: string | null;
  error_message: string | null;
  created_at: string;
}

interface AuditItem {
  id: string;
  actor_name: string;
  actor_role: string;
  action: string;
  summary: string;
  created_at: string;
}

interface StatusItem {
  id: string;
  key: string;
  label: string;
}

export default function CustomerProfileClient({
  slug,
  customerId,
}: {
  slug: string;
  customerId: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<string>("ADMIN");
  const [workspaceName, setWorkspaceName] = useState(slug);
  const [customer, setCustomer] = useState<CustomerData | null>(null);
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditItem[]>([]);
  const [statuses, setStatuses] = useState<StatusItem[]>([]);

  // Form fields
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [currentStatus, setCurrentStatus] = useState("");
  const [source, setSource] = useState("");
  const [tags, setTags] = useState("");
  const [internalNotes, setInternalNotes] = useState("");

  const [saving, setSaving] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const isSuperAdmin = role.toUpperCase() === "SUPER_ADMIN";

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const applyProfileData = useCallback(
    (data: {
      role?: string;
      workspace?: { name: string };
      customer: CustomerData;
      appointments?: AppointmentItem[];
      messages?: MessageItem[];
      auditLogs?: AuditItem[];
      statuses?: StatusItem[];
    }) => {
      if (data.role) setRole(data.role);
      if (data.workspace?.name) setWorkspaceName(data.workspace.name);
      setCustomer(data.customer);
      setName(data.customer.name);
      setPhone(data.customer.phone);
      setEmail(data.customer.email);
      setCurrentStatus(data.customer.current_status || "BOOKED");
      setSource(data.customer.source || "");
      setTags(data.customer.tags || "");
      setInternalNotes(data.customer.internal_notes || "");
      setAppointments(data.appointments ?? []);
      setMessages(data.messages ?? []);
      setAuditLogs(data.auditLogs ?? []);
      setStatuses(data.statuses ?? []);
    },
    []
  );

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/super-admin/workspaces/${encodeURIComponent(slug)}/customers/${encodeURIComponent(customerId)}?t=${Date.now()}`,
        { cache: "no-store", credentials: "include" }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        role?: string;
        workspace?: { name: string };
        customer?: CustomerData;
        appointments?: AppointmentItem[];
        messages?: MessageItem[];
        auditLogs?: AuditItem[];
        statuses?: StatusItem[];
      };
      if (!res.ok || !data.customer) {
        setError(data.error ?? `Failed to load profile (HTTP ${res.status})`);
        return;
      }
      applyProfileData({
        role: data.role,
        workspace: data.workspace,
        customer: data.customer,
        appointments: data.appointments,
        messages: data.messages,
        auditLogs: data.auditLogs,
        statuses: data.statuses,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error loading profile."
      );
    } finally {
      setLoading(false);
    }
  }, [slug, customerId, applyProfileData]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    setSaving(true);
    try {
      const res = await fetch(
        `/api/super-admin/workspaces/${encodeURIComponent(slug)}/customers/${encodeURIComponent(customerId)}`,
        {
          method: "PATCH",
          credentials: "include",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            phone: phone.trim(),
            email: email.trim(),
            current_status: currentStatus,
            source: source.trim(),
            tags: tags.trim(),
            internal_notes: internalNotes,
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        role?: string;
        workspace?: { name: string };
        customer?: CustomerData;
        appointments?: AppointmentItem[];
        messages?: MessageItem[];
        auditLogs?: AuditItem[];
        statuses?: StatusItem[];
      };
      if (res.ok && data.customer) {
        applyProfileData({
          role: data.role,
          workspace: data.workspace,
          customer: data.customer,
          appointments: data.appointments,
          messages: data.messages,
          auditLogs: data.auditLogs,
          statuses: data.statuses,
        });
        showToast("Customer profile updated");
      } else {
        showToast(data.error ?? `Failed to save (HTTP ${res.status})`);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!isSuperAdmin) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/super-admin/workspaces/${encodeURIComponent(slug)}/customers/${encodeURIComponent(customerId)}`,
        { method: "DELETE", credentials: "include" }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (res.ok && data.ok) {
        router.push(`/super-admin/workspaces/${encodeURIComponent(slug)}`);
      } else {
        showToast(data.error ?? "Failed to delete customer.");
        setDeleteModalOpen(false);
      }
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div
        className={`${inter.className} min-h-screen bg-[#F9FAFB] flex items-center justify-center text-xs text-[#6B7280]`}
      >
        Loading Customer Profile…
      </div>
    );
  }

  if (error || !customer) {
    return (
      <div
        className={`${inter.className} min-h-screen bg-[#F9FAFB] flex items-center justify-center p-6`}
      >
        <div className="max-w-md w-full bg-white rounded-2xl border border-[#EAECF0] p-7 text-center space-y-4">
          <p className="text-sm font-semibold text-[#18181B]">
            {error ?? "Customer profile not found."}
          </p>
          <Link
            href={`/super-admin/workspaces/${encodeURIComponent(slug)}`}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#6E56CF] text-white text-xs font-medium px-4 py-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Workspace
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`${inter.className} min-h-screen bg-[#F9FAFB] text-[#18181B] flex`}
    >
      <SuperAdminSidebar
        mode="level2"
        collapsed={sidebarCollapsed}
        user={{
          name: isSuperAdmin ? "SaaS Owner" : "Workspace Admin",
          email: isSuperAdmin ? "superadmin@saas.local" : "admin",
        }}
        onLogout={() => {
          void fetch("/api/auth/logout", { method: "POST" }).then(() =>
            router.push("/super-admin")
          );
        }}
        workspaceName={workspaceName}
        activeLevel2Tab="appointments"
        onSelectLevel2Tab={(tab) =>
          router.push(
            `/super-admin/workspaces/${encodeURIComponent(slug)}?tab=${tab}`
          )
        }
      />

      <div className="flex-1 min-w-0 pb-16">
      {/* Top Bar */}
      <header className="h-16 bg-white border-b border-[#EAECF0] px-6 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="p-2 rounded-lg text-[#6B7280] hover:text-[#18181B] hover:bg-[#F9FAFB] border border-transparent hover:border-[#EAECF0] cursor-pointer shrink-0"
          >
            {sidebarCollapsed ? (
              <PanelLeft className="w-4 h-4" strokeWidth={1.6} />
            ) : (
              <PanelLeftClose className="w-4 h-4" strokeWidth={1.6} />
            )}
          </button>
          <Link
            href={`/super-admin/workspaces/${encodeURIComponent(slug)}?tab=appointments`}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] px-3 py-1.5 text-xs font-medium text-[#4B5563]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {workspaceName}
          </Link>
          <span className="text-[#D0D5DD]">/</span>
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-full bg-[#F3F0FF] text-[#6E56CF] flex items-center justify-center shrink-0">
              <User className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-semibold text-[#18181B] truncate">
                {customer.name}
              </h1>
              <p className="text-[11px] font-mono text-[#6B7280] truncate">
                +{customer.phone} · {customer.id}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isSuperAdmin && (
            <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-[#F9FAFB] text-[#6B7280] border border-[#EAECF0]">
              Read-Only
            </span>
          )}
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => setDeleteModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 px-3.5 py-1.5 text-xs font-medium cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Customer
            </button>
          )}
        </div>
      </header>

      {toast && (
        <div className="max-w-6xl mx-auto px-6 sm:px-8 mt-4">
          <div className="rounded-xl bg-[#ECFDF3] border border-[#D1F7E3] px-4 py-2.5 text-xs font-medium text-[#2E9E76] flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5" />
              {toast}
            </span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <main className="max-w-6xl mx-auto px-6 sm:px-8 mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Basic Details Editable Card */}
        <section className="lg:col-span-5 bg-white rounded-2xl border border-[#EAECF0] p-6 space-y-5 self-start">
          <div>
            <h2 className="text-[15px] font-semibold text-[#18181B]">
              Basic Details
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              {isSuperAdmin
                ? "Edit customer contact fields, status, source/tags, and internal notes."
                : "Read-only customer profile details."}
            </p>
          </div>

          <form onSubmit={handleSave} className="space-y-4 text-xs">
            <div>
              <label className="block font-medium text-[#6B7280] mb-1">
                Name
              </label>
              <input
                type="text"
                required
                disabled={!isSuperAdmin}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs text-[#18181B] disabled:bg-[#F9FAFB]"
              />
            </div>

            <div>
              <label className="block font-medium text-[#6B7280] mb-1">
                WhatsApp Number (digits with country code)
              </label>
              <input
                type="text"
                required
                disabled={!isSuperAdmin}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 font-mono text-xs text-[#18181B] disabled:bg-[#F9FAFB]"
              />
            </div>

            <div>
              <label className="block font-medium text-[#6B7280] mb-1">
                Email ID
              </label>
              <input
                type="email"
                disabled={!isSuperAdmin}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs text-[#18181B] disabled:bg-[#F9FAFB]"
              />
            </div>

            <div>
              <label className="block font-medium text-[#6B7280] mb-1">
                Current Status
              </label>
              <select
                disabled={!isSuperAdmin}
                value={currentStatus}
                onChange={(e) => setCurrentStatus(e.target.value)}
                className="w-full rounded-xl border border-[#EAECF0] bg-white px-3 py-2 text-xs text-[#18181B] disabled:bg-[#F9FAFB]"
              >
                {!statuses.some(
                  (s) => s.key.toUpperCase() === currentStatus.toUpperCase()
                ) && (
                  <option value={currentStatus}>{currentStatus}</option>
                )}
                {statuses.map((st) => (
                  <option key={st.id} value={st.key}>
                    {st.label} ({st.key})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-[#6B7280] mb-1">
                  Service / Source
                </label>
                <input
                  type="text"
                  disabled={!isSuperAdmin}
                  placeholder="e.g. Meta Ad, QR Code, Bulk Upload"
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                  className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs text-[#18181B] disabled:bg-[#F9FAFB]"
                />
              </div>
              <div>
                <label className="block font-medium text-[#6B7280] mb-1">
                  Tags
                </label>
                <input
                  type="text"
                  disabled={!isSuperAdmin}
                  placeholder="e.g. VIP, Follow-up"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs text-[#18181B] disabled:bg-[#F9FAFB]"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium text-[#6B7280] mb-1">
                Internal Notes
              </label>
              <textarea
                rows={4}
                disabled={!isSuperAdmin}
                placeholder="Add follow-up context or internal notes..."
                value={internalNotes}
                onChange={(e) => setInternalNotes(e.target.value)}
                className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs text-[#18181B] disabled:bg-[#F9FAFB]"
              />
            </div>

            {isSuperAdmin && (
              <button
                type="submit"
                disabled={saving}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-[#6E56CF] hover:bg-[#5E46BE] disabled:opacity-60 text-white py-2.5 text-xs font-medium cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? "Saving…" : "Save Changes"}
              </button>
            )}
          </form>
        </section>

        {/* Right Column: Activity & Timeline */}
        <div className="lg:col-span-7 space-y-6">
          {/* Appointments / Bookings */}
          <section className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#F2F4F7] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-[#6E56CF]" />
                <h2 className="text-[14px] font-semibold text-[#18181B]">
                  Appointments &amp; Bookings
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#F3F0FF] text-[#6E56CF] tabular-nums">
                  {appointments.length}
                </span>
              </div>
            </div>
            <div className="divide-y divide-[#F2F4F7]">
              {appointments.length === 0 ? (
                <p className="p-6 text-xs text-[#9CA3AF]">
                  No appointments recorded for this customer yet.
                </p>
              ) : (
                appointments.map((appt) => (
                  <div
                    key={appt.id}
                    className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-medium text-[#18181B]">
                        {appt.appointment_date} · {appt.slot_time}
                      </p>
                      <p className="text-[#6B7280] mt-0.5">
                        {appt.service || "General"}
                        {appt.notes ? ` · ${appt.notes}` : ""}
                      </p>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#F9FAFB] border border-[#EAECF0] text-[#18181B]">
                      {appt.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* WhatsApp Messages / Flow Triggers */}
          <section className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#F2F4F7] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#6E56CF]" />
                <h2 className="text-[14px] font-semibold text-[#18181B]">
                  WhatsApp Messages &amp; Flow Triggers
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#F3F0FF] text-[#6E56CF] tabular-nums">
                  {messages.length}
                </span>
              </div>
            </div>
            <div className="divide-y divide-[#F2F4F7]">
              {messages.length === 0 ? (
                <p className="p-6 text-xs text-[#9CA3AF]">
                  No WhatsApp messages queued or sent to this customer yet.
                </p>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-mono font-medium text-[#18181B]">
                        {msg.template_name}
                      </p>
                      <p className="text-[11px] text-[#6B7280] mt-0.5">
                        {msg.sent_at
                          ? `Sent ${new Date(msg.sent_at).toLocaleString()}`
                          : `Scheduled ${new Date(msg.scheduled_at).toLocaleString()}`}
                        {msg.error_message ? ` · ${msg.error_message}` : ""}
                      </p>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#F3F0FF] text-[#6E56CF]">
                      {msg.delivery_status || msg.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Audit History */}
          <section className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#F2F4F7] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-[#6E56CF]" />
                <h2 className="text-[14px] font-semibold text-[#18181B]">
                  Profile Audit History
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#F3F0FF] text-[#6E56CF] tabular-nums">
                  {auditLogs.length}
                </span>
              </div>
            </div>
            <div className="divide-y divide-[#F2F4F7]">
              {auditLogs.length === 0 ? (
                <p className="p-6 text-xs text-[#9CA3AF]">
                  No profile edits logged yet.
                </p>
              ) : (
                auditLogs.map((log) => (
                  <div key={log.id} className="px-6 py-3.5 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#18181B]">
                        {log.actor_name} ({log.actor_role})
                      </span>
                      <span className="text-[11px] text-[#9CA3AF] tabular-nums">
                        {new Date(log.created_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-[#4B5563]">{log.summary}</p>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </main>

      {/* Delete Customer Confirmation Modal */}
      {deleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/25 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white border border-[#EAECF0] shadow-lg p-6 space-y-4">
            <h3 className="text-[15px] font-semibold text-[#18181B]">
              Delete Customer?
            </h3>
            <p className="text-xs text-[#6B7280] leading-relaxed">
              This will permanently delete{" "}
              <span className="font-semibold text-[#18181B]">
                {customer.name}
              </span>{" "}
              (+{customer.phone}) and their linked appointments from{" "}
              {workspaceName}. This action cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteModalOpen(false)}
                className="px-4 py-2 rounded-full text-xs font-medium text-[#6B7280] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDelete()}
                className="px-4 py-2 rounded-full text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 cursor-pointer disabled:opacity-60"
              >
                {deleting ? "Deleting…" : "Delete Customer"}
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
