-- Adds attendees list + joinWebUrl to microsoft_meeting so the detail modal
-- can render invitees and the on-demand transcript route can resolve the
-- Graph onlineMeeting id from the calendar event. Both nullable so existing
-- rows stay valid; the next sync tick backfills them.
ALTER TABLE "microsoft_meeting"
  ADD COLUMN "attendees"     JSONB,
  ADD COLUMN "join_web_url"  TEXT;
