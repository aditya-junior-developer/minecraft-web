-- Strata foundation schema. The Node authority uses a service-role connection;
-- browser clients never receive direct table privileges.
CREATE TABLE IF NOT EXISTS public.strata_players (
  id uuid PRIMARY KEY,
  display_name varchar(24) NOT NULL,
  game_mode varchar(16) NOT NULL DEFAULT 'creative' CHECK (game_mode IN ('creative', 'survival', 'adventure')),
  position jsonb NOT NULL,
  yaw double precision NOT NULL DEFAULT 0,
  pitch double precision NOT NULL DEFAULT 0,
  on_ground boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.strata_worlds (
  id text PRIMARY KEY,
  name varchar(80) NOT NULL,
  seed text NOT NULL,
  spawn jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.strata_world_blocks (
  world_id text NOT NULL REFERENCES public.strata_worlds(id) ON DELETE CASCADE,
  block_x integer NOT NULL,
  block_y integer NOT NULL CHECK (block_y >= 0 AND block_y < 64),
  block_z integer NOT NULL,
  block_id smallint NOT NULL CHECK (block_id >= 0 AND block_id <= 255),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, block_x, block_y, block_z)
);

CREATE INDEX IF NOT EXISTS strata_world_blocks_chunk_idx
  ON public.strata_world_blocks (world_id, block_x, block_z);

CREATE TABLE IF NOT EXISTS public.strata_chat_messages (
  id uuid PRIMARY KEY,
  world_id text NOT NULL REFERENCES public.strata_worlds(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES public.strata_players(id) ON DELETE CASCADE,
  message varchar(200) NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS strata_chat_messages_world_idx
  ON public.strata_chat_messages (world_id, sent_at DESC);

ALTER TABLE public.strata_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.strata_worlds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.strata_world_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.strata_chat_messages ENABLE ROW LEVEL SECURITY;

-- Intentionally no anon/authenticated policies: all game writes go through the
-- validated server authority. Add narrowly scoped policies when accounts launch.
