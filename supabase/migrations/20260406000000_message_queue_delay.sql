-- Add scheduled_at column for 60s message delay + grouping
ALTER TABLE message_queue
  ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ;

-- Backfill existing pending messages
UPDATE message_queue
SET scheduled_at = created_at
WHERE scheduled_at IS NULL;

-- Index for cron to find ready messages efficiently
CREATE INDEX IF NOT EXISTS idx_mq_ready
  ON message_queue(debtor_id, scheduled_at)
  WHERE status = 'pending';

-- Update cron to run every minute (was every 2 min)
SELECT cron.unschedule('process-message-queue');
SELECT cron.schedule(
  'process-message-queue',
  '* * * * *',
  $$SELECT net.http_post(
    url:='https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/process-message-queue',
    headers:='{"Content-Type":"application/json","Authorization":"Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZwYnBzZW1nYnlua3d6YmNwaXhhIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3NDkwODQwNSwiZXhwIjoyMDkwNDg0NDA1fQ.blKzCURMDHi0gJWGWV3Qelm-wOQ699QuKLoNW9hP_kU"}'::jsonb,
    body:='{}'::jsonb
  );$$
);
