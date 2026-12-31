BEGIN;
-- The development profile pins one device per participant per conversation.
CREATE TABLE managed.text_devices (
  conversation_id uuid NOT NULL REFERENCES managed.accounts(conversation_id),
  account_id uuid NOT NULL REFERENCES managed.accounts(id),
  generation bigint NOT NULL CHECK (generation>0),
  device_id uuid NOT NULL UNIQUE,
  public_key bytea NOT NULL CHECK (octet_length(public_key) BETWEEN 128 AND 4096),
  proof bytea NOT NULL CHECK (octet_length(proof)=32),
  approved_peer uuid REFERENCES managed.devices(id),
  PRIMARY KEY (conversation_id, account_id),
  FOREIGN KEY (device_id, account_id) REFERENCES managed.devices(id, account_id)
);
REVOKE ALL ON managed.text_devices FROM PUBLIC;

-- A credential reset invalidates both approvals and the previous history scope.
CREATE FUNCTION managed.invalidate_text_device() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
BEGIN
  UPDATE managed.devices SET authorized=false
    WHERE id IN (SELECT d.device_id FROM managed.text_devices d JOIN managed.text_devices other
                  USING (conversation_id) WHERE other.account_id=NEW.id);
  UPDATE managed.text_devices SET approved_peer=NULL WHERE approved_peer IN
    (SELECT device_id FROM managed.text_devices WHERE account_id=NEW.id);
  DELETE FROM managed.text_devices WHERE account_id=NEW.id;
  RETURN NEW;
END;
$$;
CREATE TRIGGER invalidate_text AFTER UPDATE OF generation ON managed.accounts
  FOR EACH ROW WHEN (OLD.generation <> NEW.generation) EXECUTE FUNCTION managed.invalidate_text_device();
REVOKE EXECUTE ON FUNCTION managed.invalidate_text_device() FROM PUBLIC;
COMMIT;
