import {
  DbAppointment,
  DbDripFlow,
  DbDripStep,
  DbPatient,
  DbWhatsAppQueueItem,
  FlowEdgeConfig,
  PatientFlowSession,
  VariableFieldKey,
  computeStepScheduledAt,
  getServerDb,
  isAlertRecipient,
  normalizeTriggerEvent,
  resolveStepParams,
} from "@/lib/server-db";
import {
  hasPostgres,
  pgCompletePatientFlowSession,
  pgGetActivePatientFlowSession,
  pgGetAppointmentWithPatient,
  pgGetDoctorAlertPhone,
  pgGetFlowsWithStats,
  pgGetPatientById,
  pgGetWaSettings,
  pgGetWorkspaceTemplateByName,
  pgGetWorkspaceWabaSecretById,
  pgInsertAuditLog,
  pgUpsertPatientFlowSession,
  pgUpsertQueueItem,
} from "@/lib/pg-db";
import {
  normalizeWhatsAppPhone,
  sendWhatsAppInteractiveChoice,
  sendWhatsAppTemplate,
} from "@/lib/whatsapp";

export interface EmitEventContext {
  patientId: string;
  appointmentId?: string | null;
  payload?: Record<string, unknown>;
}

export interface FlowExecutionResult {
  queued: DbWhatsAppQueueItem[];
  sessionsUpdated: number;
  matchedFlowsCount?: number;
  matchedFlows?: Array<{ id: string; name: string; published: boolean }>;
}

const EVENT_KEY_ALIASES: Record<string, string[]> = {
  appointment_booked: ["BOOKING_CREATED", "booking_created", "appointment_booked"],
  appointment_completed: ["STATUS_COMPLETED", "completed", "appointment_completed"],
  no_show: ["STATUS_NO_SHOW", "no_show"],
  cancelled: ["STATUS_CANCELLED", "cancelled"],
  manual_followup: ["MANUAL", "manual_followup"],
};

function normalizeEventMatchKey(raw?: string | null): string {
  const cleaned = String(raw ?? "").trim().toUpperCase();
  return cleaned.startsWith("STATUS:") ? cleaned.slice(7) : cleaned;
}

function flowMatchesEventKey(flow: DbDripFlow, eventKey: string): boolean {
  if (!flow.enabled) return false;
  const normTarget = normalizeEventMatchKey(eventKey);
  if (
    flow.trigger_config?.eventKey === eventKey ||
    normalizeEventMatchKey(flow.trigger_config?.eventKey) === normTarget
  ) {
    return true;
  }
  const aliases = EVENT_KEY_ALIASES[eventKey] ?? [eventKey];
  if (
    aliases.includes(flow.trigger_event) ||
    normalizeEventMatchKey(flow.trigger_event) === normTarget
  ) {
    return true;
  }
  const canonical = normalizeTriggerEvent(flow.trigger_event);
  if (
    aliases.includes(canonical) ||
    normalizeEventMatchKey(canonical) === normTarget
  ) {
    return true;
  }
  // Also allow BEFORE_APPOINTMENT flows to run when appointment_booked fires
  if (
    (eventKey === "appointment_booked" || normTarget === "APPOINTMENT_BOOKED") &&
    canonical === "BEFORE_APPOINTMENT"
  ) {
    return true;
  }
  // Check any TRIGGER node inside the flow listening to this eventKey
  return flow.steps.some(
    (s) =>
      s.enabled &&
      s.node_type === "TRIGGER" &&
      s.trigger_type === "EVENT" &&
      (s.event_key === eventKey ||
        normalizeEventMatchKey(s.event_key) === normTarget)
  );
}

async function saveQueueItem(item: DbWhatsAppQueueItem): Promise<void> {
  if (hasPostgres()) {
    await pgUpsertQueueItem(item);
  } else {
    getServerDb().whatsappQueue.set(item.id, item);
  }
}

async function saveFlowSession(session: PatientFlowSession): Promise<void> {
  if (hasPostgres()) {
    await pgUpsertPatientFlowSession(session);
  } else {
    getServerDb().patientFlowSessions.set(session.id, session);
  }
}

