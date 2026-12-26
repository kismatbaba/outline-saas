import { neon } from "@neondatabase/serverless";
import { Pool } from "pg";
import { buildDedupeKey, normalizePhone } from "@/lib/dedupe";
import type {
  AppointmentStatusItem,
  AppointmentStatusLogItem,
  BranchOptionConfig,
  DbAppointment,
  DbDripFlow,
  DbDripStep,
  DbPatient,
  DbWhatsAppQueueItem,
  DripStepNodeType,
  DripTriggerEvent,
  FlowCategoryType,
  FlowEdgeConfig,
  FlowEventItem,
  MenuShortcutItem,
  PatientFlowSession,
  RecipientType,
  SendWindowMode,
  ServerWhatsAppSettings,
  StatusColor,
  TimingMode,
  TriggerConfig,
  TriggerType,
  VariableFieldKey,
} from "@/lib/server-db";
import {
  SYSTEM_APPOINTMENT_STATUSES,
  SYSTEM_FLOW_EVENTS,
} from "@/lib/server-db";
import { hashPassword } from "@/lib/saas-auth";
import { normalizeWhatsAppPhone } from "@/lib/whatsapp";

export const DEFAULT_WORKSPACE_ID = "ws_demo_clinic";

function getDatabaseUrl(): string | undefined {
  return (process.env.DATABASE_URL || process.env.database_url)?.trim() || undefined;
}

export function hasPostgres(): boolean {
  return Boolean(getDatabaseUrl());
}

const globalForPool = globalThis as unknown as {
  __localPgPool?: Pool;
};

