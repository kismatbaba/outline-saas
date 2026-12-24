import { NextRequest, NextResponse } from "next/server";
import { getServerDb } from "@/lib/server-db";
import {
  hasPostgres,
  pgGetWaSettings,
  pgSaveWaSettings,
} from "@/lib/pg-db";
import { getWhatsAppEnvConfig } from "@/lib/whatsapp";

export async function GET() {
  const overrides = hasPostgres()
    ? await pgGetWaSettings()
    : getServerDb().whatsappSettings;

  const config = getWhatsAppEnvConfig({
    wabaId: overrides.wabaId,
    phoneNumberId: overrides.phoneNumberId,
  });

  const doctorAlertNumber =
    overrides.doctorAlertNumber?.trim() ??
    process.env.DOCTOR_ALERT_PHONE?.trim() ??
    process.env.DOCTOR_WHATSAPP_NUMBER?.trim() ??
    "919893130360";
  const defaultCountryCode = overrides.defaultCountryCode?.trim() || "+91";
  const hasAccessToken = Boolean(config.accessToken);

  const connected =
    !config.demoMode &&
    Boolean(config.wabaId) &&
    Boolean(config.phoneNumberId) &&
    hasAccessToken;

  return NextResponse.json({
    demoMode: !connected,
    connected,
    hasAccessToken,
    apiVersion: config.apiVersion,
    appId: config.appId,
    wabaId: config.wabaId,
    phoneNumberId: config.phoneNumberId,
    doctorAlertNumber,
    defaultCountryCode,
  });
}

interface SaveSettingsBody {
  wabaId?: string;
  phoneNumberId?: string;
  doctorAlertNumber?: string;
  defaultCountryCode?: string;
}

export async function POST(request: NextRequest) {
  let body: SaveSettingsBody;
  try {
    body = (await request.json()) as SaveSettingsBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const nextSettings = {
    wabaId: body.wabaId?.trim() || undefined,
    phoneNumberId: body.phoneNumberId?.trim() || undefined,
    doctorAlertNumber: body.doctorAlertNumber?.trim() || undefined,
    defaultCountryCode: body.defaultCountryCode?.trim() || undefined,
  };

  if (hasPostgres()) {
    await pgSaveWaSettings(nextSettings);
  } else {
    getServerDb().whatsappSettings = nextSettings;
  }

  const config = getWhatsAppEnvConfig({
    wabaId: nextSettings.wabaId,
    phoneNumberId: nextSettings.phoneNumberId,
  });
  const doctorAlertNumber =
    nextSettings.doctorAlertNumber ??
    process.env.DOCTOR_ALERT_PHONE?.trim() ??
    process.env.DOCTOR_WHATSAPP_NUMBER?.trim() ??
    "919893130360";
  const defaultCountryCode = nextSettings.defaultCountryCode || "+91";
  const hasAccessToken = Boolean(config.accessToken);
  const connected =
    !config.demoMode &&
    Boolean(config.wabaId) &&
    Boolean(config.phoneNumberId) &&
    hasAccessToken;

  return NextResponse.json({
    ok: true,
    settings: {
      demoMode: !connected,
      connected,
      hasAccessToken,
      apiVersion: config.apiVersion,
      appId: config.appId,
      wabaId: config.wabaId,
      phoneNumberId: config.phoneNumberId,
      doctorAlertNumber,
      defaultCountryCode,
    },
  });
}
