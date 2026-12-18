CREATE TABLE `gmail_inbox` (
	`id` int AUTO_INCREMENT NOT NULL,
	`mailbox` varchar(254) NOT NULL,
	`generation` int NOT NULL,
	`messageId` varchar(128) NOT NULL,
	`threadId` varchar(128) NOT NULL,
	`fromEmail` varchar(254) NOT NULL,
	`fromName` varchar(512) NOT NULL,
	`subject` text NOT NULL,
	`body` mediumtext NOT NULL,
	`receivedAt` timestamp NOT NULL,
	`state` enum('pending','processing','processed','uncertain') NOT NULL DEFAULT 'pending',
	`processingToken` varchar(64),
	`processingUntil` timestamp,
	`lastErrorCode` varchar(64),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `gmail_inbox_id` PRIMARY KEY(`id`),
	CONSTRAINT `idx_gmail_message` UNIQUE(`mailbox`,`messageId`)
);
--> statement-breakpoint
CREATE TABLE `gmail_oauth_states` (
	`stateHash` varchar(64) NOT NULL,
	`userId` int NOT NULL,
	`sessionHash` varchar(64) NOT NULL,
	`origin` varchar(255) NOT NULL,
	`expiresAt` timestamp NOT NULL,
	`usedAt` timestamp,
	CONSTRAINT `gmail_oauth_states_stateHash` PRIMARY KEY(`stateHash`)
);
--> statement-breakpoint
CREATE TABLE `gmail_sync_state` (
	`id` int NOT NULL,
	`mailbox` varchar(254),
	`generation` int NOT NULL DEFAULT 0,
	`historyId` varchar(64),
	`status` enum('inactive','ready','resync_required') NOT NULL DEFAULT 'inactive',
	`watchExpiresAt` timestamp,
	`syncLease` varchar(64),
	`syncLeaseUntil` timestamp,
	CONSTRAINT `gmail_sync_state_id` PRIMARY KEY(`id`)
);

--> statement-breakpoint
INSERT INTO `gmail_sync_state` (`id`) VALUES (1);
