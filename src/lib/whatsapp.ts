export interface SendWhatsAppTemplateInput {
  to: string;
  templateName: string;
  params: string[];
  headerParams?: string[];
  languageCode?: string;
  phoneNumberIdOverride?: string;
  accessTokenOverride?: string;
}

export interface SendWhatsAppTemplateResult {
  ok: boolean;
  simulated: boolean;
  httpStatus?: number;
  messageId?: string;
  payload?: Record<string, unknown>;
  rawResponse?: unknown;
  error?: string;
  errorCode?: number;
  errorSubcode?: number;
  fbtraceId?: string;
  errorDetails?: string;
}

export interface WhatsAppEnvConfig {
  demoMode: boolean;
  apiVersion: string;
  appId: string;
  wabaId: string;
  phoneNumberId: string;
  accessToken: string;
}

export function getWhatsAppEnvConfig(overrides?: {
  wabaId?: string;
  phoneNumberId?: string;
  accessToken?: string;
  appId?: string;
}): WhatsAppEnvConfig {
  const hasWorkspaceOverride = Boolean(
    overrides?.phoneNumberId?.trim() && overrides?.accessToken?.trim()
  );
  return {
    demoMode: process.env.DEMO_MODE?.trim() === "true" && !hasWorkspaceOverride,
    apiVersion: process.env.WHATSAPP_API_VERSION?.trim() || "v25.0",
    appId: overrides?.appId?.trim() || process.env.WHATSAPP_APP_ID?.trim() || "",
    wabaId:
      overrides?.wabaId?.trim() ||
      process.env.WHATSAPP_WABA_ID?.trim() ||
      process.env.DEFAULT_WABA_ID?.trim() ||
      "",
    phoneNumberId:
      overrides?.phoneNumberId?.trim() ||
      process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() ||
      process.env.DEFAULT_PHONE_NUMBER_ID?.trim() ||
      "",
    accessToken:
      overrides?.accessToken?.trim() ||
      process.env.WHATSAPP_ACCESS_TOKEN?.trim() ||
      process.env.DEFAULT_WHATSAPP_TOKEN?.trim() ||
      "",
  };
}

export function assertWhatsAppEnv(
  config: WhatsAppEnvConfig,
  required: ("wabaId" | "phoneNumberId" | "accessToken" | "appId")[]
): void {
  const keyMap: Record<
    "wabaId" | "phoneNumberId" | "accessToken" | "appId",
    string
  > = {
    wabaId: "WHATSAPP_WABA_ID",
    phoneNumberId: "WHATSAPP_PHONE_NUMBER_ID",
    accessToken: "WHATSAPP_ACCESS_TOKEN",
    appId: "WHATSAPP_APP_ID",
  };
  for (const field of required) {
    if (!config[field]) {
      throw new Error(
        `Missing required Meta WhatsApp environment variable: ${keyMap[field]}`
      );
    }
  }
}

export interface MetaErrorInfo {
  message: string;
  code?: number;
  subcode?: number;
  fbtraceId?: string;
  details?: string;
}

export function extractMetaError(
  data: unknown,
  fallbackStatus: number
): MetaErrorInfo {
  const err = (
    data as {
      error?: {
        message?: string;
        code?: number;
        error_subcode?: number;
        fbtrace_id?: string;
        error_data?: { details?: string };
      };
    }
  )?.error;

  return {
    message: err?.message ?? `Meta Graph API HTTP ${fallbackStatus}`,
    code: err?.code,
    subcode: err?.error_subcode,
    fbtraceId: err?.fbtrace_id,
    details: err?.error_data?.details,
  };
}

/**
 * Normalizes a phone number by stripping spaces, +, dashes, and leading 0s.
 * If a 10-digit Indian mobile number is entered, automatically prepends 91 -> 91XXXXXXXXXX.
 */
export function normalizeWhatsAppPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "").replace(/^0+/, "");
  if (digits.length === 10) {
    return `91${digits}`;
  }
  return digits;
}

/**
 * Sends a WhatsApp template message via Meta Graph API.
 * When DEMO_MODE=true, simulates the send and logs the payload safely.
 */
