"use client";

import { useEffect, useMemo, useState } from "react";
import { Calendar, Check, Loader2, Plus, Search, Trash2, UserPlus, X } from "lucide-react";

export interface CalendarEntryItem {
  id: string;
  patient_id: string;
  patient_name: string;
  patient_phone: string;
  patient_email: string;
  appointment_date: string;
  slot_time: string;
  status: string;
  notes: string;
}

export interface CalendarStatusOption {
  key: string;
  label: string;
  color: string;
}

interface LeadSearchItem {
  id: string;
  name: string;
  phone: string;
  email: string;
  current_status: string;
}

const TIME_SLOT_OPTIONS = [
  "09:00 AM",
  "10:00 AM",
  "11:00 AM",
  "12:00 PM",
  "02:00 PM",
  "03:00 PM",
  "04:00 PM",
  "05:00 PM",
  "06:00 PM",
];

function formatHumanDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function DateLeadPickerModal({
  slug,
  date,
  scheduledForDate,
  statuses,
  onClose,
  onSuccess,
}: {
  slug: string;
  date: string;
  scheduledForDate: CalendarEntryItem[];
  statuses: CalendarStatusOption[];
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const [mode, setMode] = useState<"pick" | "quick_add">("pick");
  const [search, setSearch] = useState("");
  const [leads, setLeads] = useState<LeadSearchItem[]>([]);
  const [loadingLeads, setLoadingLeads] = useState(true);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [quickName, setQuickName] = useState("");
  const [quickPhone, setQuickPhone] = useState("");
  const [quickEmail, setQuickEmail] = useState("");

  const [timeSlot, setTimeSlot] = useState("10:00 AM");
  const [statusKey, setStatusKey] = useState(statuses[0]?.key ?? "BOOKED");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      setLoadingLeads(true);
      fetch(
        `/api/workspaces/${encodeURIComponent(slug)}/calendar?search=${encodeURIComponent(search)}&t=${Date.now()}`,
        { cache: "no-store", credentials: "include" }
      )
        .then((res) => (res.ok ? res.json() : { leads: [] }))
        .then((data: { leads?: LeadSearchItem[] }) => {
          if (!active) return;
          setLeads(Array.isArray(data.leads) ? data.leads : []);
        })
        .catch(() => {
          if (active) setLeads([]);
        })
        .finally(() => {
          if (active) setLoadingLeads(false);
        });
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [slug, search]);

  const scheduledPatientIds = useMemo(
    () => new Set(scheduledForDate.map((e) => e.patient_id)),
    [scheduledForDate]
  );

  const toggleLead = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleUnassign = async (appointmentId: string) => {
    setRemovingId(appointmentId);
    setError(null);
    try {
      const res = await fetch(
        `/api/workspaces/${encodeURIComponent(slug)}/calendar?appointmentId=${encodeURIComponent(appointmentId)}`,
        { method: "DELETE", credentials: "include" }
      );
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setError(d.error ?? "Failed to unassign lead.");
        return;
      }
      onSuccess("Lead removed from this date.");
    } finally {
      setRemovingId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === "pick" && selectedIds.size === 0) {
      setError("Please select at least one lead to schedule.");
      return;
    }
    if (
      mode === "quick_add" &&
      (!quickName.trim() || quickPhone.replace(/\D/g, "").length < 8)
    ) {
      setError("Enter a valid Name and WhatsApp Number (min 8 digits).");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/workspaces/${encodeURIComponent(slug)}/calendar`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            date,
            leadIds: mode === "pick" ? Array.from(selectedIds) : undefined,
            quickAdd:
              mode === "quick_add"
                ? {
                    name: quickName.trim(),
                    phone: quickPhone.trim(),
                    email: quickEmail.trim(),
                  }
                : undefined,
            timeSlot,
            status: statusKey,
            note: note.trim() || undefined,
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        scheduledCount?: number;
        skippedDuplicateCount?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Failed to schedule leads.");
        return;
      }
      const scheduled = data.scheduledCount ?? 0;
      const skipped = data.skippedDuplicateCount ?? 0;
      onSuccess(
        `Scheduled ${scheduled} lead${scheduled === 1 ? "" : "s"} for ${date}${skipped > 0 ? ` (${skipped} already scheduled)` : ""}.`
      );
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-white border border-[#EAECF0] shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#EAECF0] flex items-center justify-between bg-[#F9FAFB]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#F3F0FF] text-[#6E56CF] flex items-center justify-center">
              <Calendar className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#18181B]">
                Schedule Leads · {formatHumanDate(date)}
              </h3>
              <p className="text-xs text-[#6B7280] font-mono">{date}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#9CA3AF] hover:text-[#18181B] p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Already scheduled on this date */}
          {scheduledForDate.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
                Already Scheduled ({scheduledForDate.length})
              </p>
              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                {scheduledForDate.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[#18181B] truncate">
                        {entry.patient_name}{" "}
                        <span className="font-mono text-[11px] text-[#6B7280]">
                          +{entry.patient_phone.replace(/^\+/, "")}
                        </span>
                      </p>
                      <p className="text-[11px] text-[#6B7280] truncate">
                        {entry.slot_time || "Anytime"} · {entry.status}
                        {entry.notes ? ` · ${entry.notes}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={removingId === entry.id}
                      onClick={() => void handleUnassign(entry.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 px-2.5 py-1 text-[11px] font-medium shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3 h-3" />
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Mode Tabs */}
          <div className="flex items-center gap-2 border-b border-[#EAECF0] pb-2">
            <button
              type="button"
              onClick={() => setMode("pick")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                mode === "pick"
                  ? "bg-[#F3F0FF] text-[#6E56CF]"
                  : "text-[#6B7280] hover:bg-[#F9FAFB]"
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              Pick Existing Leads
            </button>
            <button
              type="button"
              onClick={() => setMode("quick_add")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                mode === "quick_add"
                  ? "bg-[#F3F0FF] text-[#6E56CF]"
                  : "text-[#6B7280] hover:bg-[#F9FAFB]"
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              Quick Add Lead
            </button>
          </div>

          {mode === "pick" ? (
            <div className="space-y-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search leads by Name, WhatsApp Number, or Email ID..."
                  className="w-full rounded-xl border border-[#EAECF0] pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-[#6E56CF]"
                />
              </div>

              <div className="rounded-xl border border-[#EAECF0] max-h-48 overflow-y-auto divide-y divide-[#F2F4F7]">
                {loadingLeads ? (
                  <div className="py-6 text-center text-xs text-[#6B7280]">
                    <Loader2 className="w-4 h-4 animate-spin mx-auto mb-1 text-[#6E56CF]" />
                    Searching workspace leads...
                  </div>
                ) : leads.length === 0 ? (
                  <div className="py-6 text-center text-xs text-[#6B7280]">
                    No leads found. Use{" "}
                    <button
                      type="button"
                      onClick={() => setMode("quick_add")}
                      className="text-[#6E56CF] font-medium underline cursor-pointer"
                    >
                      Quick Add Lead
                    </button>{" "}
                    to create one.
                  </div>
                ) : (
                  leads.map((lead) => {
                    const alreadyScheduled = scheduledPatientIds.has(lead.id);
                    const checked = selectedIds.has(lead.id);
                    return (
                      <label
                        key={lead.id}
                        className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs cursor-pointer hover:bg-[#F9FAFB] ${
                          alreadyScheduled ? "opacity-55" : ""
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            disabled={alreadyScheduled}
                            checked={checked}
                            onChange={() => toggleLead(lead.id)}
                            className="h-4 w-4 rounded border-[#D0D5DD] accent-[#6E56CF] cursor-pointer"
                          />
                          <div className="min-w-0">
                            <p className="font-medium text-[#18181B] truncate">
                              {lead.name}
                            </p>
                            <p className="text-[11px] text-[#6B7280] truncate">
                              +{lead.phone.replace(/^\+/, "")}
                              {lead.email ? ` · ${lead.email}` : ""}
                            </p>
                          </div>
                        </div>
                        {alreadyScheduled ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full shrink-0">
                            <Check className="w-2.5 h-2.5" />
                            Scheduled
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-[#6B7280] bg-[#F3F4F6] px-2 py-0.5 rounded-full shrink-0">
                            {lead.current_status}
                          </span>
                        )}
                      </label>
                    );
                  })
                )}
              </div>
              {selectedIds.size > 0 && (
                <p className="text-[11px] font-medium text-[#6E56CF]">
                  {selectedIds.size} lead{selectedIds.size === 1 ? "" : "s"} selected
                </p>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-3.5">
              <div>
                <label className="block text-[11px] font-medium text-[#374151] mb-1">
                  Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required={mode === "quick_add"}
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                  placeholder="Full name"
                  className="w-full rounded-lg border border-[#D0D5DD] bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#374151] mb-1">
                  WhatsApp Number <span className="text-rose-500">*</span>
                </label>
                <input
                  type="tel"
                  required={mode === "quick_add"}
                  value={quickPhone}
                  onChange={(e) => setQuickPhone(e.target.value)}
                  placeholder="919876543210"
                  className="w-full rounded-lg border border-[#D0D5DD] bg-white px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#374151] mb-1">
                  Email ID
                </label>
                <input
                  type="email"
                  value={quickEmail}
                  onChange={(e) => setQuickEmail(e.target.value)}
                  placeholder="lead@example.com"
                  className="w-full rounded-lg border border-[#D0D5DD] bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>
          )}

          {/* Scheduling Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                Time Slot (Optional)
              </label>
              <select
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value)}
                className="w-full rounded-xl border border-[#EAECF0] bg-white px-3 py-2 text-xs"
              >
                {TIME_SLOT_OPTIONS.map((slot) => (
                  <option key={slot} value={slot}>
                    {slot}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                Status / Label
              </label>
              <select
                value={statusKey}
                onChange={(e) => setStatusKey(e.target.value)}
                className="w-full rounded-xl border border-[#EAECF0] bg-white px-3 py-2 text-xs"
              >
                {(statuses.length > 0
                  ? statuses
                  : [{ key: "BOOKED", label: "Booked", color: "blue" }]
                ).map((st) => (
                  <option key={st.key} value={st.key}>
                    {st.label} ({st.key})
                  </option>
                ))}
              </select>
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
              placeholder="Follow-up call, demo session, etc."
              className="w-full rounded-xl border border-[#EAECF0] px-3 py-2 text-xs"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EAECF0]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#D0D5DD] px-4 py-2 text-xs font-medium text-[#374151] hover:bg-[#F9FAFB] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#6E56CF] hover:bg-[#5B44B8] disabled:opacity-60 text-white px-4 py-2 text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {submitting ? "Scheduling..." : "Schedule Selected Leads"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
