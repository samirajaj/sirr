BEGIN;

-- Enrollment follows participant and device verification. No historical scope
-- is inferred for existing devices during migration.
CREATE TABLE managed.device_history (
  device_id uuid NOT NULL REFERENCES managed.devices (id),
  conversation_id uuid NOT NULL REFERENCES managed.accounts (conversation_id),
  first_sequence bigint NOT NULL CHECK (first_sequence > 0),
  PRIMARY KEY (device_id, conversation_id)
);

CREATE FUNCTION managed.enroll_future(actor uuid, session_generation bigint, device uuid, conversation uuid)
RETURNS bigint LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE
  earliest bigint;
BEGIN
  PERFORM id FROM managed.accounts WHERE id=actor OR conversation_id=conversation ORDER BY id FOR UPDATE;
  PERFORM id FROM managed.devices WHERE id=device FOR SHARE;
  SELECT member.last_sequence + 1 INTO earliest FROM managed.accounts member
    JOIN managed.accounts principal ON principal.id IN (member.id,member.administrator_id)
    JOIN managed.devices d ON d.account_id=principal.id
    WHERE member.conversation_id=conversation AND principal.id=actor AND principal.enabled
      AND principal.generation=session_generation AND d.id=device AND d.authorized;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  INSERT INTO managed.device_history VALUES (device,conversation,earliest)
    ON CONFLICT (device_id,conversation_id) DO NOTHING;
  RETURN (SELECT first_sequence FROM managed.device_history WHERE device_id=device AND conversation_id=conversation);
END;
$$;

CREATE OR REPLACE FUNCTION managed.can_access(actor uuid, session_generation bigint, device uuid, conversation uuid,
                                    attachment uuid DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog AS $$
  SELECT EXISTS (
    SELECT 1 FROM managed.accounts principal
      JOIN managed.devices d ON d.account_id=principal.id
      JOIN managed.accounts member ON member.conversation_id=conversation
      JOIN managed.device_history h ON h.device_id=d.id AND h.conversation_id=conversation
    WHERE principal.id=actor AND principal.enabled AND principal.generation=session_generation
      AND d.id=device AND d.authorized AND principal.id IN (member.id,member.administrator_id)
      AND (attachment IS NULL OR EXISTS (
        SELECT 1 FROM managed.attachments a JOIN managed.messages m
          ON m.attachment_id=a.id AND m.conversation_id=a.conversation_id
        WHERE a.id=attachment AND a.conversation_id=conversation AND a.finalized AND m.sequence>=h.first_sequence
      ))
  )
$$;

CREATE TABLE managed.history_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL,
  generation bigint NOT NULL,
  target uuid NOT NULL,
  conversation_id uuid NOT NULL,
  first_sequence bigint NOT NULL CHECK (first_sequence>0),
  expires_at timestamptz NOT NULL DEFAULT (clock_timestamp() + interval '5 minutes'),
  FOREIGN KEY (target,account_id) REFERENCES managed.devices(id,account_id),
  FOREIGN KEY (target,conversation_id) REFERENCES managed.device_history(device_id,conversation_id) ON DELETE CASCADE,
  UNIQUE (target,conversation_id)
);

CREATE FUNCTION managed.request_history(actor uuid, session_generation bigint, device uuid,
  conversation uuid, earliest bigint)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE
  handle uuid;
BEGIN
  IF NOT managed.can_access(actor,session_generation,device,conversation) OR earliest < 1 THEN
    RAISE EXCEPTION 'NOT_FOUND';
  END IF;
  DELETE FROM managed.history_requests WHERE target=device AND conversation_id=conversation
    AND (expires_at<=clock_timestamp() OR generation<>session_generation);
  INSERT INTO managed.history_requests(account_id,generation,target,conversation_id,first_sequence)
    VALUES (actor,session_generation,device,conversation,earliest)
    ON CONFLICT (target,conversation_id) DO NOTHING RETURNING id INTO handle;
  IF NOT FOUND THEN RAISE EXCEPTION 'CONFLICT'; END IF;
  RETURN handle;
END;
$$;

-- Call only after the trusted client confirms the independently verified
-- destination, range and completed client transfer. Never called by a reset.
CREATE FUNCTION managed.confirm_history(actor uuid, session_generation bigint, source_device uuid,
  target_device uuid, conversation uuid, request uuid, earliest bigint)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM id FROM managed.accounts WHERE id=actor OR conversation_id=conversation ORDER BY id FOR UPDATE;
  PERFORM id FROM managed.devices WHERE id IN (source_device,target_device) ORDER BY id FOR SHARE;
  IF source_device=target_device OR
     NOT managed.can_access(actor,session_generation,source_device,conversation) OR
     NOT managed.can_access(actor,session_generation,target_device,conversation) THEN
    RAISE EXCEPTION 'NOT_FOUND';
  END IF;
  DELETE FROM managed.history_requests WHERE id=request AND account_id=actor AND generation=session_generation
    AND target=target_device AND conversation_id=conversation AND first_sequence=earliest
    AND expires_at>clock_timestamp();
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  UPDATE managed.device_history SET first_sequence=earliest WHERE device_id=target_device
    AND conversation_id=conversation AND first_sequence>earliest
    AND earliest >= (SELECT h.first_sequence FROM managed.device_history h
      WHERE h.device_id=source_device AND h.conversation_id=conversation);
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
END;
$$;

CREATE FUNCTION managed.revoke_history() RETURNS trigger LANGUAGE plpgsql
SECURITY INVOKER SET search_path = pg_catalog AS $$
BEGIN
  DELETE FROM managed.device_history WHERE device_id=OLD.id;
  RETURN NEW;
END;
$$;
CREATE TRIGGER drop_history AFTER UPDATE OF authorized ON managed.devices
  FOR EACH ROW WHEN (OLD.authorized AND NOT NEW.authorized) EXECUTE FUNCTION managed.revoke_history();

CREATE FUNCTION managed.reset_lineage(actor uuid, expected_generation bigint)
RETURNS bigint LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE
  next_generation bigint;
BEGIN
  UPDATE managed.accounts SET generation=generation+1 WHERE id=actor AND generation=expected_generation
    RETURNING generation INTO next_generation;
  IF NOT FOUND THEN RAISE EXCEPTION 'CONFLICT'; END IF;
  UPDATE managed.devices SET authorized=false WHERE account_id=actor AND authorized;
  DELETE FROM managed.objects WHERE account_id=actor AND expires_at IS NOT NULL;
  RETURN next_generation;
END;
$$;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA managed FROM PUBLIC;
COMMIT;
