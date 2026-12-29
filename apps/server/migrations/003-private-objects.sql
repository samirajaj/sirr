BEGIN;
CREATE TABLE managed.objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES managed.accounts (conversation_id),
  account_id uuid NOT NULL,
  device_id uuid NOT NULL,
  generation bigint NOT NULL CHECK (generation > 0),
  command_id uuid NOT NULL,
  expires_at timestamptz DEFAULT (clock_timestamp() + interval '15 minutes'),
  ciphertext bytea NOT NULL CHECK (octet_length(ciphertext) BETWEEN 1 AND 5000000),
  FOREIGN KEY (device_id,account_id) REFERENCES managed.devices (id,account_id),
  UNIQUE (device_id,command_id),
  UNIQUE (id,conversation_id)
);
CREATE INDEX expiring_objects ON managed.objects(expires_at) WHERE expires_at IS NOT NULL;
ALTER TABLE managed.messages ADD COLUMN attachment_id uuid UNIQUE,
  ADD FOREIGN KEY (attachment_id,conversation_id) REFERENCES managed.objects (id,conversation_id);
COMMIT;
