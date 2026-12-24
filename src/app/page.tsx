"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  Award,
  CheckCircle2,
  Clock,
  ExternalLink,
  Lock,
  Mail,
  MapPin,
  RotateCcw,
  ShieldCheck,
  Star,
  X,
} from "lucide-react";
import { CalendarView } from "@/components/CalendarView";
import { DaySlotsModal } from "@/components/DaySlotsModal";
import {
  BookingRecord,
  TimeSlot,
  formatDisplayDate,
  getBlockedSlotsServerSnapshot,
  getBlockedSlotsSnapshot,
  getBookingsServerSnapshot,
  getBookingsSnapshot,
  getDateOverridesServerSnapshot,
  getDateOverridesSnapshot,
  getMergedHolidaysServerSnapshot,
  getMergedHolidaysSnapshot,
  getSlotsForDate,
  getWeeklyScheduleServerSnapshot,
  getWeeklyScheduleSnapshot,
  resetUserBookings,
  saveUserBooking,
  subscribeToStore,
} from "@/lib/slots";

const DEFAULT_YEAR = 2027;
const DEFAULT_MONTH_INDEX = 0; // January

export default function HomePage() {
  const [year, setYear] = useState(DEFAULT_YEAR);
  const [monthIndex, setMonthIndex] = useState(DEFAULT_MONTH_INDEX);
  const [modalDate, setModalDate] = useState<string | null>(null);

  const userBookings = useSyncExternalStore(
    subscribeToStore,
    getBookingsSnapshot,
    getBookingsServerSnapshot
  );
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

  const [confirmedBanner, setConfirmedBanner] = useState<{
    dateDisplay: string;
    slotLabel: string;
  } | null>(null);
  const [resetFeedback, setResetFeedback] = useState(false);

  const activeDaySlots = useMemo(() => {
    if (!modalDate) return [];
    return getSlotsForDate(modalDate, weeklySchedule, dateOverrides);
  }, [modalDate, weeklySchedule, dateOverrides]);

  const userBookedSlotIds = useMemo(() => {
    const ids = new Set<string>();
    if (!modalDate) return ids;
    for (const booking of userBookings) {
      if (booking.dateKey === modalDate && booking.status !== "Cancelled") {
        ids.add(booking.slotId);
      }
    }
    return ids;
  }, [userBookings, modalDate]);

  const blockedSlotIds = useMemo(() => {
    if (!modalDate) return new Set<string>();
    return new Set(blockedSlotsMap[modalDate] ?? []);
  }, [blockedSlotsMap, modalDate]);

  const handlePrevMonth = () => {
    let nextYear = year;
    let nextMonth = monthIndex - 1;
    if (nextMonth < 0) {
      nextMonth = 11;
      nextYear -= 1;
    }
    setYear(nextYear);
    setMonthIndex(nextMonth);
  };

  const handleNextMonth = () => {
    let nextYear = year;
    let nextMonth = monthIndex + 1;
    if (nextMonth > 11) {
      nextMonth = 0;
      nextYear += 1;
    }
    setYear(nextYear);
    setMonthIndex(nextMonth);
  };

  const handleResetToDefaultMonth = () => {
    setYear(DEFAULT_YEAR);
    setMonthIndex(DEFAULT_MONTH_INDEX);
  };

  const handleConfirmBooking = async (data: {
    slot: TimeSlot;
    fullName: string;
    phone: string;
    email: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!modalDate) return { ok: false, error: "No date selected." };

    const res = await fetch("/api/book", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: data.fullName,
        phone: data.phone,
        email: data.email,
        date: modalDate,
        slotTime: data.slot.label,
      }),
    });

    const json = (await res.json()) as {
      appointment?: { id?: string };
      error?: string;
    };

    if (!res.ok) {
      return {
        ok: false,
        error: json.error ?? "Failed to book appointment.",
      };
    }

    const newBooking: BookingRecord = {
      id: json.appointment?.id ?? `${modalDate}-${data.slot.id}-${Date.now()}`,
      dateKey: modalDate,
      slotId: data.slot.id,
      slotLabel: data.slot.label,
      fullName: data.fullName,
      phone: data.phone,
      email: data.email,
      status: "Scheduled",
      source: "Online",
      createdAt: new Date().toISOString(),
    };

    saveUserBooking(newBooking);
    const bookedDate = modalDate;
    setModalDate(null);
    setConfirmedBanner({
      dateDisplay: formatDisplayDate(bookedDate),
      slotLabel: data.slot.label,
    });
    return { ok: true };
  };

  const handleResetDemo = () => {
    resetUserBookings();
    setResetFeedback(true);
    window.setTimeout(() => setResetFeedback(false), 2500);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-[#0F172A]">
      {/* Compact Header */}
      <header className="bg-white border-b border-slate-200/80 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/logo.png"
              alt="Bhatnagar Multi Speciality Dental Clinic"
              className="h-10 sm:h-11 w-auto object-contain"
            />
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* 1 & 2. Above-the-Fold 2-Column Split Layout: Hook + Video (Left) | Live Calendar (Right) */}
        <section
          id="booking-calendar"
          className="bg-gradient-to-b from-white to-[#FAFAFA] border-b border-slate-200/70 scroll-mt-16"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-7 sm:py-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Column: Single Trust Badge + Hook + Animated Video */}
              <div className="lg:col-span-7 space-y-5">
                <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-amber-50/90 text-amber-900 border border-amber-200/80">
                  <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500 shrink-0" />
                  <span>
                    Most Loved Dental Clinic of Indore · ⭐ 4.9 (420+ Google
                    Reviews)
                  </span>
                </span>

                <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-[#0F172A] leading-[1.14]">
                  Still Hiding Your Smile? Fix It{" "}
                  <span className="text-[#0049C2]">Without the Pain.</span>
                </h1>

                <p className="text-sm sm:text-base text-[#64748B] max-w-2xl leading-relaxed">
                  Indore’s most loved dental &amp; implant center—led by{" "}
                  <span className="font-semibold text-[#0F172A]">
                    Dr. Nikita Bhatnagar (MDS – Gold Medalist)
                  </span>
                  —helping you walk out smiling with painless implants,
                  aligners, and laser dentistry.
                </p>

                {/* Placeholder animated dentistry explainer — swap video ID anytime */}
                <div className="rounded-2xl shadow-lg border border-slate-200 overflow-hidden aspect-video bg-slate-900">
                  <iframe
                    title="Painless Dental & Implant Care Explainer"
                    src="https://www.youtube.com/embed/hK9_iK5hS2A?rel=0&modestbranding=1"
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    loading="lazy"
                  />
                </div>
              </div>

              {/* Right Column: Live Booking Calendar */}
              <div className="lg:col-span-5 space-y-4">
                <div className="lg:pt-1">
                  <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#0F172A]">
                    Schedule Your Visit
                  </h2>
                  <p className="text-sm text-[#64748B] mt-1">
                    Click any available date below to view open consultation
                    slots
                  </p>
                </div>

                {confirmedBanner && (
                  <div
                    role="status"
                    className="rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3.5 flex items-start justify-between gap-3 text-emerald-950 shadow-xs"
                  >
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                      <p className="text-sm leading-relaxed">
                        Appointment confirmed for{" "}
                        <span className="font-semibold">
                          {confirmedBanner.dateDisplay}
                        </span>{" "}
                        at{" "}
                        <span className="font-semibold whitespace-nowrap">
                          {confirmedBanner.slotLabel}
                        </span>
                        . You will receive a confirmation on WhatsApp shortly.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setConfirmedBanner(null)}
                      aria-label="Dismiss confirmation"
                      className="p-1 rounded-lg text-emerald-700 hover:bg-emerald-100 transition-colors cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <CalendarView
                  year={year}
                  monthIndex={monthIndex}
                  selectedDate={modalDate ?? ""}
                  holidaysMap={holidaysMap}
                  onSelectDate={setModalDate}
                  onPrevMonth={handlePrevMonth}
                  onNextMonth={handleNextMonth}
                  onResetToDefaultMonth={handleResetToDefaultMonth}
                />
              </div>
            </div>
          </div>
        </section>

        {/* 3. About the Doctor Brief */}
        <section
          id="about-doctor"
          className="bg-white border-t border-slate-200/70 py-12 sm:py-16"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-12 items-center">
              {/* Left: Doctor Bio */}
              <div className="md:col-span-7 space-y-5">
                <div>
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A] leading-snug">
                    Reliable, Caring, and{" "}
                    <span className="text-[#0049C2]">Expert Dentistry</span>
                  </h2>
                </div>

                <p className="text-sm sm:text-[15px] text-[#475569] leading-relaxed">
                  <span className="font-semibold text-[#0F172A]">
                    Dr. Nikita Bhatnagar
                  </span>{" "}
                  — MDS (Oral Pathology &amp; Microbiology),{" "}
                  <span className="font-semibold text-[#0049C2]">
                    Gold Medalist
                  </span>
                  , Implantologist; former observer at Tata Memorial Hospital,
                  Mumbai; previously worked as associate{" "}
                  <span className="font-semibold text-[#0049C2]">
                    celebrity dental surgeon
                  </span>{" "}
                  in Mumbai. Practicing in Indore since 2021 in a polyclinic
                  setup, she specializes in dental veneers, cosmetic smile
                  design, and full-mouth Implantology. Skilled in AERB-compliant
                  minimal-exposure radiography and advanced systems like Laser
                  Dentistry, she is committed to delivering precision-driven,
                  patient-centric dental care.
                </p>

                <div className="flex flex-wrap gap-2 pt-1">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-blue-50 text-[#0049C2] border border-blue-200/70">
                    <Award className="w-3.5 h-3.5" />
                    MDS · Gold Medalist
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-slate-100 text-[#0F172A]">
                    Tata Memorial Hospital Observer
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-slate-100 text-[#0F172A]">
                    Implantology &amp; Laser Dentistry
                  </span>
                </div>
              </div>

              {/* Right: Doctor Portrait */}
              <div className="md:col-span-5">
                <div className="rounded-2xl overflow-hidden border border-slate-200/80 shadow-[0_8px_30px_rgba(15,23,42,0.06)] bg-slate-50">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/dr-nikita.png"
                    alt="Dr. Nikita Bhatnagar — MDS Gold Medalist, Implantologist"
                    className="w-full h-[360px] sm:h-[400px] object-cover object-top"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* 4. Footer with Google Map Location */}
      <footer className="border-t border-slate-200/80 bg-[#FAFAFA]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-12">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
            {/* Clinic Details */}
            <div className="md:col-span-5 space-y-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/logo.png"
                alt="Bhatnagar Multi Speciality Dental Clinic"
                className="h-10 w-auto object-contain"
              />
              <p className="text-xs sm:text-sm text-[#64748B] leading-relaxed">
                Precision-driven, ethical dental &amp; implant care in a warm,
                patient-centric environment.
              </p>

              <div className="space-y-2.5 text-xs sm:text-sm text-[#0F172A]">
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-[#0049C2] shrink-0 mt-0.5" />
                  <span>
                    Bhatnagar&apos;s Multispeciality Dental Clinic, Near
                    Christian Eminent School, Indore, Madhya Pradesh
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Mail className="w-4 h-4 text-[#0049C2] shrink-0" />
                  <a
                    href="mailto:nikitabhatnagar2229@gmail.com"
                    className="hover:text-[#0049C2] transition-colors"
                  >
                    nikitabhatnagar2229@gmail.com
                  </a>
                </div>
                <div className="flex items-center gap-2.5">
                  <Clock className="w-4 h-4 text-[#0049C2] shrink-0" />
                  <span>Mon – Sat · 11:00 AM – 8:00 PM (Sunday Closed)</span>
                </div>
              </div>

              <div className="pt-1">
                <a
                  href="https://www.google.com/maps/search/?api=1&query=Bhatnagar's+multispeciality+dental+clinic+Indore"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0049C2] hover:text-[#003B9E] transition-colors"
                >
                  <span>Open in Google Maps</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            {/* Embedded Google Map */}
            <div className="md:col-span-7">
              <div className="rounded-2xl overflow-hidden border border-slate-200/90 bg-white shadow-xs h-[220px] sm:h-[240px]">
                <iframe
                  title="Bhatnagar Multispeciality Dental Clinic — Google Maps Location"
                  src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3679.8199811529516!2d75.88855649999999!3d22.734931500000002!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3962fd11bde54515%3A0x607cbbccb96d4ad2!2sBhatnagar's%20multispeciality%20dental%20clinic!5e0!3m2!1sen!2sin!4v1753880409634!5m2!1sen!2sin"
                  className="w-full h-full border-0"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  allowFullScreen
                />
              </div>
            </div>
          </div>

          {/* Bottom Bar */}
          <div className="mt-8 pt-5 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-3 text-xs text-[#64748B]">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#0049C2]" />
              <span>
                Bhatnagar Multispeciality Dental Clinic · Indore · Interactive
                Booking Demo
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              {resetFeedback && (
                <span className="text-[#0049C2] font-medium">
                  Demo data reset
                </span>
              )}
              <button
                type="button"
                onClick={handleResetDemo}
                className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-[#0F172A] px-2.5 py-1 rounded-lg hover:bg-slate-200/60 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Demo Data</span>
              </button>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <Link
                href="/admin"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#0049C2] px-2.5 py-1 rounded-lg hover:bg-blue-50/70 transition-colors"
              >
                <Lock className="w-3 h-3" />
                <span>Doctor / Admin Portal</span>
              </Link>
            </div>
          </div>
        </div>
      </footer>

      {/* Day Slots + Booking Form Popup Modal */}
      <DaySlotsModal
        dateKey={modalDate}
        slots={activeDaySlots}
        holidaysMap={holidaysMap}
        bookedSlotIds={userBookedSlotIds}
        blockedSlotIds={blockedSlotIds}
        userBookedSlotIds={userBookedSlotIds}
        onClose={() => setModalDate(null)}
        onConfirmBooking={handleConfirmBooking}
      />
    </div>
  );
}
