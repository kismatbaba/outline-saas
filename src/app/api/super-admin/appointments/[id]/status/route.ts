import { NextRequest, NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/saas-auth";
import { emitEvent } from "@/lib/flow-engine";
import {
  hasPostgres,
  pgCancelPendingQueueForAppointment,
  pgInsertAuditLog,
  pgSuperAdminUpdateAppointmentStatus,
} from "@/lib/pg-db";

interface UpdateStatusBody {
  status?: string;
  serviceName?: string;
  paymentAmount?: number | string | null;
  note?: string;
}

/**
 * PATCH /api/super-admin/appointments/[id]/status
 * Strictly locked to role === 'SUPER_ADMIN'.
 * Saves status change + audit log and emits `status:<KEY>` to trigger WhatsApp flows.
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  let body: UpdateStatusBody;
  try {
    body = (await request.json()) as UpdateStatusBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const newStatus = body.status?.trim();
  if (!newStatus) {
    return NextResponse.json(
      { error: "status is required." },
      { status: 400 }
    );
  }

  const paymentAmount =
    body.paymentAmount !== undefined &&
    body.paymentAmount !== null &&
    body.paymentAmount !== ""
      ? Number(body.paymentAmount)
      : null;

  if (!hasPostgres()) {
    return NextResponse.json(
      { error: "Database connection required." },
      { status: 500 }
    );
  }

  const updated = await pgSuperAdminUpdateAppointmentStatus({
    appointmentId: id,
    newStatus,
    serviceName: body.serviceName?.trim() || null,
    paymentAmount: Number.isFinite(paymentAmount) ? paymentAmount : null,
    note: body.note?.trim() || null,
    changedByUserId: auth.user.id,
    changedByEmail: auth.user.email,
  });

  if (!updated) {
    return NextResponse.json(
      { error: "Appointment not found." },
      { status: 404 }
    );
  }

  // Cancel pending pre-visit reminders & active drip sessions on terminal statuses
  const upperStatus = newStatus.toUpperCase();
  if (
    upperStatus === "NO_SHOW" ||
    upperStatus === "CANCELLED" ||
    upperStatus === "VISITED_PURCHASED" ||
    upperStatus === "VISITED_NO_PURCHASE" ||
    upperStatus === "COMPLETED" ||
    upperStatus === "CONVERTED" ||
    upperStatus === "LOST" ||
    upperStatus === "CLOSED" ||
    upperStatus === "DO_NOT_DISTURB"
  ) {
    await pgCancelPendingQueueForAppointment(id);
  }

  await pgInsertAuditLog({
    actorUserId: auth.user.id,
    actorName: auth.user.name || auth.user.email,
    actorRole: auth.user.role,
    workspaceId: updated.workspaceId,
    action: "STATUS_CHANGED",
    entityType: "APPOINTMENT",
    entityId: id,
    summary: `Changed appointment ${id} status from ${updated.oldStatus} → ${newStatus}`,
    metadata: {
      before: { status: updated.oldStatus },
      after: {
        status: newStatus,
        serviceName: body.serviceName?.trim() || null,
        paymentAmount,
        note: body.note?.trim() || null,
      },
    },
  });

  // Emit status:<KEY> event (plus legacy aliases if applicable)
  const eventKey = `status:${newStatus}`;
  const execResult = await emitEvent(eventKey, {
    patientId: updated.patientId,
    appointmentId: id,
    payload: {
      workspaceId: updated.workspaceId,
      oldStatus: updated.oldStatus,
      newStatus,
      serviceName: body.serviceName?.trim() || null,
      paymentAmount,
      note: body.note?.trim() || null,
    },
  });

  return NextResponse.json({
    ok: true,
    ...updated,
    emittedEvent: eventKey,
    queuedCount: execResult.queued.length,
    queued: execResult.queued,
  });
}
