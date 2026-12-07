-- Thrill Seekers: global league registration and round-by-round fixture publishing
-- Run once against the existing Neon PostgreSQL database.
-- A league registration is a general expression of interest, not division membership.
-- Existing division_registrations data (if present from an earlier draft) is left untouched.

ALTER TABLE "matches"
ADD COLUMN IF NOT EXISTS "is_published" BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS "league_registrations" (
  "id" SERIAL PRIMARY KEY,
  "player_id" VARCHAR(50) NOT NULL,
  "registered_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UQ_league_registration_player"
    UNIQUE ("player_id"),
  CONSTRAINT "FK_league_registration_player"
    FOREIGN KEY ("player_id") REFERENCES "player"("playerId")
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "IDX_league_registration_registered_at"
ON "league_registrations" ("registered_at");
