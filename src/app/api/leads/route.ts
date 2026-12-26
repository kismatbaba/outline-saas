import { NextRequest, NextResponse } from "next/server";
import {
  hasPostgres,
  pgCreateFrontendCalendarBooking,
  pgInsertAuditLog,
} from "@/lib/pg-db";
import { emitEvent } from "@/lib/flow-engine";

export async function POST(request: NextRequest) {
  let body: {
    name?: string;
    phone?: string;
    email?: string;
    service?: string;
    date?: string;
    timeSlot?: string;
    note?: string;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const name = body.name?.trim() ?? "";
  const phoneDigits = (body.phone ?? "").replace(/\D/g, "");
  const date = body.date?.trim() ?? "";

  if (!name) {
    return NextResponse.json(
      { error: "Full Name is required." },
      { status: 400 }
    );
  }
  if (phoneDigits.length < 8) {
    return NextResponse.json(
      { error: "Valid WhatsApp Number is required." },
      { status: 400 }
    );
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json(
      { error: "Please select a valid date." },
      { status: 400 }
    );
  }

  if (!hasPostgres()) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured." },
      { status: 503 }
    );
  }

  try {
    const booking = await pgCreateFrontendCalendarBooking({
      workspaceSlug: "the-outline",
      name,
      phone: body.phone ?? "",
      email: body.email,
      service: body.service,
      date,
      timeSlot: body.timeSlot,
      note: body.note,
    });

    let flowResult: {
      matchedFlowsCount: number;
      queuedCount: number;
      matchedFlows?: Array<{ id: string; name: string; published: boolean }>;
      error?: string;
    } = { matchedFlowsCount: 0, queuedCount: 0 };

    try {
      const exec = await emitEvent("status:APPOINTMENT_BOOKED", {
        patientId: booking.patientId,
        appointmentId: booking.appointmentId,
        payload: {
          workspaceId: booking.workspaceId,
          event: "status:APPOINTMENT_BOOKED",
          contactId: booking.patientId,
          phone: body.phone ?? "",
          name,
          email: body.email ?? "",
          appointmentDate: booking.date,
          timeSlot: booking.timeSlot,
        },
      });
      flowResult = {
        matchedFlowsCount: exec.matchedFlowsCount ?? 0,
        queuedCount: exec.queued.length,
        matchedFlows: exec.matchedFlows ?? [],
      };
    } catch (flowErr) {
      flowResult.error =
        flowErr instanceof Error ? flowErr.message : String(flowErr);
    }

    const matchedLabel =
      flowResult.matchedFlows && flowResult.matchedFlows.length > 0
        ? ` [${flowResult.matchedFlows.map((f) => `${f.name} (${f.id})`).join(", ")}]`
        : "";

    await pgInsertAuditLog({
      actorUserId: booking.patientId,
      actorName: name,
      actorRole: "LEAD",
      workspaceId: booking.workspaceId,
      action: "FLOW_EVENT_EMITTED",
      entityType: "FLOW",
      entityId: booking.appointmentId,
      summary: `Emitted status:APPOINTMENT_BOOKED — ${
        flowResult.matchedFlowsCount > 0
          ? `matched ${flowResult.matchedFlowsCount} flow(s)${matchedLabel}, processed ${flowResult.queuedCount} message(s)`
          : "no active matching flow"
      }${flowResult.error ? ` (error: ${flowResult.error})` : ""}`,
      metadata: {
        event: "status:APPOINTMENT_BOOKED",
        ...flowResult,
      },
    }).catch(() => {});

    return NextResponse.json(
      {
        ok: true,
        booking,
        flowTriggered: flowResult.matchedFlowsCount > 0,
        flowResult,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unable to confirm booking right now.",
      },
      { status: 500 }
    );
  }
}
