-- Tournament live draw tables. Run manually in Neon SQL Editor.
-- Existing player records are not modified.
CREATE TABLE IF NOT EXISTS tournament_draw_entries (
  id SERIAL PRIMARY KEY,
  player_id VARCHAR(50) NOT NULL UNIQUE,
  pot SMALLINT NOT NULL CHECK (pot BETWEEN 1 AND 4),
  group_name VARCHAR(1) NULL CHECK (group_name IS NULL OR group_name IN ('A','B','C','D','E','F','G')),
  draw_order INTEGER NULL UNIQUE,
  CONSTRAINT fk_tournament_draw_player
    FOREIGN KEY (player_id) REFERENCES player("playerId") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tournament_draw_state (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  is_finalized BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO tournament_draw_state (id, is_finalized)
VALUES (1, FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_tournament_draw_pot
ON tournament_draw_entries (pot);

CREATE INDEX IF NOT EXISTS idx_tournament_draw_group
ON tournament_draw_entries (group_name);
