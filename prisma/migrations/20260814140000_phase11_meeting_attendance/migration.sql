-- Real attendance tracking: we can now distinguish "on the calendar" from
-- "actually joined and stayed for N seconds". true_organizer_ms_id captures
-- the Entra user who owns the meeting (needed for the attendance API),
-- attendance_records is the per-attendee join data.
ALTER TABLE "microsoft_meeting"
  ADD COLUMN "true_organizer_ms_id"    TEXT,
  ADD COLUMN "attendance_records"      JSONB,
  ADD COLUMN "attendance_synced_at"    TIMESTAMP(3);

-- Index for the attendance sync worker: "give me meetings that ended but
-- don't have attendance yet, oldest first". Partial index keeps it small.
CREATE INDEX "microsoft_meeting_attendance_pending_idx"
  ON "microsoft_meeting" ("organization_id", "end_time")
  WHERE "attendance_synced_at" IS NULL;
