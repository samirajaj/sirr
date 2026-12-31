BEGIN;
CREATE TABLE managed.authenticators (
  account_id uuid PRIMARY KEY REFERENCES managed.accounts(id),
  salt bytea NOT NULL CHECK (octet_length(salt) = 16),
  encrypted_seed text NOT NULL,
  last_counter bigint NOT NULL CHECK (last_counter >= 0)
);

CREATE TABLE managed.recovery_codes (
  account_id uuid NOT NULL REFERENCES managed.accounts(id),
  digest bytea NOT NULL CHECK (octet_length(digest) = 32),
  PRIMARY KEY (account_id, digest)
);

ALTER TABLE managed.web_sessions ADD COLUMN encrypted_factor text;
ALTER TABLE managed.challenges ADD COLUMN attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5);

ALTER TABLE managed.account_events DROP CONSTRAINT account_events_action_check;
ALTER TABLE managed.account_events ADD CONSTRAINT account_events_action_check
  CHECK (action IN ('bootstrap','provision','disable','enable','reset','change','login','logout','recover'));

REVOKE ALL ON managed.authenticators, managed.recovery_codes FROM PUBLIC;
COMMIT;
