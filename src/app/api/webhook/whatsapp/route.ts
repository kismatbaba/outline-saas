import { NextRequest, NextResponse } from "next/server";
import {
  DbDripFlow,
  DbDripStep,
  DbWhatsAppQueueItem,
  VariableFieldKey,
  computeStepScheduledAt,
  getServerDb,
  normalizeTriggerEvent,
  resolveStepParams,
} from "@/lib/server-db";
import {
  hasPostgres,
  pgCancelPendingQueueByPhone,
  pgFindLatestAppointmentByPhone,
  pgGetDoctorAlertPhone,
  pgGetFlowsWithStats,
  pgGetWaSettings,
  pgGetWorkspaceWabaConfig,
  pgInsertAuditLog,
  pgListQueueItems,
  pgMarkDeliveryStatusByWamid,
  pgResolveWebhookWorkspaceAndLogError,
  pgUpdateAppointmentDripNotes,
  pgUpdatePatientDripOptIn,
  pgUpsertQueueItem,
} from "@/lib/pg-db";
import { normalizeWhatsAppPhone, sendWhatsAppTemplate } from "@/lib/whatsapp";
import { handleChoiceReply } from "@/lib/flow-engine";

/**
 * Meta WhatsApp Cloud API Webhook Verification (GET)
 */
export async function GET(request: NextRequest) {
  const mode = request.nextUrl.searchParams.get("hub.mode");
  const token = request.nextUrl.searchParams.get("hub.verify_token")?.trim();
  const challenge = request.nextUrl.searchParams.get("hub.challenge");
  const workspaceSlug = request.nextUrl.searchParams.get("workspace")?.trim();

  const validTokens = new Set<string>();
  if (process.env.WHATSAPP_VERIFY_TOKEN?.trim()) {
    validTokens.add(process.env.WHATSAPP_VERIFY_TOKEN.trim());
  }
  if (process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim()) {
    validTokens.add(process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN.trim());
  }

  if (hasPostgres() && workspaceSlug) {
    const cfg = await pgGetWorkspaceWabaConfig(workspaceSlug).catch(() => null);
    if (cfg?.verify_token?.trim()) {
      validTokens.add(cfg.verify_token.trim());
    }
  }

  if (validTokens.size === 0) {
    validTokens.add("waba_8x11jkot");
  }

  if (mode === "subscribe" && token && validTokens.has(token) && challenge) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }

  return NextResponse.json(
    { error: "Webhook verification failed." },
    { status: 403 }
  );
}

interface WebhookStatusEvent {
  id?: string;
  status?: string;
  recipient_id?: string;
  timestamp?: string;
  errors?: Array<{
    code?: number;
    title?: string;
    message?: string;
    error_data?: { details?: string };
  }>;
}

interface WebhookMessageEvent {
  from?: string;
  id?: string;
  type?: string;
  text?: { body?: string };
  button?: { text?: string; payload?: string };
  interactive?: {
    type?: string;
    button_reply?: { id?: string; title?: string };
    list_reply?: { id?: string; title?: string };
  };
}

interface WhatsAppWebhookPayload {
  entry?: {
    changes?: {
      value?: {
        metadata?: {
          display_phone_number?: string;
          phone_number_id?: string;
        };
        statuses?: WebhookStatusEvent[];
        messages?: WebhookMessageEvent[];
      };
    }[];
  }[];
}

function extractIncomingReplyText(msg: WebhookMessageEvent): string {
  if (msg.interactive?.button_reply?.title) {
    return msg.interactive.button_reply.title.trim();
  }
  if (msg.interactive?.button_reply?.id) {
    return msg.interactive.button_reply.id.trim();
  }
  if (msg.interactive?.list_reply?.title) {
    return msg.interactive.list_reply.title.trim();
  }
  if (msg.button?.text) {
    return msg.button.text.trim();
  }
  if (msg.button?.payload) {
    return msg.button.payload.trim();
  }
  return (msg.text?.body ?? "").trim();
}

