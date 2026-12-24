import { NextRequest, NextResponse } from "next/server";
import {
  DbAppointment,
  getServerDb,
  getServerSlotsForDate,
  upsertPatient,
} from "@/lib/server-db";
import { emitEvent } from "@/lib/flow-engine";
import {
  hasPostgres,
  pgInsertAppointment,
  pgInsertAuditLog,
  pgIsSlotBooked,
  pgUpsertPatient,
} from "@/lib/pg-db";
import { normalizeWhatsAppPhone } from "@/lib/whatsapp";

interface BookRequestBody {
  workspaceSlug?: string;
  workspaceId?: string;
  name?: string;
  phone?: string;
  email?: string;
  date?: string;
  slotTime?: string;
  treatmentReason?: string;
  referredByCode?: string;
  customFields?: Record<string, unknown>;
}

export async function POST(request: NextRequest) {
  let body: BookRequestBody;
  try {
    body = (await request.json()) as BookRequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const name = body.name?.trim() ?? "";
  const normalizedPhone = normalizeWhatsAppPhone(body.phone ?? "");
  const email = body.email?.trim() ?? "";
  const date = body.date?.trim() ?? "";
  const slotTime = body.slotTime?.trim() ?? "";
  const treatmentReason =
    body.treatmentReason?.trim() || "General Dental Consultation";
  const referredByCode = body.referredByCode?.trim() || null;

  if (name.length < 2) {
    return NextResponse.json(
      { error: "Valid patient name is required." },
      { status: 400 }
    );
  }
  if (!/^91\d{10}$/.test(normalizedPhone)) {
    return NextResponse.json(
      { error: "Valid 10-digit Indian mobile number is required." },
      { status: 400 }
    );
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json(
      { error: "Valid email address is required." },
      { status: 400 }
    );
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json(
      { error: "Date must be in YYYY-MM-DD format." },
      { status: 400 }
    );
  }
  if (!slotTime) {
    return NextResponse.json(
      { error: "slotTime is required." },
      { status: 400 }
    );
  }

  const dayInfo = getServerSlotsForDate(date);
  if (dayInfo.status === "sunday") {
    return NextResponse.json(
      { error: "Clinic is closed on Sundays." },
      { status: 400 }
    );
  }
  if (dayInfo.status === "holiday") {
    return NextResponse.json(
      { error: `Clinic is closed for ${dayInfo.holidayName}.` },
      { status: 400 }
    );
  }

  const usePg = hasPostgres();
  if (usePg) {
    const alreadyBooked = await pgIsSlotBooked(date, slotTime);
    if (alreadyBooked) {
      return NextResponse.json(
        { error: "Selected slot is already booked." },
        { status: 409 }
      );
    }
  } else {
    const targetSlot = dayInfo.slots.find((s) => s.label === slotTime);
    if (targetSlot && !targetSlot.available) {
      return NextResponse.json(
        { error: "Selected slot is already booked or blocked." },
        { status: 409 }
      );
    }
  }

  const db = getServerDb();
  const patient = usePg
    ? await pgUpsertPatient({ name, phone: normalizedPhone, email })
    : upsertPatient({ name, phone: normalizedPhone, email });

  const now = new Date().toISOString();
  const appointmentId = `appt_${date}_${Date.now()}`;

  const appointment: DbAppointment = {
    id: appointmentId,
    patient_id: patient.id,
    appointment_date: date,
    slot_time: slotTime,
    status: "scheduled",
    treatment_reason: treatmentReason,
    referred_by_code: referredByCode,
    notes: null,
    drip_notes: null,
    created_at: now,
  };

  if (usePg) {
    await pgInsertAppointment(appointment);
  } else {
    db.appointments.set(appointmentId, appointment);
  }

  if (referredByCode && db.referralCards.has(referredByCode)) {
    const card = db.referralCards.get(referredByCode)!;
    db.referralCards.set(referredByCode, {
      ...card,
      status: "converted",
      claimed_by_phone: normalizedPhone,
    });
  }

  if (usePg) {
    await pgInsertAuditLog({
      actorUserId: patient.id,
      actorName: patient.name,
      actorRole: "CUSTOMER",
      workspaceId: appointment.workspace_id ?? "ws_demo_clinic",
      action: "APPOINTMENT_BOOKED",
      entityType: "APPOINTMENT",
      entityId: appointmentId,
      summary: `Customer ${patient.name} booked appointment on ${date} (${slotTime})`,
      metadata: {
        before: null,
        after: { date, slotTime, treatmentReason, phone: patient.phone },
      },
    });
  }

  const execResult = await emitEvent("appointment_booked", {
    patientId: patient.id,
    appointmentId,
    payload: {
      date,
      slotTime,
      treatmentReason,
    },
  });

  return NextResponse.json(
    {
      appointment,
      patient,
      immediateMessages: execResult.queued.filter((q) => q.status === "sent"),
      queuedMessages: execResult.queued,
      sessionsUpdated: execResult.sessionsUpdated,
    },
    { status: 201 }
  );
}
