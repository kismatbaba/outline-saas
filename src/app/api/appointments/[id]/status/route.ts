import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/saas-auth";
import {
  DbAppointment,
  DbWhatsAppQueueItem,
  getServerDb,
} from "@/lib/server-db";
import { emitEvent } from "@/lib/flow-engine";
import {
  hasPostgres,
  pgCancelPendingQueueForAppointment,
  pgGetAppointmentWithPatient,
  pgListQueueItems,
  pgUpdateAppointmentStatus,
} from "@/lib/pg-db";

const VALID_STATUSES: DbAppointment["status"][] = [
  "scheduled",
  "completed",
  "cancelled",
  "no_show",
];

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || user.role !== "SUPER_ADMIN") {
    return NextResponse.json(
      {
        error:
          "403 Forbidden: Only SUPER_ADMIN can update appointment statuses.",
      },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  let body: { status?: string };

  try {
    body = (await request.json()) as { status?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const nextStatus = body.status as DbAppointment["status"];
  if (!VALID_STATUSES.includes(nextStatus)) {
    return NextResponse.json(
      {
        error: `Status must be one of: ${VALID_STATUSES.join(", ")}`,
      },
      { status: 400 }
    );
  }

  const usePg = hasPostgres();
  const db = getServerDb();

  let existing: DbAppointment | undefined;
  let patient:
    | {
        id: string;
        name: string;
        phone: string;
        email: string;
        referral_code: string;
      }
    | null
    | undefined;

  if (usePg) {
    const found = await pgGetAppointmentWithPatient(id);
    if (found) {
      existing = found.appointment;
      patient = found.patient;
    }
  } else {
    existing = db.appointments.get(id);
    patient = existing ? db.patients.get(existing.patient_id) : undefined;
  }

  if (!existing) {
    return NextResponse.json(
      { error: "Appointment not found." },
      { status: 404 }
    );
  }

  const updatedAppointment: DbAppointment = {
    ...existing,
    status: nextStatus,
  };

  if (usePg) {
    await pgUpdateAppointmentStatus(id, nextStatus);
  } else {
    db.appointments.set(id, updatedAppointment);
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  if (
    nextStatus === "completed" ||
    nextStatus === "no_show" ||
    nextStatus === "cancelled"
  ) {
    if (usePg) {
      await pgCancelPendingQueueForAppointment(id);
    } else {
      for (const [qId, item] of db.whatsappQueue.entries()) {
        if (item.appointment_id === id && item.status === "pending") {
          db.whatsappQueue.set(qId, {
            ...item,
            status: "cancelled",
          });
        }
      }
    }
  }

  let enqueued: DbWhatsAppQueueItem[] = [];

  if (
    patient &&
    (nextStatus === "completed" ||
      nextStatus === "no_show" ||
      nextStatus === "cancelled")
  ) {
    const targetEventKey =
      nextStatus === "completed"
        ? "appointment_completed"
        : nextStatus === "no_show"
          ? "no_show"
          : "cancelled";

    const execRes = await emitEvent(targetEventKey, {
      patientId: patient.id,
      appointmentId: id,
    });
    enqueued = execRes.queued;
  }

  const updatedQueue = usePg
    ? await pgListQueueItems(id)
    : Array.from(db.whatsappQueue.values()).filter(
        (q) => q.appointment_id === id
      );

  return NextResponse.json({
    appointment: updatedAppointment,
    enqueued,
    updatedQueue,
  });
}
