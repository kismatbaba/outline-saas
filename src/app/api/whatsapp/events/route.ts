import { NextRequest, NextResponse } from "next/server";
import { SYSTEM_FLOW_EVENTS, getServerDb } from "@/lib/server-db";
import {
  hasPostgres,
  pgCreateFlowEvent,
  pgDeleteFlowEvent,
  pgListFlowEvents,
} from "@/lib/pg-db";

/**
 * GET /api/whatsapp/events
 * Lists all system and custom flow events.
 */
export async function GET(request: NextRequest) {
  const workspaceId = request.nextUrl.searchParams.get("workspaceId") ?? "all";
  if (hasPostgres()) {
    const events = await pgListFlowEvents(workspaceId);
    return NextResponse.json({ events });
  }
  const db = getServerDb();
  if (db.flowEvents.size === 0) {
    const now = new Date().toISOString();
    for (const evt of SYSTEM_FLOW_EVENTS) {
      db.flowEvents.set(evt.key, { ...evt, created_at: now });
    }
  }
  return NextResponse.json({ events: Array.from(db.flowEvents.values()) });
}

/**
 * POST /api/whatsapp/events
 * Creates a new custom event in flow_events.
 */
export async function POST(request: NextRequest) {
  let body: { key?: string; label?: string; description?: string };
  try {
    body = (await request.json()) as {
      key?: string;
      label?: string;
      description?: string;
    };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const rawLabel = (body.label ?? "").trim();
  const rawKey = (body.key ?? rawLabel)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  if (!rawKey || rawKey.length < 2) {
    return NextResponse.json(
      { error: "Valid event key (snake_case) is required." },
      { status: 400 }
    );
  }

  const label = rawLabel || rawKey;

  if (hasPostgres()) {
    try {
      const created = await pgCreateFlowEvent({
        key: rawKey,
        label,
        description: body.description?.trim() || null,
      });
      const events = await pgListFlowEvents();
      return NextResponse.json({ ok: true, event: created, events });
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Failed to create custom event.",
        },
        { status: 409 }
      );
    }
  }

  const db = getServerDb();
  if (db.flowEvents.has(rawKey)) {
    return NextResponse.json(
      { error: `Event "${rawKey}" already exists.` },
      { status: 409 }
    );
  }

  const created = {
    id: `evt_${Date.now()}`,
    key: rawKey,
    label,
    description: body.description?.trim() || null,
    is_system: false,
    created_at: new Date().toISOString(),
  };
  db.flowEvents.set(rawKey, created);
  return NextResponse.json({
    ok: true,
    event: created,
    events: Array.from(db.flowEvents.values()),
  });
}

/**
 * DELETE /api/whatsapp/events?id=...
 * Deletes a custom (non-system) event.
 */
export async function DELETE(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "id is required." }, { status: 400 });
  }

  if (hasPostgres()) {
    await pgDeleteFlowEvent(id);
    const events = await pgListFlowEvents();
    return NextResponse.json({ ok: true, events });
  }

  const db = getServerDb();
  for (const [k, evt] of db.flowEvents.entries()) {
    if (evt.id === id && !evt.is_system) {
      db.flowEvents.delete(k);
    }
  }
  return NextResponse.json({
    ok: true,
    events: Array.from(db.flowEvents.values()),
  });
}
