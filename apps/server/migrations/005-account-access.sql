BEGIN;
CREATE TABLE managed.passwords (
  account_id uuid PRIMARY KEY REFERENCES managed.accounts(id),
  nonce bytea NOT NULL CHECK (octet_length(nonce) = 16),
  digest bytea NOT NULL CHECK (octet_length(digest) = 32),
  temporary_until timestamptz,
  claimed boolean NOT NULL DEFAULT false,
  CHECK (NOT claimed OR temporary_until IS NOT NULL)
);

CREATE TABLE managed.passkeys (
  credential_id text PRIMARY KEY CHECK (length(credential_id) BETWEEN 1 AND 2048),
  account_id uuid NOT NULL REFERENCES managed.accounts(id),
  public_key bytea NOT NULL,
  sign_count bigint NOT NULL CHECK (sign_count >= 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX account_passkeys ON managed.passkeys(account_id);

CREATE TABLE managed.web_sessions (
  id bytea PRIMARY KEY CHECK (octet_length(id) = 32),
  csrf bytea NOT NULL CHECK (octet_length(csrf) = 32),
  account_id uuid REFERENCES managed.accounts(id),
  generation bigint,
  temporary boolean NOT NULL DEFAULT false,
  idle_until timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  CHECK ((account_id IS NULL) = (generation IS NULL)),
  CHECK (NOT temporary OR account_id IS NOT NULL)
);
CREATE INDEX account_sessions ON managed.web_sessions(account_id);
CREATE INDEX expiring_sessions ON managed.web_sessions((least(idle_until, expires_at)));

CREATE TABLE managed.challenges (
  session_id bytea PRIMARY KEY REFERENCES managed.web_sessions(id) ON DELETE CASCADE,
  challenge text NOT NULL,
  action text NOT NULL CHECK (action IN ('register','login','provision','disable','enable','reset')),
  context jsonb NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT (clock_timestamp() + interval '5 minutes')
);

CREATE TABLE managed.throttles (
  bucket bytea PRIMARY KEY CHECK (octet_length(bucket) = 32),
  hits integer NOT NULL CHECK (hits > 0),
  until_at timestamptz NOT NULL
);
CREATE INDEX expiring_throttles ON managed.throttles(until_at);

CREATE TABLE managed.account_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  happened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor uuid NOT NULL REFERENCES managed.accounts(id),
  target uuid NOT NULL REFERENCES managed.accounts(id),
  action text NOT NULL CHECK (action IN ('bootstrap','provision','disable','enable','reset','change','login','logout'))
);

CREATE TABLE managed.enrollment (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  digest bytea NOT NULL CHECK (octet_length(digest) = 32),
  claimed boolean NOT NULL DEFAULT false,
  expires_at timestamptz NOT NULL
);

-- The operator invokes this through the private SQL console. A new code
-- invalidates any unfinished registration. No HTTP handler can mint one.
CREATE FUNCTION managed.begin_enrollment() RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
BEGIN
  PERFORM pg_advisory_xact_lock(527401, 2);
  IF EXISTS (SELECT 1 FROM managed.accounts WHERE is_admin) THEN
    RAISE EXCEPTION 'ADMIN_EXISTS';
  END IF;
  INSERT INTO managed.enrollment (digest, expires_at)
    VALUES (sha256(convert_to(token, 'UTF8')), clock_timestamp() + interval '10 minutes')
    ON CONFLICT (singleton) DO UPDATE SET id=gen_random_uuid(), digest=EXCLUDED.digest,
      claimed=false, expires_at=EXCLUDED.expires_at;
  RETURN token;
END;
$$;

REVOKE ALL ON ALL TABLES IN SCHEMA managed FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA managed FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA managed FROM PUBLIC;
COMMIT;
