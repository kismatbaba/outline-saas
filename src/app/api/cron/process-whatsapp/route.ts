import { NextRequest, NextResponse } from "next/server";
import { getServerDb } from "@/lib/server-db";
import {
  hasPostgres,
  pgGetDoctorAlertPhone,
  pgGetWaSettings,
  pgIsPatientOptedIn,
  pgListDuePendingQueueItems,
  pgUpsertQueueItem,
} from "@/lib/pg-db";
import { sendWhatsAppTemplate } from "@/lib/whatsapp";

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");

  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const usePg = hasPostgres();
  const db = getServerDb();
  const nowIso = new Date().toISOString();

  const dueItems = usePg
    ? await pgListDuePendingQueueItems(nowIso)
    : Array.from(db.whatsappQueue.values()).filter(
        (item) => item.status === "pending" && item.scheduled_at <= nowIso
      );

  const settings = usePg ? await pgGetWaSettings() : db.whatsappSettings;
  const doctorAlertPhone = usePg
    ? await pgGetDoctorAlertPhone()
    : settings.doctorAlertNumber ||
      process.env.DOCTOR_ALERT_PHONE ||
      "919893130360";

  let sentCount = 0;
  let failedCount = 0;
  let skippedOptOutCount = 0;

  for (const item of dueItems) {
    if (item.recipient_type !== "DOCTOR" && item.patient_id) {
      const optedIn = usePg
        ? await pgIsPatientOptedIn(item.patient_id)
        : db.patients.get(item.patient_id)?.drip_opt_in !== false;

      if (!optedIn) {
        const cancelledItem = {
          ...item,
          status: "cancelled" as const,
          error_message:
            "Skipped: patient opted out of drips (drip_opt_in = false)",
        };
        if (usePg) {
          await pgUpsertQueueItem(cancelledItem);
        } else {
          db.whatsappQueue.set(item.id, cancelledItem);
        }
        skippedOptOutCount += 1;
        continue;
      }
    }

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

    const updated = result.ok
      ? {
          ...item,
          status: "sent" as const,
          delivery_status: "sent" as const,
          sent_at: new Date().toISOString(),
          meta_message_id: result.messageId ?? null,
          error_message: null,
        }
      : {
          ...item,
          status: "failed" as const,
          delivery_status: "failed" as const,
          error_message: result.error
            ? result.errorCode
              ? `(#${result.errorCode}) ${result.error}`
              : result.error
            : "Unknown send error",
        };

    if (usePg) {
      await pgUpsertQueueItem(updated);
    } else {
      db.whatsappQueue.set(item.id, updated);
    }

    if (result.ok) sentCount += 1;
    else failedCount += 1;
  }

  return NextResponse.json({
    processedAt: nowIso,
    dueCount: dueItems.length,
    sentCount,
    failedCount,
    skippedOptOutCount,
  });
}
