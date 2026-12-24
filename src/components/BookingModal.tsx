"use client";

import { useEffect, useRef, useState } from "react";
import { Calendar, Clock, Loader2, X } from "lucide-react";
import { TimeSlot, formatDisplayDate } from "@/lib/slots";

interface BookingModalProps {
  isOpen: boolean;
  dateKey: string;
  slot: TimeSlot | null;
  onClose: () => void;
  onConfirm: (data: {
    fullName: string;
    phone: string;
    email: string;
  }) => void;
}

interface FormErrors {
  fullName?: string;
  phone?: string;
  email?: string;
}

export function BookingModal({
  isOpen,
  dateKey,
  slot,
  onClose,
  onConfirm,
}: BookingModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sync native <dialog> open/close state
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      setFullName("");
      setPhone("");
      setEmail("");
      setTouched({});
      setErrors({});
      setIsSubmitting(false);
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Fallback light-dismiss for browsers without closedby="any"
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;

    const handleClick = (event: MouseEvent) => {
      if (event.target !== dialog || isSubmitting) return;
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
  }, [isSubmitting]);

  const validate = (values: {
    fullName: string;
    phone: string;
    email: string;
  }): FormErrors => {
    const nextErrors: FormErrors = {};
    if (!values.fullName.trim() || values.fullName.trim().length < 2) {
      nextErrors.fullName = "Please enter your full name (at least 2 characters).";
    }
    const cleanPhone = values.phone.replace(/\D/g, "");
    if (!/^\d{10}$/.test(cleanPhone)) {
      nextErrors.phone = "Enter a valid 10-digit Indian mobile number.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
      nextErrors.email = "Enter a valid email address (e.g., name@example.com).";
    }
    return nextErrors;
  };

  const handleBlur = (field: keyof FormErrors) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    setErrors(validate({ fullName, phone, email }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    setTouched({ fullName: true, phone: true, email: true });
    const nextErrors = validate({ fullName, phone, email });
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setIsSubmitting(true);
    const cleanPhone = phone.replace(/\D/g, "");

    window.setTimeout(() => {
      setIsSubmitting(false);
      onConfirm({
        fullName: fullName.trim(),
        phone: cleanPhone,
        email: email.trim(),
      });
    }, 950);
  };

  const displayDate = dateKey ? formatDisplayDate(dateKey) : "";

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: isSubmitting ? "none" : "any" } as Record<
        string,
        string
      >)}
      aria-labelledby="booking-modal-title"
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
      onCancel={(e) => {
        if (isSubmitting) e.preventDefault();
      }}
      className="w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-0 text-[#0F172A] shadow-2xl border border-slate-200/90"
    >
      <div className="p-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h1
              id="booking-modal-title"
              className="text-lg font-semibold tracking-tight text-[#0F172A]"
            >
              Book Your Appointment
            </h1>
            <p className="text-xs text-[#64748B] mt-0.5">
              Apex Dental &amp; Smile Studio
            </p>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            disabled={isSubmitting}
            aria-label="Close booking form"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Selected Date & Time Summary */}
        {slot && (
          <div className="rounded-xl bg-teal-50/70 border border-teal-200/70 px-4 py-3 mb-5 flex flex-col gap-1.5">
            <div className="flex items-center gap-2 text-xs font-medium text-[#0F766E]">
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span>{displayDate}</span>
            </div>
            <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
              <Clock className="w-3.5 h-3.5 text-[#0D9488] shrink-0" />
              <span>{slot.label}</span>
            </div>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {/* Full Name */}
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
              aria-describedby={
                touched.fullName && errors.fullName
                  ? "patient-name-error"
                  : undefined
              }
              className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-colors ${
                touched.fullName && errors.fullName
                  ? "border-rose-400 bg-rose-50/40 focus:ring-rose-200"
                  : "border-slate-200 bg-white focus:border-[#0D9488] focus:ring-teal-500/20"
              }`}
            />
            {touched.fullName && errors.fullName && (
              <p
                id="patient-name-error"
                className="text-xs text-rose-600 mt-1.5"
              >
                {errors.fullName}
              </p>
            )}
          </div>

          {/* Phone Number */}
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
                  const digitsOnly = e.target.value.replace(/\D/g, "").slice(0, 10);
                  setPhone(digitsOnly);
                  if (touched.phone) {
                    setErrors(
                      validate({ fullName, phone: digitsOnly, email })
                    );
                  }
                }}
                onBlur={() => handleBlur("phone")}
                aria-invalid={Boolean(touched.phone && errors.phone)}
                aria-describedby={
                  touched.phone && errors.phone
                    ? "patient-phone-error"
                    : undefined
                }
                className={`w-full rounded-r-xl border px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-colors ${
                  touched.phone && errors.phone
                    ? "border-rose-400 bg-rose-50/40 focus:ring-rose-200"
                    : "border-slate-200 bg-white focus:border-[#0D9488] focus:ring-teal-500/20"
                }`}
              />
            </div>
            {touched.phone && errors.phone && (
              <p
                id="patient-phone-error"
                className="text-xs text-rose-600 mt-1.5"
              >
                {errors.phone}
              </p>
            )}
          </div>

          {/* Email ID */}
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
              aria-describedby={
                touched.email && errors.email
                  ? "patient-email-error"
                  : undefined
              }
              className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-colors ${
                touched.email && errors.email
                  ? "border-rose-400 bg-rose-50/40 focus:ring-rose-200"
                  : "border-slate-200 bg-white focus:border-[#0D9488] focus:ring-teal-500/20"
              }`}
            />
            {touched.email && errors.email && (
              <p
                id="patient-email-error"
                className="text-xs text-rose-600 mt-1.5"
              >
                {errors.email}
              </p>
            )}
          </div>

          {/* Actions */}
          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              disabled={isSubmitting}
              className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:text-[#0F172A] hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-[#0D9488] hover:bg-[#0F766E] shadow-sm shadow-teal-900/15 transition-colors cursor-pointer disabled:opacity-80 min-w-[175px]"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Confirming…</span>
                </>
              ) : (
                <span>Confirm Appointment</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
