"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  RotateCw,
  Save,
  StickyNote,
  XCircle,
} from "lucide-react";

export interface TrackerStepItem {
  id: string;
  appointment_id: string;
  flow_id?: string | null;
  drip_step_id?: string | null;
  phone: string;
  template_name: string;
  scheduled_at: string;
  sent_at?: string | null;
  status: "pending" | "sent" | "cancelled" | "failed";
  delivery_status?: "sent" | "delivered" | "read" | "failed" | null;
  meta_message_id?: string | null;
  error_message: string | null;
  admin_note?: string | null;
}

export interface TrackerCampaign {
  appointment_id: string;
  patient_id: string;
  patient_name: string;
  phone: string;
  email: string;
  appointment_date: string;
  slot_time: string;
  appointment_status: string;
  drip_notes: string;
  summary: {
    sentCount: number;
    pendingCount: number;
    failedCount: number;
    cancelledCount: number;
  };
  steps: TrackerStepItem[];
}

interface CampaignTrackerCardProps {
  campaign: TrackerCampaign;
  compact?: boolean;
  onRefresh: () => Promise<void> | void;
  onError?: (err: {
    code?: number;
    subcode?: number;
    fbtraceId?: string;
    message: string;
  }) => void;
  onToast?: (msg: string) => void;
}

