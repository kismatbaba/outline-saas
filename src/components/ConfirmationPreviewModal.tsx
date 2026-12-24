"use client";

import { useEffect, useRef } from "react";
import { CheckCheck, CheckCircle2, Info, MessageCircle, X } from "lucide-react";
import { BookingRecord, formatDisplayDate } from "@/lib/slots";

interface ConfirmationPreviewModalProps {
  booking: BookingRecord | null;
  onClose: () => void;
}

export function ConfirmationPreviewModal({
  booking,
  onClose,
}: ConfirmationPreviewModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (booking && !dialog.open) {
      dialog.showModal();
    } else if (!booking && dialog.open) {
      dialog.close();
    }
  }, [booking]);

  // Fallback light-dismiss for browsers without closedby="any"
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;

    const handleClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) {
        dialog.close();
      }
    };

    dialog.addEventListener("click", handleClick);
    return () => dialog.removeEventListener("click", handleClick);
  }, []);

  if (!booking) {
    return (
      <dialog
        ref={dialogRef}
        aria-labelledby="confirm-modal-title"
        onClose={onClose}
      />
    );
  }

  const displayDate = formatDisplayDate(booking.dateKey);
  const timeStamp = new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(booking.createdAt));

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-labelledby="confirm-modal-title"
      onClose={onClose}
      className="w-[calc(100%-2rem)] max-w-3xl rounded-2xl bg-white p-0 text-[#0F172A] shadow-2xl border border-slate-200/90"
    >
      <div className="p-6 sm:p-7">
        {/* Green Appointment Confirmed Header */}
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-slate-100">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shrink-0 mt-0.5">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <h1
                id="confirm-modal-title"
                className="text-lg font-semibold tracking-tight text-emerald-800"
              >
                Appointment Confirmed
              </h1>
              <p className="text-sm text-[#64748B] mt-0.5">
                {displayDate} ·{" "}
                <span className="font-medium text-[#0F172A]">
                  {booking.slotLabel}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close confirmation preview"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Dual WhatsApp Notification Previews */}
        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* 1. Patient WhatsApp Preview */}
          <div className="rounded-xl border border-slate-200 overflow-hidden flex flex-col">
            <div className="bg-[#075E54] text-white px-3.5 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <MessageCircle className="w-4 h-4 text-emerald-300 shrink-0" />
                <div className="truncate">
                  <p className="text-xs font-semibold truncate">
                    Sent to Patient
                  </p>
                  <p className="text-[11px] text-emerald-100/90 font-mono">
                    +91 {booking.phone}
                  </p>
                </div>
              </div>
              <span className="text-[10px] font-medium uppercase tracking-wider bg-white/15 px-2 py-0.5 rounded-full shrink-0">
                Patient
              </span>
            </div>

            <div className="bg-[#EFEAE2] p-3.5 flex-1 flex flex-col justify-between">
              <div className="bg-white rounded-xl rounded-tl-none p-3.5 shadow-xs border border-black/5 text-[13px] text-[#111B21] leading-relaxed space-y-2">
                <p>
                  Hello <span className="font-semibold">{booking.fullName}</span>,
                  your appointment is confirmed!
                </p>
                <div className="text-xs bg-slate-50 border border-slate-200/70 rounded-lg p-2.5 space-y-1">
                  <p>
                    <span className="text-slate-500">Clinic:</span>{" "}
                    <span className="font-medium">
                      Bhatnagar Multispeciality Dental Clinic
                    </span>
                  </p>
                  <p>
                    <span className="text-slate-500">Date:</span>{" "}
                    <span className="font-medium">{displayDate}</span>
                  </p>
                  <p>
                    <span className="text-slate-500">Time:</span>{" "}
                    <span className="font-medium">{booking.slotLabel}</span>
                  </p>
                  <p>
                    <span className="text-slate-500">Location:</span>{" "}
                    <span>Indore, Madhya Pradesh</span>
                  </p>
                </div>
                <p className="text-xs text-slate-600">
                  Please arrive 10 mins early. Reply RESCHEDULE if you need any
                  changes.
                </p>
                <div className="flex items-center justify-end gap-1 text-[10px] text-slate-400 pt-0.5">
                  <span>{timeStamp}</span>
                  <CheckCheck className="w-3.5 h-3.5 text-sky-500" />
                </div>
              </div>
            </div>
          </div>

          {/* 2. Doctor WhatsApp Preview */}
          <div className="rounded-xl border border-slate-200 overflow-hidden flex flex-col">
            <div className="bg-[#075E54] text-white px-3.5 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <MessageCircle className="w-4 h-4 text-emerald-300 shrink-0" />
                <div className="truncate">
                  <p className="text-xs font-semibold truncate">
                    Alert Sent to Doctor
                  </p>
                  <p className="text-[11px] text-emerald-100/90 font-mono">
                    +91 98XXX XXXXX
                  </p>
                </div>
              </div>
              <span className="text-[10px] font-medium uppercase tracking-wider bg-white/15 px-2 py-0.5 rounded-full shrink-0">
                Doctor
              </span>
            </div>

            <div className="bg-[#EFEAE2] p-3.5 flex-1 flex flex-col justify-between">
              <div className="bg-[#E7FFDB] rounded-xl rounded-tl-none p-3.5 shadow-xs border border-black/5 text-[13px] text-[#111B21] leading-relaxed space-y-2">
                <p className="font-semibold text-emerald-950">
                  New Appointment Booked
                </p>
                <div className="text-xs bg-white/75 border border-emerald-900/10 rounded-lg p-2.5 space-y-1">
                  <p>
                    <span className="text-slate-500">Patient:</span>{" "}
                    <span className="font-medium">{booking.fullName}</span>
                  </p>
                  <p>
                    <span className="text-slate-500">Phone:</span>{" "}
                    <span className="font-mono font-medium">
                      +91 {booking.phone}
                    </span>
                  </p>
                  <p>
                    <span className="text-slate-500">Email:</span>{" "}
                    <span className="font-medium">{booking.email}</span>
                  </p>
                  <p>
                    <span className="text-slate-500">Date:</span>{" "}
                    <span className="font-medium">{displayDate}</span>
                  </p>
                  <p>
                    <span className="text-slate-500">Slot:</span>{" "}
                    <span className="font-medium">{booking.slotLabel}</span>
                  </p>
                </div>
                <p className="text-xs text-emerald-900/80">
                  Slot automatically locked on the clinic schedule.
                </p>
                <div className="flex items-center justify-end gap-1 text-[10px] text-slate-500 pt-0.5">
                  <span>{timeStamp}</span>
                  <CheckCheck className="w-3.5 h-3.5 text-sky-500" />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Subtle API Note & Done Button */}
        <div className="mt-5 pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-[#64748B] italic flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>
              Demo preview — live WhatsApp messages will be delivered via Meta
              WhatsApp Cloud API.
            </span>
          </p>

          <button
            type="button"
            autoFocus
            onClick={() => dialogRef.current?.close()}
            className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-[#0049C2] hover:bg-[#003B9E] transition-colors cursor-pointer shrink-0"
          >
            Done
          </button>
        </div>
      </div>
    </dialog>
  );
}
