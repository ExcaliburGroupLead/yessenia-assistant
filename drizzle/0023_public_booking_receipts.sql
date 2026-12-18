CREATE TABLE `public_booking_requests` (
	`requestId` varchar(36) NOT NULL,
	`requestHash` varchar(64) NOT NULL,
	`appointmentId` int NOT NULL,
	`clientId` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `public_booking_requests_requestId` PRIMARY KEY(`requestId`)
);
