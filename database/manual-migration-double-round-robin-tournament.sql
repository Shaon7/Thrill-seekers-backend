-- Thrill Seekers Double Round Robin tournament
-- Run manually in Neon SQL Editor. TypeORM synchronize remains disabled.
CREATE TABLE IF NOT EXISTS tournament_team (
  id SERIAL PRIMARY KEY,
  "teamName" VARCHAR(80) NOT NULL UNIQUE,
  slug VARCHAR(80) NOT NULL UNIQUE,
  "logoPath" VARCHAR(255) NOT NULL DEFAULT '',
  roster JSONB NOT NULL DEFAULT '[]'::jsonb,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tournament_fixture (
  id SERIAL PRIMARY KEY,
  "fixtureNumber" INTEGER NOT NULL UNIQUE,
  round INTEGER NOT NULL,
  "isFinal" BOOLEAN NOT NULL DEFAULT false,
  "homeTeamId" INTEGER NOT NULL REFERENCES tournament_team(id) ON DELETE RESTRICT,
  "awayTeamId" INTEGER NOT NULL REFERENCES tournament_team(id) ON DELETE RESTRICT,
  games JSONB NOT NULL DEFAULT '[]'::jsonb,
  "manOfTheMatch" VARCHAR(120),
  status VARCHAR(20) NOT NULL DEFAULT 'SCHEDULED',
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT tournament_fixture_distinct_teams CHECK ("homeTeamId" <> "awayTeamId")
);

CREATE INDEX IF NOT EXISTS idx_tournament_fixture_status ON tournament_fixture(status);
CREATE INDEX IF NOT EXISTS idx_tournament_fixture_round ON tournament_fixture(round);

-- Manual fixture dates are optional and are set by the tournament admin.
ALTER TABLE tournament_fixture ADD COLUMN IF NOT EXISTS "fixtureDate" DATE;
