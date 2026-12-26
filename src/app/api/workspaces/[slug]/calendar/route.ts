import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, normalizeSaasRole } from "@/lib/saas-auth";
import {
  hasPostgres,
  pgGetWorkspaceBySlug,
  pgGetWorkspaceCalendarMonth,
  pgInsertAuditLog,
  pgScheduleLeadsOnDate,
  pgSearchWorkspaceLeadsForCalendar,
  pgUnassignLeadFromDate,
} from "@/lib/pg-db";
import { emitEvent } from "@/lib/flow-engine";

async function authorizeWorkspaceAccess(slug: string) {
  const user = await getSessionUser();
  if (!user) {
    return {
      error: NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      ),
    };
  }
  if (!hasPostgres()) {
    return {
      error: NextResponse.json(
        { error: "DATABASE_URL is not configured." },
        { status: 503 }
      ),
    };
  }

  const workspace = await pgGetWorkspaceBySlug(slug);
  if (!workspace) {
    return {
      error: NextResponse.json(
        { error: "Workspace not found." },
        { status: 404 }
      ),
    };
  }

  const role = normalizeSaasRole(user.role);
  if (role !== "SUPER_ADMIN" && user.workspace_id !== workspace.id) {
    return {
      error: NextResponse.json(
        { error: "403 Forbidden: Access denied for this workspace." },
        { status: 403 }
      ),
    };
  }

  return { user, workspace };
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const auth = await authorizeWorkspaceAccess(slug);
  if ("error" in auth) return auth.error;

  const search = request.nextUrl.searchParams.get("search");
  if (search !== null) {
    const leads = await pgSearchWorkspaceLeadsForCalendar(
      auth.workspace.id,
      search
    );
    return NextResponse.json(
      { ok: true, leads },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  }

  const now = new Date();
  const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const month = request.nextUrl.searchParams.get("month")?.trim() || defaultMonth;
  if (!/^\d{4}-\d{2}$/.test(month)) {
    return NextResponse.json(
      { error: "Invalid month format. Expected YYYY-MM." },
      { status: 400 }
    );
  }

  const data = await pgGetWorkspaceCalendarMonth(auth.workspace.id, month);
  return NextResponse.json(
    {
      ok: true,
      month,
      workspace: {
        id: auth.workspace.id,
        name: auth.workspace.name,
        slug: auth.workspace.slug,
      },
      ...data,
    },
    { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
  );
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const auth = await authorizeWorkspaceAccess(slug);
  if ("error" in auth) return auth.error;

  let body: {
    date?: string;
    leadIds?: string[];
    quickAdd?: { name: string; phone: string; email?: string };
    timeSlot?: string;
    status?: string;
    note?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const date = body.date?.trim() ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json(
      { error: "Valid date (YYYY-MM-DD) is required." },
      { status: 400 }
    );
  }

  const hasIds = Array.isArray(body.leadIds) && body.leadIds.length > 0;
  const hasQuickAdd = Boolean(body.quickAdd?.name?.trim() && body.quickAdd?.phone?.trim());
  if (!hasIds && !hasQuickAdd) {
    return NextResponse.json(
      { error: "Select at least one lead or enter a Quick Add lead." },
      { status: 400 }
    );
  }

  try {
    const result = await pgScheduleLeadsOnDate({
      workspaceId: auth.workspace.id,
      date,
      leadIds: body.leadIds,
      quickAdd: body.quickAdd,
      timeSlot: body.timeSlot,
      status: body.status,
      note: body.note,
      actor: {
        id: auth.user.id,
        name: auth.user.name,
        email: auth.user.email,
        role: auth.user.role,
      },
    });

    const effectiveStatusKey = (body.status?.trim() || "APPOINTMENT_BOOKED")
      .toUpperCase()
      .replace(/^STATUS:/, "");
    const eventName = `status:${effectiveStatusKey}`;

    for (const appt of result.scheduledAppointments) {
      let matchedFlowsCount = 0;
      let queuedCount = 0;
      let matchedFlows: Array<{ id: string; name: string; published: boolean }> =
        [];
      let flowErrMsg: string | undefined;
      try {
        const exec = await emitEvent(eventName, {
          patientId: appt.patientId,
          appointmentId: appt.appointmentId,
          payload: {
            workspaceId: auth.workspace.id,
            event: eventName,
            contactId: appt.patientId,
            phone: appt.phone,
            name: appt.name,
            email: appt.email,
            appointmentDate: date,
            timeSlot: body.timeSlot || "10:00 AM",
          },
        });
        matchedFlowsCount = exec.matchedFlowsCount ?? 0;
        queuedCount = exec.queued.length;
        matchedFlows = exec.matchedFlows ?? [];
      } catch (flowErr) {
        flowErrMsg =
          flowErr instanceof Error ? flowErr.message : String(flowErr);
      }

      const matchedLabel =
        matchedFlows.length > 0
          ? ` [${matchedFlows.map((f) => `${f.name} (${f.id})`).join(", ")}]`
          : "";

      await pgInsertAuditLog({
        actorUserId: auth.user.id,
        actorName: auth.user.name || auth.user.email,
        actorRole: auth.user.role,
        workspaceId: auth.workspace.id,
        action: "FLOW_EVENT_EMITTED",
        entityType: "FLOW",
        entityId: appt.appointmentId,
        summary: `Emitted ${eventName} for ${appt.name} — ${
          matchedFlowsCount > 0
            ? `matched ${matchedFlowsCount} flow(s)${matchedLabel}, processed ${queuedCount} message(s)`
            : "no active matching flow"
        }${flowErrMsg ? ` (error: ${flowErrMsg})` : ""}`,
        metadata: {
          event: eventName,
          matchedFlowsCount,
          matchedFlows,
          queuedCount,
          error: flowErrMsg ?? null,
        },
      }).catch(() => {});
    }

    return NextResponse.json({ ok: true, ...result }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to schedule leads.",
      },
      { status: 400 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const auth = await authorizeWorkspaceAccess(slug);
  if ("error" in auth) return auth.error;

  const appointmentId =
    request.nextUrl.searchParams.get("appointmentId")?.trim() ?? "";
  if (!appointmentId) {
    return NextResponse.json(
      { error: "appointmentId is required." },
      { status: 400 }
    );
  }

  const removed = await pgUnassignLeadFromDate({
    workspaceId: auth.workspace.id,
    appointmentId,
    actor: {
      id: auth.user.id,
      name: auth.user.name,
      email: auth.user.email,
      role: auth.user.role,
    },
  });

  if (!removed) {
    return NextResponse.json(
      { error: "Scheduled entry not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true });
}
