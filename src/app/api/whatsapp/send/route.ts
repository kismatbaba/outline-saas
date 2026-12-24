import { NextRequest, NextResponse } from "next/server";
import { getServerDb } from "@/lib/server-db";
import { hasPostgres, pgGetWaSettings } from "@/lib/pg-db";
import { sendWhatsAppTemplate } from "@/lib/whatsapp";

interface SendBody {
  to?: string;
  templateName?: string;
  params?: string[];
  languageCode?: string;
}

export async function POST(request: NextRequest) {
  let body: SendBody;
  try {
    body = (await request.json()) as SendBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const to = body.to?.trim() ?? "";
  const templateName = body.templateName?.trim() ?? "";
  const params = Array.isArray(body.params) ? body.params : [];
  const languageCode = body.languageCode?.trim() || "en";

  if (!to || !templateName) {
    return NextResponse.json(
      { error: "Both 'to' and 'templateName' are required." },
      { status: 400 }
    );
  }

  const settings = hasPostgres()
    ? await pgGetWaSettings()
    : getServerDb().whatsappSettings;
  const result = await sendWhatsAppTemplate({
    to,
    templateName,
    params,
    languageCode,
    phoneNumberIdOverride: settings.phoneNumberId,
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: result.error ?? "Meta WhatsApp API send failed.",
        errorCode: result.errorCode,
        errorSubcode: result.errorSubcode,
        fbtraceId: result.fbtraceId,
        errorDetails: result.errorDetails,
      },
      { status: 502 }
    );
  }

  return NextResponse.json(result);
}
