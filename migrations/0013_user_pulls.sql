-- A player's wish history (ADR-0041): one row per pull, and the reads that say
-- which stretches have no missing pulls.
--
-- The game UID is stored because it is what keeps two game accounts apart, even
-- on one server. Pulls are only ever added; deleting the account removes them.
--
-- RLS is on with no policies, and no PostgREST role has any rights here.

CREATE TABLE IF NOT EXISTS public.user_pulls (
  user_id text NOT NULL REFERENCES public."user" (id) ON DELETE CASCADE,
  uid text NOT NULL CHECK (uid ~ '^[1-9][0-9]{8,9}$'),
  -- The game's own ID, unique within a UID.
  id bigint NOT NULL CHECK (id > 0),
  -- 400, the second character banner, is stored as 301.
  banner smallint NOT NULL CHECK (banner IN (100, 200, 301, 302, 500)),
  -- Null when the tracker that wrote the file didn't know the item.
  item_id integer CHECK (item_id > 0),
  rank smallint NOT NULL CHECK (rank BETWEEN 3 AND 5),
  -- On the game server's clock, without a zone.
  pulled_at timestamp NOT NULL,
  -- Only when sources disagree on the time. pulled_at is then the earliest.
  latest_pulled_at timestamp CHECK (latest_pulled_at > pulled_at),
  PRIMARY KEY (user_id, uid, id)
);

CREATE TABLE IF NOT EXISTS public.user_pull_reads (
  user_id text NOT NULL REFERENCES public."user" (id) ON DELETE CASCADE,
  uid text NOT NULL CHECK (uid ~ '^[1-9][0-9]{8,9}$'),
  banner smallint NOT NULL CHECK (banner IN (100, 200, 301, 302, 500)),
  first_id bigint NOT NULL,
  last_id bigint NOT NULL,
  -- How many pulls the read held from first_id to last_id. While that is every
  -- saved pull there, pity counts inside it are exact.
  pulls integer NOT NULL CHECK (pulls > 1),
  CHECK (first_id < last_id),
  PRIMARY KEY (user_id, uid, banner, first_id, last_id)
);

ALTER TABLE public.user_pulls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_pull_reads ENABLE ROW LEVEL SECURITY;

-- Not even the service role: the app uses its direct pool, so PostgREST never
-- needs these UIDs and pulls.
REVOKE ALL ON TABLE public.user_pulls, public.user_pull_reads
  FROM PUBLIC, anon, authenticated, service_role;
