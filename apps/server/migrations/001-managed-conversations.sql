BEGIN;
CREATE SCHEMA managed;
REVOKE ALL ON SCHEMA managed FROM PUBLIC;

CREATE TABLE managed.accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  login text NOT NULL CHECK (login = lower(btrim(login)) AND length(login) BETWEEN 1 AND 128),
  is_admin boolean NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  generation bigint NOT NULL DEFAULT 1 CHECK (generation > 0),
  administrator_id uuid,
  administrator_role boolean GENERATED ALWAYS AS (true) STORED,
  conversation_id uuid UNIQUE,
  UNIQUE (login),
  UNIQUE (id, is_admin),
  FOREIGN KEY (administrator_id, administrator_role) REFERENCES managed.accounts (id, is_admin),
  -- Provisioning a user and their sole conversation is a single row insertion.
  CHECK ((is_admin AND administrator_id IS NULL AND conversation_id IS NULL)
      OR (NOT is_admin AND administrator_id IS NOT NULL AND conversation_id IS NOT NULL))
);

CREATE UNIQUE INDEX only_administrator ON managed.accounts (is_admin) WHERE is_admin;

CREATE TABLE managed.devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES managed.accounts (id),
  authorized boolean NOT NULL DEFAULT false,
  UNIQUE (id, account_id)
);

CREATE TABLE managed.attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES managed.accounts (conversation_id),
  finalized boolean NOT NULL DEFAULT false
);

-- Identity, generation and device must come from a verified server session.
-- Use this predicate for history, subscription, event delivery and downloads.
CREATE FUNCTION managed.can_access(actor uuid, session_generation bigint, device uuid, conversation uuid,
                                    attachment uuid DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog AS $$
  SELECT EXISTS (
    SELECT 1
      FROM managed.accounts principal
      JOIN managed.devices d ON d.account_id = principal.id
      JOIN managed.accounts member ON member.conversation_id = conversation
     WHERE principal.id = actor AND principal.enabled AND principal.generation = session_generation
       AND d.id = device AND d.authorized
       AND (principal.id = member.id OR principal.id = member.administrator_id)
       AND (attachment IS NULL OR EXISTS (
         SELECT 1 FROM managed.attachments a
          WHERE a.id = attachment AND a.conversation_id = member.conversation_id AND a.finalized
       ))
  )
$$;
REVOKE EXECUTE ON FUNCTION managed.can_access(uuid, bigint, uuid, uuid, uuid) FROM PUBLIC;
COMMIT;
