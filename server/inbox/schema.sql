-- Explicit, one-time provisioning on an empty, approved sibling schema only.
-- Never executed by the server or by the trial migration or reset scripts.
CREATE TABLE inbox_guard (
  version TINYINT UNSIGNED PRIMARY KEY,
  binding BINARY(32) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE sms_receipts (
  messageKey BINARY(32) PRIMARY KEY,
  proof BINARY(32) NOT NULL,
  receivedAt TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
) ENGINE=InnoDB;

CREATE TABLE sms_opt_out (
  senderKey BINARY(32) PRIMARY KEY,
  stoppedAt TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
) ENGINE=InnoDB;

CREATE TABLE sms_inquiries (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  messageKey BINARY(32) NOT NULL UNIQUE,
  senderKey BINARY(32) NOT NULL,
  sealed BLOB NOT NULL,
  receivedAt TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  FOREIGN KEY (messageKey) REFERENCES sms_receipts(messageKey)
) ENGINE=InnoDB;

CREATE TABLE sms_removed (
  messageKey BINARY(32) PRIMARY KEY,
  removedAt TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  FOREIGN KEY (messageKey) REFERENCES sms_receipts(messageKey)
) ENGINE=InnoDB;
