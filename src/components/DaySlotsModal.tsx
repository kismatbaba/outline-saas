"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CalendarOff,
  Clock,
  Coffee,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";
import { HolidayInfo } from "@/data/holidays";
import {
  TimeSlot,
  formatDisplayDate,
  getDayStatus,
} from "@/lib/slots";

interface DaySlotsModalProps {
  dateKey: string | null;
  slots: TimeSlot[];
  holidaysMap: Record<string, HolidayInfo>;
  bookedSlotIds: Set<string>;
  blockedSlotIds: Set<string>;
  userBookedSlotIds: Set<string>;
  onClose: () => void;
  onConfirmBooking: (data: {
    slot: TimeSlot;
    fullName: string;
    phone: string;
    email: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

interface FormErrors {
  fullName?: string;
  phone?: string;
  email?: string;
}

export function DaySlotsModal(props: DaySlotsModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { dateKey, onClose } = props;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (dateKey && !dialog.open) {
      dialog.showModal();
    } else if (!dateKey && dialog.open) {
      dialog.close();
    }
  }, [dateKey]);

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

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-labelledby="day-slots-modal-title"
      onClose={onClose}
      className="w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-0 text-[#0F172A] shadow-2xl border border-slate-200/90"
    >
      {dateKey && (
        <DaySlotsModalContent
          key={dateKey}
          {...props}
          dateKey={dateKey}
          requestClose={() => dialogRef.current?.close()}
        />
      )}
    </dialog>
  );
}

