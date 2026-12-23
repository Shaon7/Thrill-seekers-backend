-- Thrill Seekers Bid Tournament Auction tables.
-- Run manually in Neon SQL Editor. TypeORM synchronize remains disabled.
CREATE TABLE IF NOT EXISTS public.bid_auction_teams (
  id SERIAL PRIMARY KEY,
  team_name VARCHAR(80) NOT NULL,
  budget INTEGER NOT NULL DEFAULT 5000,
  squad_limit SMALLINT NOT NULL DEFAULT 7
);

INSERT INTO public.bid_auction_teams (team_name, budget, squad_limit)
SELECT names.team_name, 5000, 7
FROM (VALUES ('Team A'), ('Team B'), ('Team C'), ('Team D')) AS names(team_name)
WHERE NOT EXISTS (SELECT 1 FROM public.bid_auction_teams);

CREATE TABLE IF NOT EXISTS public.bid_auction_players (
  id SERIAL PRIMARY KEY,
  player_id VARCHAR(50) NOT NULL UNIQUE REFERENCES public.player("playerId") ON DELETE RESTRICT,
  status VARCHAR(16) NOT NULL DEFAULT 'AVAILABLE',
  purchase_price INTEGER NULL,
  team_id INTEGER NULL REFERENCES public.bid_auction_teams(id) ON DELETE RESTRICT,
  auction_order INTEGER NULL
);

CREATE TABLE IF NOT EXISTS public.bid_auction_state (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  auction_started BOOLEAN NOT NULL DEFAULT FALSE,
  auction_ended BOOLEAN NOT NULL DEFAULT FALSE,
  current_player_id VARCHAR(50) NULL REFERENCES public.bid_auction_players(player_id) ON DELETE RESTRICT,
  current_bid INTEGER NOT NULL DEFAULT 100,
  leading_team_id INTEGER NULL REFERENCES public.bid_auction_teams(id) ON DELETE RESTRICT,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO public.bid_auction_state (id, auction_started, auction_ended, current_bid)
VALUES (1, FALSE, FALSE, 100)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.bid_auction_bids (
  id SERIAL PRIMARY KEY,
  player_id VARCHAR(50) NOT NULL REFERENCES public.bid_auction_players(player_id) ON DELETE RESTRICT,
  team_id INTEGER NOT NULL REFERENCES public.bid_auction_teams(id) ON DELETE RESTRICT,
  amount INTEGER NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_bid_auction_player_status ON public.bid_auction_players(status);
CREATE INDEX IF NOT EXISTS idx_bid_auction_player_team ON public.bid_auction_players(team_id);
CREATE INDEX IF NOT EXISTS idx_bid_auction_bid_created ON public.bid_auction_bids(created_at DESC);
