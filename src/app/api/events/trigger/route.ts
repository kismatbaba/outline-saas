import { NextRequest, NextResponse } from "next/server";
import { emitEvent } from "@/lib/flow-engine";
import {
  hasPostgres,
  pgFindLatestAppointmentByPhone,
  pgFindPatientByPhone,
  pgGetAppointmentWithPatient,
  pgGetPatientById,
  pgUpsertPatient,
} from "@/lib/pg-db";
import { getServerDb, upsertPatient } from "@/lib/server-db";
import { normalizeWhatsAppPhone } from "@/lib/whatsapp";

interface TriggerEventBody {
  eventKey?: string;
  patientId?: string;
  appointmentId?: string;
  phone?: string;
  payload?: Record<string, unknown>;
  dryRun?: boolean;
}

/**
 * POST /api/events/trigger
 * Fires any system or custom event (e.g., appointment_booked, appointment_completed,
 * no_show, cancelled, or custom events) for a patient/appointment or test phone number.
 */
export async function POST(request: NextRequest) {
  let body: TriggerEventBody;
  try {
    body = (await request.json()) as TriggerEventBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const eventKey = body.eventKey?.trim();
  if (!eventKey) {
    return NextResponse.json(
      { error: "eventKey is required." },
      { status: 400 }
    );
  }

  const usePg = hasPostgres();
  const db = getServerDb();

  let patientId = body.patientId?.trim() || "";
  let appointmentId = body.appointmentId?.trim() || null;

  if (usePg) {
    if (appointmentId && !patientId) {
      const found = await pgGetAppointmentWithPatient(appointmentId);
      if (found?.patient) {
        patientId = found.patient.id;
      }
    }

    if (!patientId && body.phone?.trim()) {
      const normalized = normalizeWhatsAppPhone(body.phone);
      let pat = await pgFindPatientByPhone(normalized);
      if (!pat) {
        pat = await pgUpsertPatient({
          name: "Test Patient",
          phone: normalized,
          email: "test@clinic.local",
        });
      }
      patientId = pat.id;
    }

    if (patientId && !appointmentId) {
      const pat = await pgGetPatientById(patientId);
      if (pat) {
        const latest = await pgFindLatestAppointmentByPhone(pat.phone);
        if (latest) {
          appointmentId = latest.appointment.id;
        }
      }
    }
  } else {
    if (appointmentId && !patientId) {
      const appt = db.appointments.get(appointmentId);
      if (appt) patientId = appt.patient_id;
    }

    if (!patientId && body.phone?.trim()) {
      const normalized = normalizeWhatsAppPhone(body.phone);
      const existingId = db.patientsByPhone.get(normalized);
      const pat = existingId
        ? db.patients.get(existingId)!
        : upsertPatient({
            name: "Test Patient",
            phone: normalized,
            email: "test@clinic.local",
          });
      patientId = pat.id;
    }

    if (patientId && !appointmentId) {
      for (const appt of db.appointments.values()) {
        if (appt.patient_id === patientId) {
          appointmentId = appt.id;
          break;
        }
      }
    }
  }

  if (!patientId) {
    return NextResponse.json(
      { error: "Provide patientId, appointmentId, or a valid phone number." },
      { status: 400 }
    );
  }

  const result = await emitEvent(eventKey, {
    patientId,
    appointmentId,
    payload: body.payload,
  });

  const sentCount = result.queued.filter((q) => q.status === "sent").length;
  const pendingCount = result.queued.filter(
    (q) => q.status === "pending"
  ).length;
  const failedCount = result.queued.filter((q) => q.status === "failed").length;

  return NextResponse.json({
    ok: true,
    eventKey,
    patientId,
    appointmentId,
    queuedCount: result.queued.length,
    sentCount,
    pendingCount,
    failedCount,
    sessionsUpdated: result.sessionsUpdated,
    queued: result.queued,
  });
}
