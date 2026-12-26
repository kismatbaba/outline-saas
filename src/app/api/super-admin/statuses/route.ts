import { NextRequest, NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/saas-auth";
import {
  hasPostgres,
  pgCreateAppointmentStatus,
  pgDeleteAppointmentStatus,
  pgInsertAuditLog,
  pgListAppointmentStatuses,
} from "@/lib/pg-db";
import { SYSTEM_APPOINTMENT_STATUSES, StatusColor } from "@/lib/server-db";

const VALID_COLORS: StatusColor[] = [
  "blue",
  "emerald",
  "amber",
  "rose",
  "slate",
  "purple",
];

export async function GET(request: NextRequest) {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;

  const workspaceId = request.nextUrl.searchParams.get("workspaceId") ?? "all";

  if (!hasPostgres()) {
    const now = new Date().toISOString();
    return NextResponse.json({
      statuses: SYSTEM_APPOINTMENT_STATUSES.map((s) => ({
        ...s,
        created_at: now,
      })),
    });
  }

  const statuses = await pgListAppointmentStatuses(workspaceId);
  return NextResponse.json(
    { statuses },
    { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
  );
}

export async function POST(request: NextRequest) {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;

  let body: {
    workspaceId?: string;
    key?: string;
    label?: string;
    color?: string;
    description?: string;
  };
  try {
    body = (await request.json()) as {
      workspaceId?: string;
      key?: string;
      label?: string;
      color?: string;
      description?: string;
    };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const workspaceId = (body.workspaceId ?? "").trim();
  if (!workspaceId || workspaceId === "all") {
    return NextResponse.json(
      { error: "Please select a specific Workspace / Customer." },
      { status: 400 }
    );
  }

  const label = (body.label ?? "").trim();
  const key = (body.key ?? label)
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  if (!key || key.length < 2) {
    return NextResponse.json(
      { error: "Valid status key (UPPER_SNAKE_CASE) is required." },
      { status: 400 }
    );
  }

  const color: StatusColor = VALID_COLORS.includes(body.color as StatusColor)
    ? (body.color as StatusColor)
    : "blue";

  if (!hasPostgres()) {
    return NextResponse.json(
      { error: "Database connection required." },
      { status: 500 }
    );
  }

  try {
    const created = await pgCreateAppointmentStatus({
      workspaceId,
      key,
      label: label || key,
      color,
      description: body.description?.trim() || null,
    });
    await pgInsertAuditLog({
      actorUserId: auth.user.id,
      actorName: auth.user.name || auth.user.email,
      actorRole: auth.user.role,
      workspaceId,
      action: "CUSTOM_STATUS_CREATED",
      entityType: "STATUS",
      entityId: created.id,
      summary: `Created custom status "${created.label}" (status:${created.key})`,
      metadata: {
        before: null,
        after: { key: created.key, label: created.label, color: created.color },
      },
    });
    const statuses = await pgListAppointmentStatuses(workspaceId);
    return NextResponse.json({ ok: true, status: created, statuses });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to create appointment status.",
      },
      { status: 409 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;

  const id = request.nextUrl.searchParams.get("id");
  const workspaceId = request.nextUrl.searchParams.get("workspaceId");
  if (!id) {
    return NextResponse.json({ error: "id is required." }, { status: 400 });
  }

  if (!hasPostgres()) {
    return NextResponse.json(
      { error: "Database connection required." },
      { status: 500 }
    );
  }

  await pgDeleteAppointmentStatus(id, workspaceId);
  const statuses = await pgListAppointmentStatuses(workspaceId);
  return NextResponse.json({ ok: true, statuses });
}
