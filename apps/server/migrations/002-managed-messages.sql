BEGIN;
ALTER TABLE managed.accounts ADD COLUMN last_sequence bigint NOT NULL DEFAULT 0 CHECK (last_sequence >= 0);

CREATE TABLE managed.messages (
  conversation_id uuid NOT NULL REFERENCES managed.accounts (conversation_id),
  sequence bigint NOT NULL CHECK (sequence > 0),
  sender_id uuid NOT NULL,
  device_id uuid NOT NULL,
  command_id uuid NOT NULL,
  ciphertext bytea NOT NULL CHECK (octet_length(ciphertext) BETWEEN 1 AND 16384),
  accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (conversation_id, sequence),
  FOREIGN KEY (device_id, sender_id) REFERENCES managed.devices (id, account_id),
  UNIQUE (conversation_id, device_id, command_id)
);
CREATE TABLE managed.outbox (
  conversation_id uuid NOT NULL,
  sequence bigint NOT NULL,
  PRIMARY KEY (conversation_id, sequence),
  FOREIGN KEY (conversation_id, sequence) REFERENCES managed.messages (conversation_id, sequence)
);

-- Return the sequence only to the transaction owner. The transport may emit a
-- committed receipt only after the enclosing COMMIT itself has succeeded.
CREATE FUNCTION managed.append_message(actor uuid, session_generation bigint, device uuid,
                                       conversation uuid, command uuid, envelope bytea)
RETURNS bigint LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE
  previous managed.messages%ROWTYPE;
  next_sequence bigint;
BEGIN
  -- Serialize account changes and commits in a deterministic order.
  PERFORM id FROM managed.accounts
    WHERE id = actor OR conversation_id = conversation ORDER BY id FOR UPDATE;
  PERFORM id FROM managed.devices WHERE id = device FOR SHARE;
  IF NOT managed.can_access(actor, session_generation, device, conversation) THEN
    RAISE EXCEPTION 'NOT_FOUND';
  END IF;
  SELECT * INTO previous FROM managed.messages
    WHERE conversation_id = conversation AND device_id = device AND command_id = command;
  IF FOUND THEN
    IF previous.ciphertext IS DISTINCT FROM envelope THEN
      RAISE EXCEPTION 'CONFLICT';
    END IF;
    RETURN previous.sequence;
  END IF;
  UPDATE managed.accounts SET last_sequence = last_sequence + 1
    WHERE conversation_id = conversation RETURNING last_sequence INTO next_sequence;
  INSERT INTO managed.messages (conversation_id, sequence, sender_id, device_id, command_id, ciphertext)
    VALUES (conversation, next_sequence, actor, device, command, envelope);
  INSERT INTO managed.outbox VALUES (conversation, next_sequence);
  RETURN next_sequence;
END;
$$;
REVOKE EXECUTE ON FUNCTION managed.append_message(uuid, bigint, uuid, uuid, uuid, bytea) FROM PUBLIC;
COMMIT;
