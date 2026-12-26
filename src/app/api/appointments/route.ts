import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, normalizeSaasRole } from "@/lib/saas-auth";
import { DbAppointment, getServerDb } from "@/lib/server-db";
import {
  hasPostgres,
  pgListAppointmentsWithPatients,
  pgPatchAppointment,
} from "@/lib/pg-db";

/**
 * GET /api/appointments — List appointments scoped strictly to the authenticated workspace
 */
export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  if (hasPostgres()) {
    const requestedWsId = request.nextUrl.searchParams.get("workspaceId")?.trim();
    const isSuperAdmin = normalizeSaasRole(user.role) === "SUPER_ADMIN";
    if (!isSuperAdmin) {
      if (!user.workspace_id) {
        return NextResponse.json(
          { error: "403 Forbidden: No workspace assigned." },
          { status: 403 }
        );
      }
      if (requestedWsId && requestedWsId !== user.workspace_id) {
        return NextResponse.json(
          { error: "403 Forbidden: Cross-tenant access denied." },
          { status: 403 }
        );
      }
    }
    const workspaceId = isSuperAdmin
      ? requestedWsId || user.workspace_id || ""
      : (user.workspace_id as string);
    if (!workspaceId) {
      return NextResponse.json({ appointments: [] });
    }
    const appointments = await pgListAppointmentsWithPatients(workspaceId);
    return NextResponse.json(
      { appointments },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  }

  const db = getServerDb();
  const appointments = Array.from(db.appointments.values())
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((a) => {
      const p = db.patients.get(a.patient_id);
      const qItems = Array.from(db.whatsappQueue.values()).filter(
        (q) => q.appointment_id === a.id
      );
      return {
        id: a.id,
        patient_id: a.patient_id,
        appointment_date: a.appointment_date,
        slot_time: a.slot_time,
        status: a.status,
        treatment_reason: a.treatment_reason ?? "General Dental Consultation",
        notes: a.notes ?? "",
        drip_notes: a.drip_notes ?? "",
        created_at: a.created_at,
        patient_name: p?.name ?? "Patient",
        patient_phone: p?.phone ?? "",
        patient_email: p?.email ?? "",
        dripSummary: {
          sentCount: qItems.filter((q) => q.status === "sent").length,
          pendingCount: qItems.filter((q) => q.status === "pending").length,
          failedCount: qItems.filter((q) => q.status === "failed").length,
        },
      };
    });

  return NextResponse.json({ appointments });
}

/**
 * PATCH /api/appointments — Update notes, date/slot (reschedule), or status
 */
export async function PATCH(request: NextRequest) {
  let body: {
    id?: string;
    notes?: string;
    appointment_date?: string;
    slot_time?: string;
    status?: DbAppointment["status"];
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body.id) {
    return NextResponse.json({ error: "id is required." }, { status: 400 });
  }

  if (body.status !== undefined) {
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
  }

  if (hasPostgres()) {
    const ok = await pgPatchAppointment(body.id, {
      notes: body.notes,
      appointment_date: body.appointment_date,
      slot_time: body.slot_time,
      status: body.status,
    });
    if (!ok) {
      return NextResponse.json(
        { error: "Appointment not found." },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true });
  }

  const db = getServerDb();
  const existing = db.appointments.get(body.id);
  if (!existing) {
    return NextResponse.json(
      { error: "Appointment not found." },
      { status: 404 }
    );
  }
  db.appointments.set(body.id, {
    ...existing,
    notes: body.notes !== undefined ? body.notes : existing.notes,
    appointment_date: body.appointment_date ?? existing.appointment_date,
    slot_time: body.slot_time ?? existing.slot_time,
    status: body.status ?? existing.status,
  });

  return NextResponse.json({ ok: true });
}