export async function sendWhatsAppTemplate({
  to,
  templateName,
  params,
  headerParams = [],
  languageCode = "en",
  phoneNumberIdOverride,
  accessTokenOverride,
}: SendWhatsAppTemplateInput): Promise<SendWhatsAppTemplateResult> {
  const normalizedTo = normalizeWhatsAppPhone(to);
  const config = getWhatsAppEnvConfig({
    phoneNumberId: phoneNumberIdOverride,
    accessToken: accessTokenOverride,
  });

  const components: Record<string, unknown>[] = [];
  if (headerParams.length > 0) {
    components.push({
      type: "header",
      parameters: headerParams.map((text) => ({
        type: "text",
        text: text || "there",
      })),
    });
  }
  if (params.length > 0) {
    components.push({
      type: "body",
      parameters: params.map((text) => ({
        type: "text",
        text: text || "-",
      })),
    });
  }

  const payload = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: normalizedTo,
    type: "template",
    template: {
      name: templateName,
      language: { code: languageCode },
      ...(components.length > 0 ? { components } : {}),
    },
  };

  if (config.demoMode) {
    const simulatedId = `wamid.demo_${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    console.info("[WhatsApp DEMO_MODE] Simulated template send:", {
      to: normalizedTo,
      templateName,
      params,
      messageId: simulatedId,
    });
    return {
      ok: true,
      simulated: true,
      messageId: simulatedId,
      payload,
    };
  }

  try {
    assertWhatsAppEnv(config, ["phoneNumberId", "accessToken"]);
  } catch (err) {
    return {
      ok: false,
      simulated: false,
      payload,
      error: err instanceof Error ? err.message : "Missing WhatsApp config",
    };
  }

  try {
    const response = await fetch(
      `https://graph.facebook.com/${config.apiVersion}/${config.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      }
    );

    const data = (await response.json()) as {
      messages?: { id?: string }[];
      error?: unknown;
    };

    if (!response.ok) {
      const metaErr = extractMetaError(data, response.status);
      return {
        ok: false,
        simulated: false,
        httpStatus: response.status,
        payload,
        rawResponse: data,
        error: metaErr.message,
        errorCode: metaErr.code,
        errorSubcode: metaErr.subcode,
        fbtraceId: metaErr.fbtraceId,
        errorDetails: metaErr.details,
      };
    }

    return {
      ok: true,
      simulated: false,
      httpStatus: response.status,
      messageId: data?.messages?.[0]?.id,
      payload,
      rawResponse: data,
    };
  } catch (err) {
    return {
      ok: false,
      simulated: false,
      payload,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export interface InteractiveOption {
  key: string;
  label: string;
}

/**
 * Sends a Meta WhatsApp interactive reply-button (1-3 options) or list (4+ options) message.
 */
export async function sendWhatsAppInteractiveChoice({
  to,
  bodyText,
  options,
  buttonLabel = "Choose an option",
  phoneNumberIdOverride,
  accessTokenOverride,
}: {
  to: string;
  bodyText: string;
  options: InteractiveOption[];
  buttonLabel?: string;
  phoneNumberIdOverride?: string;
  accessTokenOverride?: string;
}): Promise<SendWhatsAppTemplateResult> {
  const normalizedTo = normalizeWhatsAppPhone(to);
  const config = getWhatsAppEnvConfig({
    phoneNumberId: phoneNumberIdOverride,
    accessToken: accessTokenOverride,
  });

  const cleanOptions = options.slice(0, 10);
  const isList = cleanOptions.length >= 4;

  const interactivePayload = isList
    ? {
        type: "list",
        body: { text: bodyText.slice(0, 1024) },
        action: {
          button: buttonLabel.slice(0, 20),
          sections: [
            {
              title: "Available Options",
              rows: cleanOptions.map((opt) => ({
                id: opt.key,
                title: `${opt.key}: ${opt.label}`.slice(0, 24),
                description: opt.label.slice(0, 72),
              })),
            },
          ],
        },
      }
    : {
        type: "button",
        body: { text: bodyText.slice(0, 1024) },
        action: {
          buttons: cleanOptions.slice(0, 3).map((opt) => ({
            type: "reply",
            reply: {
              id: opt.key,
              title: opt.label.slice(0, 20),
            },
          })),
        },
      };

  const payload = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: normalizedTo,
    type: "interactive",
    interactive: interactivePayload,
  };

  if (config.demoMode) {
    const simulatedId = `wamid.demo_int_${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    console.info("[WhatsApp DEMO_MODE] Simulated interactive choice send:", {
      to: normalizedTo,
      mode: isList ? "list" : "buttons",
      options: cleanOptions,
      messageId: simulatedId,
    });
    return {
      ok: true,
      simulated: true,
      messageId: simulatedId,
      payload,
    };
  }

  try {
    assertWhatsAppEnv(config, ["phoneNumberId", "accessToken"]);
  } catch (err) {
    return {
      ok: false,
      simulated: false,
      payload,
      error: err instanceof Error ? err.message : "Missing WhatsApp config",
    };
  }

  try {
    const response = await fetch(
      `https://graph.facebook.com/${config.apiVersion}/${config.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      }
    );

    const data = (await response.json()) as {
      messages?: { id?: string }[];
      error?: unknown;
    };

    if (!response.ok) {
      const metaErr = extractMetaError(data, response.status);
      return {
        ok: false,
        simulated: false,
        httpStatus: response.status,
        payload,
        rawResponse: data,
        error: metaErr.message,
        errorCode: metaErr.code,
        errorSubcode: metaErr.subcode,
        fbtraceId: metaErr.fbtraceId,
        errorDetails: metaErr.details,
      };
    }

    return {
      ok: true,
      simulated: false,
      httpStatus: response.status,
      messageId: data?.messages?.[0]?.id,
      payload,
      rawResponse: data,
    };
  } catch (err) {
    return {
      ok: false,
      simulated: false,
      payload,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}
