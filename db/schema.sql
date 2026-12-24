-- Cloudflare D1 / SQLite Schema for Bhatnagar Multispeciality Dental Clinic
-- Run with: wrangler d1 execute <DB_NAME> --file=./db/schema.sql

PRAGMA foreign_keys = ON;

-- 1. Patients Directory
CREATE TABLE IF NOT EXISTS patients (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  referral_code TEXT NOT NULL UNIQUE,
  last_visit_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_patients_phone ON patients(phone);
CREATE INDEX IF NOT EXISTS idx_patients_referral_code ON patients(referral_code);

-- 2. VIP Referral Cards
CREATE TABLE IF NOT EXISTS referral_cards (
  code TEXT PRIMARY KEY,
  owner_patient_id TEXT REFERENCES patients(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'unassigned'
    CHECK (status IN ('unassigned', 'assigned', 'claimed', 'converted')),
  claimed_by_phone TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_referral_cards_owner ON referral_cards(owner_patient_id);
CREATE INDEX IF NOT EXISTS idx_referral_cards_status ON referral_cards(status);

-- 3. Appointments
CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  appointment_date TEXT NOT NULL, -- YYYY-MM-DD
  slot_time TEXT NOT NULL,        -- e.g. "11:30 AM – 12:00 PM"
  status TEXT NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'completed', 'cancelled', 'no_show')),
  treatment_reason TEXT,
  referred_by_code TEXT REFERENCES referral_cards(code) ON DELETE SET NULL,
  notes TEXT,
  drip_notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (appointment_date, slot_time)
);

CREATE INDEX IF NOT EXISTS idx_appointments_date ON appointments(appointment_date);
CREATE INDEX IF NOT EXISTS idx_appointments_patient ON appointments(patient_id);
CREATE INDEX IF NOT EXISTS idx_appointments_status ON appointments(status);

-- 4. Clinic Holidays
CREATE TABLE IF NOT EXISTS holidays (
  date TEXT PRIMARY KEY, -- YYYY-MM-DD
  name TEXT NOT NULL
);

-- 5. Day-Wise Slot Configurations (2 slots per day)
CREATE TABLE IF NOT EXISTS slot_configs (
  id TEXT PRIMARY KEY,
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 1 AND 6),
  specific_date TEXT UNIQUE, -- NULL for default weekday rows, YYYY-MM-DD for overrides
  slot_1 TEXT NOT NULL,
  slot_2 TEXT NOT NULL,
  is_slot_1_blocked INTEGER NOT NULL DEFAULT 0 CHECK (is_slot_1_blocked IN (0, 1)),
  is_slot_2_blocked INTEGER NOT NULL DEFAULT 0 CHECK (is_slot_2_blocked IN (0, 1))
);

CREATE INDEX IF NOT EXISTS idx_slot_configs_weekday ON slot_configs(day_of_week);
CREATE INDEX IF NOT EXISTS idx_slot_configs_specific_date ON slot_configs(specific_date);

-- 6. Dynamic Drip Flows & Steps
CREATE TABLE IF NOT EXISTS drip_flows (
  id TEXT PRIMARY KEY,
  trigger_event TEXT NOT NULL UNIQUE
    CHECK (trigger_event IN ('booking_created', 'pre_appointment', 'completed', 'no_show')),
  name TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS drip_steps (
  id TEXT PRIMARY KEY,
  flow_id TEXT NOT NULL REFERENCES drip_flows(id) ON DELETE CASCADE,
  step_order INTEGER NOT NULL,
  template_name TEXT NOT NULL,
  delay_value INTEGER NOT NULL DEFAULT 0,
  delay_unit TEXT NOT NULL DEFAULT 'minutes'
    CHECK (delay_unit IN ('minutes', 'hours', 'days')),
  timing_direction TEXT NOT NULL DEFAULT 'immediate'
    CHECK (timing_direction IN ('immediate', 'before', 'after')),
  recipient_type TEXT NOT NULL DEFAULT 'PATIENT'
    CHECK (recipient_type IN ('PATIENT', 'DOCTOR')),
  variable_mappings TEXT NOT NULL DEFAULT '{}', -- JSON map of {"1": "patient_name", ...}
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_drip_steps_flow_order
  ON drip_steps(flow_id, step_order);

-- 7. WhatsApp Drip Queue
CREATE TABLE IF NOT EXISTS whatsapp_queue (
  id TEXT PRIMARY KEY,
  appointment_id TEXT NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  patient_id TEXT REFERENCES patients(id) ON DELETE CASCADE,
  flow_id TEXT REFERENCES drip_flows(id) ON DELETE SET NULL,
  drip_step_id TEXT REFERENCES drip_steps(id) ON DELETE SET NULL,
  recipient_type TEXT NOT NULL DEFAULT 'PATIENT'
    CHECK (recipient_type IN ('PATIENT', 'DOCTOR')),
  phone TEXT NOT NULL,
  template_name TEXT NOT NULL,
  template_params TEXT NOT NULL DEFAULT '[]', -- JSON array of string parameters
  scheduled_at TEXT NOT NULL,                 -- ISO 8601 UTC timestamp
  sent_at TEXT,                               -- ISO 8601 UTC timestamp when sent
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent', 'cancelled', 'failed')),
  delivery_status TEXT
    CHECK (delivery_status IN ('sent', 'delivered', 'read', 'failed')),
  meta_message_id TEXT,
  error_message TEXT,
  admin_note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_queue_due
  ON whatsapp_queue(status, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_whatsapp_queue_appointment
  ON whatsapp_queue(appointment_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_queue_meta_id
  ON whatsapp_queue(meta_message_id);

-- 8. Clinic Settings (Single Doctor Alert Phone & Clinic Config)
CREATE TABLE IF NOT EXISTS clinic_settings (
  id TEXT PRIMARY KEY,
  doctor_alert_phone TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
