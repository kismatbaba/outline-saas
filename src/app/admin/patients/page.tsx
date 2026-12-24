"use client";

import { useEffect, useMemo, useState } from "react";
import { Calendar, Loader2, Mail, Phone, Search, X } from "lucide-react";
import { formatShortDate } from "@/lib/slots";
import { StatusBadge } from "@/components/admin/StatusBadge";
import type { AppointmentStatus } from "@/lib/slots";

interface PatientVisit {
  id: string;
  appointment_date: string;
  slot_time: string;
  status: string;
  treatment_reason: string;
  notes: string;
  drip_notes: string;
  created_at: string;
  dripSummary: {
    sentCount: number;
    pendingCount: number;
    failedCount: number;
  };
}

interface PatientSummary {
  id: string;
  name: string;
  phone: string;
  email: string;
  referral_code: string;
  created_at: string;
  last_visit_at: string | null;
  totalVisits: number;
  lastVisitDate: string;
  tags: string[];
  visits: PatientVisit[];
}

function toUiStatus(st: string): AppointmentStatus {
  if (st === "completed") return "Completed";
  if (st === "cancelled") return "Cancelled";
  if (st === "no_show") return "No-Show";
  return "Scheduled";
}

export default function AdminPatientsPage() {
  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(
    null
  );

  useEffect(() => {
    let active = true;
    fetch("/api/patients", { cache: "no-store" })
      .then((res) => res.json())
      .then((data: { patients?: PatientSummary[] }) => {
        if (active && Array.isArray(data.patients)) {
          setPatients(data.patients);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredPatients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.phone.includes(q) ||
        p.email.toLowerCase().includes(q)
    );
  }, [patients, searchQuery]);

  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) ?? null,
    [patients, selectedPatientId]
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#0F172A]">
          Patients Directory
        </h1>
        <p className="text-sm text-[#64748B] mt-0.5">
          Persisted in Neon Postgres · grouped by normalized WhatsApp phone
          number
        </p>
      </div>

      {/* Search */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            placeholder="Search patients by name, phone, or email..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-xl border border-slate-200 pl-10 pr-3.5 py-2 text-sm focus:outline-none focus:border-[#0049C2] focus:ring-2 focus:ring-blue-500/20"
          />
        </div>
      </div>

      {/* Patients Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                <th className="py-3 px-4 sm:px-5">Patient Name</th>
                <th className="py-3 px-4">WhatsApp Phone</th>
                <th className="py-3 px-4 hidden sm:table-cell">Email</th>
                <th className="py-3 px-4">Total Visits</th>
                <th className="py-3 px-4">Last Visit</th>
                <th className="py-3 px-4">Tags</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-10 text-center text-[#64748B] text-sm"
                  >
                    <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-[#0049C2]" />
                    Loading patients from database…
                  </td>
                </tr>
              ) : filteredPatients.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-10 text-center text-[#64748B] text-sm"
                  >
                    No patients found yet. Book an appointment to create a
                    patient record.
                  </td>
                </tr>
              ) : (
                filteredPatients.map((patient) => (
                  <tr
                    key={patient.id}
                    onClick={() => setSelectedPatientId(patient.id)}
                    className="hover:bg-blue-50/30 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-4 sm:px-5 font-semibold text-[#0F172A]">
                      {patient.name}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-[#0F172A]">
                      +{patient.phone.replace(/^\+/, "")}
                    </td>
                    <td className="py-3.5 px-4 hidden sm:table-cell text-xs text-[#64748B]">
                      {patient.email}
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-[#0F172A]">
                      {patient.totalVisits}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#64748B] whitespace-nowrap">
                      {formatShortDate(patient.lastVisitDate)}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap gap-1.5">
                        {patient.tags.map((tag) => (
                          <span
                            key={tag}
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                              tag === "VIP"
                                ? "bg-amber-50 text-amber-700 border-amber-200/80"
                                : tag === "Follow-Up"
                                  ? "bg-blue-50 text-[#0049C2] border-blue-200/80"
                                  : "bg-slate-100 text-slate-600 border-slate-200"
                            }`}
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Patient Visit History + Drip Campaign Status Drawer */}
      {selectedPatient && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px]"
            onClick={() => setSelectedPatientId(null)}
            aria-hidden="true"
          />
          <aside
            aria-label="Patient visit history"
            className="relative z-10 w-full max-w-md bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200/80 flex items-center justify-between gap-3 bg-[#FAFAFA]">
              <div>
                <h2 className="text-base font-semibold text-[#0F172A]">
                  {selectedPatient.name}
                </h2>
                <p className="text-xs text-[#64748B]">
                  {selectedPatient.totalVisits} recorded{" "}
                  {selectedPatient.totalVisits === 1 ? "visit" : "visits"} ·
                  Code: {selectedPatient.referral_code}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPatientId(null)}
                aria-label="Close patient drawer"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              <div className="rounded-xl border border-slate-200/80 p-4 space-y-2 bg-slate-50/50">
                <div className="flex items-center gap-2 text-sm text-[#0F172A]">
                  <Phone className="w-4 h-4 text-[#0049C2]" />
                  <span className="font-mono">
                    +{selectedPatient.phone.replace(/^\+/, "")}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-sm text-[#0F172A]">
                  <Mail className="w-4 h-4 text-[#0049C2]" />
                  <span>{selectedPatient.email}</span>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  Appointment History &amp; Drip Status
                </h3>
                {selectedPatient.visits.length === 0 ? (
                  <p className="text-xs text-[#64748B]">
                    No appointments recorded yet.
                  </p>
                ) : (
                  selectedPatient.visits.map((visit) => (
                    <div
                      key={visit.id}
                      className="rounded-xl border border-slate-200/80 p-4 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
                          <Calendar className="w-3.5 h-3.5 text-[#0049C2]" />
                          <span>{formatShortDate(visit.appointment_date)}</span>
                          <span className="text-slate-400">·</span>
                          <span className="text-[#64748B] font-normal">
                            {visit.slot_time}
                          </span>
                        </div>
                        <StatusBadge status={toUiStatus(visit.status)} />
                      </div>

                      <div className="flex items-center gap-2 text-[11px] font-semibold">
                        <span className="text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-full">
                          {visit.dripSummary.sentCount} Sent
                        </span>
                        <span className="text-amber-700 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-full">
                          {visit.dripSummary.pendingCount} Left
                        </span>
                        {visit.dripSummary.failedCount > 0 && (
                          <span className="text-rose-700 bg-rose-50 border border-rose-200/80 px-2 py-0.5 rounded-full">
                            {visit.dripSummary.failedCount} Failed
                          </span>
                        )}
                      </div>

                      {(visit.notes || visit.drip_notes) && (
                        <div className="text-xs text-[#64748B] bg-slate-50 rounded-lg p-2.5 border border-slate-100 space-y-1">
                          {visit.notes && <p>Doctor: {visit.notes}</p>}
                          {visit.drip_notes && (
                            <p>Campaign: {visit.drip_notes}</p>
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
