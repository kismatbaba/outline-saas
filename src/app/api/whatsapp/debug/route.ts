import { NextResponse } from "next/server";
import { getServerDb } from "@/lib/server-db";
import {
  assertWhatsAppEnv,
  extractMetaError,
  getWhatsAppEnvConfig,
} from "@/lib/whatsapp";

/**
 * GET /api/whatsapp/debug
 * Calls Meta's debug_token endpoint using the server WHATSAPP_ACCESS_TOKEN
 * and returns safe diagnostic metadata (never exposes the full token).
 */
export async function GET() {
  const db = getServerDb();
  const config = getWhatsAppEnvConfig({
    wabaId: db.whatsappSettings.wabaId,
    phoneNumberId: db.whatsappSettings.phoneNumberId,
  });

  const baseInfo = {
    api_version: config.apiVersion,
    demo_mode: config.demoMode,
    expected_app_id: config.appId || null,
    waba_id_present: Boolean(config.wabaId),
    phone_id_present: Boolean(config.phoneNumberId),
    token_prefix: config.accessToken
      ? `${config.accessToken.slice(0, 8)}...`
      : null,
  };

  try {
    assertWhatsAppEnv(config, ["accessToken"]);
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        is_valid: false,
        app_id: null,
        ...baseInfo,
        error: err instanceof Error ? err.message : "Missing access token",
      },
      { status: 400 }
    );
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/${config.apiVersion}/debug_token?input_token=${encodeURIComponent(
        config.accessToken
      )}`,
      {
        headers: {
          Authorization: `Bearer ${config.accessToken}`,
        },
        cache: "no-store",
      }
    );

    const json = (await res.json()) as {
      data?: {
        app_id?: string;
        is_valid?: boolean;
        type?: string;
        expires_at?: number;
        scopes?: string[];
      };
      error?: unknown;
    };

    if (!res.ok) {
      const metaErr = extractMetaError(json, res.status);
      return NextResponse.json(
        {
          ok: false,
          is_valid: false,
          app_id: null,
          ...baseInfo,
          error: metaErr.message,
          errorCode: metaErr.code,
          errorSubcode: metaErr.subcode,
          fbtraceId: metaErr.fbtraceId,
        },
        { status: res.status }
      );
    }

    return NextResponse.json({
      ok: true,
      is_valid: Boolean(json.data?.is_valid),
      app_id: json.data?.app_id ?? null,
      token_type: json.data?.type ?? null,
      scopes: json.data?.scopes ?? [],
      ...baseInfo,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        is_valid: false,
        app_id: null,
        ...baseInfo,
        error:
          err instanceof Error
            ? err.message
            : "Failed to call Meta debug_token",
      },
      { status: 500 }
    );
  }
}
