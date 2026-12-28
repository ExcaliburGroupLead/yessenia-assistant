CREATE TABLE `inbound_sms_receipts` (
  `sid` varchar(34) NOT NULL PRIMARY KEY,
  `messageId` int NULL,
  `receivedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
