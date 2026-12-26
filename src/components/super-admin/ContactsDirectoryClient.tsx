"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Inter } from "next/font/google";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  PanelLeft,
  PanelLeftClose,
  Plus,
  Search,
  Upload,
  X,
} from "lucide-react";
import { SuperAdminSidebar } from "@/components/super-admin/SuperAdminSidebar";
import { downloadBulkUploadSampleXlsx } from "@/lib/bulk-upload-template";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

interface ContactRow {
  id: string;
  name: string;
  phone: string;
  email: string;
  current_status: string;
  source: string;
  tags: string;
  last_visit_at: string | null;
  created_at: string;
}

interface StatusItem {
  id: string;
  key: string;
  label: string;
  color: "blue" | "emerald" | "amber" | "rose" | "slate" | "purple";
}

const BADGE_COLORS: Record<string, string> = {
  blue: "bg-[#EFF4FF] text-[#3563E9] border-[#D9E5FF]",
  emerald: "bg-[#ECFDF3] text-[#2E9E76] border-[#D1F7E3]",
  amber: "bg-[#FFFBEB] text-[#B47A2A] border-[#FDE68A]",
  rose: "bg-[#FEF3F2] text-[#D96A6A] border-[#FCE0DD]",
  slate: "bg-[#F9FAFB] text-[#6B7280] border-[#EAECF0]",
  purple: "bg-[#F3F0FF] text-[#6E56CF] border-[#E4DDFF]",
};

