-- Combat and hunger use fractional health/hunger values between ticks.
ALTER TABLE public.strata_player_stats
  ALTER COLUMN health TYPE double precision,
  ALTER COLUMN hunger TYPE double precision;