function matchesBranchOption(
  replyText: string,
  opt: { key: string; label: string }
): boolean {
  const normalizedReply = replyText.trim().toLowerCase();
  if (!normalizedReply) return false;

  const keyLower = opt.key.trim().toLowerCase();
  const labelLower = opt.label.trim().toLowerCase();
  const optionKeyText = `option ${keyLower}`;
  const shortLabel = labelLower.includes(":")
    ? labelLower.split(":").slice(1).join(":").trim()
    : labelLower;

  return (
    normalizedReply === labelLower ||
    normalizedReply === optionKeyText ||
    normalizedReply === keyLower ||
    (shortLabel.length > 0 && normalizedReply === shortLabel)
  );
}

/**
 * Meta WhatsApp Cloud API Event Receiver (POST)
 * Logs delivery/read statuses, detects VIP-Card-XXXX referral codes,
 * and routes Option A / Option B replies to the chosen branch sequence.
 */
export async function POST(request: NextRequest) {
  let payload: WhatsAppWebhookPayload;
  try {
    payload = (await request.json()) as WhatsAppWebhookPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const db = getServerDb();
  const usePg = hasPostgres();
  const detectedReferrals: { code: string; from: string }[] = [];
  const loggedStatuses: WebhookStatusEvent[] = [];
  const triggeredBranches: {
    phone: string;
    appointmentId: string;
    branchKey: string;
    optionLabel: string;
    enqueuedCount: number;
  }[] = [];

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      if (!value) continue;

      for (const st of value.statuses ?? []) {
        loggedStatuses.push(st);
        if (st.id && st.status) {
          const normalizedDelivery =
            st.status === "sent" ||
            st.status === "delivered" ||
            st.status === "read" ||
            st.status === "failed"
              ? st.status
              : null;

          if (normalizedDelivery) {
            if (usePg) {
              await pgMarkDeliveryStatusByWamid(st.id, normalizedDelivery);
              const err0 = st.errors?.[0];
              const errSummary = err0
                ? [
                    err0.code ? `#${err0.code}` : "",
                    err0.title || err0.message || "",
                    err0.error_data?.details || "",
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : null;

              const wsId = await pgResolveWebhookWorkspaceAndLogError({
                wamid: st.id,
                phoneNumberId: value.metadata?.phone_number_id,
                status: normalizedDelivery,
                errorMessage: errSummary,
              }).catch(() => null);

              if (normalizedDelivery === "failed") {
                await pgInsertAuditLog({
                  actorUserId: null,
                  actorName: "Meta Webhook",
                  actorRole: "SYSTEM",
                  workspaceId: wsId,
                  action: "WHATSAPP_DELIVERY_FAILED",
                  entityType: "WHATSAPP_MESSAGE",
                  entityId: st.id,
                  summary: `Meta delivery failed for +${st.recipient_id ?? "unknown"} (${st.id}): ${errSummary || "Unknown Meta webhook failure"}`,
                  metadata: {
                    wamid: st.id,
                    recipient_id: st.recipient_id ?? null,
                    status: st.status,
                    error: err0 ?? null,
                    errors: st.errors ?? [],
                  },
                }).catch(() => {});
              } else if (normalizedDelivery === "delivered") {
                await pgInsertAuditLog({
                  actorUserId: null,
                  actorName: "Meta Webhook",
                  actorRole: "SYSTEM",
                  workspaceId: wsId,
                  action: "WHATSAPP_DELIVERED",
                  entityType: "WHATSAPP_MESSAGE",
                  entityId: st.id,
                  summary: `Meta delivered WhatsApp message to +${st.recipient_id ?? "unknown"} (${st.id})`,
                  metadata: {
                    wamid: st.id,
                    recipient_id: st.recipient_id ?? null,
                    status: st.status,
                    timestamp: st.timestamp ?? null,
                  },
                }).catch(() => {});
              }
            } else {
              for (const [qId, item] of db.whatsappQueue.entries()) {
                if (item.meta_message_id === st.id) {
                  db.whatsappQueue.set(qId, {
                    ...item,
                    delivery_status: normalizedDelivery,
                    status: st.status === "failed" ? "failed" : item.status,
                  });
                }
              }
            }
          }
        }
        console.info("[WhatsApp Webhook] Delivery status:", {
          messageId: st.id,
          status: st.status,
          recipient: st.recipient_id,
        });
      }

      for (const msg of value.messages ?? []) {
        const replyText = extractIncomingReplyText(msg);

        // 1. Referral code detection
        const match = replyText.match(/VIP-Card-[A-Z0-9]+/i);
        if (match) {
          const code = match[0];
          const fromPhone = (msg.from ?? "").replace(/\D/g, "").slice(-10);
          detectedReferrals.push({ code, from: fromPhone });

          const existingCard = db.referralCards.get(code);
          if (existingCard) {
            db.referralCards.set(code, {
              ...existingCard,
              status: "claimed",
              claimed_by_phone: fromPhone || existingCard.claimed_by_phone,
            });
          } else {
            db.referralCards.set(code, {
              code,
              owner_patient_id: null,
              status: "claimed",
              claimed_by_phone: fromPhone || null,
              created_at: new Date().toISOString(),
            });
          }
          console.info("[WhatsApp Webhook] Referral code detected:", {
            code,
            fromPhone,
          });
        }

        // 2. Stateful Multi-Level Choice Session Routing (A, B, C, D -> A1, A2...)
        if (replyText && msg.from) {
          const replyId =
            msg.interactive?.button_reply?.id ??
            msg.interactive?.list_reply?.id ??
            msg.button?.payload ??
            "";
          const sessionResult = await handleChoiceReply({
            senderPhone: msg.from,
            replyText,
            replyId,
          });
          if (sessionResult.matched) {
            triggeredBranches.push({
              phone: normalizeWhatsAppPhone(msg.from),
              appointmentId: sessionResult.flowId ?? "",
              branchKey: sessionResult.branchKey ?? "A",
              optionLabel: replyText,
              enqueuedCount: sessionResult.queued.length,
            });
            continue;
          }
        }

        // 3. STOP / START Opt-out & Opt-in + PATIENT_KEYWORD Flows + Option A / B Branch Routing
        if (replyText && msg.from) {
          const normalizedSender = normalizeWhatsAppPhone(msg.from);
          const upperReply = replyText.trim().toUpperCase();
          if (upperReply === "STOP" || upperReply === "START") {
            const optIn = upperReply === "START";
            if (usePg) {
              await pgUpdatePatientDripOptIn(normalizedSender, optIn);
              if (!optIn) {
                await pgCancelPendingQueueByPhone(normalizedSender);
              }
            } else {
              const pId = db.patientsByPhone.get(normalizedSender);
              if (pId && db.patients.has(pId)) {
                const p = db.patients.get(pId)!;
                db.patients.set(pId, { ...p, drip_opt_in: optIn });
              }
              if (!optIn) {
                for (const [qId, qItem] of db.whatsappQueue.entries()) {
                  if (
                    qItem.phone === normalizedSender &&
                    qItem.status === "pending"
                  ) {
                    db.whatsappQueue.set(qId, {
                      ...qItem,
                      status: "cancelled",
                    });
                  }
                }
                for (const [sId, sess] of db.patientFlowSessions.entries()) {
                  if (
                    sess.patient_phone === normalizedSender &&
                    sess.status === "WAITING_REPLY"
                  ) {
                    db.patientFlowSessions.set(sId, {
                      ...sess,
                      status: "COMPLETED",
                      updated_at: new Date().toISOString(),
                    });
                  }
                }
              }
            }
          }

          let patientRecord = null as {
            id: string;
            name: string;
            phone: string;
            email: string;
            referral_code: string;
          } | null;
          let appointmentRecord = null as {
            id: string;
            appointment_date: string;
            slot_time: string;
            drip_notes?: string | null;
          } | null;

          if (usePg) {
            const latest = await pgFindLatestAppointmentByPhone(normalizedSender);
            if (latest) {
              patientRecord = latest.patient;
              appointmentRecord = latest.appointment;
            }
          } else {
            const pId = db.patientsByPhone.get(normalizedSender);
            if (pId) {
              const p = db.patients.get(pId) ?? null;
              if (p) {
                patientRecord = p;
                const appts = Array.from(db.appointments.values())
                  .filter((a) => a.patient_id === p.id)
                  .sort((a, b) => b.created_at.localeCompare(a.created_at));
                if (appts[0]) appointmentRecord = appts[0];
              }
            }
          }

          if (patientRecord && appointmentRecord) {
            const flows: DbDripFlow[] = usePg
              ? await pgGetFlowsWithStats()
              : Array.from(db.dripFlows.values());

            const recentQueueItems = usePg
              ? await pgListQueueItems(appointmentRecord.id)
              : Array.from(db.whatsappQueue.values()).filter(
                  (q) => q.appointment_id === appointmentRecord!.id
                );

            const sentStepIds = new Set(
              recentQueueItems
                .map((q) => q.drip_step_id)
                .filter((id): id is string => Boolean(id))
            );

            // Prefer branch steps that were actually sent to this appointment, otherwise any enabled branch step
            const allBranchCandidates: {
              flow: DbDripFlow;
              step: DbDripStep;
              priority: number;
            }[] = [];

            for (const flow of flows) {
              if (!flow.enabled) continue;
              for (const step of flow.steps) {
                if (
                  step.enabled &&
                  step.node_type === "BRANCH" &&
                  Array.isArray(step.branch_options) &&
                  step.branch_options.length > 0
                ) {
                  allBranchCandidates.push({
                    flow,
                    step,
                    priority: sentStepIds.has(step.id) ? 0 : 1,
                  });
                }
              }
            }

            allBranchCandidates.sort((a, b) => a.priority - b.priority);

            let matchedFlow: DbDripFlow | null = null;
            let matchedBranchStep: DbDripStep | null = null;
            let matchedOption: { key: string; label: string } | null = null;

            for (const candidate of allBranchCandidates) {
              const foundOpt = (candidate.step.branch_options ?? []).find((opt) =>
                matchesBranchOption(replyText, opt)
              );
              if (foundOpt) {
                matchedFlow = candidate.flow;
                matchedBranchStep = candidate.step;
                matchedOption = foundOpt;
                break;
              }
            }

            if (matchedFlow && matchedBranchStep && matchedOption) {
              const branchChildSteps = matchedFlow.steps
                .filter(
                  (s) =>
                    s.enabled &&
                    s.template_name &&
                    s.parent_step_id === matchedBranchStep!.id &&
                    s.branch_key === matchedOption!.key
                )
                .sort((a, b) => a.step_order - b.step_order);

              const settings = usePg ? await pgGetWaSettings() : db.whatsappSettings;
              const doctorAlertPhone = usePg
                ? await pgGetDoctorAlertPhone()
                : settings.doctorAlertNumber ||
                  process.env.DOCTOR_ALERT_PHONE ||
                  "919893130360";

              const context: Record<string, string> = {
                "lead.name": patientRecord.name,
                "lead.phone": `+${patientRecord.phone}`,
                "lead.email": patientRecord.email,
                "lead.service": "",
                "appointment.date": appointmentRecord.appointment_date,
                "appointment.slot": appointmentRecord.slot_time,
                "status.label": "",
                "workspace.name": "Outline",
                patient_name: patientRecord.name,
                patient_phone: `+${patientRecord.phone}`,
                patient_email: patientRecord.email,
                appointment_date: appointmentRecord.appointment_date,
                slot_time: appointmentRecord.slot_time,
                clinic_name: "Outline",
                doctor_name: "Workspace Owner",
                referral_code: patientRecord.referral_code,
              };

              const now = new Date().toISOString();

              for (const childStep of branchChildSteps) {
                const params = resolveStepParams(
                  childStep.variable_mappings,
                  context
                );
                const recipientType =
                  childStep.recipient_type === "DOCTOR" ? "DOCTOR" : "PATIENT";
                const targetPhone =
                  recipientType === "DOCTOR"
                    ? doctorAlertPhone
                    : patientRecord.phone;
                const { scheduledAt, isImmediateNow } = computeStepScheduledAt(
                  childStep,
                  appointmentRecord.appointment_date,
                  appointmentRecord.slot_time
                );

                const qItem: DbWhatsAppQueueItem = {
                  id: `wa_${childStep.id}_${appointmentRecord.id}`,
                  appointment_id: appointmentRecord.id,
                  patient_id: patientRecord.id,
                  flow_id: matchedFlow.id,
                  drip_step_id: childStep.id,
                  recipient_type: recipientType,
                  patient_name: patientRecord.name,
                  phone: targetPhone,
                  template_name: childStep.template_name,
                  template_params: params,
                  scheduled_at: scheduledAt,
                  sent_at: null,
                  status: "pending",
                  delivery_status: null,
                  meta_message_id: null,
                  error_message: null,
                  created_at: now,
                };

                if (usePg) {
                  await pgUpsertQueueItem(qItem);
                } else {
                  db.whatsappQueue.set(qItem.id, qItem);
                }

                if (isImmediateNow) {
                  const res = await sendWhatsAppTemplate({
                    to: targetPhone,
                    templateName: childStep.template_name,
                    params,
                    phoneNumberIdOverride: settings.phoneNumberId,
                  });

                  const formattedErr = res.error
                    ? res.errorCode
                      ? `(#${res.errorCode}) ${res.error}`
                      : res.error
                    : null;

                  const updatedItem: DbWhatsAppQueueItem = {
                    ...qItem,
                    sent_at: res.ok ? new Date().toISOString() : null,
                    status: res.ok ? "sent" : "failed",
                    delivery_status: res.ok ? "sent" : "failed",
                    meta_message_id: res.messageId ?? null,
                    error_message: formattedErr,
                  };

                  if (usePg) {
                    await pgUpsertQueueItem(updatedItem);
                  } else {
                    db.whatsappQueue.set(qItem.id, updatedItem);
                  }
                }
              }

              // Log the chosen option in the patient's CRM drip_notes
              const noteLine = `[${new Date().toLocaleString("en-IN")}] Patient selected "${matchedOption.label}" (Branch ${matchedOption.key}) via WhatsApp reply "${replyText}" — enqueued ${branchChildSteps.length} step(s).`;
              const updatedNotes = appointmentRecord.drip_notes
                ? `${appointmentRecord.drip_notes}\n${noteLine}`
                : noteLine;

              if (usePg) {
                await pgUpdateAppointmentDripNotes(
                  appointmentRecord.id,
                  updatedNotes
                );
              } else {
                const appt = db.appointments.get(appointmentRecord.id);
                if (appt) {
                  db.appointments.set(appointmentRecord.id, {
                    ...appt,
                    drip_notes: updatedNotes,
                  });
                }
              }

              triggeredBranches.push({
                phone: normalizedSender,
                appointmentId: appointmentRecord.id,
                branchKey: matchedOption.key,
                optionLabel: matchedOption.label,
                enqueuedCount: branchChildSteps.length,
              });
            }

            // 3. PATIENT_KEYWORD Flows
            const keywordFlows = flows.filter(
              (f) =>
                f.enabled &&
                normalizeTriggerEvent(f.trigger_event) === "PATIENT_KEYWORD" &&
                f.trigger_config?.keyword?.trim()
            );

            for (const kwFlow of keywordFlows) {
              const keywords = (kwFlow.trigger_config?.keyword ?? "")
                .split(",")
                .map((k) => k.trim().toLowerCase())
                .filter(Boolean);
              const replyLower = replyText.trim().toLowerCase();
              if (!keywords.includes(replyLower)) continue;

              const kwSteps = kwFlow.steps
                .filter(
                  (s) => s.enabled && s.template_name && !s.parent_step_id
                )
                .sort((a, b) => a.step_order - b.step_order);

              if (kwSteps.length === 0) continue;

              const settings = usePg ? await pgGetWaSettings() : db.whatsappSettings;
              const doctorAlertPhone = usePg
                ? await pgGetDoctorAlertPhone()
                : settings.doctorAlertNumber ||
                  process.env.DOCTOR_ALERT_PHONE ||
                  "919893130360";

              const context: Record<string, string> = {
                "lead.name": patientRecord.name,
                "lead.phone": `+${patientRecord.phone}`,
                "lead.email": patientRecord.email,
                "lead.service": "",
                "appointment.date": appointmentRecord.appointment_date,
                "appointment.slot": appointmentRecord.slot_time,
                "status.label": "",
                "workspace.name": "Outline",
                patient_name: patientRecord.name,
                patient_phone: `+${patientRecord.phone}`,
                patient_email: patientRecord.email,
                appointment_date: appointmentRecord.appointment_date,
                slot_time: appointmentRecord.slot_time,
                clinic_name: "Outline",
                doctor_name: "Workspace Owner",
                referral_code: patientRecord.referral_code,
              };

              const now = new Date().toISOString();
              for (const kwStep of kwSteps) {
                const params = resolveStepParams(
                  kwStep.variable_mappings,
                  context
                );
                const recipientType =
                  kwStep.recipient_type === "DOCTOR" ? "DOCTOR" : "PATIENT";
                const targetPhone =
                  recipientType === "DOCTOR"
                    ? doctorAlertPhone
                    : patientRecord.phone;
                const { scheduledAt, isImmediateNow } = computeStepScheduledAt(
                  kwStep,
                  appointmentRecord.appointment_date,
                  appointmentRecord.slot_time
                );

                const qItem: DbWhatsAppQueueItem = {
                  id: `wa_kw_${kwStep.id}_${appointmentRecord.id}_${Date.now()}`,
                  appointment_id: appointmentRecord.id,
                  patient_id: patientRecord.id,
                  flow_id: kwFlow.id,
                  drip_step_id: kwStep.id,
                  recipient_type: recipientType,
                  patient_name: patientRecord.name,
                  phone: targetPhone,
                  template_name: kwStep.template_name,
                  template_params: params,
                  scheduled_at: scheduledAt,
                  sent_at: null,
                  status: "pending",
                  delivery_status: null,
                  meta_message_id: null,
                  error_message: null,
                  created_at: now,
                };

                if (usePg) {
                  await pgUpsertQueueItem(qItem);
                } else {
                  db.whatsappQueue.set(qItem.id, qItem);
                }

                if (isImmediateNow) {
                  const res = await sendWhatsAppTemplate({
                    to: targetPhone,
                    templateName: kwStep.template_name,
                    params,
                    phoneNumberIdOverride: settings.phoneNumberId,
                  });
                  const updatedItem: DbWhatsAppQueueItem = {
                    ...qItem,
                    sent_at: res.ok ? new Date().toISOString() : null,
                    status: res.ok ? "sent" : "failed",
                    delivery_status: res.ok ? "sent" : "failed",
                    meta_message_id: res.messageId ?? null,
                    error_message: res.error
                      ? res.errorCode
                        ? `(#${res.errorCode}) ${res.error}`
                        : res.error
                      : null,
                  };
                  if (usePg) {
                    await pgUpsertQueueItem(updatedItem);
                  } else {
                    db.whatsappQueue.set(qItem.id, updatedItem);
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  return NextResponse.json({
    received: true,
    statusesProcessed: loggedStatuses.length,
    detectedReferrals,
    triggeredBranches,
  });
}
