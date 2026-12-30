-- Survival progression and persistent player-owned state.
CREATE TABLE IF NOT EXISTS public.strata_player_stats (
  player_id uuid PRIMARY KEY REFERENCES public.strata_players(id) ON DELETE CASCADE,
  health integer NOT NULL DEFAULT 20 CHECK (health >= 0 AND health <= 20),
  hunger integer NOT NULL DEFAULT 20 CHECK (hunger >= 0 AND hunger <= 20),
  xp integer NOT NULL DEFAULT 0 CHECK (xp >= 0),
  level integer NOT NULL DEFAULT 1 CHECK (level >= 1),
  armor integer NOT NULL DEFAULT 0 CHECK (armor >= 0 AND armor <= 20),
  deaths integer NOT NULL DEFAULT 0 CHECK (deaths >= 0),
  kills integer NOT NULL DEFAULT 0 CHECK (kills >= 0),
  wins integer NOT NULL DEFAULT 0 CHECK (wins >= 0),
  losses integer NOT NULL DEFAULT 0 CHECK (losses >= 0),
  playtime_seconds integer NOT NULL DEFAULT 0 CHECK (playtime_seconds >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.strata_inventory_items (
  player_id uuid NOT NULL REFERENCES public.strata_players(id) ON DELETE CASCADE,
  slot integer NOT NULL CHECK (slot >= 0 AND slot < 36),
  item integer NOT NULL CHECK (item > 0 AND item < 1000),
  count integer NOT NULL CHECK (count > 0 AND count <= 64),
  durability integer,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, slot)
);

CREATE TABLE IF NOT EXISTS public.strata_game_history (
  id uuid PRIMARY KEY,
  player_id uuid NOT NULL REFERENCES public.strata_players(id) ON DELETE CASCADE,
  world_id text NOT NULL REFERENCES public.strata_worlds(id) ON DELETE CASCADE,
  mode varchar(24) NOT NULL,
  result varchar(24) NOT NULL,
  kills integer NOT NULL DEFAULT 0,
  deaths integer NOT NULL DEFAULT 0,
  xp_earned integer NOT NULL DEFAULT 0,
  playtime_seconds integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS strata_game_history_player_idx
  ON public.strata_game_history (player_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.strata_skins (
  player_id uuid PRIMARY KEY REFERENCES public.strata_players(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  display_name varchar(80),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.strata_player_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.strata_inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.strata_game_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.strata_skins ENABLE ROW LEVEL SECURITY;

-- No browser table policies yet. The authoritative server must validate every
-- survival, inventory, skin, and history write before using a service connection.