export default function ContactsDirectoryClient({ slug }: { slug: string }) {
  const router = useRouter();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [role, setRole] = useState<string>("ADMIN");
  const [workspaceName, setWorkspaceName] = useState(slug);
  const [industry, setIndustry] = useState("HEALTHCARE");
  const [allowAdminBulk, setAllowAdminBulk] = useState(false);

  const [contacts, setContacts] = useState<ContactRow[]>([]);
  const [statuses, setStatuses] = useState<StatusItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sourceFilter, setSourceFilter] = useState("ALL");

  const [toast, setToast] = useState<string | null>(null);

  // Add Contact modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newStatus, setNewStatus] = useState("BOOKED");
  const [savingContact, setSavingContact] = useState(false);

  // Bulk Upload modal
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkFile, setBulkFile] = useState<File | null>(null);
  const [uploadingBulk, setUploadingBulk] = useState(false);

  const isSuperAdmin = role.toUpperCase() === "SUPER_ADMIN";
  const canBulkUpload = isSuperAdmin || allowAdminBulk;
  const directoryLabel =
    industry.toUpperCase() === "HEALTHCARE" ? "Patients" : "Contacts / Leads";

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4500);
  };

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQ(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadContacts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        q: debouncedQ,
        status: statusFilter,
        source: sourceFilter,
        page: String(page),
        pageSize: "25",
        t: String(Date.now()),
      }).toString();

      const res = await fetch(
        `/api/super-admin/workspaces/${encodeURIComponent(slug)}/contacts?${qs}`,
        { cache: "no-store", credentials: "include" }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        role?: string;
        workspace?: {
          name: string;
          industry: string;
          allow_admin_bulk_upload: boolean;
        };
        contacts?: ContactRow[];
        statuses?: StatusItem[];
        total?: number;
        totalPages?: number;
      };
      if (!res.ok || !data.ok) {
        setError(data.error ?? `Failed to load contacts (HTTP ${res.status})`);
        return;
      }
      if (data.role) setRole(data.role);
      if (data.workspace) {
        setWorkspaceName(data.workspace.name);
        setIndustry(data.workspace.industry || "HEALTHCARE");
        setAllowAdminBulk(Boolean(data.workspace.allow_admin_bulk_upload));
      }
      setContacts(data.contacts ?? []);
      setStatuses(data.statuses ?? []);
      setTotal(data.total ?? 0);
      setTotalPages(data.totalPages ?? 1);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error loading contacts."
      );
    } finally {
      setLoading(false);
    }
  }, [slug, debouncedQ, statusFilter, sourceFilter, page]);

  useEffect(() => {
    void loadContacts();
  }, [loadContacts]);

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingContact(true);
    try {
      const res = await fetch(
        `/api/super-admin/workspaces/${encodeURIComponent(slug)}/contacts`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: newName.trim(),
            phone: newPhone.trim(),
            email: newEmail.trim(),
            current_status: newStatus,
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (res.ok && data.ok) {
        setAddModalOpen(false);
        setNewName("");
        setNewPhone("");
        setNewEmail("");
        showToast(`Added "${newName.trim()}" to ${directoryLabel}.`);
        await loadContacts();
      } else {
        showToast(data.error ?? "Failed to add contact.");
      }
    } finally {
      setSavingContact(false);
    }
  };

  const handleBulkUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkFile) {
      showToast("Please select a .csv or .xlsx file.");
      return;
    }
    setUploadingBulk(true);
    try {
      const fd = new FormData();
      fd.append("file", bulkFile);
      const res = await fetch(
        `/api/workspaces/${encodeURIComponent(slug)}/bulk-upload`,
        { method: "POST", credentials: "include", body: fd }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };
      if (res.ok && data.ok) {
        setBulkModalOpen(false);
        setBulkFile(null);
        showToast(data.message ?? "Bulk upload complete.");
        setPage(1);
        await loadContacts();
      } else {
        showToast(data.error ?? `Bulk upload failed (HTTP ${res.status}).`);
      }
    } finally {
      setUploadingBulk(false);
    }
  };

  const getStatusBadge = (key: string) => {
    const matched = statuses.find(
      (s) => s.key.toUpperCase() === (key || "BOOKED").toUpperCase()
    );
    const colorCls = BADGE_COLORS[matched?.color ?? "slate"];
    return (
      <span
        className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${colorCls}`}
      >
        {matched?.label ?? key}
      </span>
    );
  };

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
        activeLevel2Tab="contacts"
        onSelectLevel2Tab={(tab) => {
          if (tab === "contacts") return;
          router.push(
            `/super-admin/workspaces/${encodeURIComponent(slug)}?tab=${tab}`
          );
        }}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Utility Bar */}
        <header className="h-16 bg-white/80 backdrop-blur-sm border-b border-[#EAECF0] px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 flex-1 min-w-0">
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

            <div className="relative w-full max-w-md">
              <Search
                className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2"
                strokeWidth={1.5}
              />
              <input
                type="text"
                placeholder="Search by Name, WhatsApp Number, or Email ID..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="w-full rounded-full bg-[#F9FAFB] border border-[#EAECF0] pl-10 pr-4 py-2 text-[13px] text-[#18181B] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#6E56CF]"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canBulkUpload && (
              <button
                type="button"
                onClick={() => setBulkModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] text-[#18181B] text-xs font-medium px-3.5 py-2 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-[#6E56CF]" />
                Bulk Upload
              </button>
            )}
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => setAddModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#6E56CF] hover:bg-[#5E46BE] text-white text-xs font-medium px-4 py-2 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Contact
              </button>
            )}
          </div>
        </header>

        {toast && (
          <div className="mx-8 mt-4 rounded-xl bg-[#ECFDF3] border border-[#D1F7E3] px-4 py-2.5 text-xs font-medium text-[#2E9E76] flex items-center justify-between">
            <span>{toast}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <main className="px-8 py-6 max-w-7xl w-full mx-auto space-y-6">
          {/* Breadcrumb + Headline + Filters */}
          <div className="space-y-2 pb-4 border-b border-[#EAECF0]">
            <div className="flex items-center gap-1.5 text-xs text-[#9CA3AF]">
              <Link
                href="/super-admin"
                className="inline-flex items-center gap-1 text-[#6B7280] hover:text-[#6E56CF] font-medium"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                All Customers
              </Link>
              <ChevronRight className="w-3.5 h-3.5" />
              <Link
                href={`/super-admin/workspaces/${encodeURIComponent(slug)}`}
                className="text-[#18181B] font-medium hover:text-[#6E56CF]"
              >
                {workspaceName}
              </Link>
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="text-[#6B7280]">{directoryLabel}</span>
            </div>

            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className="text-[22px] font-semibold tracking-tight text-[#18181B]">
                    {directoryLabel}
                  </h1>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#F3F0FF] text-[#6E56CF] tabular-nums">
                    {total.toLocaleString()}
                  </span>
                </div>
                <p className="text-[13px] text-[#6B7280] mt-1">
                  Search, filter, and manage contacts for {workspaceName}.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-full border border-[#EAECF0] bg-white px-3 py-1.5 text-xs font-medium text-[#6B7280] focus:outline-none focus:border-[#6E56CF]"
                >
                  <option value="ALL">Status: All</option>
                  {statuses.map((st) => (
                    <option key={st.id} value={st.key}>
                      {st.label}
                    </option>
                  ))}
                </select>

                <select
                  value={sourceFilter}
                  onChange={(e) => {
                    setSourceFilter(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-full border border-[#EAECF0] bg-white px-3 py-1.5 text-xs font-medium text-[#6B7280] focus:outline-none focus:border-[#6E56CF]"
                >
                  <option value="ALL">Source: All</option>
                  <option value="Bulk Upload">Bulk Upload</option>
                  <option value="Booking Form">Booking Form</option>
                  <option value="Manual">Manual</option>
                </select>
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-[#FEF3F2] border border-[#FCE0DD] px-4 py-3 text-xs text-[#D96A6A]">
              {error}
            </div>
          )}

          {/* Directory Table */}
          <section className="bg-white rounded-2xl border border-[#EAECF0] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#F2F4F7] text-[11px] font-medium uppercase tracking-wider text-[#9CA3AF]">
                    <th className="py-3 px-6">Name</th>
                    <th className="py-3 px-4">WhatsApp Number</th>
                    <th className="py-3 px-4">Email ID</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Source / Tags</th>
                    <th className="py-3 px-4">Created</th>
                    <th className="py-3 px-6 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F4F7] text-[13px]">
                  {loading ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="py-12 text-center text-xs text-[#9CA3AF]"
                      >
                        Loading contacts…
                      </td>
                    </tr>
                  ) : contacts.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="py-12 text-center text-xs text-[#9CA3AF]"
                      >
                        No contacts found matching your filters.
                      </td>
                    </tr>
                  ) : (
                    contacts.map((c) => (
                      <tr key={c.id} className="hover:bg-[#FAFAFC]">
                        <td className="py-3.5 px-6 font-medium text-[#18181B]">
                          <Link
                            href={`/super-admin/workspaces/${encodeURIComponent(slug)}/customers/${encodeURIComponent(c.id)}`}
                            className="hover:text-[#6E56CF] hover:underline"
                          >
                            {c.name}
                          </Link>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-[#4B5563]">
                          +{c.phone.replace(/^\+/, "")}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#6B7280]">
                          {c.email || "—"}
                        </td>
                        <td className="py-3.5 px-4">
                          {getStatusBadge(c.current_status)}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#6B7280]">
                          <span>{c.source}</span>
                          {c.tags ? (
                            <span className="ml-1.5 text-[11px] text-[#6E56CF]">
                              · {c.tags}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#9CA3AF] tabular-nums">
                          {c.created_at
                            ? new Date(c.created_at).toLocaleDateString()
                            : "—"}
                        </td>
                        <td className="py-3.5 px-6 text-right">
                          <Link
                            href={`/super-admin/workspaces/${encodeURIComponent(slug)}/customers/${encodeURIComponent(c.id)}`}
                            className="text-xs font-medium text-[#6E56CF] hover:underline"
                          >
                            Edit Profile →
                          </Link>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-6 py-3.5 border-t border-[#F2F4F7] flex items-center justify-between text-xs text-[#6B7280]">
              <span>
                Page {page} of {totalPages} ({total.toLocaleString()} total)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-full border border-[#EAECF0] px-3 py-1 hover:bg-[#F9FAFB] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-full border border-[#EAECF0] px-3 py-1 hover:bg-[#F9FAFB] disabled:opacity-40 cursor-pointer"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </section>
        </main>
      </div>

      {/* Add Single Contact Modal */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/25 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#EAECF0] shadow-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#F2F4F7] flex items-center justify-between">
              <h3 className="text-[15px] font-medium text-[#18181B]">
                + Add Contact · {workspaceName}
              </h3>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="p-1 text-[#9CA3AF] hover:text-[#18181B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddContact} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-[#6B7280] mb-1">
                  Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Rahul Sharma"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-medium text-[#6B7280] mb-1">
                  WhatsApp Number
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 919876543210"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block font-medium text-[#6B7280] mb-1">
                  Email ID
                </label>
                <input
                  type="email"
                  placeholder="e.g. rahul@example.com"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-medium text-[#6B7280] mb-1">
                  Status
                </label>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value)}
                  className="w-full rounded-xl border border-[#EAECF0] bg-white px-3 py-2 text-xs"
                >
                  {statuses.map((st) => (
                    <option key={st.id} value={st.key}>
                      {st.label} ({st.key})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-4 py-2 rounded-full text-xs font-medium text-[#6B7280] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingContact}
                  className="px-4 py-2 rounded-full text-xs font-medium text-white bg-[#6E56CF] hover:bg-[#5E46BE] cursor-pointer disabled:opacity-60"
                >
                  {savingContact ? "Saving…" : "Add Contact"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Upload Modal */}
      {bulkModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/25 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-[#EAECF0] shadow-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#F2F4F7] flex items-center justify-between">
              <h3 className="text-[15px] font-medium text-[#18181B]">
                Bulk Data Upload · {workspaceName}
              </h3>
              <button
                type="button"
                onClick={() => setBulkModalOpen(false)}
                className="p-1 text-[#9CA3AF] hover:text-[#18181B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleBulkUpload} className="p-5 space-y-4 text-xs">
              <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F9FAFB] border border-[#EAECF0] p-3">
                <div>
                  <p className="font-medium text-[#18181B]">
                    Need the exact format?
                  </p>
                  <p className="text-[11px] text-[#6B7280] mt-0.5">
                    3 columns: <code className="font-mono">Name</code>,{" "}
                    <code className="font-mono">WhatsApp Number</code>,{" "}
                    <code className="font-mono">Email ID</code>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={downloadBulkUploadSampleXlsx}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#E4DDFF] bg-[#F3F0FF] hover:bg-[#EAE4FF] text-[#6E56CF] px-3 py-1.5 text-[11px] font-medium cursor-pointer shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Sample Excel (.xlsx)
                </button>
              </div>
              <div>
                <label className="block font-medium text-[#6B7280] mb-1.5">
                  Upload CSV or Excel (.xlsx) File
                </label>
                <input
                  type="file"
                  required
                  accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  onChange={(e) => setBulkFile(e.target.files?.[0] ?? null)}
                  className="w-full rounded-xl border border-[#EAECF0] bg-[#F9FAFB] px-3 py-2 text-xs"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBulkModalOpen(false)}
                  className="px-4 py-2 rounded-full text-xs font-medium text-[#6B7280] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploadingBulk}
                  className="px-4 py-2 rounded-full text-xs font-medium text-white bg-[#6E56CF] hover:bg-[#5E46BE] cursor-pointer disabled:opacity-60"
                >
                  {uploadingBulk ? "Uploading…" : "Import Contacts"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