function resolveRuntimeFlow(flow: DbDripFlow): DbDripFlow {
  if (flow.published_graph_json) {
    const pub = flow.published_graph_json;
    return {
      ...flow,
      trigger_event: pub.trigger_event ?? flow.trigger_event,
      trigger_config: pub.trigger_config ?? flow.trigger_config,
      flow_edges: pub.flow_edges ?? flow.flow_edges,
      steps: Array.isArray(pub.steps) ? pub.steps : flow.steps,
    };
  }
  if (flow.draft_graph_json && flow.enabled) {
    const draft = flow.draft_graph_json;
    return {
      ...flow,
      trigger_event: draft.trigger_event ?? flow.trigger_event,
      trigger_config: draft.trigger_config ?? flow.trigger_config,
      flow_edges: draft.flow_edges ?? flow.flow_edges,
      steps: Array.isArray(draft.steps) ? draft.steps : flow.steps,
    };
  }
  return flow;
}

function getEffectiveEdges(flow: DbDripFlow): FlowEdgeConfig[] {
  if (Array.isArray(flow.flow_edges) && flow.flow_edges.length > 0) {
    return flow.flow_edges;
  }
  // Fallback: connect trigger -> top-level unbranched steps
  const edges: FlowEdgeConfig[] = [];
  const topSteps = flow.steps.filter((s) => !s.parent_step_id);
  for (const s of topSteps) {
    edges.push({
      id: `auto_trigger_${s.id}`,
      source: "trigger",
      target: s.id,
      branch_key: null,
      branch_label: null,
    });
  }
  for (const s of flow.steps) {
    if (s.parent_step_id) {
      edges.push({
        id: `auto_branch_${s.parent_step_id}_${s.id}`,
        source: s.parent_step_id,
        target: s.id,
        branch_key: s.branch_key ?? null,
        branch_label: null,
      });
    }
  }
  return edges;
}