type SqlTagFn = (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Promise<Record<string, unknown>[]>;

function getSql(): SqlTagFn {
  const url = getDatabaseUrl();
  if (!url) {
    throw new Error("DATABASE_URL is not configured.");
  }

  if (url.includes("neon.tech") || url.includes("neon.")) {
    return neon(url) as unknown as SqlTagFn;
  }

  if (!globalForPool.__localPgPool) {
    const isLocal =
      url.includes("localhost") ||
      url.includes("127.0.0.1") ||
      url.includes("sslmode=disable");
    globalForPool.__localPgPool = new Pool({
      connectionString: url,
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
      ssl: isLocal ? undefined : { rejectUnauthorized: false },
    });
  }
  const pool = globalForPool.__localPgPool;
  return async (strings: TemplateStringsArray, ...values: unknown[]) => {
    let query = "";
    for (let i = 0; i < strings.length; i++) {
      query += strings[i];
      if (i < values.length) {
        query += `$${i + 1}`;
      }
    }
    const result = await pool.query(query, values);
    return result.rows as Record<string, unknown>[];
  };
}

const globalForPg = globalThis as unknown as {
  __pgSchemaPromise?: Promise<void>;
};

export async function ensurePgSchema(): Promise<void> {
  if (!hasPostgres()) return;
  if (!globalForPg.__pgSchemaPromise) {
    globalForPg.__pgSchemaPromise = (async () => {
      const sql = getSql();

      // Fast path on warm/cold starts when schema & workspace indexes are already initialized
      const [schemaCheck] = await sql`
        SELECT
          to_regclass('public.workspace_hidden_statuses') AS hidden_tbl,
          to_regclass('public.whatsapp_templates') AS templates_tbl,
          to_regclass('public.drip_flows_ws_idx') AS flows_idx,
          EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'drip_flows' AND column_name = 'published_graph_json'
          ) AS has_flow_versioning,
          EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'workspaces' AND column_name = 'allow_admin_bulk_upload'
          ) AS has_bulk_upload_flag,
          EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'patients' AND column_name = 'internal_notes'
          ) AS has_patient_profile_cols,
          EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'patients' AND column_name = 'dedupe_key'
          ) AS has_patient_dedupe_key,
          EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'last_login_at'
          ) AS has_user_last_login,
          NOT EXISTS (
            SELECT 1 FROM workspaces WHERE id IN ('ws_demo_clinic', 'ws_demo_coaching')
          ) AS no_demo_workspaces,
          NOT EXISTS (
            SELECT 1 FROM users WHERE id IN ('usr_clinic_admin', 'usr_coaching_admin')
          ) AS no_demo_users,
          to_regclass('public.idx_workspace_dedupe_key') AS patients_dedupe_idx
      `;
      if (
        schemaCheck?.hidden_tbl &&
        schemaCheck?.templates_tbl &&
        schemaCheck?.flows_idx &&
        schemaCheck?.has_flow_versioning &&
        schemaCheck?.has_bulk_upload_flag &&
        schemaCheck?.has_patient_profile_cols &&
        schemaCheck?.has_patient_dedupe_key &&
        schemaCheck?.has_user_last_login &&
        schemaCheck?.no_demo_workspaces &&
        schemaCheck?.no_demo_users &&
        schemaCheck?.patients_dedupe_idx
      ) {
        return;
      }

      await sql`
        CREATE TABLE IF NOT EXISTS patients (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL DEFAULT 'ws_demo_clinic',
          name TEXT NOT NULL,
          phone TEXT NOT NULL,
          email TEXT NOT NULL,
          referral_code TEXT NOT NULL,
          drip_opt_in BOOLEAN NOT NULL DEFAULT true,
          custom_fields JSONB NOT NULL DEFAULT '{}'::jsonb,
          last_visit_at TEXT,
          created_at TEXT NOT NULL
        )
      `;
      await sql`ALTER TABLE patients ADD COLUMN IF NOT EXISTS workspace_id TEXT NOT NULL DEFAULT 'ws_demo_clinic'`;
      await sql`ALTER TABLE patients ADD COLUMN IF NOT EXISTS custom_fields JSONB NOT NULL DEFAULT '{}'::jsonb`;
      await sql`ALTER TABLE patients ADD COLUMN IF NOT EXISTS last_visit_at TEXT`;
      await sql`ALTER TABLE patients ADD COLUMN IF NOT EXISTS current_status TEXT`;
      await sql`ALTER TABLE patients ADD COLUMN IF NOT EXISTS source TEXT`;
      await sql`ALTER TABLE patients ADD COLUMN IF NOT EXISTS tags TEXT`;
      await sql`ALTER TABLE patients ADD COLUMN IF NOT EXISTS internal_notes TEXT`;
      await sql`ALTER TABLE patients ADD COLUMN IF NOT EXISTS dedupe_key TEXT`;
      await sql`ALTER TABLE patients DROP CONSTRAINT IF EXISTS patients_phone_key`;
      await sql`ALTER TABLE patients DROP CONSTRAINT IF EXISTS patients_email_key`;
      await sql`ALTER TABLE patients DROP CONSTRAINT IF EXISTS patients_referral_code_key`;
      await sql`DROP INDEX IF EXISTS patients_ws_phone_idx`;
      await sql`DROP INDEX IF EXISTS patients_ws_3field_idx`;
      await sql`DROP INDEX IF EXISTS patients_ws_dedupe_key_idx`;

      // Backfill dedupe_key for every existing row using the exact same normalization rules as lib/dedupe.ts
      await sql`
        UPDATE patients
        SET dedupe_key =
          LOWER(REGEXP_REPLACE(TRIM(name), '\s+', ' ', 'g')) || '|' ||
          CASE
            WHEN LENGTH(REGEXP_REPLACE(phone, '[^0-9]', '', 'g')) = 10
              THEN '91' || REGEXP_REPLACE(phone, '[^0-9]', '', 'g')
            ELSE REGEXP_REPLACE(phone, '[^0-9]', '', 'g')
          END || '|' ||
          LOWER(TRIM(COALESCE(email, '')))
        WHERE dedupe_key IS DISTINCT FROM (
          LOWER(REGEXP_REPLACE(TRIM(name), '\s+', ' ', 'g')) || '|' ||
          CASE
            WHEN LENGTH(REGEXP_REPLACE(phone, '[^0-9]', '', 'g')) = 10
              THEN '91' || REGEXP_REPLACE(phone, '[^0-9]', '', 'g')
            ELSE REGEXP_REPLACE(phone, '[^0-9]', '', 'g')
          END || '|' ||
          LOWER(TRIM(COALESCE(email, '')))
        )
      `;

      // One-time cleanup: remove exact duplicate rows keeping oldest record per (workspace_id, dedupe_key)
      await sql`
        DELETE FROM patients
        WHERE id IN (
          SELECT id FROM (
            SELECT id,
                   ROW_NUMBER() OVER (
                     PARTITION BY workspace_id, dedupe_key
                     ORDER BY created_at ASC, id ASC
                   ) AS rn
            FROM patients
            WHERE dedupe_key IS NOT NULL
          ) sub
          WHERE sub.rn > 1
        )
      `;

      await sql`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_dedupe_key
        ON patients (workspace_id, dedupe_key)
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS appointments (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL DEFAULT 'ws_demo_clinic',
          patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
          appointment_date TEXT NOT NULL,
          slot_time TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'scheduled',
          treatment_reason TEXT,
          referred_by_code TEXT,
          notes TEXT,
          drip_notes TEXT,
          custom_fields JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TEXT NOT NULL
        )
      `;
      await sql`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS workspace_id TEXT NOT NULL DEFAULT 'ws_demo_clinic'`;
      await sql`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS custom_fields JSONB NOT NULL DEFAULT '{}'::jsonb`;
      await sql`ALTER TABLE patients ADD COLUMN IF NOT EXISTS drip_opt_in BOOLEAN NOT NULL DEFAULT true`;
      await sql`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS treatment_reason TEXT`;
      await sql`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS service_name TEXT`;
      await sql`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS payment_amount NUMERIC`;
      await sql`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS status_updated_at TEXT`;
      await sql`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS status_id TEXT`;

      await sql`
        CREATE TABLE IF NOT EXISTS workspaces (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          slug TEXT UNIQUE NOT NULL,
          industry TEXT NOT NULL DEFAULT 'HEALTHCARE',
          waba_id TEXT,
          phone_number_id TEXT,
          alert_phone TEXT,
          is_active BOOLEAN NOT NULL DEFAULT true,
          allow_admin_bulk_upload BOOLEAN NOT NULL DEFAULT false,
          created_at TEXT NOT NULL
        )
      `;
      await sql`ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true`;
      await sql`ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS allow_admin_bulk_upload BOOLEAN NOT NULL DEFAULT false`;

      await sql`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'ADMIN',
          workspace_id TEXT,
          created_at TEXT NOT NULL
        )
      `;
      await sql`ALTER TABLE users ALTER COLUMN workspace_id DROP NOT NULL`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TEXT`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true`;

      await sql`
        CREATE TABLE IF NOT EXISTS appointment_statuses (
          id TEXT PRIMARY KEY,
          workspace_id TEXT,
          key TEXT NOT NULL,
          label TEXT NOT NULL,
          color TEXT NOT NULL DEFAULT 'blue',
          description TEXT,
          is_system BOOLEAN NOT NULL DEFAULT false,
          sort_order INTEGER NOT NULL DEFAULT 10,
          created_at TEXT NOT NULL
        )
      `;
      await sql`ALTER TABLE appointment_statuses ADD COLUMN IF NOT EXISTS workspace_id TEXT`;
      await sql`ALTER TABLE appointment_statuses DROP CONSTRAINT IF EXISTS appointment_statuses_key_key`;
      await sql`
        CREATE UNIQUE INDEX IF NOT EXISTS appt_statuses_ws_key_idx
        ON appointment_statuses (COALESCE(workspace_id, '__global__'), key)
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS workspace_hidden_statuses (
          workspace_id TEXT NOT NULL,
          status_key TEXT NOT NULL,
          created_at TEXT NOT NULL,
          PRIMARY KEY (workspace_id, status_key)
        )
      `;
      // Remove any duplicate workspace-scoped system rows that mirror global system statuses
      await sql`
        DELETE FROM appointment_statuses a
        WHERE a.workspace_id IS NOT NULL
          AND a.is_system = true
          AND EXISTS (
            SELECT 1 FROM appointment_statuses g
            WHERE g.workspace_id IS NULL AND g.key = a.key
          )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS appointment_status_logs (
          id TEXT PRIMARY KEY,
          appointment_id TEXT NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
          workspace_id TEXT NOT NULL DEFAULT 'ws_demo_clinic',
          old_status TEXT,
          new_status TEXT NOT NULL,
          service_name TEXT,
          payment_amount NUMERIC,
          note TEXT,
          changed_by_user_id TEXT,
          changed_by_email TEXT,
          created_at TEXT NOT NULL
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS asl_appt_idx ON appointment_status_logs(appointment_id, created_at DESC)`;

      await sql`
        CREATE TABLE IF NOT EXISTS audit_logs (
          id TEXT PRIMARY KEY,
          actor_user_id TEXT,
          actor_name TEXT,
          actor_role TEXT NOT NULL DEFAULT 'SYSTEM',
          workspace_id TEXT,
          action TEXT NOT NULL,
          entity_type TEXT NOT NULL,
          entity_id TEXT,
          summary TEXT NOT NULL,
          metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TEXT NOT NULL
        )
      `;
      await sql`ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS actor_user_id TEXT`;
      await sql`ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS actor_name TEXT`;
      await sql`ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS actor_role TEXT NOT NULL DEFAULT 'SYSTEM'`;
      await sql`ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS workspace_id TEXT`;
      await sql`ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS action TEXT NOT NULL DEFAULT 'SYSTEM'`;
      await sql`ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS entity_type TEXT NOT NULL DEFAULT 'SYSTEM'`;
      await sql`ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS entity_id TEXT`;
      await sql`ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS summary TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb`;
      await sql`
        DO $$
        DECLARE col TEXT;
        BEGIN
          FOREACH col IN ARRAY ARRAY['actor_email', 'details', 'target_id'] LOOP
            BEGIN
              EXECUTE format('ALTER TABLE audit_logs ALTER COLUMN %I DROP NOT NULL', col);
            EXCEPTION WHEN undefined_column THEN NULL;
            END;
          END LOOP;
        END $$
      `;
      await sql`CREATE INDEX IF NOT EXISTS audit_logs_ws_created_idx ON audit_logs(workspace_id, created_at DESC)`;

      await sql`
        CREATE TABLE IF NOT EXISTS workspace_waba_configs (
          workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
          waba_id TEXT,
          phone_number_id TEXT,
          access_token TEXT,
          verify_token TEXT,
          display_phone TEXT,
          updated_at TEXT NOT NULL
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS drip_flows (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL DEFAULT 'ws_demo_clinic',
          trigger_event TEXT NOT NULL,
          trigger_config JSONB NOT NULL DEFAULT '{}'::jsonb,
          flow_type TEXT NOT NULL DEFAULT 'message',
          name TEXT NOT NULL,
          description TEXT,
          is_core BOOLEAN NOT NULL DEFAULT false,
          menu_shortcuts JSONB NOT NULL DEFAULT '[]'::jsonb,
          enabled BOOLEAN NOT NULL DEFAULT true,
          created_at TEXT NOT NULL
        )
      `;
      await sql`ALTER TABLE drip_flows DROP CONSTRAINT IF EXISTS drip_flows_trigger_event_key`;
      await sql`ALTER TABLE drip_flows DROP CONSTRAINT IF EXISTS drip_flows_trigger_event_check`;
      await sql`ALTER TABLE drip_flows ADD COLUMN IF NOT EXISTS workspace_id TEXT NOT NULL DEFAULT 'ws_demo_clinic'`;
      await sql`ALTER TABLE drip_flows ADD COLUMN IF NOT EXISTS trigger_config JSONB NOT NULL DEFAULT '{}'::jsonb`;
      await sql`ALTER TABLE drip_flows ADD COLUMN IF NOT EXISTS trigger_x DOUBLE PRECISION`;
      await sql`ALTER TABLE drip_flows ADD COLUMN IF NOT EXISTS trigger_y DOUBLE PRECISION`;
      await sql`ALTER TABLE drip_flows ADD COLUMN IF NOT EXISTS flow_edges JSONB NOT NULL DEFAULT '[]'::jsonb`;
      await sql`ALTER TABLE drip_flows ADD COLUMN IF NOT EXISTS flow_type TEXT NOT NULL DEFAULT 'message'`;
      await sql`ALTER TABLE drip_flows ADD COLUMN IF NOT EXISTS description TEXT`;
      await sql`ALTER TABLE drip_flows ADD COLUMN IF NOT EXISTS is_core BOOLEAN NOT NULL DEFAULT false`;
      await sql`ALTER TABLE drip_flows ADD COLUMN IF NOT EXISTS menu_shortcuts JSONB NOT NULL DEFAULT '[]'::jsonb`;
      await sql`ALTER TABLE drip_flows ADD COLUMN IF NOT EXISTS draft_graph_json JSONB`;
      await sql`ALTER TABLE drip_flows ADD COLUMN IF NOT EXISTS published_graph_json JSONB`;
      await sql`ALTER TABLE drip_flows ADD COLUMN IF NOT EXISTS published_at TEXT`;

      await sql`
        CREATE TABLE IF NOT EXISTS drip_steps (
          id TEXT PRIMARY KEY,
          flow_id TEXT NOT NULL REFERENCES drip_flows(id) ON DELETE CASCADE,
          step_order INTEGER NOT NULL,
          node_type TEXT NOT NULL DEFAULT 'MESSAGE',
          parent_step_id TEXT,
          branch_key TEXT,
          branch_options JSONB NOT NULL DEFAULT '[]'::jsonb,
          template_name TEXT NOT NULL,
          delay_value INTEGER NOT NULL DEFAULT 0,
          delay_unit TEXT NOT NULL DEFAULT 'minutes',
          timing_direction TEXT NOT NULL DEFAULT 'immediate',
          recipient_type TEXT NOT NULL DEFAULT 'PATIENT',
          variable_mappings JSONB NOT NULL DEFAULT '{}'::jsonb,
          enabled BOOLEAN NOT NULL DEFAULT true,
          created_at TEXT NOT NULL
        )
      `;
      await sql`ALTER TABLE drip_steps ADD COLUMN IF NOT EXISTS workspace_id TEXT NOT NULL DEFAULT 'ws_demo_clinic'`;
      await sql`ALTER TABLE drip_steps ADD COLUMN IF NOT EXISTS recipient_type TEXT NOT NULL DEFAULT 'PATIENT'`;
      await sql`ALTER TABLE drip_steps ADD COLUMN IF NOT EXISTS node_type TEXT NOT NULL DEFAULT 'MESSAGE'`;
      await sql`ALTER TABLE drip_steps ADD COLUMN IF NOT EXISTS parent_step_id TEXT`;
      await sql`ALTER TABLE drip_steps ADD COLUMN IF NOT EXISTS branch_key TEXT`;
      await sql`ALTER TABLE drip_steps ADD COLUMN IF NOT EXISTS branch_options JSONB NOT NULL DEFAULT '[]'::jsonb`;
      await sql`ALTER TABLE drip_steps ADD COLUMN IF NOT EXISTS timing_mode TEXT NOT NULL DEFAULT 'IMMEDIATE'`;
      await sql`ALTER TABLE drip_steps ADD COLUMN IF NOT EXISTS send_window TEXT NOT NULL DEFAULT 'ANYTIME'`;
      await sql`ALTER TABLE drip_steps ADD COLUMN IF NOT EXISTS position_x DOUBLE PRECISION`;
      await sql`ALTER TABLE drip_steps ADD COLUMN IF NOT EXISTS position_y DOUBLE PRECISION`;
      await sql`ALTER TABLE drip_steps ADD COLUMN IF NOT EXISTS trigger_type TEXT`;
      await sql`ALTER TABLE drip_steps ADD COLUMN IF NOT EXISTS event_key TEXT`;
      await sql`ALTER TABLE drip_steps ADD COLUMN IF NOT EXISTS keyword TEXT`;
      await sql`ALTER TABLE drip_steps ADD COLUMN IF NOT EXISTS fixed_datetime TEXT`;
      await sql`ALTER TABLE drip_steps ADD COLUMN IF NOT EXISTS prompt_text TEXT`;
      await sql`
        CREATE TABLE IF NOT EXISTS drip_edges (
          id TEXT PRIMARY KEY,
          flow_id TEXT NOT NULL REFERENCES drip_flows(id) ON DELETE CASCADE,
          source_node_id TEXT NOT NULL,
          target_node_id TEXT NOT NULL,
          branch_key TEXT,
          branch_label TEXT,
          trigger_type TEXT,
          created_at TEXT NOT NULL
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS drip_edges_flow_source_idx ON drip_edges(flow_id, source_node_id)`;

      await sql`
        CREATE TABLE IF NOT EXISTS flow_events (
          id TEXT PRIMARY KEY,
          key TEXT UNIQUE NOT NULL,
          label TEXT NOT NULL,
          description TEXT,
          is_system BOOLEAN NOT NULL DEFAULT false,
          created_at TEXT NOT NULL
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS patient_flow_sessions (
          id TEXT PRIMARY KEY,
          appointment_id TEXT,
          patient_id TEXT NOT NULL,
          patient_phone TEXT NOT NULL,
          flow_id TEXT NOT NULL,
          current_node_id TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'WAITING_REPLY',
          context_json JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS pfs_phone_status_idx ON patient_flow_sessions(patient_phone, status)`;
      await sql`
        UPDATE drip_steps
        SET template_name = 'appointment_confirmation_patient'
        WHERE recipient_type = 'PATIENT' AND template_name = 'appointment_alert_doctor'
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS whatsapp_templates (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL,
          meta_template_id TEXT,
          name TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'UTILITY',
          language TEXT NOT NULL DEFAULT 'en',
          status TEXT NOT NULL DEFAULT 'PENDING',
          rejected_reason TEXT,
          header_text TEXT,
          body_text TEXT NOT NULL DEFAULT '',
          footer_text TEXT,
          buttons JSONB NOT NULL DEFAULT '[]'::jsonb,
          components JSONB NOT NULL DEFAULT '[]'::jsonb,
          updated_at TEXT NOT NULL,
          created_at TEXT NOT NULL
        )
      `;
      await sql`
        CREATE UNIQUE INDEX IF NOT EXISTS wa_templates_ws_name_lang_idx
        ON whatsapp_templates(workspace_id, name, language)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS wa_templates_ws_status_idx
        ON whatsapp_templates(workspace_id, status)
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS whatsapp_queue (
          id TEXT PRIMARY KEY,
          appointment_id TEXT NOT NULL,
          patient_id TEXT,
          flow_id TEXT,
          drip_step_id TEXT,
          recipient_type TEXT NOT NULL DEFAULT 'PATIENT',
          patient_name TEXT,
          phone TEXT NOT NULL,
          template_name TEXT NOT NULL,
          template_params JSONB NOT NULL DEFAULT '[]'::jsonb,
          scheduled_at TEXT NOT NULL,
          sent_at TEXT,
          status TEXT NOT NULL DEFAULT 'pending',
          delivery_status TEXT,
          meta_message_id TEXT,
          error_message TEXT,
          admin_note TEXT,
          created_at TEXT NOT NULL
        )
      `;
      await sql`ALTER TABLE whatsapp_queue ADD COLUMN IF NOT EXISTS workspace_id TEXT NOT NULL DEFAULT 'ws_demo_clinic'`;
      await sql`ALTER TABLE whatsapp_queue ADD COLUMN IF NOT EXISTS recipient_type TEXT NOT NULL DEFAULT 'PATIENT'`;

      await sql`
        CREATE TABLE IF NOT EXISTS whatsapp_settings (
          id TEXT PRIMARY KEY,
          waba_id TEXT,
          phone_number_id TEXT,
          doctor_alert_number TEXT,
          default_country_code TEXT,
          updated_at TEXT NOT NULL
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS clinic_settings (
          id TEXT PRIMARY KEY,
          doctor_alert_phone TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `;

      await sql`ALTER TABLE whatsapp_settings ADD COLUMN IF NOT EXISTS workspace_id TEXT NOT NULL DEFAULT 'ws_demo_clinic'`;
      await sql`ALTER TABLE clinic_settings ADD COLUMN IF NOT EXISTS workspace_id TEXT NOT NULL DEFAULT 'ws_demo_clinic'`;

      const defaultDoctorPhone = normalizeWhatsAppPhone(
        process.env.DEFAULT_ALERT_PHONE ||
          process.env.DOCTOR_ALERT_PHONE ||
          process.env.DOCTOR_WHATSAPP_NUMBER ||
          "919893130360"
      );
      await sql`
        INSERT INTO clinic_settings (id, doctor_alert_phone, updated_at)
        VALUES ('default', ${defaultDoctorPhone}, ${new Date().toISOString()})
        ON CONFLICT (id) DO NOTHING
      `;

      // Ensure system events exist
      const evtNow = new Date().toISOString();
      for (const evt of SYSTEM_FLOW_EVENTS) {
        await sql`
          INSERT INTO flow_events (id, key, label, description, is_system, created_at)
          VALUES (${evt.id}, ${evt.key}, ${evt.label}, ${evt.description ?? null}, true, ${evtNow})
          ON CONFLICT (key) DO NOTHING
        `;
      }

      // Ensure system appointment statuses exist
      for (const st of SYSTEM_APPOINTMENT_STATUSES) {
        await sql`
          INSERT INTO appointment_statuses (id, workspace_id, key, label, color, description, is_system, sort_order, created_at)
          VALUES (${st.id}, NULL, ${st.key}, ${st.label}, ${st.color}, ${st.description ?? null}, true, ${st.sort_order}, ${evtNow})
          ON CONFLICT (id) DO NOTHING
        `;
      }

      // Ensure Super Admin user exists without overwriting password if already created
      const superPass = hashPassword("super1234");
      await sql`
        INSERT INTO users (id, email, name, password_hash, role, workspace_id, created_at)
        VALUES
          ('usr_super_admin', 'superadmin@saas.local', 'SaaS Owner (Super Admin)', ${superPass}, 'SUPER_ADMIN', NULL, ${evtNow})
        ON CONFLICT (id) DO NOTHING
      `;

      // One-time cleanup of legacy seeded demo workspaces, demo users, and demo flows/records
      await sql`DELETE FROM whatsapp_queue WHERE workspace_id IN ('ws_demo_clinic', 'ws_demo_coaching')`;
      await sql`DELETE FROM drip_steps WHERE workspace_id IN ('ws_demo_clinic', 'ws_demo_coaching')`;
      await sql`DELETE FROM drip_flows WHERE workspace_id IN ('ws_demo_clinic', 'ws_demo_coaching')`;
      await sql`DELETE FROM appointments WHERE workspace_id IN ('ws_demo_clinic', 'ws_demo_coaching')`;
      await sql`DELETE FROM patients WHERE workspace_id IN ('ws_demo_clinic', 'ws_demo_coaching')`;
      await sql`DELETE FROM whatsapp_templates WHERE workspace_id IN ('ws_demo_clinic', 'ws_demo_coaching')`;
      await sql`DELETE FROM whatsapp_settings WHERE workspace_id IN ('ws_demo_clinic', 'ws_demo_coaching')`;
      await sql`DELETE FROM clinic_settings WHERE workspace_id IN ('ws_demo_clinic', 'ws_demo_coaching')`;
      await sql`DELETE FROM workspace_hidden_statuses WHERE workspace_id IN ('ws_demo_clinic', 'ws_demo_coaching')`;
      await sql`DELETE FROM appointment_statuses WHERE workspace_id IN ('ws_demo_clinic', 'ws_demo_coaching')`;
      await sql`DELETE FROM audit_logs WHERE workspace_id IN ('ws_demo_clinic', 'ws_demo_coaching')`;
      await sql`DELETE FROM users WHERE id IN ('usr_clinic_admin', 'usr_coaching_admin') OR workspace_id IN ('ws_demo_clinic', 'ws_demo_coaching')`;
      await sql`DELETE FROM workspaces WHERE id IN ('ws_demo_clinic', 'ws_demo_coaching')`;

      // Ensure core flows exist without ever overwriting existing admin-configured flows/steps
      const now = new Date().toISOString();
      const defaultShortcuts = JSON.stringify([
        { id: "sc_1", label: "Book Slot", targetFlowId: "flow_booking_created" },
        { id: "sc_2", label: "Reschedule", targetFlowId: "flow_pre_appointment" },
        { id: "sc_3", label: "Clinic Location", targetFlowId: "" },
        { id: "sc_4", label: "Services", targetFlowId: "" },
        { id: "sc_5", label: "Talk to Doctor", targetFlowId: "" },
      ]);
      const coreDefaults: [
        string,
        DripTriggerEvent,
        FlowCategoryType,
        string,
        string,
        string,
      ][] = [
        [
          "flow_booking_created",
          "booking_created",
          "welcome",
          "Welcome Flow",
          "Instant greeting & booking confirmation triggered when a patient books.",
          "[]",
        ],
        [
          "flow_pre_appointment",
          "pre_appointment",
          "message",
          "Message Flow",
          "Multi-step automated countdown reminders, tips, and follow-up sequences.",
          "[]",
        ],
        [
          "flow_completed",
          "completed",
          "participation",
          "Participation Flow (Completed)",
          "Event-triggered post-visit review & VIP referral pass branch.",
          "[]",
        ],
        [
          "flow_no_show",
          "no_show",
          "participation",
          "Participation Flow (No-Show)",
          "Action-triggered rebooking branch when a patient misses a slot.",
          "[]",
        ],
        [
          "flow_menu",
          "menu",
          "menu",
          "Menu Flow",
          "Quick-reply shortcut buttons that route patients directly to a flow.",
          defaultShortcuts,
        ],
      ];
      for (const [id, trigger, flowType, name, desc, shortcuts] of coreDefaults) {
        await sql`
          INSERT INTO drip_flows (
            id, trigger_event, flow_type, name, description, is_core, menu_shortcuts, enabled, created_at
          )
          VALUES (
            ${id}, ${trigger}, ${flowType}, ${name}, ${desc}, true, ${shortcuts}::jsonb, true, ${now}
          )
          ON CONFLICT (id) DO UPDATE SET
            is_core = true,
            flow_type = EXCLUDED.flow_type
        `;
      }
      await sql`
        CREATE INDEX IF NOT EXISTS drip_flows_ws_idx
        ON drip_flows(workspace_id, is_core DESC, created_at ASC)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS drip_steps_ws_flow_idx
        ON drip_steps(workspace_id, flow_id, step_order ASC)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS appointments_ws_created_idx
        ON appointments(workspace_id, created_at DESC)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS whatsapp_queue_ws_step_idx
        ON whatsapp_queue(workspace_id, drip_step_id)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS appt_statuses_ws_idx
        ON appointment_statuses(workspace_id, sort_order ASC)
      `;
    })().catch((err) => {
      globalForPg.__pgSchemaPromise = undefined;
      throw err;
    });
  }
  await globalForPg.__pgSchemaPromise;
}

/* -------------------------------------------------------------------------- */
/* Drip Flows & Steps                                                         */
/* -------------------------------------------------------------------------- */

export async function pgGetFlowsWithStats(
  workspaceId: string = DEFAULT_WORKSPACE_ID
) {
  await ensurePgSchema();
  const sql = getSql();

  const [flowRows, stepRows, edgeRows, queueRows] = await Promise.all([
    sql`
      SELECT id, workspace_id, trigger_event, trigger_config, trigger_x, trigger_y, flow_edges,
             draft_graph_json, published_graph_json, published_at,
             flow_type, name, description, is_core, menu_shortcuts, enabled, created_at
      FROM drip_flows
      WHERE workspace_id = ${workspaceId}
      ORDER BY is_core DESC, CASE trigger_event
        WHEN 'booking_created' THEN 1
        WHEN 'BOOKING_CREATED' THEN 1
        WHEN 'pre_appointment' THEN 2
        WHEN 'BEFORE_APPOINTMENT' THEN 2
        WHEN 'completed' THEN 3
        WHEN 'STATUS_COMPLETED' THEN 3
        WHEN 'no_show' THEN 4
        WHEN 'STATUS_NO_SHOW' THEN 4
        WHEN 'menu' THEN 5
        ELSE 6
      END, created_at ASC
    `,
    sql`
      SELECT id, workspace_id, flow_id, step_order, node_type, trigger_type, event_key, keyword,
             fixed_datetime, prompt_text, parent_step_id, branch_key, branch_options,
             template_name, delay_value, delay_unit, timing_direction, timing_mode, send_window,
             recipient_type, variable_mappings, position_x, position_y, enabled, created_at
      FROM drip_steps
      WHERE workspace_id = ${workspaceId}
      ORDER BY step_order ASC
    `,
    sql`
      SELECT e.id, e.flow_id, e.source_node_id, e.target_node_id, e.branch_key, e.branch_label, e.trigger_type
      FROM drip_edges e
      INNER JOIN drip_flows f ON f.id = e.flow_id
      WHERE f.workspace_id = ${workspaceId}
    `,
    sql`
      SELECT drip_step_id, status, delivery_status
      FROM whatsapp_queue
      WHERE workspace_id = ${workspaceId} AND drip_step_id IS NOT NULL
    `,
  ]);

  const statsMap = new Map<
    string,
    { sent: number; delivered: number; read: number; failed: number }
  >();

  for (const q of queueRows) {
    const stepId = q.drip_step_id as string;
    const entry = statsMap.get(stepId) ?? {
      sent: 0,
      delivered: 0,
      read: 0,
      failed: 0,
    };
    if (q.status === "failed" || q.delivery_status === "failed") {
      entry.failed += 1;
    } else if (q.delivery_status === "read") {
      entry.read += 1;
      entry.delivered += 1;
      entry.sent += 1;
    } else if (q.delivery_status === "delivered") {
      entry.delivered += 1;
      entry.sent += 1;
    } else if (q.status === "sent" || q.delivery_status === "sent") {
      entry.sent += 1;
    }
    statsMap.set(stepId, entry);
  }

  return flowRows.map((f) => {
    const steps = stepRows
      .filter((s) => s.flow_id === f.id)
      .map((s) => ({
        id: s.id as string,
        flow_id: s.flow_id as string,
        step_order: Number(s.step_order),
        node_type: ((s.node_type as DripStepNodeType | null) ??
          "MESSAGE") as DripStepNodeType,
        trigger_type: (s.trigger_type as TriggerType | null) ?? null,
        event_key: (s.event_key as string | null) ?? null,
        keyword: (s.keyword as string | null) ?? null,
        fixed_datetime: (s.fixed_datetime as string | null) ?? null,
        prompt_text: (s.prompt_text as string | null) ?? null,
        parent_step_id: (s.parent_step_id as string | null) ?? null,
        branch_key: (s.branch_key as string | null) ?? null,
        branch_options: Array.isArray(s.branch_options)
          ? (s.branch_options as BranchOptionConfig[])
          : [],
        template_name: s.template_name as string,
        delay_value: Number(s.delay_value),
        delay_unit: s.delay_unit as DbDripStep["delay_unit"],
        timing_direction: s.timing_direction as DbDripStep["timing_direction"],
        timing_mode: ((s.timing_mode as TimingMode | null) ??
          (s.timing_direction === "before"
            ? "BEFORE_APPOINTMENT"
            : s.timing_direction === "after"
              ? "DELAY_AFTER_TRIGGER"
              : "IMMEDIATE")) as TimingMode,
        send_window: ((s.send_window as SendWindowMode | null) ??
          "ANYTIME") as SendWindowMode,
        recipient_type: ((s.recipient_type as RecipientType) === "DOCTOR"
          ? "DOCTOR"
          : "PATIENT") as RecipientType,
        variable_mappings: (s.variable_mappings ?? {}) as Record<
          string,
          VariableFieldKey
        >,
        position_x:
          s.position_x !== null && s.position_x !== undefined
            ? Number(s.position_x)
            : null,
        position_y:
          s.position_y !== null && s.position_y !== undefined
            ? Number(s.position_y)
            : null,
        enabled: Boolean(s.enabled),
        created_at: s.created_at as string,
        stats: statsMap.get(s.id as string) ?? {
          sent: 0,
          delivered: 0,
          read: 0,
          failed: 0,
        },
      }));

    return {
      id: f.id as string,
      workspace_id: (f.workspace_id as string | null) ?? DEFAULT_WORKSPACE_ID,
      trigger_event: f.trigger_event as DripTriggerEvent,
      trigger_config: (f.trigger_config ?? {}) as TriggerConfig,
      trigger_x:
        f.trigger_x !== null && f.trigger_x !== undefined
          ? Number(f.trigger_x)
          : null,
      trigger_y:
        f.trigger_y !== null && f.trigger_y !== undefined
          ? Number(f.trigger_y)
          : null,
      flow_edges: (() => {
        const dbEdges = edgeRows
          .filter((e) => e.flow_id === f.id)
          .map((e) => ({
            id: e.id as string,
            source: e.source_node_id as string,
            target: e.target_node_id as string,
            branch_key: (e.branch_key as string | null) ?? null,
            branch_label: (e.branch_label as string | null) ?? null,
            trigger_type: (e.trigger_type as TriggerType | null) ?? null,
            sourceHandle: e.branch_key
              ? `branch-${e.branch_key as string}`
              : null,
          }));
        if (dbEdges.length > 0) return dbEdges;
        return Array.isArray(f.flow_edges)
          ? (f.flow_edges as FlowEdgeConfig[])
          : [];
      })(),
      flow_type: (f.flow_type as FlowCategoryType) ?? "message",
      name: f.name as string,
      description: (f.description as string | null) ?? null,
      is_core: Boolean(f.is_core),
      menu_shortcuts: Array.isArray(f.menu_shortcuts)
        ? (f.menu_shortcuts as MenuShortcutItem[])
        : [],
      draft_graph_json: (f.draft_graph_json as DbDripFlow["draft_graph_json"]) ?? null,
      published_graph_json: (f.published_graph_json as DbDripFlow["published_graph_json"]) ?? null,
      published_at: (f.published_at as string | null) ?? null,
      enabled: Boolean(f.enabled),
      created_at: f.created_at as string,
      steps,
    };
  });
}

export async function pgGetFlowByTrigger(
  triggerEvent: DripTriggerEvent,
  workspaceId: string = DEFAULT_WORKSPACE_ID
): Promise<DbDripFlow | null> {
  const flows = await pgGetFlowsWithStats(workspaceId);
  return flows.find((f) => f.trigger_event === triggerEvent) ?? null;
}

export async function pgAddStep(
  triggerEvent: DripTriggerEvent,
  step: Omit<DbDripStep, "flow_id" | "step_order">,
  workspaceId: string = DEFAULT_WORKSPACE_ID
) {
  await ensurePgSchema();
  const sql = getSql();

  const flowRows = await sql`
    SELECT id FROM drip_flows
    WHERE workspace_id = ${workspaceId} AND trigger_event = ${triggerEvent}
    LIMIT 1
  `;
  if (flowRows.length === 0) return null;
  const flowId = flowRows[0].id as string;

  const maxRows = await sql`
    SELECT COALESCE(MAX(step_order), 0)::int AS max_order
    FROM drip_steps WHERE flow_id = ${flowId}
  `;
  const nextOrder = Number(maxRows[0]?.max_order ?? 0) + 1;

  await sql`
    INSERT INTO drip_steps (
      id, workspace_id, flow_id, step_order, node_type, parent_step_id, branch_key, branch_options,
      template_name, delay_value, delay_unit, timing_direction, recipient_type,
      variable_mappings, enabled, created_at
    ) VALUES (
      ${step.id},
      ${workspaceId},
      ${flowId},
      ${nextOrder},
      ${step.node_type === "BRANCH" ? "BRANCH" : "MESSAGE"},
      ${step.parent_step_id ?? null},
      ${step.branch_key ?? null},
      ${JSON.stringify(step.branch_options ?? [])}::jsonb,
      ${step.template_name},
      ${step.delay_value},
      ${step.delay_unit},
      ${step.timing_direction},
      ${step.recipient_type ?? "PATIENT"},
      ${JSON.stringify(step.variable_mappings ?? {})}::jsonb,
      ${step.enabled},
      ${step.created_at}
    )
  `;

  return pgGetFlowsWithStats(workspaceId);
}

export async function pgCreateFlow(
  input: {
    name: string;
    flowType?: FlowCategoryType;
    triggerEvent?: DripTriggerEvent;
    description?: string;
    duplicateFromFlowId?: string;
  },
  workspaceId: string = DEFAULT_WORKSPACE_ID
) {
  await ensurePgSchema();
  const sql = getSql();
  const id = `flow_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();

  const triggerEvt = input.triggerEvent ?? "booking_created";
  const initialTriggerConfig = JSON.stringify({
    eventKey: triggerEvt,
    published: false,
  });

  await sql`
    INSERT INTO drip_flows (
      id, workspace_id, trigger_event, trigger_config, trigger_x, trigger_y,
      flow_type, name, description, is_core, menu_shortcuts, enabled, created_at
    ) VALUES (
      ${id},
      ${workspaceId},
      ${triggerEvt},
      ${initialTriggerConfig}::jsonb,
      120,
      140,
      ${input.flowType ?? "custom"},
      ${input.name.trim()},
      ${input.description?.trim() ?? "Custom automated WhatsApp flow."},
      false,
      '[]'::jsonb,
      true,
      ${now}
    )
  `;

  if (input.duplicateFromFlowId) {
    const sourceSteps = await sql`
      SELECT * FROM drip_steps WHERE flow_id = ${input.duplicateFromFlowId} ORDER BY step_order ASC
    `;
    const idMap = new Map<string, string>();
    for (let i = 0; i < sourceSteps.length; i++) {
      const oldId = sourceSteps[i].id as string;
      const newStepId = `step_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`;
      idMap.set(oldId, newStepId);
    }
    for (let i = 0; i < sourceSteps.length; i++) {
      const s = sourceSteps[i];
      const newStepId = idMap.get(s.id as string)!;
      const mappedParent = s.parent_step_id
        ? (idMap.get(s.parent_step_id as string) ?? null)
        : null;
      await sql`
        INSERT INTO drip_steps (
          id, workspace_id, flow_id, step_order, node_type, parent_step_id, branch_key, branch_options,
          template_name, delay_value, delay_unit, timing_direction, recipient_type,
          variable_mappings, enabled, created_at
        ) VALUES (
          ${newStepId},
          ${workspaceId},
          ${id},
          ${i + 1},
          ${(s.node_type as string) === "BRANCH" ? "BRANCH" : "MESSAGE"},
          ${mappedParent},
          ${(s.branch_key as string | null) ?? null},
          ${JSON.stringify(s.branch_options ?? [])}::jsonb,
          ${s.template_name as string},
          ${Number(s.delay_value)},
          ${s.delay_unit as string},
          ${s.timing_direction as string},
          ${(s.recipient_type as string) || "PATIENT"},
          ${JSON.stringify(s.variable_mappings ?? {})}::jsonb,
          ${Boolean(s.enabled)},
          ${now}
        )
      `;
    }
  }

  return { id, flows: await pgGetFlowsWithStats(workspaceId) };
}

export async function pgDeleteCustomFlow(
  flowId: string,
  workspaceId: string = DEFAULT_WORKSPACE_ID
) {
  await ensurePgSchema();
  const sql = getSql();
  await sql`DELETE FROM drip_flows WHERE id = ${flowId} AND workspace_id = ${workspaceId} AND is_core = false`;
  return pgGetFlowsWithStats(workspaceId);
}

export async function pgDeleteWorkspaceFlowById(input: {
  workspaceId: string;
  flowId: string;
  actor: { id: string; name: string; email: string; role: string };
}): Promise<{
  deletedName: string;
  flows: Awaited<ReturnType<typeof pgGetFlowsWithStats>>;
} | null> {
  await ensurePgSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT id, name FROM drip_flows
    WHERE id = ${input.flowId} AND workspace_id = ${input.workspaceId}
    LIMIT 1
  `;
  if (rows.length === 0) return null;
  const flowName = (rows[0].name as string | null) ?? input.flowId;

  await sql`
    DELETE FROM drip_flows
    WHERE id = ${input.flowId} AND workspace_id = ${input.workspaceId}
  `;

  await pgInsertAuditLog({
    actorUserId: input.actor.id,
    actorName: input.actor.name || input.actor.email,
    actorRole: input.actor.role,
    workspaceId: input.workspaceId,
    action: "FLOW_DELETED",
    entityType: "FLOW",
    entityId: input.flowId,
    summary: `Deleted WhatsApp flow "${flowName}" (${input.flowId})`,
  });

  const flows = await pgGetFlowsWithStats(input.workspaceId);
  return { deletedName: flowName, flows };
}

export async function pgResolveWebhookWorkspaceAndLogError(input: {
  wamid: string;
  phoneNumberId?: string;
  status: string;
  errorMessage?: string | null;
}): Promise<string | null> {
  await ensurePgSchema();
  const sql = getSql();

  if (input.status === "failed" && input.errorMessage) {
    await sql`
      UPDATE whatsapp_queue
      SET error_message = ${input.errorMessage}
      WHERE meta_message_id = ${input.wamid}
    `;
  }

  const qRows = await sql`
    SELECT workspace_id FROM whatsapp_queue
    WHERE meta_message_id = ${input.wamid}
    LIMIT 1
  `;
  if (qRows.length > 0 && qRows[0].workspace_id) {
    return qRows[0].workspace_id as string;
  }

  if (input.phoneNumberId) {
    const wsRows = await sql`
      SELECT id FROM workspaces
      WHERE phone_number_id = ${input.phoneNumberId}
      LIMIT 1
    `;
    if (wsRows.length > 0) return wsRows[0].id as string;
    const cfgRows = await sql`
      SELECT workspace_id FROM workspace_waba_configs
      WHERE phone_number_id = ${input.phoneNumberId}
      LIMIT 1
    `;
    if (cfgRows.length > 0) return cfgRows[0].workspace_id as string;
  }

  return null;
}

export async function pgSaveFlow(
  flowIdOrTrigger: string,
  patch: {
    name?: string;
    triggerEvent?: DripTriggerEvent;
    triggerConfig?: TriggerConfig;
    triggerX?: number | null;
    triggerY?: number | null;
    flowEdges?: FlowEdgeConfig[];
    enabled?: boolean;
    menuShortcuts?: MenuShortcutItem[];
    steps?: Partial<DbDripStep>[];
    publish?: boolean;
  },
  workspaceId: string = DEFAULT_WORKSPACE_ID
) {
  await ensurePgSchema();
  const sql = getSql();

  const flowRows = await sql`
    SELECT id FROM drip_flows
    WHERE workspace_id = ${workspaceId} AND (id = ${flowIdOrTrigger} OR trigger_event = ${flowIdOrTrigger})
    ORDER BY is_core DESC LIMIT 1
  `;
  if (flowRows.length === 0) return null;
  const flowId = flowRows[0].id as string;

  if (typeof patch.enabled === "boolean") {
    await sql`UPDATE drip_flows SET enabled = ${patch.enabled} WHERE id = ${flowId}`;
  }
  if (typeof patch.name === "string" && patch.name.trim()) {
    await sql`UPDATE drip_flows SET name = ${patch.name.trim()} WHERE id = ${flowId}`;
  }
  if (typeof patch.triggerEvent === "string" && patch.triggerEvent.trim()) {
    await sql`UPDATE drip_flows SET trigger_event = ${patch.triggerEvent.trim()} WHERE id = ${flowId}`;
  }
  if (patch.triggerConfig && typeof patch.triggerConfig === "object") {
    await sql`
      UPDATE drip_flows
      SET trigger_config = ${JSON.stringify(patch.triggerConfig)}::jsonb
      WHERE id = ${flowId}
    `;
  }
  if (typeof patch.triggerX === "number" && typeof patch.triggerY === "number") {
    await sql`
      UPDATE drip_flows
      SET trigger_x = ${patch.triggerX}, trigger_y = ${patch.triggerY}
      WHERE id = ${flowId}
    `;
  }
  if (Array.isArray(patch.flowEdges)) {
    await sql`
      UPDATE drip_flows
      SET flow_edges = ${JSON.stringify(patch.flowEdges)}::jsonb
      WHERE id = ${flowId}
    `;
    await sql`DELETE FROM drip_edges WHERE flow_id = ${flowId}`;
    const edgeNow = new Date().toISOString();
    for (let idx = 0; idx < patch.flowEdges.length; idx++) {
      const e = patch.flowEdges[idx];
      const edgeId =
        e.id ||
        `edge_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
      await sql`
        INSERT INTO drip_edges (
          id, flow_id, source_node_id, target_node_id, branch_key, branch_label, trigger_type, created_at
        ) VALUES (
          ${edgeId},
          ${flowId},
          ${e.source},
          ${e.target},
          ${e.branch_key ?? null},
          ${e.branch_label ?? null},
          ${e.trigger_type ?? null},
          ${edgeNow}
        )
      `;
    }
  }
  if (Array.isArray(patch.menuShortcuts)) {
    await sql`
      UPDATE drip_flows
      SET menu_shortcuts = ${JSON.stringify(patch.menuShortcuts)}::jsonb
      WHERE id = ${flowId}
    `;
  }

  if (Array.isArray(patch.steps)) {
    await sql`DELETE FROM drip_steps WHERE flow_id = ${flowId}`;
    const now = new Date().toISOString();

    for (let idx = 0; idx < patch.steps.length; idx++) {
      const s = patch.steps[idx];
      const id =
        s.id ??
        `step_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
      const timingMode: TimingMode =
        s.timing_mode ??
        (s.timing_direction === "before"
          ? "BEFORE_APPOINTMENT"
          : s.timing_direction === "after"
            ? "DELAY_AFTER_TRIGGER"
            : "IMMEDIATE");
      const timingDirection =
        timingMode === "BEFORE_APPOINTMENT"
          ? "before"
          : timingMode === "DELAY_AFTER_TRIGGER"
            ? "after"
            : "immediate";

      await sql`
        INSERT INTO drip_steps (
          id, workspace_id, flow_id, step_order, node_type, trigger_type, event_key, keyword,
          fixed_datetime, prompt_text, parent_step_id, branch_key, branch_options,
          template_name, delay_value, delay_unit, timing_direction, timing_mode, send_window,
          recipient_type, variable_mappings, position_x, position_y, enabled, created_at
        ) VALUES (
          ${id},
          ${workspaceId},
          ${flowId},
          ${idx + 1},
          ${s.node_type ?? "MESSAGE"},
          ${s.trigger_type ?? null},
          ${s.event_key ?? null},
          ${s.keyword ?? null},
          ${s.fixed_datetime ?? null},
          ${s.prompt_text ?? null},
          ${s.parent_step_id ?? null},
          ${s.branch_key ?? null},
          ${JSON.stringify(s.branch_options ?? [])}::jsonb,
          ${(s.template_name ?? "").trim()},
          ${Math.max(0, Number(s.delay_value ?? 0))},
          ${s.delay_unit ?? "minutes"},
          ${timingDirection},
          ${timingMode},
          ${s.send_window ?? "ANYTIME"},
          ${s.recipient_type === "DOCTOR" || s.recipient_type === "ALERT" ? "DOCTOR" : "PATIENT"},
          ${JSON.stringify(s.variable_mappings ?? {})}::jsonb,
          ${typeof s.position_x === "number" ? s.position_x : null},
          ${typeof s.position_y === "number" ? s.position_y : null},
          ${s.enabled ?? true},
          ${s.created_at ?? now}
        )
      `;
    }
  }

  const updatedFlows = await pgGetFlowsWithStats(workspaceId);
  const currentFlow = updatedFlows.find((f) => f.id === flowId);
  if (currentFlow) {
    const snapshot = {
      trigger_event: currentFlow.trigger_event,
      trigger_config: currentFlow.trigger_config ?? {},
      trigger_x: currentFlow.trigger_x ?? null,
      trigger_y: currentFlow.trigger_y ?? null,
      flow_edges: currentFlow.flow_edges ?? [],
      steps: currentFlow.steps,
    };
    const snapshotJson = JSON.stringify(snapshot);
    if (patch.publish) {
      const pubAt = new Date().toISOString();
      await sql`
        UPDATE drip_flows
        SET draft_graph_json = ${snapshotJson}::jsonb,
            published_graph_json = ${snapshotJson}::jsonb,
            published_at = ${pubAt}
        WHERE id = ${flowId}
      `;
      currentFlow.draft_graph_json = snapshot;
      currentFlow.published_graph_json = snapshot;
      currentFlow.published_at = pubAt;
    } else {
      await sql`
        UPDATE drip_flows
        SET draft_graph_json = ${snapshotJson}::jsonb
        WHERE id = ${flowId}
      `;
      currentFlow.draft_graph_json = snapshot;
    }
  }

  return updatedFlows;
}

export async function pgDeleteStep(
  triggerEvent: DripTriggerEvent,
  stepId: string,
  workspaceId: string = DEFAULT_WORKSPACE_ID
) {
  await ensurePgSchema();
  const sql = getSql();

  const flowRows = await sql`
    SELECT id FROM drip_flows WHERE workspace_id = ${workspaceId} AND trigger_event = ${triggerEvent} LIMIT 1
  `;
  if (flowRows.length === 0) return null;
  const flowId = flowRows[0].id as string;

  await sql`
    DELETE FROM drip_steps WHERE id = ${stepId} AND flow_id = ${flowId}
  `;

  const remaining = await sql`
    SELECT id FROM drip_steps WHERE flow_id = ${flowId} ORDER BY step_order ASC
  `;
  for (let i = 0; i < remaining.length; i++) {
    await sql`
      UPDATE drip_steps SET step_order = ${i + 1} WHERE id = ${remaining[i].id}
    `;
  }

  return pgGetFlowsWithStats(workspaceId);
}

/* -------------------------------------------------------------------------- */
/* Patients, Appointments & Queue                                             */
/* -------------------------------------------------------------------------- */

export async function pgUpsertPatient(
  input: {
    name: string;
    phone: string;
    email: string;
    customFields?: Record<string, unknown>;
  },
  workspaceId: string = DEFAULT_WORKSPACE_ID
): Promise<DbPatient> {
  await ensurePgSchema();
  const sql = getSql();
  const normalizedPhone = normalizePhone(input.phone);
  const dedupeKey = buildDedupeKey(input.name, normalizedPhone, input.email);
  const now = new Date().toISOString();

  const existing = await sql`
    SELECT id, name, phone, email, referral_code, last_visit_at, created_at
    FROM patients
    WHERE workspace_id = ${workspaceId} AND dedupe_key = ${dedupeKey}
    LIMIT 1
  `;

  if (existing.length > 0) {
    const row = existing[0];
    await sql`
      UPDATE patients
      SET name = ${input.name.trim()},
          email = ${input.email.trim()},
          dedupe_key = ${dedupeKey},
          last_visit_at = ${now}
      WHERE id = ${row.id}
    `;
    return {
      id: row.id as string,
      workspace_id: workspaceId,
      name: input.name.trim(),
      phone: normalizedPhone,
      email: input.email.trim(),
      referral_code: row.referral_code as string,
      last_visit_at: now,
      created_at: row.created_at as string,
    };
  }

  const id = `pat_${workspaceId}_${normalizedPhone}_${Date.now()}`;
  const prefix = input.name
    .replace(/[^a-zA-Z]/g, "")
    .slice(0, 3)
    .toUpperCase()
    .padEnd(3, "X");
  const referralCode = `VIP-Card-${prefix}${normalizedPhone.slice(-4)}`;

  await sql`
    INSERT INTO patients (
      id, workspace_id, name, phone, email, referral_code, dedupe_key, custom_fields, last_visit_at, created_at
    )
    VALUES (
      ${id}, ${workspaceId}, ${input.name.trim()}, ${normalizedPhone}, ${input.email.trim()},
      ${referralCode}, ${dedupeKey}, ${JSON.stringify(input.customFields ?? {})}::jsonb, ${now}, ${now}
    )
    ON CONFLICT (workspace_id, dedupe_key) DO NOTHING
  `;

  return {
    id,
    workspace_id: workspaceId,
    name: input.name.trim(),
    phone: normalizedPhone,
    email: input.email.trim(),
    referral_code: referralCode,
    last_visit_at: now,
    created_at: now,
  };
}

export async function pgUpdatePatientDripOptIn(
  rawPhone: string,
  optIn: boolean,
  workspaceId: string = DEFAULT_WORKSPACE_ID
): Promise<void> {
  await ensurePgSchema();
  const sql = getSql();
  const phone = normalizeWhatsAppPhone(rawPhone);
  await sql`
    UPDATE patients SET drip_opt_in = ${optIn}
    WHERE workspace_id = ${workspaceId} AND phone = ${phone}
  `;
}

export async function pgIsPatientOptedIn(patientId: string): Promise<boolean> {
  await ensurePgSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT drip_opt_in FROM patients WHERE id = ${patientId} LIMIT 1
  `;
  if (rows.length === 0) return true;
  return rows[0].drip_opt_in !== false;
}

export async function pgIsSlotBooked(
  dateKey: string,
  slotTime: string,
  workspaceId: string = DEFAULT_WORKSPACE_ID
): Promise<boolean> {
  await ensurePgSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT id FROM appointments
    WHERE workspace_id = ${workspaceId}
      AND appointment_date = ${dateKey}
      AND slot_time = ${slotTime}
      AND status != 'cancelled'
    LIMIT 1
  `;
  return rows.length > 0;
}

export async function pgInsertAppointment(appt: DbAppointment): Promise<void> {
  await ensurePgSchema();
  const sql = getSql();
  const wsId = appt.workspace_id ?? DEFAULT_WORKSPACE_ID;
  await sql`
    INSERT INTO appointments (
      id, workspace_id, patient_id, appointment_date, slot_time, status,
      treatment_reason, referred_by_code, notes, drip_notes, custom_fields, created_at
    ) VALUES (
      ${appt.id},
      ${wsId},
      ${appt.patient_id},
      ${appt.appointment_date},
      ${appt.slot_time},
      ${appt.status},
      ${appt.treatment_reason ?? "General Consultation"},
      ${appt.referred_by_code},
      ${appt.notes},
      ${appt.drip_notes ?? null},
      ${JSON.stringify(appt.custom_fields ?? {})}::jsonb,
      ${appt.created_at}
    )
  `;
}

export async function pgGetAppointmentWithPatient(id: string): Promise<{
  appointment: DbAppointment;
  patient: DbPatient | null;
} | null> {
  await ensurePgSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT * FROM appointments WHERE id = ${id} LIMIT 1
  `;
  if (rows.length === 0) return null;
  const r = rows[0];
  const appt: DbAppointment = {
    id: r.id as string,
    patient_id: r.patient_id as string,
    appointment_date: r.appointment_date as string,
    slot_time: r.slot_time as string,
    status: r.status as DbAppointment["status"],
    referred_by_code: (r.referred_by_code as string | null) ?? null,
    notes: (r.notes as string | null) ?? null,
    drip_notes: (r.drip_notes as string | null) ?? null,
    created_at: r.created_at as string,
  };

  const pRows = await sql`
    SELECT * FROM patients WHERE id = ${appt.patient_id} LIMIT 1
  `;
  const patient =
    pRows.length > 0
      ? ({
          id: pRows[0].id as string,
          name: pRows[0].name as string,
          phone: pRows[0].phone as string,
          email: pRows[0].email as string,
          referral_code: pRows[0].referral_code as string,
          created_at: pRows[0].created_at as string,
        } satisfies DbPatient)
      : null;

  return { appointment: appt, patient };
}

export async function pgFindLatestAppointmentByPhone(
  rawPhone: string,
  workspaceId: string = DEFAULT_WORKSPACE_ID
): Promise<{ appointment: DbAppointment; patient: DbPatient } | null> {
  await ensurePgSchema();
  const sql = getSql();
  const phone = normalizeWhatsAppPhone(rawPhone);
  const pRows = await sql`
    SELECT * FROM patients
    WHERE workspace_id = ${workspaceId} AND phone = ${phone}
    LIMIT 1
  `;
  if (pRows.length === 0) return null;
  const pRow = pRows[0];
  const patient: DbPatient = {
    id: pRow.id as string,
    name: pRow.name as string,
    phone: pRow.phone as string,
    email: pRow.email as string,
    referral_code: pRow.referral_code as string,
    last_visit_at: (pRow.last_visit_at as string | null) ?? null,
    created_at: pRow.created_at as string,
  };

  const aRows = await sql`
    SELECT * FROM appointments
    WHERE patient_id = ${patient.id}
    ORDER BY created_at DESC
    LIMIT 1
  `;
  if (aRows.length === 0) return null;
  const r = aRows[0];
  const appointment: DbAppointment = {
    id: r.id as string,
    patient_id: r.patient_id as string,
    appointment_date: r.appointment_date as string,
    slot_time: r.slot_time as string,
    status: r.status as DbAppointment["status"],
    treatment_reason: (r.treatment_reason as string | null) ?? null,
    referred_by_code: (r.referred_by_code as string | null) ?? null,
    notes: (r.notes as string | null) ?? null,
    drip_notes: (r.drip_notes as string | null) ?? null,
    created_at: r.created_at as string,
  };
  return { appointment, patient };
}

export async function pgUpdateAppointmentStatus(
  id: string,
  status: DbAppointment["status"]
): Promise<void> {
  await ensurePgSchema();
  const sql = getSql();
  await sql`UPDATE appointments SET status = ${status} WHERE id = ${id}`;
}

export async function pgCancelPendingQueueForAppointment(
  appointmentId: string
): Promise<void> {
  await ensurePgSchema();
  const sql = getSql();
  await Promise.all([
    sql`
      UPDATE whatsapp_queue
      SET status = 'cancelled'
      WHERE appointment_id = ${appointmentId} AND status = 'pending'
    `,
    sql`
      UPDATE patient_flow_sessions
      SET status = 'CANCELLED', updated_at = ${new Date().toISOString()}
      WHERE appointment_id = ${appointmentId} AND status = 'WAITING_REPLY'
    `,
  ]);
}

export async function pgCancelPendingQueueByPhone(
  rawPhone: string
): Promise<void> {
  await ensurePgSchema();
  const sql = getSql();
  const phone = normalizeWhatsAppPhone(rawPhone);
  await Promise.all([
    sql`
      UPDATE whatsapp_queue
      SET status = 'cancelled'
      WHERE phone = ${phone} AND status = 'pending'
    `,
    sql`
      UPDATE patient_flow_sessions
      SET status = 'CANCELLED', updated_at = ${new Date().toISOString()}
      WHERE patient_phone = ${phone} AND status = 'WAITING_REPLY'
    `,
  ]);
}

export async function pgUpsertQueueItem(
  item: DbWhatsAppQueueItem
): Promise<void> {
  await ensurePgSchema();
  const sql = getSql();
  const normalizedPhone = normalizeWhatsAppPhone(item.phone);
  await sql`
    INSERT INTO whatsapp_queue (
      id, workspace_id, appointment_id, patient_id, flow_id, drip_step_id, recipient_type, patient_name,
      phone, template_name, template_params, scheduled_at, sent_at, status,
      delivery_status, meta_message_id, error_message, admin_note, created_at
    ) VALUES (
      ${item.id},
      ${item.workspace_id ?? DEFAULT_WORKSPACE_ID},
      ${item.appointment_id},
      ${item.patient_id ?? null},
      ${item.flow_id ?? null},
      ${item.drip_step_id ?? null},
      ${item.recipient_type ?? "PATIENT"},
      ${item.patient_name ?? null},
      ${normalizedPhone},
      ${item.template_name},
      ${JSON.stringify(item.template_params ?? [])}::jsonb,
      ${item.scheduled_at},
      ${item.sent_at ?? null},
      ${item.status},
      ${item.delivery_status ?? null},
      ${item.meta_message_id ?? null},
      ${item.error_message},
      ${item.admin_note ?? null},
      ${item.created_at}
    )
    ON CONFLICT (id) DO UPDATE SET
      sent_at = EXCLUDED.sent_at,
      status = EXCLUDED.status,
      delivery_status = EXCLUDED.delivery_status,
      meta_message_id = EXCLUDED.meta_message_id,
      error_message = EXCLUDED.error_message,
      admin_note = COALESCE(EXCLUDED.admin_note, whatsapp_queue.admin_note)
  `;
}

function mapQueueRow(r: Record<string, unknown>): DbWhatsAppQueueItem {
  return {
    id: r.id as string,
    workspace_id: (r.workspace_id as string | null) ?? DEFAULT_WORKSPACE_ID,
    appointment_id: r.appointment_id as string,
    patient_id: (r.patient_id as string | null) ?? null,
    flow_id: (r.flow_id as string | null) ?? null,
    drip_step_id: (r.drip_step_id as string | null) ?? null,
    recipient_type:
      (r.recipient_type as RecipientType) === "DOCTOR" ? "DOCTOR" : "PATIENT",
    patient_name: (r.patient_name as string | null) ?? undefined,
    phone: r.phone as string,
    template_name: r.template_name as string,
    template_params: Array.isArray(r.template_params)
      ? (r.template_params as string[])
      : [],
    scheduled_at: r.scheduled_at as string,
    sent_at: (r.sent_at as string | null) ?? null,
    status: r.status as DbWhatsAppQueueItem["status"],
    delivery_status:
      (r.delivery_status as DbWhatsAppQueueItem["delivery_status"]) ?? null,
    meta_message_id: (r.meta_message_id as string | null) ?? null,
    error_message: (r.error_message as string | null) ?? null,
    admin_note: (r.admin_note as string | null) ?? null,
    created_at: r.created_at as string,
  };
}

export async function pgListQueueItems(
  appointmentId?: string,
  workspaceId: string = DEFAULT_WORKSPACE_ID
): Promise<DbWhatsAppQueueItem[]> {
  await ensurePgSchema();
  const sql = getSql();
  const rows = appointmentId
    ? await sql`
        SELECT * FROM whatsapp_queue
        WHERE workspace_id = ${workspaceId} AND appointment_id = ${appointmentId}
        ORDER BY scheduled_at ASC
      `
    : await sql`
        SELECT * FROM whatsapp_queue
        WHERE workspace_id = ${workspaceId}
        ORDER BY created_at DESC
      `;
  return rows.map((r) => mapQueueRow(r as Record<string, unknown>));
}

export async function pgGetQueueItem(
  id: string
): Promise<DbWhatsAppQueueItem | null> {
  await ensurePgSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT * FROM whatsapp_queue WHERE id = ${id} LIMIT 1
  `;
  return rows.length > 0
    ? mapQueueRow(rows[0] as Record<string, unknown>)
    : null;
}

export async function pgListDuePendingQueueItems(
  nowIso: string
): Promise<DbWhatsAppQueueItem[]> {
  await ensurePgSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT * FROM whatsapp_queue
    WHERE status = 'pending' AND scheduled_at <= ${nowIso}
    ORDER BY scheduled_at ASC
  `;
  return rows.map((r) => mapQueueRow(r as Record<string, unknown>));
}

export async function pgUpdateQueueNote(
  id: string,
  adminNote: string
): Promise<DbWhatsAppQueueItem | null> {
  await ensurePgSchema();
  const sql = getSql();
  const rows = await sql`
    UPDATE whatsapp_queue
    SET admin_note = ${adminNote}
    WHERE id = ${id}
    RETURNING *
  `;
  return rows.length > 0
    ? mapQueueRow(rows[0] as Record<string, unknown>)
    : null;
}

export async function pgMarkDeliveryStatusByWamid(
  wamid: string,
  deliveryStatus: "sent" | "delivered" | "read" | "failed"
): Promise<void> {
  await ensurePgSchema();
  const sql = getSql();
  if (deliveryStatus === "failed") {
    await sql`
      UPDATE whatsapp_queue
      SET delivery_status = 'failed', status = 'failed'
      WHERE meta_message_id = ${wamid}
    `;
  } else {
    await sql`
      UPDATE whatsapp_queue
      SET delivery_status = ${deliveryStatus}
      WHERE meta_message_id = ${wamid}
    `;
  }
}

export async function pgUpdateAppointmentDripNotes(
  appointmentId: string,
  dripNotes: string
): Promise<boolean> {
  await ensurePgSchema();
  const sql = getSql();
  const rows = await sql`
    UPDATE appointments
    SET drip_notes = ${dripNotes}
    WHERE id = ${appointmentId}
    RETURNING id
  `;
  return rows.length > 0;
}

export async function pgGetTrackerCampaigns(
  appointmentIdFilter?: string | null,
  workspaceId: string = DEFAULT_WORKSPACE_ID
) {
  await ensurePgSchema();
  const sql = getSql();

  const queueRows = appointmentIdFilter
    ? await sql`
        SELECT * FROM whatsapp_queue
        WHERE workspace_id = ${workspaceId} AND appointment_id = ${appointmentIdFilter}
        ORDER BY scheduled_at ASC
      `
    : await sql`
        SELECT * FROM whatsapp_queue
        WHERE workspace_id = ${workspaceId}
        ORDER BY scheduled_at ASC
      `;

  const apptRows = appointmentIdFilter
    ? await sql`
        SELECT a.*, p.name AS p_name, p.phone AS p_phone, p.email AS p_email
        FROM appointments a
        LEFT JOIN patients p ON p.id = a.patient_id
        WHERE a.workspace_id = ${workspaceId} AND a.id = ${appointmentIdFilter}
      `
    : await sql`
        SELECT a.*, p.name AS p_name, p.phone AS p_phone, p.email AS p_email
        FROM appointments a
        LEFT JOIN patients p ON p.id = a.patient_id
        WHERE a.workspace_id = ${workspaceId}
          AND EXISTS (SELECT 1 FROM whatsapp_queue q WHERE q.appointment_id = a.id)
        ORDER BY a.appointment_date DESC, a.created_at DESC
      `;

  const apptMap = new Map<string, Record<string, unknown>>();
  for (const r of apptRows) {
    apptMap.set(r.id as string, r as Record<string, unknown>);
  }

  const byAppt = new Map<string, DbWhatsAppQueueItem[]>();
  for (const r of queueRows) {
    const item = mapQueueRow(r as Record<string, unknown>);
    const list = byAppt.get(item.appointment_id) ?? [];
    list.push(item);
    byAppt.set(item.appointment_id, list);
  }
  for (const apptId of apptMap.keys()) {
    if (!byAppt.has(apptId)) byAppt.set(apptId, []);
  }

  return Array.from(byAppt.entries()).map(([apptId, steps]) => {
    const appt = apptMap.get(apptId);
    const sentCount = steps.filter((s) => s.status === "sent").length;
    const pendingCount = steps.filter((s) => s.status === "pending").length;
    const failedCount = steps.filter((s) => s.status === "failed").length;
    const cancelledCount = steps.filter((s) => s.status === "cancelled").length;

    return {
      appointment_id: apptId,
      patient_id:
        (appt?.patient_id as string) ?? steps[0]?.patient_id ?? "",
      patient_name:
        (appt?.p_name as string) ?? steps[0]?.patient_name ?? "Patient",
      phone: (appt?.p_phone as string) ?? steps[0]?.phone ?? "",
      email: (appt?.p_email as string) ?? "",
      appointment_date: (appt?.appointment_date as string) ?? "",
      slot_time: (appt?.slot_time as string) ?? "",
      appointment_status: (appt?.status as string) ?? "scheduled",
      drip_notes: (appt?.drip_notes as string) ?? "",
      summary: { sentCount, pendingCount, failedCount, cancelledCount },
      steps,
    };
  });
}

/* -------------------------------------------------------------------------- */
/* WhatsApp Settings                                                          */
/* -------------------------------------------------------------------------- */

export async function pgGetDoctorAlertPhone(): Promise<string> {
  await ensurePgSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT doctor_alert_phone FROM clinic_settings WHERE id = 'default' LIMIT 1
  `;
  const raw =
    (rows[0]?.doctor_alert_phone as string | undefined) ||
    process.env.DEFAULT_ALERT_PHONE ||
    process.env.DOCTOR_ALERT_PHONE ||
    process.env.DOCTOR_WHATSAPP_NUMBER ||
    "919893130360";
  return normalizeWhatsAppPhone(raw);
}

export async function pgGetWaSettings(): Promise<ServerWhatsAppSettings> {
  await ensurePgSchema();
  const sql = getSql();
  const [waRows, clinicPhone] = await Promise.all([
    sql`
      SELECT waba_id, phone_number_id, doctor_alert_number, default_country_code
      FROM whatsapp_settings WHERE id = 'default' LIMIT 1
    `,
    pgGetDoctorAlertPhone(),
  ]);
  const r = waRows[0];
  return {
    wabaId: (r?.waba_id as string | null) ?? undefined,
    phoneNumberId: (r?.phone_number_id as string | null) ?? undefined,
    doctorAlertNumber:
      (r?.doctor_alert_number as string | null) ?? clinicPhone,
    defaultCountryCode: (r?.default_country_code as string | null) ?? undefined,
  };
}

export async function pgSaveWaSettings(
  settings: ServerWhatsAppSettings
): Promise<void> {
  await ensurePgSchema();
  const sql = getSql();
  const now = new Date().toISOString();
  const normalizedDoctorPhone = settings.doctorAlertNumber
    ? normalizeWhatsAppPhone(settings.doctorAlertNumber)
    : null;

  await sql`
    INSERT INTO whatsapp_settings (
      id, waba_id, phone_number_id, doctor_alert_number, default_country_code, updated_at
    ) VALUES (
      'default',
      ${settings.wabaId ?? null},
      ${settings.phoneNumberId ?? null},
      ${normalizedDoctorPhone},
      ${settings.defaultCountryCode ?? null},
      ${now}
    )
    ON CONFLICT (id) DO UPDATE SET
      waba_id = EXCLUDED.waba_id,
      phone_number_id = EXCLUDED.phone_number_id,
      doctor_alert_number = EXCLUDED.doctor_alert_number,
      default_country_code = EXCLUDED.default_country_code,
      updated_at = EXCLUDED.updated_at
  `;

  if (normalizedDoctorPhone) {
    await sql`
      INSERT INTO clinic_settings (id, doctor_alert_phone, updated_at)
      VALUES ('default', ${normalizedDoctorPhone}, ${now})
      ON CONFLICT (id) DO UPDATE SET
        doctor_alert_phone = EXCLUDED.doctor_alert_phone,
        updated_at = EXCLUDED.updated_at
    `;
  }
}

/* -------------------------------------------------------------------------- */
/* CRM Appointments & Patients (Persistent Postgres Queries)                  */
/* -------------------------------------------------------------------------- */

export async function pgListAppointmentsWithPatients(
  workspaceId: string = DEFAULT_WORKSPACE_ID
) {
  await ensurePgSchema();
  const sql = getSql();

  const rows = await sql`
    SELECT a.*, p.name AS p_name, p.phone AS p_phone, p.email AS p_email
    FROM appointments a
    LEFT JOIN patients p ON p.id = a.patient_id
    WHERE a.workspace_id = ${workspaceId}
    ORDER BY a.created_at DESC
  `;

  const queueRows = await sql`
    SELECT appointment_id, status FROM whatsapp_queue WHERE workspace_id = ${workspaceId}
  `;
  const summaryMap = new Map<
    string,
    { sentCount: number; pendingCount: number; failedCount: number }
  >();
  for (const q of queueRows) {
    const apptId = q.appointment_id as string;
    const entry = summaryMap.get(apptId) ?? {
      sentCount: 0,
      pendingCount: 0,
      failedCount: 0,
    };
    if (q.status === "sent") entry.sentCount += 1;
    else if (q.status === "pending") entry.pendingCount += 1;
    else if (q.status === "failed") entry.failedCount += 1;
    summaryMap.set(apptId, entry);
  }

  return rows.map((r) => ({
    id: r.id as string,
    patient_id: r.patient_id as string,
    appointment_date: r.appointment_date as string,
    slot_time: r.slot_time as string,
    status: r.status as DbAppointment["status"],
    treatment_reason:
      (r.treatment_reason as string | null) ?? "General Dental Consultation",
    notes: (r.notes as string | null) ?? "",
    drip_notes: (r.drip_notes as string | null) ?? "",
    created_at: r.created_at as string,
    patient_name: (r.p_name as string | null) ?? "Patient",
    patient_phone: (r.p_phone as string | null) ?? "",
    patient_email: (r.p_email as string | null) ?? "",
    dripSummary: summaryMap.get(r.id as string) ?? {
      sentCount: 0,
      pendingCount: 0,
      failedCount: 0,
    },
  }));
}

export async function pgPatchAppointment(
  id: string,
  patch: {
    notes?: string;
    appointment_date?: string;
    slot_time?: string;
    status?: DbAppointment["status"];
  }
) {
  await ensurePgSchema();
  const sql = getSql();
  const existing = await sql`SELECT * FROM appointments WHERE id = ${id} LIMIT 1`;
  if (existing.length === 0) return null;
  const cur = existing[0];

  await sql`
    UPDATE appointments
    SET notes = ${patch.notes !== undefined ? patch.notes : (cur.notes as string | null)},
        appointment_date = ${patch.appointment_date ?? (cur.appointment_date as string)},
        slot_time = ${patch.slot_time ?? (cur.slot_time as string)},
        status = ${patch.status ?? (cur.status as string)}
    WHERE id = ${id}
  `;

  return true;
}

export async function pgListPatientsWithHistory(
  workspaceId: string = DEFAULT_WORKSPACE_ID
) {
  await ensurePgSchema();
  const sql = getSql();
  const isAll = !workspaceId || workspaceId === "all";

  const [patientRows, apptRows, queueRows] = await Promise.all([
    isAll
      ? sql`
          SELECT * FROM patients
          ORDER BY COALESCE(last_visit_at, created_at) DESC
        `
      : sql`
          SELECT * FROM patients
          WHERE workspace_id = ${workspaceId}
          ORDER BY COALESCE(last_visit_at, created_at) DESC
        `,
    isAll
      ? sql`
          SELECT * FROM appointments
          ORDER BY appointment_date DESC, created_at DESC
        `
      : sql`
          SELECT * FROM appointments
          WHERE workspace_id = ${workspaceId}
          ORDER BY appointment_date DESC, created_at DESC
        `,
    isAll
      ? sql`SELECT appointment_id, status FROM whatsapp_queue`
      : sql`
          SELECT appointment_id, status FROM whatsapp_queue
          WHERE workspace_id = ${workspaceId}
        `,
  ]);

  const dripByAppt = new Map<
    string,
    { sentCount: number; pendingCount: number; failedCount: number }
  >();
  for (const q of queueRows) {
    const apptId = q.appointment_id as string;
    const entry = dripByAppt.get(apptId) ?? {
      sentCount: 0,
      pendingCount: 0,
      failedCount: 0,
    };
    if (q.status === "sent") entry.sentCount += 1;
    else if (q.status === "pending") entry.pendingCount += 1;
    else if (q.status === "failed") entry.failedCount += 1;
    dripByAppt.set(apptId, entry);
  }

  const apptsByPatient = new Map<string, Record<string, unknown>[]>();
  for (const a of apptRows) {
    const pid = a.patient_id as string;
    const list = apptsByPatient.get(pid) ?? [];
    list.push(a as Record<string, unknown>);
    apptsByPatient.set(pid, list);
  }

  return patientRows.map((p) => {
    const pid = p.id as string;
    const visits = (apptsByPatient.get(pid) ?? []).map((a) => ({
      id: a.id as string,
      appointment_date: a.appointment_date as string,
      slot_time: a.slot_time as string,
      status: a.status as string,
      treatment_reason:
        (a.treatment_reason as string | null) ?? "General Dental Consultation",
      notes: (a.notes as string | null) ?? "",
      drip_notes: (a.drip_notes as string | null) ?? "",
      created_at: a.created_at as string,
      dripSummary: dripByAppt.get(a.id as string) ?? {
        sentCount: 0,
        pendingCount: 0,
        failedCount: 0,
      },
    }));

    const totalVisits = visits.length;
    const tags: string[] = [];
    if (totalVisits >= 3) {
      tags.push("VIP", "Follow-Up");
    } else if (totalVisits === 2) {
      tags.push("Follow-Up");
    } else {
      tags.push("New Patient");
    }

    return {
      id: pid,
      name: p.name as string,
      phone: p.phone as string,
      email: p.email as string,
      referral_code: p.referral_code as string,
      created_at: p.created_at as string,
      last_visit_at: (p.last_visit_at as string | null) ?? null,
      totalVisits,
      lastVisitDate:
        visits[0]?.appointment_date ??
        ((p.last_visit_at as string | null) || (p.created_at as string)).slice(
          0,
          10
        ),
      tags,
      visits,
    };
  });
}

/* --- Flow Events Registry --- */

export async function pgListFlowEvents(
  workspaceId?: string | null
): Promise<FlowEventItem[]> {
  await ensurePgSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT id, key, label, description, is_system, created_at
    FROM flow_events
    WHERE key NOT LIKE 'status:%'
    ORDER BY is_system DESC, created_at ASC
  `;
  const activeStatuses = await pgListAppointmentStatuses(workspaceId);

  const baseEvents: FlowEventItem[] = rows.map((r) => ({
    id: r.id as string,
    key: r.key as string,
    label: r.label as string,
    description: (r.description as string | null) ?? null,
    is_system: Boolean(r.is_system),
    created_at: r.created_at as string,
  }));

  const seenKeys = new Set(baseEvents.map((e) => e.key));
  for (const st of activeStatuses) {
    const statusEventKey = `status:${st.key}`;
    if (!seenKeys.has(statusEventKey)) {
      seenKeys.add(statusEventKey);
      const wsSuffix = st.workspace_name ? ` [${st.workspace_name}]` : "";
      baseEvents.push({
        id: `evt_st_${st.id}`,
        key: statusEventKey,
        label: `Status: ${st.label}${wsSuffix}`,
        description:
          st.description ??
          `Fires when SUPER_ADMIN marks an appointment as ${st.key}.`,
        is_system: st.is_system,
        created_at: st.created_at,
      });
    }
  }

  return baseEvents;
}

export async function pgCreateFlowEvent(input: {
  key: string;
  label: string;
  description?: string | null;
}): Promise<FlowEventItem> {
  await ensurePgSchema();
  const sql = getSql();
  const id = `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();
  await sql`
    INSERT INTO flow_events (id, key, label, description, is_system, created_at)
    VALUES (${id}, ${input.key}, ${input.label}, ${input.description ?? null}, false, ${now})
  `;
  return {
    id,
    key: input.key,
    label: input.label,
    description: input.description ?? null,
    is_system: false,
    created_at: now,
  };
}

export async function pgDeleteFlowEvent(id: string): Promise<void> {
  await ensurePgSchema();
  const sql = getSql();
  await sql`DELETE FROM flow_events WHERE id = ${id} AND is_system = false`;
}

/* --- Stateful Patient Flow Sessions --- */

export async function pgUpsertPatientFlowSession(
  session: PatientFlowSession
): Promise<void> {
  await ensurePgSchema();
  const sql = getSql();
  await sql`
    INSERT INTO patient_flow_sessions (
      id, appointment_id, patient_id, patient_phone, flow_id,
      current_node_id, status, context_json, created_at, updated_at
    ) VALUES (
      ${session.id},
      ${session.appointment_id ?? null},
      ${session.patient_id},
      ${session.patient_phone},
      ${session.flow_id},
      ${session.current_node_id},
      ${session.status},
      ${JSON.stringify(session.context_json ?? {})}::jsonb,
      ${session.created_at},
      ${session.updated_at}
    )
    ON CONFLICT (id) DO UPDATE SET
      current_node_id = EXCLUDED.current_node_id,
      status = EXCLUDED.status,
      context_json = EXCLUDED.context_json,
      updated_at = EXCLUDED.updated_at
  `;
}

export async function pgGetActivePatientFlowSession(
  phone: string
): Promise<PatientFlowSession | null> {
  await ensurePgSchema();
  const sql = getSql();
  const normalized = normalizeWhatsAppPhone(phone);
  const rows = await sql`
    SELECT id, appointment_id, patient_id, patient_phone, flow_id,
           current_node_id, status, context_json, created_at, updated_at
    FROM patient_flow_sessions
    WHERE patient_phone = ${normalized} AND status = 'WAITING_REPLY'
    ORDER BY updated_at DESC
    LIMIT 1
  `;
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    id: r.id as string,
    appointment_id: (r.appointment_id as string | null) ?? null,
    patient_id: r.patient_id as string,
    patient_phone: r.patient_phone as string,
    flow_id: r.flow_id as string,
    current_node_id: r.current_node_id as string,
    status: r.status as "WAITING_REPLY" | "COMPLETED",
    context_json: (r.context_json ?? {}) as Record<string, unknown>,
    created_at: r.created_at as string,
    updated_at: r.updated_at as string,
  };
}

