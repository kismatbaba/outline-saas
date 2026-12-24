import { NextRequest, NextResponse } from "next/server";
import { getServerDb } from "@/lib/server-db";
import { hasPostgres, pgUpdateQueueNote } from "@/lib/pg-db";

/**
 * PATCH /api/whatsapp/queue/[id]/note — Save admin_note on a specific message row
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  let body: { admin_note?: string };

  try {
    body = (await request.json()) as { admin_note?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const note = body.admin_note?.trim() ?? "";

  if (hasPostgres()) {
    const updated = await pgUpdateQueueNote(id, note);
    if (!updated) {
      return NextResponse.json(
        { error: "Queue message not found." },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, item: updated });
  }

  const db = getServerDb();
  const item = db.whatsappQueue.get(id);
  if (!item) {
    return NextResponse.json(
      { error: "Queue message not found." },
      { status: 404 }
    );
  }

  const updated = {
    ...item,
    admin_note: note,
  };
  db.whatsappQueue.set(id, updated);

  return NextResponse.json({ ok: true, item: updated });
}
