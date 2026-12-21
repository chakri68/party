-- "Email me when Host Pass opens": when a signed-in user asked. Null: not asked.
-- Goes with the user when they delete their account.
ALTER TABLE users ADD COLUMN notify_pass_at INTEGER;