export async function pgGetPatientById(
  id: string
): Promise<DbPatient | null> {
  await ensurePgSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT id, workspace_id, name, phone, email, referral_code, drip_opt_in, custom_fields, last_visit_at, created_at
    FROM patients
    WHERE id = ${id}
    LIMIT 1
  `;
  if (rows.length === 0) return null;
  const p = rows[0];
  return {
    id: p.id as string,
    workspace_id: p.workspace_id as string,
    name: p.name as string,
    phone: p.phone as string,
    email: p.email as string,
    referral_code: p.referral_code as string,
    drip_opt_in: p.drip_opt_in !== false,
    custom_fields: (p.custom_fields ?? {}) as Record<string, unknown>,
    last_visit_at: (p.last_visit_at as string | null) ?? null,
    created_at: p.created_at as string,
  };
}

export async function pgFindPatientByPhone(
  phone: string
): Promise<DbPatient | null> {
  await ensurePgSchema();
  const sql = getSql();
  const normalized = normalizeWhatsAppPhone(phone);
  const rows = await sql`
    SELECT id, workspace_id, name, phone, email, referral_code, drip_opt_in, custom_fields, last_visit_at, created_at
    FROM patients
    WHERE phone = ${normalized}
    LIMIT 1
  `;
  if (rows.length === 0) return null;
  const p = rows[0];
  return {
    id: p.id as string,
    workspace_id: p.workspace_id as string,
    name: p.name as string,
    phone: p.phone as string,
    email: p.email as string,
    referral_code: p.referral_code as string,
    drip_opt_in: p.drip_opt_in !== false,
    custom_fields: (p.custom_fields ?? {}) as Record<string, unknown>,
    last_visit_at: (p.last_visit_at as string | null) ?? null,
    created_at: p.created_at as string,
  };
}

export async function pgCompletePatientFlowSession(id: string): Promise<void> {
  await ensurePgSchema();
  const sql = getSql();
  await sql`
    UPDATE patient_flow_sessions
    SET status = 'COMPLETED', updated_at = ${new Date().toISOString()}
    WHERE id = ${id}
  `;
}

/* --- Auth & Super Admin Helpers --- */

export async function pgGetUserByEmail(email: string): Promise<{
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: "SUPER_ADMIN" | "ADMIN" | "STAFF";
  workspace_id: string | null;
} | null> {
  await ensurePgSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT id, email, name, password_hash, role, workspace_id
    FROM users
    WHERE LOWER(email) = LOWER(${email.trim()})
    LIMIT 1
  `;
  if (rows.length === 0) return null;
  const r = rows[0];
  const rawRole = String(r.role ?? "ADMIN")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  const normalizedRole: "SUPER_ADMIN" | "ADMIN" | "STAFF" =
    rawRole === "SUPER_ADMIN" || rawRole === "SUPERADMIN"
      ? "SUPER_ADMIN"
      : rawRole === "STAFF"
        ? "STAFF"
        : "ADMIN";
  return {
    id: r.id as string,
    email: r.email as string,
    name: r.name as string,
    password_hash: r.password_hash as string,
    role: normalizedRole,
    workspace_id: (r.workspace_id as string | null) ?? null,
  };
}

