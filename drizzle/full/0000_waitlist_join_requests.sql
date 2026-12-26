CREATE TABLE `waitlist_join_requests` (
  `requestId` varchar(36) NOT NULL PRIMARY KEY,
  `requestHash` varchar(64) NOT NULL
) ENGINE=InnoDB;
