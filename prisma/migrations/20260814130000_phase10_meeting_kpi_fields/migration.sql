-- iCalUId enables collapsing a recurring meeting series to a single row in
-- the UI, and per-series attendance rollups. hasExternalAttendee lets KPI
-- aggregation cheaply filter to sales-relevant meetings without scanning the
-- attendees JSON blob on every request.
ALTER TABLE "microsoft_meeting"
  ADD COLUMN "ical_uid"              TEXT,
  ADD COLUMN "has_external_attendee" BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX "microsoft_meeting_organization_id_ical_uid_idx"
  ON "microsoft_meeting" ("organization_id", "ical_uid");
