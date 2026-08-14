-- Rep identity aliases: a single rep may own multiple Entra users (personal
-- + shared mailbox) or have changed RC extensions. Aliases let meetings /
-- calls organized under any identity attribute to the same rep.
ALTER TABLE "rep_mapping"
  ADD COLUMN "ms_object_id_aliases" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "retired_rc_ext_ids"   TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Stale meeting cleanup: track when a meeting was last seen on any calendar
-- so we can prune rows for deleted / cancelled meetings.
ALTER TABLE "microsoft_meeting"
  ADD COLUMN "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX "microsoft_meeting_organization_id_last_seen_at_idx"
  ON "microsoft_meeting" ("organization_id", "last_seen_at");
