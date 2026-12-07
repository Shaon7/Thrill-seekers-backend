-- Thrill Seekers: division applications and round-by-round fixture publishing
-- Run once against the existing Neon PostgreSQL database.
-- Existing matches remain visible. Newly generated division fixtures are hidden
-- by the application until the Super Admin publishes their round.

ALTER TABLE "matches"
ADD COLUMN IF NOT EXISTS "is_published" BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS "division_registrations" (
  "id" SERIAL PRIMARY KEY,
  "division_id" VARCHAR(50) NOT NULL,
  "player_id" VARCHAR(50) NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  "created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UQ_division_registration_division_player"
    UNIQUE ("division_id", "player_id"),
  CONSTRAINT "FK_division_registration_division"
    FOREIGN KEY ("division_id") REFERENCES "divisions"("divisionId")
    ON DELETE CASCADE,
  CONSTRAINT "FK_division_registration_player"
    FOREIGN KEY ("player_id") REFERENCES "player"("playerId")
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "IDX_division_registration_division_status"
ON "division_registrations" ("division_id", "status");

CREATE INDEX IF NOT EXISTS "IDX_division_registration_player"
ON "division_registrations" ("player_id");
