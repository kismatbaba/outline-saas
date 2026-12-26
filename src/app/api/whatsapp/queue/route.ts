import { NextRequest, NextResponse } from "next/server";
import { getServerDb } from "@/lib/server-db";
import { getSessionUser, normalizeSaasRole } from "@/lib/saas-auth";
import {
  hasPostgres,
  pgGetDoctorAlertPhone,
  pgGetQueueItem,
  pgGetWaSettings,
  pgListQueueItems,
  pgUpsertQueueItem,
} from "@/lib/pg-db";
import { sendWhatsAppTemplate } from "@/lib/whatsapp";

/**
 * GET /api/whatsapp/queue — List live message_queue rows scoped to the authenticated workspace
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
    const workspaceId = isSuperAdmin
      ? requestedWsId || user.workspace_id || ""
      : user.workspace_id || "";
    if (!workspaceId) {
      return NextResponse.json({ queue: [] });
    }
    const queue = await pgListQueueItems(undefined, workspaceId);
    return NextResponse.json(
      { queue },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  }
  return NextResponse.json({ queue: [] });
}

/**
 * PATCH /api/whatsapp/queue — Execute "send_now" or "cancel" on a queue item
 */
export async function PATCH(request: NextRequest) {
  let body: { id?: string; action?: "send_now" | "cancel" };
  try {
    body = (await request.json()) as {
      id?: string;
      action?: "send_now" | "cancel";
    };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const db = getServerDb();
  const item = body.id
    ? hasPostgres()
      ? await pgGetQueueItem(body.id)
      : db.whatsappQueue.get(body.id)
    : undefined;

  if (!item) {
    return NextResponse.json(
      { error: "Queue item not found." },
      { status: 404 }
    );
  }

  if (body.action === "cancel") {
    const updated = { ...item, status: "cancelled" as const };
    if (hasPostgres()) {
      await pgUpsertQueueItem(updated);
    } else {
      db.whatsappQueue.set(item.id, updated);
    }
    return NextResponse.json({ ok: true, item: updated });
  }

  if (body.action === "send_now") {
    const settings = hasPostgres()
      ? await pgGetWaSettings()
      : db.whatsappSettings;
    const doctorAlertPhone = hasPostgres()
      ? await pgGetDoctorAlertPhone()
      : "";
    const targetPhone =
      item.recipient_type === "DOCTOR" && doctorAlertPhone
        ? doctorAlertPhone
        : item.phone;
    const result = await sendWhatsAppTemplate({
      to: targetPhone,
      templateName: item.template_name,
      params: item.template_params,
      phoneNumberIdOverride: settings.phoneNumberId,
    });

    if (!result.ok) {
      const formattedErr = result.error
        ? result.errorCode
          ? `(#${result.errorCode}) ${result.error}`
          : result.error
        : "Send failed";
      const failed = {
        ...item,
        status: "failed" as const,
        delivery_status: "failed" as const,
        error_message: formattedErr,
      };
      if (hasPostgres()) {
        await pgUpsertQueueItem(failed);
      } else {
        db.whatsappQueue.set(item.id, failed);
      }
      return NextResponse.json(
        {
          ok: false,
          item: failed,
          error: result.error,
          errorCode: result.errorCode,
          errorSubcode: result.errorSubcode,
          fbtraceId: result.fbtraceId,
        },
        { status: 502 }
      );
    }

    const sent = {
      ...item,
      status: "sent" as const,
      delivery_status: "sent" as const,
      sent_at: new Date().toISOString(),
      meta_message_id: result.messageId ?? null,
      error_message: null,
    };
    if (hasPostgres()) {
      await pgUpsertQueueItem(sent);
    } else {
      db.whatsappQueue.set(item.id, sent);
    }
    return NextResponse.json({
      ok: true,
      item: sent,
      simulated: result.simulated,
    });
  }

  return NextResponse.json({ error: "Invalid action." }, { status: 400 });
}
