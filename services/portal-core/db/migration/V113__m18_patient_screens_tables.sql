-- M18 patient screens S01-S06,S08,S09: appointment requests, secure messaging, preferences.
-- Built at the product owner direction; source unknown (Issue #71); not independently authorized.
-- Additive. Config tables stay EMPTY: services and care teams are configured data, never invented.
BEGIN;
ALTER TABLE medicuria_portal.config_values DROP CONSTRAINT config_values_kind_check;
ALTER TABLE medicuria_portal.config_values ADD CONSTRAINT config_values_kind_check
 CHECK(kind IN ('RELATIONSHIP','SCOPE','SERVICE','TEAM'));

CREATE TABLE medicuria_portal.appointment_requests(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 subject_ref uuid NOT NULL,requested_by uuid NOT NULL,
 service_code varchar(64) NOT NULL CHECK(service_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 location_ref varchar(160),
 window_start timestamptz NOT NULL,window_end timestamptz NOT NULL,
 contact_channel varchar(64) CHECK(contact_channel IS NULL OR contact_channel ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 status varchar(12) NOT NULL DEFAULT 'REQUESTED'
  CHECK(status IN ('REQUESTED','CONFIRMED','DECLINED','CANCELLED','CHECKED_IN')),
 decided_by uuid,appointment_ref varchar(160),starts_at timestamptz,
 checkin_opens_at timestamptz,checkin_closes_at timestamptz,
 preparation_ref varchar(160),cancellation_policy_ref varchar(160),
 decline_reason varchar(64),cancelled_by uuid,cancel_reason varchar(64),checked_in_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 CHECK(window_end>window_start),
 CHECK(status NOT IN ('CONFIRMED','CHECKED_IN') OR (decided_by IS NOT NULL AND appointment_ref IS NOT NULL AND starts_at IS NOT NULL)),
 CHECK(status<>'DECLINED' OR (decided_by IS NOT NULL AND decline_reason IS NOT NULL)),
 CHECK(status<>'CANCELLED' OR (cancelled_by IS NOT NULL AND cancel_reason IS NOT NULL)),
 CHECK(status<>'CHECKED_IN' OR checked_in_at IS NOT NULL),
 CHECK(checkin_opens_at IS NULL OR checkin_closes_at IS NULL OR checkin_closes_at>checkin_opens_at)
);
CREATE INDEX m18_appt_subject ON medicuria_portal.appointment_requests(cell_id,facility_id,subject_ref,status,created_at DESC);

CREATE TABLE medicuria_portal.message_threads(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 subject_ref uuid NOT NULL,opened_by uuid NOT NULL,
 team_code varchar(64) NOT NULL CHECK(team_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 subject_line varchar(120) NOT NULL CHECK(length(btrim(subject_line))>=1),
 status varchar(8) NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','CLOSED')),
 last_message_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id)
);
CREATE INDEX m18_thread_subject ON medicuria_portal.message_threads(cell_id,facility_id,subject_ref,last_message_at DESC);

CREATE TABLE medicuria_portal.messages(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 thread_id uuid NOT NULL,sender_kind varchar(8) NOT NULL CHECK(sender_kind IN ('PATIENT','STAFF')),
 sender_id uuid NOT NULL,
 body text NOT NULL CHECK(length(btrim(body)) BETWEEN 1 AND 4000),
 attachment_refs text[] NOT NULL DEFAULT '{}' CHECK(cardinality(attachment_refs)<=5),
 read_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,thread_id) REFERENCES medicuria_portal.message_threads(cell_id,facility_id,id)
);
CREATE INDEX m18_message_thread ON medicuria_portal.messages(cell_id,facility_id,thread_id,created_at);

CREATE TABLE medicuria_portal.patient_preferences(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 subject_ref uuid NOT NULL,
 language_code varchar(16) NOT NULL CHECK(language_code ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$'),
 channels text[] NOT NULL DEFAULT '{}' CHECK(cardinality(channels)<=16),
 privacy_flags text[] NOT NULL DEFAULT '{}' CHECK(cardinality(privacy_flags)<=16),
 updated_by uuid NOT NULL,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),UNIQUE(cell_id,facility_id,subject_ref)
);
COMMIT;
