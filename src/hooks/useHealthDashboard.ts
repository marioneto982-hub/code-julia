import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';

const ACTIVE_CRON_BASELINE = [
  'boleto-cron',
  'promise-breach-check',
  'promise-reminder',
  'payment-reminder',
  'overdue-handler',
  'overdue-auto-charge',
  'daily-ai-report',
  'daily-productivity-snapshot',
  'daily-usage-metrics',
  'idempotency-cleanup',
  'rate-limit-cleanup',
  'sla-monitor',
  'cron-health-monitor',
  'removal-deadline-monitor',
  'monthly-commission-report',
] as const;

interface CronJob {
  id: string;
  job_name: string;
  status: string;
  last_run_at: string | null;
  last_success_at: string | null;
  last_failure_at: string | null;
  last_failure_error: string | null;
  consecutive_failures: number;
  expected_interval_minutes: number;
  next_expected_run_at: string | null;
  total_runs: number;
  total_failures: number;
}

interface ApiVersion {
  id: string;
  version: string;
  status: string;
  deprecated_at: string | null;
  sunset_at: string | null;
  changelog: string;
  breaking_changes: string[];
  created_at: string;
}

interface BackupLog {
  id: string;
  backup_type: string;
  backup_path: string | null;
  backup_size_mb: number | null;
  status: string;
  verification_passed: boolean | null;
  error_message: string | null;
  created_at: string;
}

export function useHealthDashboard() {
  const [cronJobs, setCronJobs] = useState<CronJob[]>([]);
  const [apiVersions, setApiVersions] = useState<ApiVersion[]>([]);
  const [backupLogs, setBackupLogs] = useState<BackupLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    const [jobsRes, versionsRes, backupsRes] = await Promise.all([
      supabase.from('cron_job_health').select('*').in('job_name', [...ACTIVE_CRON_BASELINE]).order('job_name'),
      supabase.from('api_versions').select('*').order('created_at', { ascending: false }),
      supabase.from('disaster_recovery_log').select('*').order('created_at', { ascending: false }).limit(10),
    ]);

    if (jobsRes.data) setCronJobs(jobsRes.data as CronJob[]);
    if (versionsRes.data) setApiVersions(versionsRes.data as ApiVersion[]);
    if (backupsRes.data) setBackupLogs(backupsRes.data as BackupLog[]);
    setIsLoading(false);
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  return { cronJobs, apiVersions, backupLogs, isLoading, refresh: fetchData };
}