export async function pgListAppointmentStatuses(
  workspaceId?: string | null
): Promise<AppointmentStatusItem[]> {
  await ensurePgSchema();
  const sql = getSql();
  const rows =
    workspaceId && workspaceId !== "all"
      ? await sql`
          SELECT s.id, s.workspace_id, w.name AS workspace_name, s.key, s.label, s.color,
                 s.description, s.is_system, s.sort_order, s.created_at
          FROM appointment_statuses s
          LEFT JOIN workspaces w ON w.id = s.workspace_id
          WHERE (s.workspace_id IS NULL OR s.workspace_id = ${workspaceId})
            AND NOT EXISTS (
              SELECT 1 FROM workspace_hidden_statuses h
              WHERE h.workspace_id = ${workspaceId} AND h.status_key = s.key
            )
          ORDER BY s.sort_order ASC, CASE WHEN s.workspace_id IS NOT NULL THEN 0 ELSE 1 END, s.created_at ASC
        `
      : await sql`
          SELECT s.id, s.workspace_id, w.name AS workspace_name, s.key, s.label, s.color,
                 s.description, s.is_system, s.sort_order, s.created_at
          FROM appointment_statuses s
          LEFT JOIN workspaces w ON w.id = s.workspace_id
          ORDER BY s.sort_order ASC, s.created_at ASC
        `;

  const mapped = rows.map((r) => ({
    id: r.id as string,
    workspace_id: (r.workspace_id as string | null) ?? null,
    workspace_name: (r.workspace_name as string | null) ?? null,
    key: r.key as string,
    label: r.label as string,
    color: ((r.color as StatusColor) || "blue") as StatusColor,
    description: (r.description as string | null) ?? null,
    is_system: Boolean(r.is_system),
    sort_order: Number(r.sort_order ?? 10),
    created_at: r.created_at as string,
  }));

  if (workspaceId && workspaceId !== "all") {
    const byKey = new Map<string, AppointmentStatusItem>();
    for (const item of mapped) {
      const existing = byKey.get(item.key);
      if (!existing || (item.workspace_id && !existing.workspace_id)) {
        byKey.set(item.key, item);
      }
    }
    return Array.from(byKey.values());
  }

  return mapped;
}