function DaySlotsModalContent({
  dateKey,
  slots,
  holidaysMap,
  bookedSlotIds,
  blockedSlotIds,
  userBookedSlotIds,
  onConfirmBooking,
  requestClose,
}: Omit<DaySlotsModalProps, "dateKey" | "onClose"> & {
  dateKey: string;
  requestClose: () => void;
}) {
  const [selectedSlot, setSelectedSlot] = useState<TimeSlot | null>(null);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  const dayStatus = getDayStatus(dateKey, holidaysMap);
  const displayDate = formatDisplayDate(dateKey);

  // Sunday State
  if (dayStatus.type === "sunday") {
    return (
      <div className="p-7 text-center flex flex-col items-center">
        <div className="w-full flex justify-end -mt-2 -mr-2 mb-1">
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="w-14 h-14 rounded-2xl bg-slate-100 border border-slate-200/80 flex items-center justify-center text-slate-500 mb-4">
          <Coffee className="w-6 h-6" />
        </div>
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
          {displayDate}
        </p>
        <h1
          id="day-slots-modal-title"
          className="text-lg font-semibold text-[#0F172A] mb-2"
        >
          Sunday — Clinic Closed
        </h1>
        <p className="text-sm text-[#64748B] max-w-xs leading-relaxed">
          We would be busy enjoying the weekend!
        </p>

        <button
          type="button"
          autoFocus
          onClick={requestClose}
          className="mt-6 px-6 py-2.5 rounded-xl text-sm font-semibold text-[#0F172A] bg-slate-100 hover:bg-slate-200/80 transition-colors cursor-pointer"
        >
          Close
        </button>
      </div>
    );
  }

  // Holiday State
  if (dayStatus.type === "holiday") {
    return (
      <div className="p-7 text-center flex flex-col items-center">
        <div className="w-full flex justify-end -mt-2 -mr-2 mb-1">
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 mb-4">
          <Sparkles className="w-6 h-6" />
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-700 bg-amber-50 border border-amber-200/80 px-3 py-1 rounded-full mb-2.5">
          <CalendarOff className="w-3.5 h-3.5" />
          Public Holiday
        </span>
        <h1
          id="day-slots-modal-title"
          className="text-lg font-semibold text-[#0F172A] mb-2"
        >
          {dayStatus.name}
        </h1>
        <p className="text-sm text-[#64748B] max-w-xs leading-relaxed">
          We would be busy celebrating {dayStatus.name}!
        </p>
        <p className="text-xs text-slate-400 mt-2">{displayDate}</p>

        <button
          type="button"
          autoFocus
          onClick={requestClose}
          className="mt-6 px-6 py-2.5 rounded-xl text-sm font-semibold text-[#0F172A] bg-slate-100 hover:bg-slate-200/80 transition-colors cursor-pointer"
        >
          Close
        </button>
      </div>
    );
  }

  // Working Day — Validation helpers
  const validate = (values: {
    fullName: string;
    phone: string;
    email: string;
  }): FormErrors => {
    const nextErrors: FormErrors = {};
    if (!values.fullName.trim() || values.fullName.trim().length < 2) {
      nextErrors.fullName =
        "Please enter your full name (at least 2 characters).";
    }
    const cleanPhone = values.phone.replace(/\D/g, "");
    if (!/^\d{10}$/.test(cleanPhone)) {
      nextErrors.phone = "Enter a valid 10-digit Indian mobile number.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
      nextErrors.email =
        "Enter a valid email address (e.g., name@example.com).";
    }
    return nextErrors;
  };

  const handleBlur = (field: keyof FormErrors) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    setErrors(validate({ fullName, phone, email }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSlot || isSubmittingRef.current) return;

    setTouched({ fullName: true, phone: true, email: true });
    const nextErrors = validate({ fullName, phone, email });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);
    const cleanPhone = phone.replace(/\D/g, "");

    try {
      const result = await onConfirmBooking({
        slot: selectedSlot,
        fullName: fullName.trim(),
        phone: cleanPhone,
        email: email.trim(),
      });

      if (!result.ok) {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
        setSubmitError(
          result.error ?? "Could not confirm appointment. Please try again."
        );
      }
    } catch {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      setSubmitError("Network error while booking. Please try again.");
    }
  };

  // Step 2: Booking Form View
  if (selectedSlot) {
    return (
      <div className="p-6">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setSelectedSlot(null)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0049C2] hover:text-[#003B9E] mb-1.5 cursor-pointer disabled:opacity-50"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to slots</span>
            </button>
            <h1
              id="day-slots-modal-title"
              className="text-lg font-semibold tracking-tight text-[#0F172A]"
            >
              Book Your Appointment
            </h1>
          </div>
          <button
            type="button"
            onClick={requestClose}
            disabled={isSubmitting}
            aria-label="Close booking form"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Selected Date & Slot Summary */}
        <div className="rounded-xl bg-blue-50/70 border border-blue-200/70 px-4 py-3 mb-5 flex flex-col gap-1.5">
          <div className="flex items-center gap-2 text-xs font-medium text-[#0049C2]">
            <Calendar className="w-3.5 h-3.5 shrink-0" />
            <span>{displayDate}</span>
          </div>
          <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
            <Clock className="w-3.5 h-3.5 text-[#0049C2] shrink-0" />
            <span className="whitespace-nowrap">{selectedSlot.label}</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="patient-name"
              className="block text-xs font-semibold text-[#0F172A] mb-1.5"
            >
              Full Name <span className="text-rose-500">*</span>
            </label>
            <input
              id="patient-name"
              name="fullName"
              type="text"
              autoFocus
              autoComplete="name"
              required
              placeholder="e.g. Aarav Sharma"
              value={fullName}
              onChange={(e) => {
                const val = e.target.value;
                setFullName(val);
                if (touched.fullName) {
                  setErrors(validate({ fullName: val, phone, email }));
                }
              }}
              onBlur={() => handleBlur("fullName")}
              aria-invalid={Boolean(touched.fullName && errors.fullName)}
              className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-colors ${
                touched.fullName && errors.fullName
                  ? "border-rose-400 bg-rose-50/40 focus:ring-rose-200"
                  : "border-slate-200 bg-white focus:border-[#0D9488] focus:ring-teal-500/20"
              }`}
            />
            {touched.fullName && errors.fullName && (
              <p className="text-xs text-rose-600 mt-1.5">{errors.fullName}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="patient-phone"
              className="block text-xs font-semibold text-[#0F172A] mb-1.5"
            >
              Phone Number <span className="text-rose-500">*</span>
            </label>
            <div className="flex">
              <span className="inline-flex items-center px-3 rounded-l-xl border border-r-0 border-slate-200 bg-slate-50 text-sm font-medium text-slate-600 select-none">
                +91
              </span>
              <input
                id="patient-phone"
                name="phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={10}
                required
                placeholder="9876543210"
                value={phone}
                onChange={(e) => {
                  const digitsOnly = e.target.value
                    .replace(/\D/g, "")
                    .slice(0, 10);
                  setPhone(digitsOnly);
                  if (touched.phone) {
                    setErrors(
                      validate({ fullName, phone: digitsOnly, email })
                    );
                  }
                }}
                onBlur={() => handleBlur("phone")}
                aria-invalid={Boolean(touched.phone && errors.phone)}
                className={`w-full rounded-r-xl border px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-colors ${
                  touched.phone && errors.phone
                    ? "border-rose-400 bg-rose-50/40 focus:ring-rose-200"
                    : "border-slate-200 bg-white focus:border-[#0D9488] focus:ring-teal-500/20"
                }`}
              />
            </div>
            {touched.phone && errors.phone && (
              <p className="text-xs text-rose-600 mt-1.5">{errors.phone}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="patient-email"
              className="block text-xs font-semibold text-[#0F172A] mb-1.5"
            >
              Email ID <span className="text-rose-500">*</span>
            </label>
            <input
              id="patient-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              placeholder="aarav@example.com"
              value={email}
              onChange={(e) => {
                const val = e.target.value;
                setEmail(val);
                if (touched.email) {
                  setErrors(validate({ fullName, phone, email: val }));
                }
              }}
              onBlur={() => handleBlur("email")}
              aria-invalid={Boolean(touched.email && errors.email)}
              className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-colors ${
                touched.email && errors.email
                  ? "border-rose-400 bg-rose-50/40 focus:ring-rose-200"
                  : "border-slate-200 bg-white focus:border-[#0D9488] focus:ring-teal-500/20"
              }`}
            />
            {touched.email && errors.email && (
              <p className="text-xs text-rose-600 mt-1.5">{errors.email}</p>
            )}
          </div>

          {submitError && (
            <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
              {submitError}
            </p>
          )}

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={requestClose}
              disabled={isSubmitting}
              className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:text-[#0F172A] hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-[#0049C2] hover:bg-[#003B9E] shadow-sm shadow-blue-900/15 transition-colors cursor-pointer disabled:opacity-80 disabled:cursor-not-allowed min-w-[175px]"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Confirming...</span>
                </>
              ) : (
                <span>Confirm Appointment</span>
              )}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // Step 1: 2 Available Slots for Selected Date
  return (
    <div className="p-6">
      <div className="flex items-start justify-between gap-4 mb-5">
        <div>
          <p className="text-xs font-medium text-[#0049C2] mb-0.5">
            Select a Consultation Slot
          </p>
          <h1
            id="day-slots-modal-title"
            className="text-lg font-semibold tracking-tight text-[#0F172A]"
          >
            {displayDate}
          </h1>
        </div>
        <button
          type="button"
          onClick={requestClose}
          aria-label="Close slots modal"
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="space-y-3">
        {slots.map((slot) => {
          const isBlocked = blockedSlotIds.has(slot.id);
          const isBooked = bookedSlotIds.has(slot.id);
          const isUserBooked = userBookedSlotIds.has(slot.id);

          if (isBlocked || isBooked) {
            return (
              <button
                key={slot.id}
                type="button"
                disabled
                className="w-full min-h-[62px] flex items-center justify-between gap-4 px-4 py-3.5 rounded-xl border border-slate-200/70 bg-slate-50 text-slate-400 cursor-not-allowed text-left"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Clock className="w-4 h-4 text-slate-300 shrink-0" />
                  <span className="text-sm font-medium line-through decoration-slate-300 whitespace-nowrap tabular-nums">
                    {slot.label}
                  </span>
                </div>
                <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-lg bg-slate-200/75 text-slate-500 whitespace-nowrap shrink-0">
                  {isBlocked
                    ? "Unavailable"
                    : isUserBooked
                      ? "Booked • You"
                      : "Booked"}
                </span>
              </button>
            );
          }

          return (
            <button
              key={slot.id}
              type="button"
              onClick={() => setSelectedSlot(slot)}
              className="group w-full min-h-[62px] flex items-center justify-between gap-4 px-4 py-3.5 rounded-xl border border-slate-200 bg-white text-[#0F172A] hover:border-[#0049C2] hover:bg-blue-50/40 hover:shadow-sm active:scale-[0.99] transition-all duration-200 cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0049C2]"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Clock className="w-4 h-4 text-[#0049C2] shrink-0" />
                <span className="text-sm font-semibold group-hover:text-[#003B9E] transition-colors whitespace-nowrap tabular-nums">
                  {slot.label}
                </span>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0049C2] bg-blue-50 group-hover:bg-[#0049C2] group-hover:text-white px-3 py-1 rounded-lg transition-all duration-200 whitespace-nowrap shrink-0">
                <span>Available</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform duration-200" />
              </span>
            </button>
          );
        })}
      </div>

      <p className="text-[11px] text-[#64748B] mt-4 text-center">
        30-minute consultation with Dr. Nikita Bhatnagar, MDS
      </p>
    </div>
  );
}
