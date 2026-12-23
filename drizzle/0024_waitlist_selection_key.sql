-- Nullable evidence for new, server-resolved requests only. No legacy backfill.
ALTER TABLE `waitlist_entries` ADD `selectionKey` varchar(64);