export async function pgCreateAppointmentStatus(input: {
  workspaceId: string;
  key: string;
  label: string;
  color: StatusColor;
  description?: string | null;
}): Promise<AppointmentStatusItem> {
  await ensurePgSchema();
  const sql = getSql();
  const id = `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();
  const maxRows = await sql`SELECT COALESCE(MAX(sort_order), 5) AS max_ord FROM appointment_statuses`;
  const nextOrder = Number(maxRows[0]?.max_ord ?? 5) + 1;
  await sql`
    INSERT INTO appointment_statuses (id, workspace_id, key, label, color, description, is_system, sort_order, created_at)
    VALUES (${id}, ${input.workspaceId}, ${input.key}, ${input.label}, ${input.color}, ${input.description ?? null}, false, ${nextOrder}, ${now})
  `;
  const wsRows = await sql`SELECT name FROM workspaces WHERE id = ${input.workspaceId} LIMIT 1`;
  return {
    id,
    workspace_id: input.workspaceId,
    workspace_name: (wsRows[0]?.name as string | null) ?? null,
    key: input.key,
    label: input.label,
    color: input.color,
    description: input.description ?? null,
    is_system: false,
    sort_order: nextOrder,
    created_at: now,
  };
}

export async function pgDeleteAppointmentStatus(
  id: string,
  workspaceId?: string | null
): Promise<void> {
  await ensurePgSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT id, workspace_id, key, is_system
    FROM appointment_statuses
    WHERE id = ${id}
    LIMIT 1
  `;
  if (rows.length === 0) return;

  const row = rows[0];
  const rowWsId = (row.workspace_id as string | null) ?? null;
  const statusKey = row.key as string;
  const now = new Date().toISOString();

  if (rowWsId) {
    await sql`DELETE FROM appointment_statuses WHERE id = ${id}`;
  }

  const targetWsId = workspaceId && workspaceId !== "all" ? workspaceId : rowWsId;
  if (targetWsId && (Boolean(row.is_system) || rowWsId === null)) {
    await sql`
      INSERT INTO workspace_hidden_statuses (workspace_id, status_key, created_at)
      VALUES (${targetWsId}, ${statusKey}, ${now})
      ON CONFLICT (workspace_id, status_key) DO NOTHING
    `;
  } else if (!rowWsId && !targetWsId) {
    await sql`DELETE FROM appointment_statuses WHERE id = ${id}`;
  }
}

export async function pgGetSuperAdminOverview() {
  await ensurePgSchema();
  const sql = getSql();
  const [wsRows, apptRows, msgRows, stRows, leadRows, wsApptRows, wsMsgRows, wsLeadRows, wsAdminRows] = await Promise.all([
    sql`SELECT id, name, slug, industry, is_active, allow_admin_bulk_upload, created_at FROM workspaces ORDER BY created_at ASC`,
    sql`SELECT COUNT(*)::int AS cnt FROM appointments`,
    sql`SELECT COUNT(*)::int AS cnt FROM whatsapp_queue WHERE status = 'sent'`,
    sql`SELECT COUNT(*)::int AS cnt FROM appointment_statuses`,
    sql`SELECT COUNT(*)::int AS cnt FROM patients`,
    sql`SELECT
          workspace_id,
          COUNT(*)::int AS appointments_count,
          COUNT(*) FILTER (WHERE UPPER(status) = 'VISITED_PURCHASED')::int AS purchased_count,
          MAX(COALESCE(status_updated_at, created_at)) AS last_appt_at
        FROM appointments
        GROUP BY workspace_id`,
    sql`SELECT
          workspace_id,
          COUNT(*) FILTER (WHERE status = 'sent')::int AS messages_sent,
          MAX(COALESCE(sent_at, created_at)) AS last_msg_at
        FROM whatsapp_queue
        GROUP BY workspace_id`,
    sql`SELECT
          workspace_id,
          COUNT(*)::int AS leads_count,
          MAX(created_at) AS last_lead_at
        FROM patients
        GROUP BY workspace_id`,
    sql`SELECT workspace_id, email FROM users WHERE workspace_id IS NOT NULL ORDER BY created_at ASC`,
  ]);

  const adminEmailByWs = new Map<string, string>();
  for (const u of wsAdminRows) {
    const wsId = u.workspace_id as string;
    if (wsId && !adminEmailByWs.has(wsId)) {
      adminEmailByWs.set(wsId, u.email as string);
    }
  }

  const apptByWs = new Map<
    string,
    { appointmentsCount: number; purchasedCount: number; lastApptAt: string | null }
  >();
  for (const r of wsApptRows) {
    apptByWs.set(r.workspace_id as string, {
      appointmentsCount: Number(r.appointments_count ?? 0),
      purchasedCount: Number(r.purchased_count ?? 0),
      lastApptAt: r.last_appt_at ? new Date(r.last_appt_at as string).toISOString() : null,
    });
  }

  const msgByWs = new Map<string, { messagesSent: number; lastMsgAt: string | null }>();
  for (const r of wsMsgRows) {
    msgByWs.set(r.workspace_id as string, {
      messagesSent: Number(r.messages_sent ?? 0),
      lastMsgAt: r.last_msg_at ? new Date(r.last_msg_at as string).toISOString() : null,
    });
  }

  const leadsByWs = new Map<string, { leadsCount: number; lastLeadAt: string | null }>();
  for (const r of wsLeadRows) {
    leadsByWs.set(r.workspace_id as string, {
      leadsCount: Number(r.leads_count ?? 0),
      lastLeadAt: r.last_lead_at ? new Date(r.last_lead_at as string).toISOString() : null,
    });
  }

  return {
    workspacesCount: wsRows.length,
    totalAppointments: Number(apptRows[0]?.cnt ?? 0),
    totalLeads: Number(leadRows[0]?.cnt ?? 0),
    messagesSent: Number(msgRows[0]?.cnt ?? 0),
    statusesCount: Number(stRows[0]?.cnt ?? 0),
    workspaces: wsRows.map((w) => {
      const id = w.id as string;
      const apptStats = apptByWs.get(id);
      const msgStats = msgByWs.get(id);
      const leadStats = leadsByWs.get(id);
      const appointmentsCount = apptStats?.appointmentsCount ?? 0;
      const leadsCount = leadStats?.leadsCount ?? 0;
      const purchasedCount = apptStats?.purchasedCount ?? 0;
      const conversionRate =
        appointmentsCount > 0 ? Math.round((purchasedCount / appointmentsCount) * 100) : 0;
      const messagesSent = msgStats?.messagesSent ?? 0;
      const createdIso = w.created_at ? new Date(w.created_at as string).toISOString() : null;
      const candidates = [
        apptStats?.lastApptAt,
        msgStats?.lastMsgAt,
        leadStats?.lastLeadAt,
        createdIso,
      ].filter((v): v is string => Boolean(v));
      candidates.sort((a, b) => new Date(b).getTime() - new Date(a).getTime());
      return {
        id,
        name: w.name as string,
        slug: w.slug as string,
        industry: w.industry as string,
        is_active: Boolean(w.is_active),
        allow_admin_bulk_upload: Boolean(w.allow_admin_bulk_upload),
        adminEmail: adminEmailByWs.get(id) ?? null,
        appointmentsCount,
        leadsCount,
        purchasedCount,
        conversionRate,
        messagesSent,
        lastActivityAt: candidates[0] ?? null,
      };
    }),
  };
}

export async function pgListSuperAdminAppointments(filters?: {
  workspaceId?: string;
  status?: string;
  date?: string;
  q?: string;
}) {
  await ensurePgSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT a.id, a.workspace_id, a.patient_id, a.appointment_date, a.slot_time, a.status,
           a.treatment_reason, a.service_name, a.payment_amount, a.status_updated_at,
           a.notes, a.created_at,
           p.name AS patient_name, p.phone AS patient_phone, p.email AS patient_email,
           w.name AS workspace_name
    FROM appointments a
    JOIN patients p ON p.id = a.patient_id
    LEFT JOIN workspaces w ON w.id = a.workspace_id
    ORDER BY a.created_at DESC
  `;

  const logsRows = await sql`
    SELECT id, appointment_id, workspace_id, old_status, new_status,
           service_name, payment_amount, note, changed_by_user_id, changed_by_email, created_at
    FROM appointment_status_logs
    ORDER BY created_at DESC
  `;

  const logsByAppt = new Map<string, AppointmentStatusLogItem[]>();
  for (const l of logsRows) {
    const aid = l.appointment_id as string;
    const arr = logsByAppt.get(aid) ?? [];
    arr.push({
      id: l.id as string,
      appointment_id: aid,
      workspace_id: l.workspace_id as string,
      old_status: (l.old_status as string | null) ?? null,
      new_status: l.new_status as string,
      service_name: (l.service_name as string | null) ?? null,
      payment_amount:
        l.payment_amount !== null && l.payment_amount !== undefined
          ? Number(l.payment_amount)
          : null,
      note: (l.note as string | null) ?? null,
      changed_by_user_id: (l.changed_by_user_id as string | null) ?? null,
      changed_by_email: (l.changed_by_email as string | null) ?? null,
      created_at: l.created_at as string,
    });
    logsByAppt.set(aid, arr);
  }

  const qLower = filters?.q?.trim().toLowerCase() || "";
  return rows
    .filter((r) => {
      if (
        filters?.workspaceId &&
        filters.workspaceId !== "all" &&
        r.workspace_id !== filters.workspaceId
      ) {
        return false;
      }
      if (
        filters?.status &&
        filters.status !== "ALL" &&
        r.status !== filters.status
      ) {
        return false;
      }
      if (filters?.date && r.appointment_date !== filters.date) {
        return false;
      }
      if (qLower) {
        const hay = `${r.patient_name} ${r.patient_phone} ${r.patient_email} ${r.service_name ?? ""}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    })
    .map((r) => ({
      id: r.id as string,
      workspace_id: r.workspace_id as string,
      workspace_name: (r.workspace_name as string | null) ?? "Workspace",
      patient_id: r.patient_id as string,
      patient_name: r.patient_name as string,
      patient_phone: r.patient_phone as string,
      patient_email: r.patient_email as string,
      appointment_date: r.appointment_date as string,
      slot_time: r.slot_time as string,
      status: r.status as string,
      treatment_reason:
        (r.treatment_reason as string | null) ?? "General Dental Consultation",
      service_name: (r.service_name as string | null) ?? null,
      payment_amount:
        r.payment_amount !== null && r.payment_amount !== undefined
          ? Number(r.payment_amount)
          : null,
      status_updated_at: (r.status_updated_at as string | null) ?? null,
      notes: (r.notes as string | null) ?? "",
      created_at: r.created_at as string,
      statusLogs: logsByAppt.get(r.id as string) ?? [],
    }));
}