async function executeNodeRecursive(params: {
  flow: DbDripFlow;
  node: DbDripStep;
  edges: FlowEdgeConfig[];
  patient: DbPatient;
  appointment?: DbAppointment | null;
  doctorAlertPhone: string;
  phoneNumberId?: string;
  accessToken?: string;
  parentScheduledAtMs: number;
  visited: Set<string>;
  queuedOut: DbWhatsAppQueueItem[];
  sessionsOut: { count: number };
  activeSession?: PatientFlowSession | null;
}): Promise<void> {
  const {
    flow,
    node,
    edges,
    patient,
    appointment,
    doctorAlertPhone,
    phoneNumberId,
    accessToken,
    parentScheduledAtMs,
    visited,
    queuedOut,
    sessionsOut,
    activeSession,
  } = params;

  if (!node.enabled || visited.has(node.id)) return;
  visited.add(node.id);

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const nodeType = node.node_type ?? "MESSAGE";

  // 1. END node: complete active session and stop
  if (nodeType === "END") {
    if (activeSession) {
      if (hasPostgres()) {
        await pgCompletePatientFlowSession(activeSession.id);
      } else {
        getServerDb().patientFlowSessions.set(activeSession.id, {
          ...activeSession,
          status: "COMPLETED",
          updated_at: nowIso,
        });
      }
    }
    return;
  }

  // 2. TIME node (standalone Wait/Delay node): compute new scheduledAtMs & follow unbranched edges
  if (nodeType === "TIME") {
    const { scheduledAt } = computeStepScheduledAt(
      node,
      appointment?.appointment_date,
      appointment?.slot_time,
      parentScheduledAtMs
    );
    const nextMs = new Date(scheduledAt).getTime();

    // If T-minus BEFORE_APPOINTMENT is already in the past, skip downstream branch
    if (
      node.timing_mode === "BEFORE_APPOINTMENT" &&
      nextMs <= nowMs
    ) {
      return;
    }

    const outgoing = edges.filter(
      (e) => e.source === node.id && !e.branch_key
    );
    await Promise.all(
      outgoing.map(async (edge) => {
        const target = flow.steps.find((s) => s.id === edge.target);
        if (!target) return;
        await executeNodeRecursive({
          ...params,
          node: target,
          parentScheduledAtMs: nextMs,
        });
      })
    );
    return;
  }

  // 3. CHOICE / BRANCH node: send interactive buttons (1-3) or list (4+), and save WAITING_REPLY session
  if (nodeType === "CHOICE" || nodeType === "BRANCH") {
    const branchEdges = edges.filter(
      (e) => e.source === node.id && Boolean(e.branch_key)
    );
    const options =
      branchEdges.length > 0
        ? branchEdges.map((e) => ({
            key: e.branch_key as string,
            label: (e.branch_label || `Option ${e.branch_key}`).trim(),
          }))
        : (node.branch_options ?? []);

    if (options.length > 0) {
      const targetPhone =
        isAlertRecipient(node.recipient_type) && doctorAlertPhone
          ? doctorAlertPhone
          : normalizeWhatsAppPhone(patient.phone);

      const bodyText =
        node.prompt_text?.trim() ||
        `Hi ${patient.name}, please choose an option for your appointment${
          appointment
            ? ` on ${appointment.appointment_date} (${appointment.slot_time})`
            : ""
        }:`;

      const sendResult = await sendWhatsAppInteractiveChoice({
        to: targetPhone,
        bodyText,
        options,
        phoneNumberIdOverride: phoneNumberId,
        accessTokenOverride: accessToken,
      });

      if (hasPostgres()) {
        await pgInsertAuditLog({
          actorUserId: patient.id,
          actorName: patient.name,
          actorRole: "SYSTEM",
          workspaceId: flow.workspace_id ?? null,
          action: sendResult.ok
            ? "WHATSAPP_SEND_SUCCESS"
            : "WHATSAPP_SEND_FAILED",
          entityType: "WHATSAPP_MESSAGE",
          entityId: sendResult.messageId ?? node.id,
          summary: sendResult.ok
            ? `Meta accepted interactive choice to +${targetPhone} (id: ${sendResult.messageId ?? "n/a"}${sendResult.simulated ? ", SIMULATED" : ""})`
            : `Meta rejected interactive choice to +${targetPhone}: ${sendResult.error || "Unknown error"}`,
          metadata: {
            flowId: flow.id,
            flowName: flow.name,
            to: targetPhone,
            messageId: sendResult.messageId ?? null,
            simulated: sendResult.simulated,
            error: sendResult.error ?? null,
          },
        }).catch(() => {});
      }

      const qItem: DbWhatsAppQueueItem = {
        id: `wq_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        appointment_id: appointment?.id ?? `evt_${Date.now()}`,
        patient_id: patient.id,
        flow_id: flow.id,
        drip_step_id: node.id,
        recipient_type: isAlertRecipient(node.recipient_type)
          ? "ALERT"
          : "CUSTOMER",
        patient_name: patient.name,
        phone: targetPhone,
        template_name: node.template_name || "interactive_choice",
        template_params: options.map((o) => `${o.key}: ${o.label}`),
        scheduled_at: nowIso,
        sent_at: sendResult.ok ? nowIso : null,
        status: sendResult.ok ? "sent" : "failed",
        delivery_status: sendResult.ok ? "sent" : "failed",
        meta_message_id: sendResult.messageId ?? null,
        error_message: sendResult.ok
          ? null
          : sendResult.error ?? "Interactive send failed",
        admin_note: null,
        created_at: nowIso,
      };
      await saveQueueItem(qItem);
      queuedOut.push(qItem);

      const session: PatientFlowSession = {
        id:
          activeSession?.id ??
          `pfs_${patient.id}_${flow.id}_${Date.now()}`,
        appointment_id: appointment?.id ?? activeSession?.appointment_id ?? null,
        patient_id: patient.id,
        patient_phone: normalizeWhatsAppPhone(patient.phone),
        flow_id: flow.id,
        current_node_id: node.id,
        status: "WAITING_REPLY",
        context_json: activeSession?.context_json ?? {},
        created_at: activeSession?.created_at ?? nowIso,
        updated_at: nowIso,
      };
      await saveFlowSession(session);
      sessionsOut.count += 1;
    }
    return;
  }

  // 4. MESSAGE node: enqueue or send immediately, then follow unbranched edges
  const { scheduledAt, isImmediateNow } = computeStepScheduledAt(
    node,
    appointment?.appointment_date,
    appointment?.slot_time,
    parentScheduledAtMs
  );
  const scheduledMs = new Date(scheduledAt).getTime();

  // If BEFORE_APPOINTMENT T-minus is already in the past, skip
  if (
    node.timing_mode === "BEFORE_APPOINTMENT" &&
    scheduledMs <= nowMs
  ) {
    return;
  }

  const recipientType = isAlertRecipient(node.recipient_type)
    ? "ALERT"
    : "CUSTOMER";
  const targetPhone =
    recipientType === "ALERT" && doctorAlertPhone
      ? doctorAlertPhone
      : normalizeWhatsAppPhone(patient.phone);

  const syncedTpl =
    hasPostgres() && flow.workspace_id && node.template_name?.trim()
      ? await pgGetWorkspaceTemplateByName(
          flow.workspace_id,
          node.template_name.trim()
        ).catch(() => null)
      : null;

  const fallbackFieldByIndex: Record<number, VariableFieldKey> = {
    1: "patient_name",
    2: "appointment_date",
    3: "slot_time",
  };
  const resolverContext = {
    "lead.name": patient.name,
    "lead.phone": `+${patient.phone}`,
    "lead.email": patient.email,
    "lead.service":
      appointment?.treatment_reason || appointment?.service_name || "",
    "appointment.date": appointment?.appointment_date ?? "",
    "appointment.slot": appointment?.slot_time ?? "",
    "status.label": appointment?.status ?? "",
    "workspace.name": "Outline",
    patient_name: patient.name,
    patient_phone: `+${patient.phone}`,
    patient_email: patient.email,
    appointment_date: appointment?.appointment_date ?? "",
    slot_time: appointment?.slot_time ?? "",
    clinic_name: "Outline",
    doctor_name: "Workspace Owner",
    referral_code: patient.referral_code,
  };

  let headerParams: string[] = [];
  let templateParams: string[] = [];
  if (syncedTpl) {
    const headerVarMatches = Array.from(
      (syncedTpl.header_text ?? "").matchAll(/\{\{(\d+)\}\}/g)
    ).map((m) => Number(m[1]));
    const maxHeaderIdx =
      headerVarMatches.length > 0 ? Math.max(...headerVarMatches) : 0;

    if (maxHeaderIdx > 0) {
      const headerMappings: Record<string, VariableFieldKey> = {};
      for (let i = 1; i <= maxHeaderIdx; i++) {
        headerMappings[String(i)] =
          node.variable_mappings?.[`header_${i}`] ||
          (i === 1 ? node.variable_mappings?.["1"] || "patient_name" : "patient_name");
      }
      headerParams = resolveStepParams(headerMappings, resolverContext).map(
        (v, idx) => v.trim() || (idx === 0 ? "there" : "-")
      );
    }

    const bodyVarMatches = Array.from(
      syncedTpl.body_text.matchAll(/\{\{(\d+)\}\}/g)
    ).map((m) => Number(m[1]));
    const maxVarIdx =
      bodyVarMatches.length > 0 ? Math.max(...bodyVarMatches) : 0;

    if (maxVarIdx === 0) {
      templateParams = [];
    } else {
      const exactMappings: Record<string, VariableFieldKey> = {};
      for (let i = 1; i <= maxVarIdx; i++) {
        exactMappings[String(i)] =
          node.variable_mappings?.[String(i)] ||
          fallbackFieldByIndex[i] ||
          "patient_name";
      }
      templateParams = resolveStepParams(exactMappings, resolverContext).map(
        (v) => v.trim() || "-"
      );
    }
  } else if (
    node.variable_mappings &&
    Object.keys(node.variable_mappings).length > 0
  ) {
    templateParams = resolveStepParams(
      node.variable_mappings,
      resolverContext
    ).map((v) => v.trim() || "-");
  }

  if (node.template_name?.trim()) {
    const qItem: DbWhatsAppQueueItem = {
      id: `wq_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      appointment_id: appointment?.id ?? `evt_${Date.now()}`,
      patient_id: patient.id,
      flow_id: flow.id,
      drip_step_id: node.id,
      recipient_type: recipientType,
      patient_name: patient.name,
      phone: targetPhone,
      template_name: node.template_name,
      template_params: templateParams,
      scheduled_at: scheduledAt,
      sent_at: null,
      status: "pending",
      delivery_status: null,
      meta_message_id: null,
      error_message: null,
      admin_note: null,
      created_at: nowIso,
    };

    const delayNum = Number(node.delay_value ?? 0);
    const shouldSendSync =
      (isImmediateNow ||
        node.timing_mode === "IMMEDIATE" ||
        node.timing_direction === "immediate" ||
        delayNum === 0) &&
      parentScheduledAtMs <= nowMs + 1000;

    if (shouldSendSync) {
      const sendRes = await sendWhatsAppTemplate({
        to: targetPhone,
        templateName: node.template_name,
        params: templateParams,
        headerParams,
        languageCode: syncedTpl?.language || "en",
        phoneNumberIdOverride: phoneNumberId,
        accessTokenOverride: accessToken,
      });
      qItem.status = sendRes.ok ? "sent" : "failed";
      qItem.delivery_status = sendRes.ok ? "sent" : "failed";
      qItem.sent_at = sendRes.ok ? new Date().toISOString() : null;
      qItem.meta_message_id = sendRes.messageId ?? null;
      qItem.error_message = sendRes.ok
        ? null
        : sendRes.errorCode
          ? `(#${sendRes.errorCode}) ${sendRes.error ?? "Failed"}`
          : (sendRes.error ?? "Failed");

      if (hasPostgres()) {
        await pgInsertAuditLog({
          actorUserId: patient.id,
          actorName: patient.name,
          actorRole: "SYSTEM",
          workspaceId: flow.workspace_id ?? null,
          action: sendRes.ok ? "WHATSAPP_SEND_SUCCESS" : "WHATSAPP_SEND_FAILED",
          entityType: "WHATSAPP_MESSAGE",
          entityId: sendRes.messageId ?? qItem.id,
          summary: sendRes.ok
            ? `Meta accepted "${node.template_name}" to +${targetPhone} (HTTP ${sendRes.httpStatus ?? 200}, id: ${sendRes.messageId ?? "n/a"}${sendRes.simulated ? ", SIMULATED" : ""})`
            : `Meta rejected "${node.template_name}" to +${targetPhone} (HTTP ${sendRes.httpStatus ?? "ERR"}): ${sendRes.errorDetails || sendRes.error || "Unknown error"}`,
          metadata: {
            flowId: flow.id,
            flowName: flow.name,
            templateName: node.template_name,
            to: targetPhone,
            httpStatus: sendRes.httpStatus ?? null,
            messageId: sendRes.messageId ?? null,
            simulated: sendRes.simulated,
            error: sendRes.error ?? null,
            errorCode: sendRes.errorCode ?? null,
            errorSubcode: sendRes.errorSubcode ?? null,
            errorDetails: sendRes.errorDetails ?? null,
            rawResponse: sendRes.rawResponse ?? null,
          },
        }).catch(() => {});
      }
    } else if (hasPostgres()) {
      await pgInsertAuditLog({
        actorUserId: patient.id,
        actorName: patient.name,
        actorRole: "SYSTEM",
        workspaceId: flow.workspace_id ?? null,
        action: "WHATSAPP_STEP_QUEUED",
        entityType: "WHATSAPP_MESSAGE",
        entityId: qItem.id,
        summary: `Queued "${node.template_name}" for +${targetPhone} at ${scheduledAt} (timing: ${node.timing_mode ?? node.timing_direction ?? "delay"}, value: ${delayNum} ${node.delay_unit ?? "minutes"})`,
        metadata: {
          flowId: flow.id,
          flowName: flow.name,
          templateName: node.template_name,
          to: targetPhone,
          scheduledAt,
          timingMode: node.timing_mode ?? null,
          delayValue: node.delay_value ?? null,
          delayUnit: node.delay_unit ?? null,
        },
      }).catch(() => {});
    }

    await saveQueueItem(qItem);
    queuedOut.push(qItem);
  }

  // Follow unbranched downstream edges
  const unbranchedOutgoing = edges.filter(
    (e) => e.source === node.id && !e.branch_key
  );
  await Promise.all(
    unbranchedOutgoing.map(async (edge) => {
      const target = flow.steps.find((s) => s.id === edge.target);
      if (!target) return;
      await executeNodeRecursive({
        ...params,
        node: target,
        parentScheduledAtMs: scheduledMs,
      });
    })
  );
}

/**
 * Emits a system or custom event and executes all active flows/triggers listening to it.
 */
export async function emitEvent(
  eventKey: string,
  context: EmitEventContext
): Promise<FlowExecutionResult> {
  const usePg = hasPostgres();
  const db = getServerDb();

  let patient: DbPatient | undefined;
  let appointment: DbAppointment | null = null;

  if (usePg) {
    if (context.appointmentId) {
      const found = await pgGetAppointmentWithPatient(context.appointmentId);
      if (found) {
        appointment = found.appointment;
        patient = found.patient ?? undefined;
      }
    }
    if (!patient && context.patientId) {
      patient = (await pgGetPatientById(context.patientId)) ?? undefined;
    }
  } else {
    patient = db.patients.get(context.patientId);
    if (context.appointmentId) {
      appointment = db.appointments.get(context.appointmentId) ?? null;
    }
  }

  if (!patient) {
    return { queued: [], sessionsUpdated: 0 };
  }

  const targetWorkspaceId =
    appointment?.workspace_id ||
    (context.payload?.workspaceId as string | undefined) ||
    null;

  const flows = usePg
    ? await pgGetFlowsWithStats(targetWorkspaceId ?? undefined)
    : Array.from(db.dripFlows.values());
  const settings = usePg ? await pgGetWaSettings() : db.whatsappSettings;
  const wabaSecret =
    usePg && targetWorkspaceId
      ? await pgGetWorkspaceWabaSecretById(targetWorkspaceId).catch(() => null)
      : null;
  const doctorAlertPhone =
    wabaSecret?.alert_phone ||
    (usePg
      ? await pgGetDoctorAlertPhone()
      : settings.doctorAlertNumber ||
        process.env.DOCTOR_ALERT_PHONE ||
        "919893130360");
  const effectivePhoneNumberId =
    wabaSecret?.phone_number_id || settings.phoneNumberId;
  const effectiveAccessToken = wabaSecret?.access_token || undefined;

  const queued: DbWhatsAppQueueItem[] = [];
  const sessionsOut = { count: 0 };
  const nowMs = Date.now();

  const normTargetEvent = normalizeEventMatchKey(eventKey);

  const matchingEntries: Array<{
    flow: DbDripFlow;
    published: boolean;
  }> = [];

  for (const rawFlow of flows) {
    // Only trigger published flows so draft flows never match live events
    if (!rawFlow.published_graph_json) continue;
    const flow = resolveRuntimeFlow(rawFlow);
    if (
      targetWorkspaceId &&
      flow.workspace_id &&
      flow.workspace_id !== targetWorkspaceId
    ) {
      continue;
    }
    if (!flowMatchesEventKey(flow, eventKey)) continue;
    matchingEntries.push({
      flow,
      published: true,
    });
  }

  const matchedFlows = matchingEntries.map((m) => ({
    id: m.flow.id,
    name: m.flow.name,
    published: m.published,
  }));

  // Deduplicate: run only the primary published flow (or first active flow if none published)
  const publishedMatches = matchingEntries.filter((m) => m.published);
  const flowsToRun =
    publishedMatches.length > 0
      ? [publishedMatches[0].flow]
      : matchingEntries.length > 0
        ? [matchingEntries[0].flow]
        : [];

  for (const flow of flowsToRun) {
    const edges = getEffectiveEdges(flow);

    // Find all matching trigger source IDs (default "trigger" + any TRIGGER nodes for this eventKey)
    const triggerNodeIds = new Set<string>();
    const flowLevelCanonical = normalizeTriggerEvent(flow.trigger_event);
    const aliases = EVENT_KEY_ALIASES[eventKey] ?? [eventKey];
    if (
      flow.trigger_config?.eventKey === eventKey ||
      normalizeEventMatchKey(flow.trigger_config?.eventKey) === normTargetEvent ||
      aliases.includes(flow.trigger_event) ||
      normalizeEventMatchKey(flow.trigger_event) === normTargetEvent ||
      aliases.includes(flowLevelCanonical) ||
      normalizeEventMatchKey(flowLevelCanonical) === normTargetEvent ||
      ((eventKey === "appointment_booked" || normTargetEvent === "APPOINTMENT_BOOKED") &&
        flowLevelCanonical === "BEFORE_APPOINTMENT")
    ) {
      triggerNodeIds.add("trigger");
    }
    for (const s of flow.steps) {
      if (
        s.enabled &&
        s.node_type === "TRIGGER" &&
        s.trigger_type === "EVENT" &&
        (s.event_key === eventKey ||
          normalizeEventMatchKey(s.event_key) === normTargetEvent)
      ) {
        triggerNodeIds.add(s.id);
      }
    }

    const startTargets = edges.filter(
      (e) => triggerNodeIds.has(e.source) && !e.branch_key
    );

    await Promise.all(
      startTargets.map(async (edge) => {
        const target = flow.steps.find((s) => s.id === edge.target);
        if (!target) return;
        await executeNodeRecursive({
          flow,
          node: target,
          edges,
          patient: patient!,
          appointment,
          doctorAlertPhone,
          phoneNumberId: effectivePhoneNumberId,
          accessToken: effectiveAccessToken,
          parentScheduledAtMs: nowMs,
          visited: new Set<string>(),
          queuedOut: queued,
          sessionsOut,
        });
      })
    );
  }

  return {
    queued,
    sessionsUpdated: sessionsOut.count,
    matchedFlowsCount: matchedFlows.length,
    matchedFlows,
  };
}

function matchesEdgeBranch(
  replyText: string,
  replyId: string,
  edge: FlowEdgeConfig
): boolean {
  const cleanText = replyText.trim().toLowerCase();
  const cleanId = replyId.trim().toLowerCase();
  const key = (edge.branch_key ?? "").trim().toLowerCase();
  const label = (edge.branch_label ?? "").trim().toLowerCase();

  if (key && (cleanId === key || cleanText === key || cleanText === `option ${key}`)) {
    return true;
  }
  if (label && (cleanText === label || cleanId === label)) {
    return true;
  }
  return false;
}

/**
 * Handles an inbound WhatsApp reply against active patient_flow_sessions (recursive multi-level).
 */
export async function handleChoiceReply(params: {
  senderPhone: string;
  replyText: string;
  replyId?: string;
}): Promise<{
  matched: boolean;
  flowId?: string;
  branchKey?: string | null;
  queued: DbWhatsAppQueueItem[];
}> {
  const usePg = hasPostgres();
  const db = getServerDb();
  const normalizedPhone = normalizeWhatsAppPhone(params.senderPhone);

  let session: PatientFlowSession | null = null;
  if (usePg) {
    session = await pgGetActivePatientFlowSession(normalizedPhone);
  } else {
    const candidates = Array.from(db.patientFlowSessions.values())
      .filter(
        (s) =>
          s.patient_phone === normalizedPhone && s.status === "WAITING_REPLY"
      )
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    session = candidates[0] ?? null;
  }

  if (!session) {
    return { matched: false, queued: [] };
  }

  const flows = usePg
    ? await pgGetFlowsWithStats()
    : Array.from(db.dripFlows.values());
  const rawFlow = flows.find((f) => f.id === session!.flow_id);
  if (!rawFlow) return { matched: false, queued: [] };
  const flow = resolveRuntimeFlow(rawFlow);

  const edges = getEffectiveEdges(flow);
  const branchEdges = edges.filter(
    (e) => e.source === session!.current_node_id && Boolean(e.branch_key)
  );

  const matchedEdge = branchEdges.find((edge) =>
    matchesEdgeBranch(params.replyText, params.replyId ?? "", edge)
  );

  if (!matchedEdge) {
    return { matched: false, queued: [] };
  }

  const targetNode = flow.steps.find((s) => s.id === matchedEdge.target);
  if (!targetNode) {
    return { matched: false, queued: [] };
  }

  let patient: DbPatient | undefined;
  let appointment: DbAppointment | null = null;
  if (usePg && session.appointment_id) {
    const found = await pgGetAppointmentWithPatient(session.appointment_id);
    if (found) {
      appointment = found.appointment;
      patient = found.patient ?? undefined;
    }
  } else {
    patient = db.patients.get(session.patient_id);
    if (session.appointment_id) {
      appointment = db.appointments.get(session.appointment_id) ?? null;
    }
  }

  if (!patient) return { matched: false, queued: [] };

  const settings = usePg ? await pgGetWaSettings() : db.whatsappSettings;
  const doctorAlertPhone = usePg
    ? await pgGetDoctorAlertPhone()
    : settings.doctorAlertNumber ||
      process.env.DOCTOR_ALERT_PHONE ||
      "919893130360";

  const queued: DbWhatsAppQueueItem[] = [];
  const sessionsOut = { count: 0 };

  await executeNodeRecursive({
    flow,
    node: targetNode,
    edges,
    patient,
    appointment,
    doctorAlertPhone,
    phoneNumberId: settings.phoneNumberId,
    parentScheduledAtMs: Date.now(),
    visited: new Set<string>(),
    queuedOut: queued,
    sessionsOut,
    activeSession: session,
  });

  // If no nested CHOICE node updated the session, mark this session COMPLETED
  if (sessionsOut.count === 0) {
    if (usePg) {
      await pgCompletePatientFlowSession(session.id);
    } else {
      db.patientFlowSessions.set(session.id, {
        ...session,
        status: "COMPLETED",
        updated_at: new Date().toISOString(),
      });
    }
  }

  return {
    matched: true,
    flowId: flow.id,
    branchKey: matchedEdge.branch_key ?? null,
    queued,
  };
}
