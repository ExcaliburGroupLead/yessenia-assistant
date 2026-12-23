-- Provision once on independent, durable MySQL. Never on the message source.
-- The worker has SELECT and INSERT on this table only.
CREATE TABLE sms_sequence (
  revision BIGINT UNSIGNED PRIMARY KEY,
  prior CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  tip CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE
) ENGINE=InnoDB;