export async function pgSuperAdminUpdateAppointmentStatus(input: {
  appointmentId: string;
  newStatus: string;
  serviceName?: string | null;
  paymentAmount?: number | null;
  note?: string | null;
  changedByUserId?: string | null;
  changedByEmail?: string | null;
}) {
  await ensurePgSchema();
  const sql = getSql();
  const existingRows = await sql`
    SELECT id, workspace_id, patient_id, status, service_name, payment_amount
    FROM appointments
    WHERE id = ${input.appointmentId}
    LIMIT 1
  `;
  if (existingRows.length === 0) return null;
  const existing = existingRows[0];
  const now = new Date().toISOString();

  const statusRows = await sql`
    SELECT id FROM appointment_statuses
    WHERE key = ${input.newStatus} AND (workspace_id = ${existing.workspace_id as string} OR workspace_id IS NULL)
    ORDER BY workspace_id NULLS LAST
    LIMIT 1
  `;
  const resolvedStatusId = (statusRows[0]?.id as string | null) ?? null;

  await sql`
    UPDATE appointments
    SET status = ${input.newStatus},
        status_id = ${resolvedStatusId},
        service_name = COALESCE(${input.serviceName ?? null}, service_name),
        payment_amount = COALESCE(${input.paymentAmount ?? null}, payment_amount),
        status_updated_at = ${now}
    WHERE id = ${input.appointmentId}
  `;

  const logId = `asl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  await sql`
    INSERT INTO appointment_status_logs (
      id, appointment_id, workspace_id, old_status, new_status,
      service_name, payment_amount, note, changed_by_user_id, changed_by_email, created_at
    ) VALUES (
      ${logId},
      ${input.appointmentId},
      ${existing.workspace_id as string},
      ${existing.status as string},
      ${input.newStatus},
      ${input.serviceName ?? null},
      ${input.paymentAmount ?? null},
      ${input.note ?? null},
      ${input.changedByUserId ?? null},
      ${input.changedByEmail ?? null},
      ${now}
    )
  `;

  return {
    appointmentId: input.appointmentId,
    workspaceId: existing.workspace_id as string,
    patientId: existing.patient_id as string,
    oldStatus: existing.status as string,
    newStatus: input.newStatus,
    statusUpdatedAt: now,
  };
}

export interface AuditLogRecord {
  id: string;
  actor_user_id: string | null;
  actor_name: string | null;
  actor_role: string;
  workspace_id: string | null;
  workspace_name?: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  metadata_json: Record<string, unknown>;
  created_at: string;
}

export async function pgInsertAuditLog(input: {
  actorUserId?: string | null;
  actorName?: string | null;
  actorRole?: string;
  workspaceId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  await ensurePgSchema();
  const sql = getSql();
  const id = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();
  await sql`
    INSERT INTO audit_logs (
      id, actor_user_id, actor_name, actor_role, workspace_id,
      action, entity_type, entity_id, summary, metadata_json, created_at
    ) VALUES (
      ${id},
      ${input.actorUserId ?? null},
      ${input.actorName ?? null},
      ${input.actorRole ?? "SYSTEM"},
      ${input.workspaceId ?? null},
      ${input.action},
      ${input.entityType},
      ${input.entityId ?? null},
      ${input.summary},
      ${JSON.stringify(input.metadata ?? {})}::jsonb,
      ${now}
    )
  `;
}

export async function pgListAuditLogs(filters?: {
  workspaceId?: string;
  action?: string;
  days?: number;
  q?: string;
}): Promise<AuditLogRecord[]> {
  await ensurePgSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT l.id, l.actor_user_id, l.actor_name, l.actor_role, l.workspace_id,
           w.name AS workspace_name, l.action, l.entity_type, l.entity_id,
           l.summary, l.metadata_json, l.created_at
    FROM audit_logs l
    LEFT JOIN workspaces w ON w.id = l.workspace_id
    ORDER BY l.created_at DESC
    LIMIT 200
  `;

  const cutoffMs =
    filters?.days && filters.days > 0
      ? Date.now() - filters.days * 24 * 60 * 60 * 1000
      : 0;
  const qLower = filters?.q?.trim().toLowerCase() || "";

  return rows
    .filter((r) => {
      if (
        filters?.workspaceId &&
        filters.workspaceId !== "all" &&
        r.workspace_id !== filters.workspaceId
      ) {
        return false;
      }
      if (
        filters?.action &&
        filters.action !== "ALL" &&
        r.action !== filters.action
      ) {
        return false;
      }
      if (cutoffMs > 0) {
        const ts = new Date(r.created_at as string).getTime();
        if (!Number.isNaN(ts) && ts < cutoffMs) return false;
      }
      if (qLower) {
        const hay = `${r.summary} ${r.actor_name ?? ""} ${r.action} ${r.workspace_name ?? ""}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    })
    .map((r) => ({
      id: r.id as string,
      actor_user_id: (r.actor_user_id as string | null) ?? null,
      actor_name: (r.actor_name as string | null) ?? null,
      actor_role: r.actor_role as string,
      workspace_id: (r.workspace_id as string | null) ?? null,
      workspace_name: (r.workspace_name as string | null) ?? null,
      action: r.action as string,
      entity_type: r.entity_type as string,
      entity_id: (r.entity_id as string | null) ?? null,
      summary: r.summary as string,
      metadata_json: (r.metadata_json ?? {}) as Record<string, unknown>,
      created_at: r.created_at as string,
    }));
}

export function maskWabaToken(token: string | null | undefined): string {
  const trimmed = token?.trim() ?? "";
  if (!trimmed) return "";
  if (trimmed.length <= 8) return "••••••••";
  return `${trimmed.slice(0, 4)}•••••••${trimmed.slice(-4)}`;
}

export async function pgCreateWorkspaceProvisioning(input: {
  name: string;
  slug: string;
  industry: string;
  adminName?: string;
  adminEmail: string;
  adminPassword: string;
  alertPhone?: string;
  isActive?: boolean;
  waba?: {
    waba_id?: string;
    phone_number_id?: string;
    access_token?: string;
    verify_token?: string;
    display_phone?: string;
  };
  actor?: {
    id?: string | null;
    name?: string | null;
    role?: string;
  };
}): Promise<{
  workspace: {
    id: string;
    name: string;
    slug: string;
    industry: string;
    is_active: boolean;
  };
}> {
  await ensurePgSchema();
  const sql = getSql();
  const cleanSlug = input.slug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!cleanSlug) {
    throw new Error("A valid workspace slug is required.");
  }
  const cleanEmail = input.adminEmail.trim().toLowerCase();
  if (!cleanEmail) {
    throw new Error("Admin email is required.");
  }

  const existingSlug = await sql`SELECT id FROM workspaces WHERE slug = ${cleanSlug} LIMIT 1`;
  if (existingSlug.length > 0) {
    throw new Error(`Slug "${cleanSlug}" is already in use.`);
  }
  const existingEmail = await sql`SELECT id FROM users WHERE LOWER(email) = ${cleanEmail} LIMIT 1`;
  if (existingEmail.length > 0) {
    throw new Error(`Admin email "${cleanEmail}" is already registered.`);
  }

  const now = new Date().toISOString();
  const workspaceId = `ws_${cleanSlug.replace(/-/g, "_")}_${Date.now().toString(36)}`;
  const isActive = input.isActive !== false;
  const alertPhone = input.alertPhone?.trim() || null;
  const wabaId = input.waba?.waba_id?.trim() || null;
  const phoneNumberId = input.waba?.phone_number_id?.trim() || null;

  const cleanIndustry = input.industry.trim() || "General";

  await sql`
    INSERT INTO workspaces (id, name, slug, industry, waba_id, phone_number_id, alert_phone, is_active, created_at)
    VALUES (
      ${workspaceId},
      ${input.name.trim()},
      ${cleanSlug},
      ${cleanIndustry},
      ${wabaId},
      ${phoneNumberId},
      ${alertPhone},
      ${isActive},
      ${now}
    )
  `;

  const userId = `usr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const passwordHash = hashPassword(input.adminPassword);
  const cleanAdminName = input.adminName?.trim() || `${input.name.trim()} Admin`;
  await sql`
    INSERT INTO users (id, email, name, password_hash, role, workspace_id, is_active, created_at)
    VALUES (
      ${userId},
      ${cleanEmail},
      ${cleanAdminName},
      ${passwordHash},
      'ADMIN',
      ${workspaceId},
      true,
      ${now}
    )
  `;

  // Global system statuses in appointment_statuses (workspace_id IS NULL) already apply to all workspaces.

  const hasWaba = Boolean(
    wabaId ||
      phoneNumberId ||
      input.waba?.access_token?.trim() ||
      input.waba?.verify_token?.trim() ||
      input.waba?.display_phone?.trim()
  );
  if (hasWaba) {
    await sql`
      INSERT INTO workspace_waba_configs (workspace_id, waba_id, phone_number_id, access_token, verify_token, display_phone, updated_at)
      VALUES (
        ${workspaceId},
        ${wabaId},
        ${phoneNumberId},
        ${input.waba?.access_token?.trim() || null},
        ${input.waba?.verify_token?.trim() || null},
        ${input.waba?.display_phone?.trim() || null},
        ${now}
      )
    `;
  }

  await pgInsertAuditLog({
    actorUserId: input.actor?.id ?? null,
    actorName: input.actor?.name ?? "Super Admin",
    actorRole: input.actor?.role ?? "SUPER_ADMIN",
    workspaceId,
    action: "WORKSPACE_CREATED",
    entityType: "WORKSPACE",
    entityId: workspaceId,
    summary: `Provisioned workspace "${input.name.trim()}" (${cleanSlug}) with admin ${cleanEmail}`,
    metadata: {
      slug: cleanSlug,
      industry: cleanIndustry,
      adminEmail: cleanEmail,
      alertPhone,
      status: isActive ? "ACTIVE" : "INACTIVE",
      wabaConfigured: hasWaba,
    },
  });

  return {
    workspace: {
      id: workspaceId,
      name: input.name.trim(),
      slug: cleanSlug,
      industry: cleanIndustry,
      is_active: isActive,
    },
  };
}

export async function pgGetWorkspaceBySlug(slug: string): Promise<{
  id: string;
  name: string;
  slug: string;
  industry: string;
  alert_phone: string | null;
  allow_admin_bulk_upload: boolean;
} | null> {
  await ensurePgSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT id, name, slug, industry, alert_phone, allow_admin_bulk_upload
    FROM workspaces
    WHERE slug = ${slug}
    LIMIT 1
  `;
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    id: r.id as string,
    name: r.name as string,
    slug: r.slug as string,
    industry: (r.industry as string | null) ?? "HEALTHCARE",
    alert_phone: (r.alert_phone as string | null) ?? null,
    allow_admin_bulk_upload: Boolean(r.allow_admin_bulk_upload),
  };
}

export async function pgGetWorkspaceById(id: string): Promise<{
  id: string;
  name: string;
  slug: string;
  industry: string;
  allow_admin_bulk_upload: boolean;
} | null> {
  await ensurePgSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT id, name, slug, industry, allow_admin_bulk_upload
    FROM workspaces
    WHERE id = ${id}
    LIMIT 1
  `;
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    id: r.id as string,
    name: r.name as string,
    slug: r.slug as string,
    industry: (r.industry as string | null) ?? "General",
    allow_admin_bulk_upload: Boolean(r.allow_admin_bulk_upload),
  };
}

export async function pgUpdateWorkspaceBulkUploadPermission(input: {
  slug: string;
  allowAdminBulkUpload: boolean;
  actor?: { id: string; name: string; role: string } | null;
}): Promise<{
  id: string;
  name: string;
  slug: string;
  allow_admin_bulk_upload: boolean;
} | null> {
  await ensurePgSchema();
  const sql = getSql();
  const rows = await sql`
    UPDATE workspaces
    SET allow_admin_bulk_upload = ${input.allowAdminBulkUpload}
    WHERE slug = ${input.slug}
    RETURNING id, name, slug, allow_admin_bulk_upload
  `;
  if (rows.length === 0) return null;
  const r = rows[0];

  await pgInsertAuditLog({
    actorUserId: input.actor?.id ?? null,
    actorName: input.actor?.name ?? "Super Admin",
    actorRole: input.actor?.role ?? "SUPER_ADMIN",
    workspaceId: r.id as string,
    action: "WORKSPACE_PERMISSIONS_UPDATED",
    entityType: "WORKSPACE",
    entityId: r.id as string,
    summary: `${input.allowAdminBulkUpload ? "Enabled" : "Disabled"} Bulk Data Upload for Workspace Admin on ${r.name as string}`,
    metadata: {
      allow_admin_bulk_upload: input.allowAdminBulkUpload,
    },
  });

  return {
    id: r.id as string,
    name: r.name as string,
    slug: r.slug as string,
    allow_admin_bulk_upload: Boolean(r.allow_admin_bulk_upload),
  };
}

export interface BulkUploadLeadRow {
  name: string;
  phone: string;
  email?: string;
  service?: string;
  appointment_date?: string;
  slot_time?: string;
  status?: string;
  notes?: string;
}

export async function pgBulkUploadWorkspaceLeads(
  workspaceId: string,
  rows: BulkUploadLeadRow[]
): Promise<{
  uploadedCount: number;
  duplicateCount: number;
  invalidCount: number;
  message: string;
}> {
  await ensurePgSchema();
  const sql = getSql();
  const now = new Date().toISOString();

  const existingRows = await sql`
    SELECT name, phone, email, dedupe_key
    FROM patients
    WHERE workspace_id = ${workspaceId}
  `;
  const seenKeys = new Set<string>(
    existingRows.map(
      (r) =>
        (r.dedupe_key as string | null) ||
        buildDedupeKey(
          r.name as string,
          r.phone as string,
          r.email as string | null
        )
    )
  );

  let uploadedCount = 0;
  let duplicateCount = 0;
  let invalidCount = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const cleanName = (row.name ?? "").trim();
    const normalizedPhone = normalizePhone(row.phone);
    const cleanEmail = (row.email ?? "").trim();

    if (!cleanName || normalizedPhone.length < 8) {
      invalidCount += 1;
      continue;
    }

    const dedupeKey = buildDedupeKey(cleanName, normalizedPhone, cleanEmail);
    if (seenKeys.has(dedupeKey)) {
      duplicateCount += 1;
      continue;
    }
    seenKeys.add(dedupeKey);

    const id = `pat_bulk_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`;
    const refCode = `${cleanName
      .replace(/[^a-zA-Z]/g, "")
      .slice(0, 4)
      .toUpperCase()
      .padEnd(4, "X")}${normalizedPhone.slice(-4)}_${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

    const inserted = await sql`
      INSERT INTO patients (
        id, workspace_id, name, phone, email, referral_code, drip_opt_in,
        current_status, source, dedupe_key, custom_fields, created_at
      ) VALUES (
        ${id},
        ${workspaceId},
        ${cleanName},
        ${normalizedPhone},
        ${cleanEmail},
        ${refCode},
        true,
        'BOOKED',
        'Bulk Upload',
        ${dedupeKey},
        '{}'::jsonb,
        ${now}
      )
      ON CONFLICT (workspace_id, dedupe_key) DO NOTHING
      RETURNING id
    `;
    if (inserted.length > 0) {
      uploadedCount += 1;
    } else {
      duplicateCount += 1;
    }
  }

  const message = `Uploaded ${uploadedCount} records, skipped ${duplicateCount} exact duplicates (matching Name + WhatsApp Number + Email ID), ${invalidCount} invalid rows`;
  return { uploadedCount, duplicateCount, invalidCount, message };
}

export async function pgGetWorkspaceWabaConfig(slug: string): Promise<{
  workspace: { id: string; name: string; slug: string };
  waba_id: string;
  phone_number_id: string;
  has_access_token: boolean;
  masked_access_token: string;
  verify_token: string;
  display_phone: string;
  updated_at: string | null;
} | null> {
  await ensurePgSchema();
  const sql = getSql();
  const wsRows = await sql`SELECT id, name, slug, waba_id, phone_number_id FROM workspaces WHERE slug = ${slug} LIMIT 1`;
  if (wsRows.length === 0) return null;
  const ws = wsRows[0];
  const wsId = ws.id as string;

  const cfgRows = await sql`
    SELECT waba_id, phone_number_id, access_token, verify_token, display_phone, updated_at
    FROM workspace_waba_configs
    WHERE workspace_id = ${wsId}
    LIMIT 1
  `;
  const cfg = cfgRows[0];
  const rawToken = (cfg?.access_token as string | null) ?? null;

  return {
    workspace: {
      id: wsId,
      name: ws.name as string,
      slug: ws.slug as string,
    },
    waba_id: ((cfg?.waba_id ?? ws.waba_id) as string | null) ?? "",
    phone_number_id:
      ((cfg?.phone_number_id ?? ws.phone_number_id) as string | null) ?? "",
    has_access_token: Boolean(rawToken && rawToken.trim().length > 0),
    masked_access_token: maskWabaToken(rawToken),
    verify_token: (cfg?.verify_token as string | null) ?? "",
    display_phone: (cfg?.display_phone as string | null) ?? "",
    updated_at: (cfg?.updated_at as string | null) ?? null,
  };
}

export async function pgGetWorkspaceWabaSecret(slug: string): Promise<{
  workspaceId: string;
  workspaceName: string;
  waba_id: string;
  phone_number_id: string;
  access_token: string;
  verify_token: string;
  display_phone: string;
} | null> {
  await ensurePgSchema();
  const sql = getSql();
  const wsRows = await sql`SELECT id, name, waba_id, phone_number_id FROM workspaces WHERE slug = ${slug} LIMIT 1`;
  if (wsRows.length === 0) return null;
  const ws = wsRows[0];
  const wsId = ws.id as string;
  const cfgRows = await sql`
    SELECT waba_id, phone_number_id, access_token, verify_token, display_phone
    FROM workspace_waba_configs
    WHERE workspace_id = ${wsId}
    LIMIT 1
  `;
  const cfg = cfgRows[0];
  return {
    workspaceId: wsId,
    workspaceName: ws.name as string,
    waba_id: ((cfg?.waba_id ?? ws.waba_id) as string | null)?.trim() ?? "",
    phone_number_id:
      ((cfg?.phone_number_id ?? ws.phone_number_id) as string | null)?.trim() ??
      "",
    access_token: (cfg?.access_token as string | null)?.trim() ?? "",
    verify_token: (cfg?.verify_token as string | null)?.trim() ?? "",
    display_phone: (cfg?.display_phone as string | null)?.trim() ?? "",
  };
}

export async function pgUpsertWorkspaceWabaConfig(
  slug: string,
  data: {
    waba_id?: string;
    phone_number_id?: string;
    access_token?: string;
    verify_token?: string;
    display_phone?: string;
  },
  actor?: {
    id?: string | null;
    name?: string | null;
    role?: string;
  }
) {
  await ensurePgSchema();
  const sql = getSql();
  const wsRows = await sql`SELECT id, name, slug, waba_id, phone_number_id FROM workspaces WHERE slug = ${slug} LIMIT 1`;
  if (wsRows.length === 0) return null;
  const ws = wsRows[0];
  const wsId = ws.id as string;

  const existingRows = await sql`
    SELECT waba_id, phone_number_id, access_token, verify_token, display_phone
    FROM workspace_waba_configs
    WHERE workspace_id = ${wsId}
    LIMIT 1
  `;
  const prev = existingRows[0];
  const prevWabaId = ((prev?.waba_id ?? ws.waba_id) as string | null) ?? "";
  const prevPhoneId =
    ((prev?.phone_number_id ?? ws.phone_number_id) as string | null) ?? "";
  const prevToken = (prev?.access_token as string | null) ?? "";
  const prevVerify = (prev?.verify_token as string | null) ?? "";
  const prevDisplay = (prev?.display_phone as string | null) ?? "";

  const nextWabaId = data.waba_id !== undefined ? data.waba_id.trim() : prevWabaId;
  const nextPhoneId =
    data.phone_number_id !== undefined
      ? data.phone_number_id.trim()
      : prevPhoneId;
  const incomingToken = data.access_token?.trim() ?? "";
  const tokenWasUpdated =
    Boolean(incomingToken) && !incomingToken.includes("••••");
  const nextToken = tokenWasUpdated ? incomingToken : prevToken;
  const nextVerify =
    data.verify_token !== undefined ? data.verify_token.trim() : prevVerify;
  const nextDisplay =
    data.display_phone !== undefined ? data.display_phone.trim() : prevDisplay;

  const changedFields: string[] = [];
  if (nextWabaId !== prevWabaId) changedFields.push("waba_id");
  if (nextPhoneId !== prevPhoneId) changedFields.push("phone_number_id");
  if (tokenWasUpdated) changedFields.push("access_token");
  if (nextVerify !== prevVerify) changedFields.push("verify_token");
  if (nextDisplay !== prevDisplay) changedFields.push("display_phone");

  const now = new Date().toISOString();
  await sql`
    INSERT INTO workspace_waba_configs (workspace_id, waba_id, phone_number_id, access_token, verify_token, display_phone, updated_at)
    VALUES (${wsId}, ${nextWabaId || null}, ${nextPhoneId || null}, ${nextToken || null}, ${nextVerify || null}, ${nextDisplay || null}, ${now})
    ON CONFLICT (workspace_id) DO UPDATE SET
      waba_id = EXCLUDED.waba_id,
      phone_number_id = EXCLUDED.phone_number_id,
      access_token = EXCLUDED.access_token,
      verify_token = EXCLUDED.verify_token,
      display_phone = EXCLUDED.display_phone,
      updated_at = EXCLUDED.updated_at
  `;

  await sql`
    UPDATE workspaces
    SET waba_id = ${nextWabaId || null},
        phone_number_id = ${nextPhoneId || null}
    WHERE id = ${wsId}
  `;

  await pgInsertAuditLog({
    actorUserId: actor?.id ?? null,
    actorName: actor?.name ?? "Super Admin",
    actorRole: actor?.role ?? "SUPER_ADMIN",
    workspaceId: wsId,
    action: "WABA_CONFIG_UPDATED",
    entityType: "WORKSPACE",
    entityId: wsId,
    summary: `Updated WABA configuration for ${ws.name as string}${changedFields.length > 0 ? ` (${changedFields.join(", ")})` : ""}`,
    metadata: {
      changedFields,
      waba_id_present: Boolean(nextWabaId),
      phone_number_id_present: Boolean(nextPhoneId),
      access_token_updated: tokenWasUpdated,
      verify_token_present: Boolean(nextVerify),
      display_phone: nextDisplay || null,
    },
  });

  return pgGetWorkspaceWabaConfig(slug);
}

/* -------------------------------------------------------------------------- */
/* Workspace WhatsApp Templates                                               */
/* -------------------------------------------------------------------------- */

export interface WorkspaceTemplateButton {
  type: "QUICK_REPLY" | "URL" | "PHONE_NUMBER";
  text: string;
  url?: string;
  phone_number?: string;
}

export interface WorkspaceTemplateRow {
  id: string;
  workspace_id: string;
  meta_template_id: string | null;
  name: string;
  category: "UTILITY" | "MARKETING" | "AUTHENTICATION";
  language: string;
  status: "APPROVED" | "PENDING" | "REJECTED" | "PAUSED" | "DISABLED";
  rejected_reason: string | null;
  header_text: string | null;
  body_text: string;
  footer_text: string | null;
  buttons: WorkspaceTemplateButton[];
  components: Record<string, unknown>[];
  updated_at: string;
  created_at: string;
}

export async function pgListWorkspaceTemplates(
  workspaceId: string
): Promise<WorkspaceTemplateRow[]> {
  await ensurePgSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT id, workspace_id, meta_template_id, name, category, language, status,
           rejected_reason, header_text, body_text, footer_text, buttons, components,
           updated_at, created_at
    FROM whatsapp_templates
    WHERE workspace_id = ${workspaceId}
    ORDER BY
      CASE status WHEN 'APPROVED' THEN 1 WHEN 'PENDING' THEN 2 WHEN 'PAUSED' THEN 3 ELSE 4 END,
      name ASC,
      language ASC
  `;
  return rows.map((r) => ({
    id: r.id as string,
    workspace_id: r.workspace_id as string,
    meta_template_id: (r.meta_template_id as string | null) ?? null,
    name: r.name as string,
    category: ((r.category as string) || "UTILITY") as WorkspaceTemplateRow["category"],
    language: (r.language as string) || "en",
    status: ((r.status as string) || "PENDING") as WorkspaceTemplateRow["status"],
    rejected_reason: (r.rejected_reason as string | null) ?? null,
    header_text: (r.header_text as string | null) ?? null,
    body_text: (r.body_text as string) ?? "",
    footer_text: (r.footer_text as string | null) ?? null,
    buttons: Array.isArray(r.buttons)
      ? (r.buttons as WorkspaceTemplateButton[])
      : [],
    components: Array.isArray(r.components)
      ? (r.components as Record<string, unknown>[])
      : [],
    updated_at: r.updated_at as string,
    created_at: r.created_at as string,
  }));
}

export async function pgUpsertWorkspaceTemplates(
  workspaceId: string,
  items: Array<{
    meta_template_id?: string | null;
    name: string;
    category: string;
    language: string;
    status: string;
    rejected_reason?: string | null;
    header_text?: string | null;
    body_text: string;
    footer_text?: string | null;
    buttons?: WorkspaceTemplateButton[];
    components?: Record<string, unknown>[];
  }>
): Promise<WorkspaceTemplateRow[]> {
  await ensurePgSchema();
  const sql = getSql();
  const now = new Date().toISOString();

  for (const item of items) {
    const id = `tpl_${workspaceId}_${item.name}_${item.language}`.replace(
      /[^a-zA-Z0-9_]/g,
      "_"
    );
    await sql`
      INSERT INTO whatsapp_templates (
        id, workspace_id, meta_template_id, name, category, language, status,
        rejected_reason, header_text, body_text, footer_text, buttons, components,
        updated_at, created_at
      ) VALUES (
        ${id},
        ${workspaceId},
        ${item.meta_template_id ?? null},
        ${item.name},
        ${item.category || "UTILITY"},
        ${item.language || "en"},
        ${item.status || "PENDING"},
        ${item.rejected_reason ?? null},
        ${item.header_text ?? null},
        ${item.body_text ?? ""},
        ${item.footer_text ?? null},
        ${JSON.stringify(item.buttons ?? [])}::jsonb,
        ${JSON.stringify(item.components ?? [])}::jsonb,
        ${now},
        ${now}
      )
      ON CONFLICT (workspace_id, name, language) DO UPDATE SET
        meta_template_id = COALESCE(EXCLUDED.meta_template_id, whatsapp_templates.meta_template_id),
        category = EXCLUDED.category,
        status = EXCLUDED.status,
        rejected_reason = EXCLUDED.rejected_reason,
        header_text = EXCLUDED.header_text,
        body_text = EXCLUDED.body_text,
        footer_text = EXCLUDED.footer_text,
        buttons = EXCLUDED.buttons,
        components = EXCLUDED.components,
        updated_at = EXCLUDED.updated_at
    `;
  }

  return pgListWorkspaceTemplates(workspaceId);
}

export async function pgDeleteWorkspaceTemplate(
  workspaceId: string,
  idOrName: string
): Promise<WorkspaceTemplateRow[]> {
  await ensurePgSchema();
  const sql = getSql();
  await sql`
    DELETE FROM whatsapp_templates
    WHERE workspace_id = ${workspaceId}
      AND (id = ${idOrName} OR meta_template_id = ${idOrName} OR name = ${idOrName})
  `;
  return pgListWorkspaceTemplates(workspaceId);
}

/* -------------------------------------------------------------------------- */
/* Workspace Customer Profile (GET / PATCH / DELETE)                          */
/* -------------------------------------------------------------------------- */

export async function pgGetWorkspaceCustomerProfile(
  workspaceId: string,
  customerId: string
) {
  await ensurePgSchema();
  const sql = getSql();

  const patientRows = await sql`
    SELECT id, workspace_id, name, phone, email, referral_code, drip_opt_in,
           current_status, source, tags, internal_notes, last_visit_at, created_at
    FROM patients
    WHERE id = ${customerId} AND workspace_id = ${workspaceId}
    LIMIT 1
  `;
  if (patientRows.length === 0) return null;

  const p = patientRows[0];
  const phone = String(p.phone ?? "");

  const [apptRows, msgRows, auditRows, statuses] = await Promise.all([
    sql`
      SELECT id, appointment_date, slot_time, status, treatment_reason, service_name,
             payment_amount, notes, created_at
      FROM appointments
      WHERE patient_id = ${customerId} AND workspace_id = ${workspaceId}
      ORDER BY appointment_date DESC, created_at DESC
    `,
    sql`
      SELECT id, template_name, recipient_type, phone, status, delivery_status,
             scheduled_at, sent_at, error_message, created_at
      FROM whatsapp_queue
      WHERE workspace_id = ${workspaceId}
        AND (patient_id = ${customerId} OR phone = ${phone})
      ORDER BY created_at DESC
      LIMIT 100
    `,
    sql`
      SELECT id, actor_name, actor_role, action, summary, metadata_json, created_at
      FROM audit_logs
      WHERE workspace_id = ${workspaceId} AND entity_id = ${customerId}
      ORDER BY created_at DESC
      LIMIT 50
    `,
    pgListAppointmentStatuses(workspaceId),
  ]);

  const latestApptStatus = (apptRows[0]?.status as string | undefined) ?? null;

  return {
    customer: {
      id: p.id as string,
      workspace_id: p.workspace_id as string,
      name: p.name as string,
      phone,
      email: (p.email as string) ?? "",
      referral_code: (p.referral_code as string) ?? "",
      drip_opt_in: Boolean(p.drip_opt_in ?? true),
      current_status:
        (p.current_status as string | null) ?? latestApptStatus ?? "BOOKED",
      source: (p.source as string | null) ?? "",
      tags: (p.tags as string | null) ?? "",
      internal_notes: (p.internal_notes as string | null) ?? "",
      last_visit_at: (p.last_visit_at as string | null) ?? null,
      created_at: p.created_at as string,
    },
    appointments: apptRows.map((a) => ({
      id: a.id as string,
      appointment_date: a.appointment_date as string,
      slot_time: a.slot_time as string,
      status: a.status as string,
      service:
        (a.service_name as string | null) ??
        (a.treatment_reason as string | null) ??
        "",
      payment_amount:
        a.payment_amount !== null && a.payment_amount !== undefined
          ? Number(a.payment_amount)
          : null,
      notes: (a.notes as string | null) ?? null,
      created_at: a.created_at as string,
    })),
    messages: msgRows.map((m) => ({
      id: m.id as string,
      template_name: m.template_name as string,
      recipient_type: (m.recipient_type as string) ?? "PATIENT",
      phone: m.phone as string,
      status: m.status as string,
      delivery_status: (m.delivery_status as string | null) ?? null,
      scheduled_at: m.scheduled_at as string,
      sent_at: (m.sent_at as string | null) ?? null,
      error_message: (m.error_message as string | null) ?? null,
      created_at: m.created_at as string,
    })),
    auditLogs: auditRows.map((l) => ({
      id: l.id as string,
      actor_name: (l.actor_name as string | null) ?? "Super Admin",
      actor_role: (l.actor_role as string) ?? "SUPER_ADMIN",
      action: l.action as string,
      summary: l.summary as string,
      metadata_json: (l.metadata_json as Record<string, unknown>) ?? {},
      created_at: l.created_at as string,
    })),
    statuses,
  };
}

export async function pgUpdateWorkspaceCustomerProfile(input: {
  workspaceId: string;
  customerId: string;
  name: string;
  phone: string;
  email: string;
  current_status?: string | null;
  source?: string | null;
  tags?: string | null;
  internal_notes?: string | null;
  actor: { id: string; name: string; email: string; role: string };
}) {
  await ensurePgSchema();
  const sql = getSql();

  const existingRows = await sql`
    SELECT id, name, phone, email, current_status, source, tags, internal_notes
    FROM patients
    WHERE id = ${input.customerId} AND workspace_id = ${input.workspaceId}
    LIMIT 1
  `;
  if (existingRows.length === 0) return null;
  const prev = existingRows[0];

  const cleanName = input.name.trim();
  const cleanPhone = normalizePhone(input.phone);
  const cleanEmail = input.email.trim();
  const cleanStatus = input.current_status?.trim() || null;
  const cleanSource = input.source?.trim() || null;
  const cleanTags = input.tags?.trim() || null;
  const cleanNotes = input.internal_notes?.trim() || null;
  const dedupeKey = buildDedupeKey(cleanName, cleanPhone, cleanEmail);

  await sql`
    UPDATE patients
    SET name = ${cleanName},
        phone = ${cleanPhone},
        email = ${cleanEmail},
        dedupe_key = ${dedupeKey},
        current_status = ${cleanStatus},
        source = ${cleanSource},
        tags = ${cleanTags},
        internal_notes = ${cleanNotes}
    WHERE id = ${input.customerId} AND workspace_id = ${input.workspaceId}
  `;

  const changedFields: Record<string, { before: unknown; after: unknown }> = {};
  const checks: Array<[string, unknown, unknown]> = [
    ["name", prev.name, cleanName],
    ["phone", prev.phone, cleanPhone],
    ["email", prev.email, cleanEmail],
    ["current_status", prev.current_status ?? null, cleanStatus],
    ["source", prev.source ?? null, cleanSource],
    ["tags", prev.tags ?? null, cleanTags],
    ["internal_notes", prev.internal_notes ?? null, cleanNotes],
  ];
  for (const [k, b, a] of checks) {
    if (String(b ?? "") !== String(a ?? "")) {
      changedFields[k] = { before: b ?? null, after: a ?? null };
    }
  }

  await pgInsertAuditLog({
    actorUserId: input.actor.id,
    actorName: input.actor.name || input.actor.email,
    actorRole: input.actor.role,
    workspaceId: input.workspaceId,
    action: "CUSTOMER_PROFILE_UPDATED",
    entityType: "CUSTOMER",
    entityId: input.customerId,
    summary: `Updated customer profile "${cleanName}" (${Object.keys(changedFields).join(", ") || "no changes"})`,
    metadata: {
      edited_by: input.actor.email || input.actor.name,
      customer_id: input.customerId,
      changed_fields: changedFields,
      timestamp: new Date().toISOString(),
    },
  });

  return pgGetWorkspaceCustomerProfile(input.workspaceId, input.customerId);
}

export async function pgDeleteWorkspaceCustomerProfile(
  workspaceId: string,
  customerId: string,
  actor: { id: string; name: string; email: string; role: string }
): Promise<boolean> {
  await ensurePgSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT id, name, phone FROM patients
    WHERE id = ${customerId} AND workspace_id = ${workspaceId}
    LIMIT 1
  `;
  if (rows.length === 0) return false;
  const target = rows[0];

  await sql`
    DELETE FROM patients
    WHERE id = ${customerId} AND workspace_id = ${workspaceId}
  `;

  await pgInsertAuditLog({
    actorUserId: actor.id,
    actorName: actor.name || actor.email,
    actorRole: actor.role,
    workspaceId,
    action: "CUSTOMER_DELETED",
    entityType: "CUSTOMER",
    entityId: customerId,
    summary: `Deleted customer "${target.name as string}" (+${target.phone as string})`,
    metadata: {
      edited_by: actor.email || actor.name,
      customer_id: customerId,
      timestamp: new Date().toISOString(),
    },
  });

  return true;
}

/* -------------------------------------------------------------------------- */
/* Workspace Contacts / Leads Directory (Paginated + Manual Create)           */
/* -------------------------------------------------------------------------- */

export async function pgListWorkspaceContacts(input: {
  workspaceId: string;
  q?: string;
  status?: string;
  source?: string;
  page?: number;
  pageSize?: number;
}) {
  await ensurePgSchema();
  const sql = getSql();
  const page = Math.max(1, input.page ?? 1);
  const pageSize = Math.min(100, Math.max(10, input.pageSize ?? 25));
  const offset = (page - 1) * pageSize;
  const qPattern = input.q?.trim() ? `%${input.q.trim()}%` : null;
  const statusFilter =
    input.status && input.status !== "ALL" && input.status !== "all"
      ? input.status.trim().toUpperCase()
      : null;
  const sourceFilter =
    input.source && input.source !== "ALL" && input.source !== "all"
      ? input.source.trim()
      : null;

  const [countRows, rows, statuses] = await Promise.all([
    sql`
      SELECT COUNT(*)::int AS total
      FROM patients p
      WHERE p.workspace_id = ${input.workspaceId}
        AND (${qPattern}::text IS NULL OR p.name ILIKE ${qPattern} OR p.phone ILIKE ${qPattern} OR p.email ILIKE ${qPattern})
        AND (${statusFilter}::text IS NULL OR UPPER(COALESCE(p.current_status, 'BOOKED')) = ${statusFilter})
        AND (${sourceFilter}::text IS NULL OR COALESCE(p.source, 'Booking Form') = ${sourceFilter})
    `,
    sql`
      SELECT p.id, p.workspace_id, p.name, p.phone, p.email, p.current_status,
             COALESCE(p.source, 'Booking Form') AS source,
             p.tags, p.last_visit_at, p.created_at
      FROM patients p
      WHERE p.workspace_id = ${input.workspaceId}
        AND (${qPattern}::text IS NULL OR p.name ILIKE ${qPattern} OR p.phone ILIKE ${qPattern} OR p.email ILIKE ${qPattern})
        AND (${statusFilter}::text IS NULL OR UPPER(COALESCE(p.current_status, 'BOOKED')) = ${statusFilter})
        AND (${sourceFilter}::text IS NULL OR COALESCE(p.source, 'Booking Form') = ${sourceFilter})
      ORDER BY COALESCE(p.last_visit_at, p.created_at) DESC
      LIMIT ${pageSize} OFFSET ${offset}
    `,
    pgListAppointmentStatuses(input.workspaceId),
  ]);

  const total = Number(countRows[0]?.total ?? 0);

  return {
    contacts: rows.map((r) => ({
      id: r.id as string,
      workspace_id: r.workspace_id as string,
      name: r.name as string,
      phone: r.phone as string,
      email: (r.email as string) ?? "",
      current_status: (r.current_status as string | null) ?? "BOOKED",
      source: (r.source as string) || "Booking Form",
      tags: (r.tags as string | null) ?? "",
      last_visit_at: (r.last_visit_at as string | null) ?? null,
      created_at: r.created_at as string,
    })),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    statuses,
  };
}

export async function pgCreateWorkspaceContact(input: {
  workspaceId: string;
  name: string;
  phone: string;
  email?: string;
  current_status?: string;
  source?: string;
  actor: { id: string; name: string; email: string; role: string };
}) {
  await ensurePgSchema();
  const sql = getSql();
  const cleanName = input.name.trim();
  const digitsOnly = normalizePhone(input.phone);
  const cleanEmail = input.email?.trim() ?? "";
  const cleanStatus = input.current_status?.trim() || "BOOKED";
  const cleanSource = input.source?.trim() || "Manual";
  const now = new Date().toISOString();
  const dedupeKey = buildDedupeKey(cleanName, digitsOnly, cleanEmail);

  const dupRows = await sql`
    SELECT id FROM patients
    WHERE workspace_id = ${input.workspaceId}
      AND dedupe_key = ${dedupeKey}
    LIMIT 1
  `;
  if (dupRows.length > 0) {
    throw new Error(
      "A contact with this exact Name, WhatsApp Number, and Email ID already exists."
    );
  }

  const id = `pat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const refCode = `${cleanName
    .replace(/[^a-zA-Z]/g, "")
    .slice(0, 4)
    .toUpperCase()
    .padEnd(4, "X")}${digitsOnly.slice(-4)}_${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

  await sql`
    INSERT INTO patients (
      id, workspace_id, name, phone, email, referral_code, drip_opt_in,
      current_status, source, dedupe_key, custom_fields, created_at
    ) VALUES (
      ${id},
      ${input.workspaceId},
      ${cleanName},
      ${digitsOnly},
      ${cleanEmail},
      ${refCode},
      true,
      ${cleanStatus},
      ${cleanSource},
      ${dedupeKey},
      '{}'::jsonb,
      ${now}
    )
    ON CONFLICT (workspace_id, dedupe_key) DO NOTHING
  `;

  await pgInsertAuditLog({
    actorUserId: input.actor.id,
    actorName: input.actor.name || input.actor.email,
    actorRole: input.actor.role,
    workspaceId: input.workspaceId,
    action: "CUSTOMER_CREATED",
    entityType: "CUSTOMER",
    entityId: id,
    summary: `Added contact "${cleanName}" (+${digitsOnly}) via ${cleanSource}`,
  });

  return { id, name: cleanName, phone: digitsOnly, email: cleanEmail };
}

export async function pgRecordUserLogin(userId: string): Promise<void> {
  await ensurePgSchema();
  const sql = getSql();
  const now = new Date().toISOString();
  await sql`
    UPDATE users
    SET last_login_at = ${now}
    WHERE id = ${userId}
  `;
}

export interface WorkspaceAdminCredential {
  id: string;
  email: string;
  name: string;
  role: string;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
}

export async function pgGetWorkspaceAdminUsers(
  workspaceId: string
): Promise<WorkspaceAdminCredential[]> {
  await ensurePgSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT id, email, name, role, COALESCE(is_active, true) AS is_active, last_login_at, created_at
    FROM users
    WHERE workspace_id = ${workspaceId}
    ORDER BY created_at ASC
  `;
  return rows.map((r) => ({
    id: r.id as string,
    email: r.email as string,
    name: r.name as string,
    role: r.role as string,
    is_active: Boolean(r.is_active),
    last_login_at: (r.last_login_at as string | null) ?? null,
    created_at: r.created_at as string,
  }));
}

export async function pgResetWorkspaceUserPassword(input: {
  workspaceId: string;
  userId: string;
  passwordHash: string;
  actor: { id: string; name: string; email: string; role: string };
}): Promise<{ id: string; email: string } | null> {
  await ensurePgSchema();
  const sql = getSql();
  const updated = await sql`
    UPDATE users
    SET password_hash = ${input.passwordHash}
    WHERE id = ${input.userId} AND workspace_id = ${input.workspaceId}
    RETURNING id, email
  `;
  if (updated.length === 0) return null;
  const row = updated[0];

  await pgInsertAuditLog({
    actorUserId: input.actor.id,
    actorName: input.actor.name || input.actor.email,
    actorRole: input.actor.role,
    workspaceId: input.workspaceId,
    action: "ADMIN_PASSWORD_RESET",
    entityType: "USER",
    entityId: row.id as string,
    summary: `Reset login password for workspace user ${row.email as string}`,
  });

  return { id: row.id as string, email: row.email as string };
}

export async function pgCreateWorkspaceAdminUser(input: {
  workspaceId: string;
  name: string;
  email: string;
  passwordHash: string;
  actor: { id: string; name: string; email: string; role: string };
}): Promise<WorkspaceAdminCredential> {
  await ensurePgSchema();
  const sql = getSql();
  const cleanEmail = input.email.trim().toLowerCase();
  const cleanName = input.name.trim();
  const existing = await sql`
    SELECT id FROM users WHERE LOWER(email) = LOWER(${cleanEmail}) LIMIT 1
  `;
  if (existing.length > 0) {
    throw new Error(`A user with email "${cleanEmail}" already exists.`);
  }

  const id = `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();
  await sql`
    INSERT INTO users (id, email, name, password_hash, role, workspace_id, is_active, created_at)
    VALUES (${id}, ${cleanEmail}, ${cleanName}, ${input.passwordHash}, 'ADMIN', ${input.workspaceId}, true, ${now})
  `;

  await pgInsertAuditLog({
    actorUserId: input.actor.id,
    actorName: input.actor.name || input.actor.email,
    actorRole: input.actor.role,
    workspaceId: input.workspaceId,
    action: "ADMIN_USER_CREATED",
    entityType: "USER",
    entityId: id,
    summary: `Created Workspace Admin login "${cleanEmail}" (${cleanName})`,
  });

  return {
    id,
    email: cleanEmail,
    name: cleanName,
    role: "ADMIN",
    is_active: true,
    last_login_at: null,
    created_at: now,
  };
}

export interface CalendarScheduledEntry {
  id: string;
  patient_id: string;
  patient_name: string;
  patient_phone: string;
  patient_email: string;
  appointment_date: string;
  slot_time: string;
  status: string;
  notes: string;
}

export async function pgGetWorkspaceCalendarMonth(
  workspaceId: string,
  month: string
): Promise<{
  entries: CalendarScheduledEntry[];
  statuses: AppointmentStatusItem[];
}> {
  await ensurePgSchema();
  const sql = getSql();
  const prefix = `${month}%`;
  const [rows, statuses] = await Promise.all([
    sql`
      SELECT
        a.id,
        a.patient_id,
        p.name AS patient_name,
        p.phone AS patient_phone,
        p.email AS patient_email,
        a.appointment_date,
        a.slot_time,
        a.status,
        a.notes
      FROM appointments a
      INNER JOIN patients p ON p.id = a.patient_id
      WHERE a.workspace_id = ${workspaceId}
        AND a.appointment_date LIKE ${prefix}
      ORDER BY a.appointment_date ASC, a.slot_time ASC, a.created_at ASC
    `,
    pgListAppointmentStatuses(workspaceId),
  ]);

  return {
    entries: rows.map((r) => ({
      id: r.id as string,
      patient_id: r.patient_id as string,
      patient_name: (r.patient_name as string | null) ?? "Lead",
      patient_phone: (r.patient_phone as string | null) ?? "",
      patient_email: (r.patient_email as string | null) ?? "",
      appointment_date: r.appointment_date as string,
      slot_time: (r.slot_time as string | null) ?? "",
      status: (r.status as string | null) ?? "BOOKED",
      notes: (r.notes as string | null) ?? "",
    })),
    statuses,
  };
}

export async function pgSearchWorkspaceLeadsForCalendar(
  workspaceId: string,
  search: string
) {
  await ensurePgSchema();
  const sql = getSql();
  const q = search.trim();
  const rows = q
    ? await sql`
        SELECT id, name, phone, email, current_status
        FROM patients
        WHERE workspace_id = ${workspaceId}
          AND (
            name ILIKE ${"%" + q + "%"}
            OR phone ILIKE ${"%" + q + "%"}
            OR COALESCE(email, '') ILIKE ${"%" + q + "%"}
          )
        ORDER BY created_at DESC
        LIMIT 60
      `
    : await sql`
        SELECT id, name, phone, email, current_status
        FROM patients
        WHERE workspace_id = ${workspaceId}
        ORDER BY created_at DESC
        LIMIT 60
      `;

  return rows.map((r) => ({
    id: r.id as string,
    name: r.name as string,
    phone: r.phone as string,
    email: (r.email as string | null) ?? "",
    current_status: (r.current_status as string | null) ?? "BOOKED",
  }));
}

export async function pgScheduleLeadsOnDate(input: {
  workspaceId: string;
  date: string;
  leadIds?: string[];
  quickAdd?: { name: string; phone: string; email?: string };
  timeSlot?: string;
  status?: string;
  note?: string;
  actor: { id: string; name: string; email: string; role: string };
}): Promise<{
  scheduledCount: number;
  skippedDuplicateCount: number;
  scheduledAppointments: Array<{
    appointmentId: string;
    patientId: string;
    name: string;
    phone: string;
    email: string;
  }>;
}> {
  await ensurePgSchema();
  const sql = getSql();
  const now = new Date().toISOString();
  const targetLeadIds = new Set<string>(
    (input.leadIds ?? []).map((id) => id.trim()).filter(Boolean)
  );

  if (input.quickAdd) {
    const cleanName = input.quickAdd.name.trim();
    const normPhone = normalizePhone(input.quickAdd.phone);
    const cleanEmail = (input.quickAdd.email ?? "").trim();
    if (!cleanName || normPhone.length < 8) {
      throw new Error(
        "Quick Add requires a valid Name and WhatsApp Number (min 8 digits)."
      );
    }
    const dedupeKey = buildDedupeKey(cleanName, normPhone, cleanEmail);
    const existing = await sql`
      SELECT id FROM patients
      WHERE workspace_id = ${input.workspaceId} AND dedupe_key = ${dedupeKey}
      LIMIT 1
    `;
    if (existing.length > 0) {
      targetLeadIds.add(existing[0].id as string);
    } else {
      const newPatId = `pat_cal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const refCode = `${cleanName
        .replace(/[^a-zA-Z]/g, "")
        .slice(0, 4)
        .toUpperCase()
        .padEnd(4, "X")}${normPhone.slice(-4)}_${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
      await sql`
        INSERT INTO patients (
          id, workspace_id, name, phone, email, referral_code, drip_opt_in,
          current_status, source, dedupe_key, custom_fields, created_at
        ) VALUES (
          ${newPatId},
          ${input.workspaceId},
          ${cleanName},
          ${normPhone},
          ${cleanEmail},
          ${refCode},
          true,
          ${input.status?.trim() || "BOOKED"},
          'Calendar Quick Add',
          ${dedupeKey},
          '{}'::jsonb,
          ${now}
        )
        ON CONFLICT (workspace_id, dedupe_key) DO NOTHING
      `;
      const checkRow = await sql`
        SELECT id FROM patients
        WHERE workspace_id = ${input.workspaceId} AND dedupe_key = ${dedupeKey}
        LIMIT 1
      `;
      if (checkRow.length > 0) {
        targetLeadIds.add(checkRow[0].id as string);
      }
    }
  }

  let scheduledCount = 0;
  let skippedDuplicateCount = 0;
  const scheduledAppointments: Array<{
    appointmentId: string;
    patientId: string;
    name: string;
    phone: string;
    email: string;
  }> = [];
  const cleanSlot = input.timeSlot?.trim() || "10:00 AM";
  const cleanStatus = input.status?.trim() || "APPOINTMENT_BOOKED";
  const cleanNote = input.note?.trim() || null;

  for (const leadId of targetLeadIds) {
    const dup = await sql`
      SELECT id FROM appointments
      WHERE workspace_id = ${input.workspaceId}
        AND patient_id = ${leadId}
        AND appointment_date = ${input.date}
      LIMIT 1
    `;
    if (dup.length > 0) {
      skippedDuplicateCount += 1;
      continue;
    }

    const patRows = await sql`
      SELECT name, phone, email FROM patients WHERE id = ${leadId} LIMIT 1
    `;
    const apptId = `appt_cal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    await sql`
      INSERT INTO appointments (
        id, workspace_id, patient_id, appointment_date, slot_time, status,
        treatment_reason, notes, created_at
      ) VALUES (
        ${apptId},
        ${input.workspaceId},
        ${leadId},
        ${input.date},
        ${cleanSlot},
        ${cleanStatus},
        'Scheduled Lead',
        ${cleanNote},
        ${now}
      )
    `;
    scheduledCount += 1;
    scheduledAppointments.push({
      appointmentId: apptId,
      patientId: leadId,
      name: (patRows[0]?.name as string | null) ?? "Lead",
      phone: (patRows[0]?.phone as string | null) ?? "",
      email: (patRows[0]?.email as string | null) ?? "",
    });
  }

  await pgInsertAuditLog({
    actorUserId: input.actor.id,
    actorName: input.actor.name || input.actor.email,
    actorRole: input.actor.role,
    workspaceId: input.workspaceId,
    action: "CALENDAR_LEADS_SCHEDULED",
    entityType: "CALENDAR",
    entityId: input.date,
    summary: `Scheduled ${scheduledCount} lead(s) for ${input.date}${skippedDuplicateCount > 0 ? ` (${skippedDuplicateCount} already scheduled)` : ""}`,
  });

  return { scheduledCount, skippedDuplicateCount, scheduledAppointments };
}

export async function pgUnassignLeadFromDate(input: {
  workspaceId: string;
  appointmentId: string;
  actor: { id: string; name: string; email: string; role: string };
}): Promise<boolean> {
  await ensurePgSchema();
  const sql = getSql();
  const deleted = await sql`
    DELETE FROM appointments
    WHERE id = ${input.appointmentId} AND workspace_id = ${input.workspaceId}
    RETURNING id, appointment_date
  `;
  if (deleted.length === 0) return false;

  await pgInsertAuditLog({
    actorUserId: input.actor.id,
    actorName: input.actor.name || input.actor.email,
    actorRole: input.actor.role,
    workspaceId: input.workspaceId,
    action: "CALENDAR_LEAD_UNASSIGNED",
    entityType: "CALENDAR",
    entityId: deleted[0].id as string,
    summary: `Unassigned scheduled lead from ${deleted[0].appointment_date as string}`,
  });

  return true;
}

export async function pgGetWorkspaceTemplateByName(
  workspaceId: string,
  templateName: string
): Promise<{
  name: string;
  language: string;
  header_text: string | null;
  body_text: string;
} | null> {
  await ensurePgSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT name, language, header_text, body_text
    FROM whatsapp_templates
    WHERE workspace_id = ${workspaceId} AND name = ${templateName}
    ORDER BY updated_at DESC
    LIMIT 1
  `;
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    name: r.name as string,
    language: (r.language as string | null) ?? "en",
    header_text: (r.header_text as string | null) ?? null,
    body_text: (r.body_text as string | null) ?? "",
  };
}

export async function pgGetWorkspaceWabaSecretById(workspaceId: string): Promise<{
  waba_id: string;
  phone_number_id: string;
  access_token: string;
  alert_phone: string | null;
} | null> {
  await ensurePgSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT
      w.alert_phone,
      COALESCE(c.waba_id, w.waba_id) AS waba_id,
      COALESCE(c.phone_number_id, w.phone_number_id) AS phone_number_id,
      c.access_token
    FROM workspaces w
    LEFT JOIN workspace_waba_configs c ON c.workspace_id = w.id
    WHERE w.id = ${workspaceId}
    LIMIT 1
  `;
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    waba_id: (r.waba_id as string | null) ?? "",
    phone_number_id: (r.phone_number_id as string | null) ?? "",
    access_token: (r.access_token as string | null) ?? "",
    alert_phone: (r.alert_phone as string | null) ?? null,
  };
}

