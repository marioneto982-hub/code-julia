
ALTER TABLE idempotency_keys ALTER COLUMN request_hash SET DEFAULT '';
ALTER TABLE idempotency_keys ALTER COLUMN response_status SET DEFAULT 0;