export function CampaignTrackerCard({
  campaign,
  compact = false,
  onRefresh,
  onError,
  onToast,
}: CampaignTrackerCardProps) {
  const [dripNoteDraft, setDripNoteDraft] = useState(campaign.drip_notes);
  const [savingDripNote, setSavingDripNote] = useState(false);

  const [stepNoteDrafts, setStepNoteDrafts] = useState<Record<string, string>>(
    () => {
      const init: Record<string, string> = {};
      for (const s of campaign.steps) {
        init[s.id] = s.admin_note ?? "";
      }
      return init;
    }
  );
  const [savingStepNoteId, setSavingStepNoteId] = useState<string | null>(null);
  const [retryingStepId, setRetryingStepId] = useState<string | null>(null);

  const formatDt = (iso?: string | null) => {
    if (!iso) return "—";
    try {
      return new Intl.DateTimeFormat("en-IN", {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  const handleSaveCampaignNote = async () => {
    setSavingDripNote(true);
    try {
      const res = await fetch("/api/whatsapp/tracker", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appointment_id: campaign.appointment_id,
          drip_notes: dripNoteDraft,
        }),
      });
      if (res.ok) {
        onToast?.(`Saved campaign note for ${campaign.patient_name}`);
        await onRefresh();
      }
    } finally {
      setSavingDripNote(false);
    }
  };

  const handleSaveStepNote = async (stepId: string) => {
    setSavingStepNoteId(stepId);
    try {
      const res = await fetch(`/api/whatsapp/queue/${stepId}/note`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ admin_note: stepNoteDrafts[stepId] ?? "" }),
      });
      if (res.ok) {
        onToast?.("Saved message note.");
        await onRefresh();
      }
    } finally {
      setSavingStepNoteId(null);
    }
  };

  const handleRetryStep = async (stepId: string) => {
    setRetryingStepId(stepId);
    try {
      const res = await fetch("/api/whatsapp/queue", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: stepId, action: "send_now" }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        errorCode?: number;
        errorSubcode?: number;
        fbtraceId?: string;
      };
      if (!res.ok || !data.ok) {
        onError?.({
          code: data.errorCode,
          subcode: data.errorSubcode,
          fbtraceId: data.fbtraceId,
          message: data.error ?? "Retry send failed.",
        });
      } else {
        onToast?.("Message sent successfully.");
      }
      await onRefresh();
    } finally {
      setRetryingStepId(null);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.03)] overflow-hidden">
      {/* Header + Summary Bar */}
      <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
        {!compact ? (
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-[#0F172A]">
                {campaign.patient_name}
              </h3>
              <span className="text-xs font-mono text-[#64748B]">
                +91 {campaign.phone}
              </span>
            </div>
            <p className="text-xs text-[#64748B] mt-0.5">
              {campaign.appointment_date} · {campaign.slot_time}
            </p>
          </div>
        ) : (
          <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
            Drip Campaign Progress
          </p>
        )}

        {/* Summary Bar: e.g. "2 Sent · 3 Left · 0 Failed" */}
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-slate-200/80 text-xs font-semibold">
          <span className="text-emerald-700">
            {campaign.summary.sentCount} Sent
          </span>
          <span className="text-slate-300">·</span>
          <span className="text-amber-700">
            {campaign.summary.pendingCount} Left
          </span>
          <span className="text-slate-300">·</span>
          <span
            className={
              campaign.summary.failedCount > 0
                ? "text-rose-600"
                : "text-slate-500"
            }
          >
            {campaign.summary.failedCount} Failed
          </span>
        </div>
      </div>

      {/* Chronological Steps Checklist */}
      <div className="divide-y divide-slate-100">
        {campaign.steps.length === 0 ? (
          <div className="p-5 text-xs text-[#64748B] text-center">
            No drip steps queued for this appointment yet.
          </div>
        ) : (
          campaign.steps.map((step) => {
            const isSent = step.status === "sent";
            const isPending = step.status === "pending";
            const isFailed = step.status === "failed";

            const sentLabel =
              step.delivery_status === "read"
                ? "Read"
                : step.delivery_status === "delivered"
                  ? "Delivered"
                  : "Sent";

            return (
              <div key={step.id} className="px-5 py-3.5 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {isSent ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : isPending ? (
                      <Clock className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    ) : isFailed ? (
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    )}

                    <div className="min-w-0">
                      <p className="text-xs font-mono font-semibold text-[#0F172A] truncate">
                        {step.template_name}
                      </p>
                      <p className="text-[11px] text-[#64748B] mt-0.5">
                        {isSent
                          ? `${sentLabel} at ${formatDt(step.sent_at ?? step.scheduled_at)}`
                          : isPending
                            ? `Scheduled for ${formatDt(step.scheduled_at)}`
                            : isFailed
                              ? `Failed at ${formatDt(step.scheduled_at)}`
                              : `Cancelled (${formatDt(step.scheduled_at)})`}
                      </p>
                      {isFailed && step.error_message && (
                        <p className="text-[11px] text-rose-600 mt-1 font-mono">
                          {step.error_message}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                        isSent
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                          : isPending
                            ? "bg-amber-50 text-amber-700 border-amber-200/80"
                            : isFailed
                              ? "bg-rose-50 text-rose-700 border-rose-200/80"
                              : "bg-slate-100 text-slate-500 border-slate-200"
                      }`}
                    >
                      {isSent
                        ? sentLabel
                        : isPending
                          ? "Pending"
                          : isFailed
                            ? "Failed"
                            : "Cancelled"}
                    </span>

                    {isFailed && (
                      <button
                        type="button"
                        disabled={retryingStepId === step.id}
                        onClick={() => handleRetryStep(step.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-white bg-[#0049C2] hover:bg-[#003B9E] transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {retryingStepId === step.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <RotateCw className="w-3 h-3" />
                        )}
                        <span>Retry</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline Message Row Note */}
                <div className="flex items-center gap-2 pl-6">
                  <input
                    type="text"
                    placeholder="Add note for this message..."
                    value={stepNoteDrafts[step.id] ?? ""}
                    onChange={(e) =>
                      setStepNoteDrafts((prev) => ({
                        ...prev,
                        [step.id]: e.target.value,
                      }))
                    }
                    className="flex-1 rounded-lg border border-slate-200 bg-slate-50/60 px-2.5 py-1 text-xs text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0049C2] focus:bg-white"
                  />
                  <button
                    type="button"
                    disabled={savingStepNoteId === step.id}
                    onClick={() => handleSaveStepNote(step.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-100 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    {savingStepNoteId === step.id ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Save className="w-3 h-3 text-[#0049C2]" />
                    )}
                    <span>Save</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* General Campaign Note Box */}
      <div className="px-5 py-3.5 bg-slate-50/70 border-t border-slate-100 space-y-2">
        <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
          <StickyNote className="w-3.5 h-3.5 text-[#0049C2]" />
          <span>Campaign Progress Note</span>
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            placeholder="General campaign note for this patient/appointment..."
            value={dripNoteDraft}
            onChange={(e) => setDripNoteDraft(e.target.value)}
            className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0049C2]"
          />
          <button
            type="button"
            disabled={savingDripNote}
            onClick={handleSaveCampaignNote}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-white bg-[#0049C2] hover:bg-[#003B9E] transition-colors cursor-pointer shrink-0 disabled:opacity-60"
          >
            {savingDripNote ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>Save Note</span>
          </button>
        </div>
      </div>
    </div>
  );
}