export async function pgCreateFrontendCalendarBooking(input: {
  workspaceSlug?: string;
  name: string;
  phone: string;
  email?: string;
  service?: string;
  date: string;
  timeSlot?: string;
  note?: string;
}): Promise<{
  appointmentId: string;
  patientId: string;
  workspaceId: string;
  workspaceName: string;
  date: string;
  timeSlot: string;
}> {
  await ensurePgSchema();
  const sql = getSql();
  const targetSlug = input.workspaceSlug?.trim() || "the-outline";

  let wsRows = await sql`
    SELECT id, name, slug FROM workspaces
    WHERE slug = ${targetSlug}
    LIMIT 1
  `;
  if (wsRows.length === 0) {
    wsRows = await sql`
      SELECT id, name, slug FROM workspaces
      WHERE is_active = true
      ORDER BY created_at ASC
      LIMIT 1
    `;
  }
  if (wsRows.length === 0) {
    throw new Error("No active workspace is configured for bookings.");
  }

  const workspaceId = wsRows[0].id as string;
  const workspaceName = wsRows[0].name as string;
  const cleanName = input.name.trim();
  const normPhone = normalizePhone(input.phone);
  const cleanEmail = (input.email ?? "").trim();
  const cleanService = input.service?.trim() || "Strategy & Consultation";
  const cleanSlot = input.timeSlot?.trim() || "11:00 AM";
  const cleanNote = input.note?.trim() || null;
  const now = new Date().toISOString();

  const dedupeKey = buildDedupeKey(cleanName, normPhone, cleanEmail);
  let patientId: string;
  const existingPat = await sql`
    SELECT id FROM patients
    WHERE workspace_id = ${workspaceId} AND dedupe_key = ${dedupeKey}
    LIMIT 1
  `;

  if (existingPat.length > 0) {
    patientId = existingPat[0].id as string;
    await sql`
      UPDATE patients
      SET last_visit_at = ${now}
      WHERE id = ${patientId}
    `;
  } else {
    patientId = `pat_web_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const refCode = `${cleanName
      .replace(/[^a-zA-Z]/g, "")
      .slice(0, 4)
      .toUpperCase()
      .padEnd(4, "X")}${normPhone.slice(-4)}_${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

    await sql`
      INSERT INTO patients (
        id, workspace_id, name, phone, email, referral_code, drip_opt_in,
        current_status, source, dedupe_key, custom_fields, last_visit_at, created_at
      ) VALUES (
        ${patientId},
        ${workspaceId},
        ${cleanName},
        ${normPhone},
        ${cleanEmail},
        ${refCode},
        true,
        'APPOINTMENT_BOOKED',
        'frontend_calendar_booking',
        ${dedupeKey},
        '{}'::jsonb,
        ${now},
        ${now}
      )
      ON CONFLICT (workspace_id, dedupe_key) DO NOTHING
    `;

    const checkPat = await sql`
      SELECT id FROM patients
      WHERE workspace_id = ${workspaceId} AND dedupe_key = ${dedupeKey}
      LIMIT 1
    `;
    if (checkPat.length > 0) {
      patientId = checkPat[0].id as string;
    }
  }

  const appointmentId = `appt_web_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  await sql`
    INSERT INTO appointments (
      id, workspace_id, patient_id, appointment_date, slot_time, status,
      treatment_reason, service_name, notes, created_at
    ) VALUES (
      ${appointmentId},
      ${workspaceId},
      ${patientId},
      ${input.date},
      ${cleanSlot},
      'APPOINTMENT_BOOKED',
      ${cleanService},
      ${cleanService},
      ${cleanNote},
      ${now}
    )
  `;

  await pgInsertAuditLog({
    actorUserId: null,
    actorName: cleanName,
    actorRole: "LEAD",
    workspaceId,
    action: "FRONTEND_CALENDAR_BOOKING",
    entityType: "BOOKING",
    entityId: appointmentId,
    summary: `Booked visit for ${cleanName} (+${normPhone}) on ${input.date} at ${cleanSlot}`,
    metadata: {
      source: "frontend_calendar_booking",
      service: cleanService,
      date: input.date,
      timeSlot: cleanSlot,
    },
  });

  return {
    appointmentId,
    patientId,
    workspaceId,
    workspaceName,
    date: input.date,
    timeSlot: cleanSlot,
  };
}
