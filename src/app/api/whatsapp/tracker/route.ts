import { NextRequest, NextResponse } from "next/server";
import { DbWhatsAppQueueItem, getServerDb } from "@/lib/server-db";
import {
  hasPostgres,
  pgGetTrackerCampaigns,
  pgUpdateAppointmentDripNotes,
} from "@/lib/pg-db";

export interface TrackerCampaignGroup {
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
  steps: DbWhatsAppQueueItem[];
}

function buildInMemoryCampaignGroups(
  appointmentIdFilter?: string | null
): TrackerCampaignGroup[] {
  const db = getServerDb();
  const byAppt = new Map<string, DbWhatsAppQueueItem[]>();

  for (const item of db.whatsappQueue.values()) {
    if (appointmentIdFilter && item.appointment_id !== appointmentIdFilter) {
      continue;
    }
    const list = byAppt.get(item.appointment_id) ?? [];
    list.push(item);
    byAppt.set(item.appointment_id, list);
  }

  if (
    appointmentIdFilter &&
    !byAppt.has(appointmentIdFilter) &&
    db.appointments.has(appointmentIdFilter)
  ) {
    byAppt.set(appointmentIdFilter, []);
  }

  const groups: TrackerCampaignGroup[] = [];

  for (const [apptId, items] of byAppt.entries()) {
    const appt = db.appointments.get(apptId);
    const patient = appt ? db.patients.get(appt.patient_id) : undefined;
    const sortedSteps = [...items].sort((a, b) =>
      a.scheduled_at.localeCompare(b.scheduled_at)
    );

    groups.push({
      appointment_id: apptId,
      patient_id: appt?.patient_id ?? sortedSteps[0]?.patient_id ?? "",
      patient_name:
        patient?.name ?? sortedSteps[0]?.patient_name ?? "Patient",
      phone: patient?.phone ?? sortedSteps[0]?.phone ?? "",
      email: patient?.email ?? "",
      appointment_date: appt?.appointment_date ?? "",
      slot_time: appt?.slot_time ?? "",
      appointment_status: appt?.status ?? "scheduled",
      drip_notes: appt?.drip_notes ?? "",
      summary: {
        sentCount: sortedSteps.filter((s) => s.status === "sent").length,
        pendingCount: sortedSteps.filter((s) => s.status === "pending").length,
        failedCount: sortedSteps.filter((s) => s.status === "failed").length,
        cancelledCount: sortedSteps.filter(
          (s) => s.status === "cancelled"
        ).length,
      },
      steps: sortedSteps,
    });
  }

  return groups.sort((a, b) =>
    b.appointment_date.localeCompare(a.appointment_date)
  );
}

/**
 * GET /api/whatsapp/tracker?appointment_id=...
 */
export async function GET(request: NextRequest) {
  const appointmentId = request.nextUrl.searchParams.get("appointment_id");
  const campaigns = hasPostgres()
    ? await pgGetTrackerCampaigns(appointmentId)
    : buildInMemoryCampaignGroups(appointmentId);
  return NextResponse.json({
    campaigns,
    campaign: appointmentId ? (campaigns[0] ?? null) : null,
  });
}

/**
 * PATCH /api/whatsapp/tracker — Save appointment-level drip_notes
 */
export async function PATCH(request: NextRequest) {
  let body: { appointment_id?: string; drip_notes?: string };
  try {
    body = (await request.json()) as {
      appointment_id?: string;
      drip_notes?: string;
    };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const apptId = body.appointment_id;
  const dripNotes = body.drip_notes?.trim() ?? "";

  if (!apptId) {
    return NextResponse.json(
      { error: "appointment_id is required." },
      { status: 400 }
    );
  }

  if (hasPostgres()) {
    const ok = await pgUpdateAppointmentDripNotes(apptId, dripNotes);
    if (!ok) {
      return NextResponse.json(
        { error: "Appointment not found." },
        { status: 404 }
      );
    }
    return NextResponse.json({
      ok: true,
      appointment_id: apptId,
      drip_notes: dripNotes,
    });
  }

  const db = getServerDb();
  const appt = db.appointments.get(apptId);
  if (!appt) {
    return NextResponse.json(
      { error: "Appointment not found." },
      { status: 404 }
    );
  }

  const updated = {
    ...appt,
    drip_notes: dripNotes,
  };
  db.appointments.set(appt.id, updated);

  return NextResponse.json({
    ok: true,
    appointment_id: appt.id,
    drip_notes: updated.drip_notes,
  });
}
