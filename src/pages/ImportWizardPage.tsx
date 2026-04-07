import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { ImportStepper } from '@/components/import/ImportStepper';
import { UploadStep } from '@/components/import/UploadStep';
import { MappingStep } from '@/components/import/MappingStep';
import { ValidationStep } from '@/components/import/ValidationStep';
import { DeduplicationStep } from '@/components/import/DeduplicationStep';
import { StrategyStep } from '@/components/import/StrategyStep';
import { ReviewStep } from '@/components/import/ReviewStep';
import { ProcessingStep } from '@/components/import/ProcessingStep';
import { ImportReport } from '@/components/import/ImportReport';
import {
  autoMapColumns, mapRow, validateRow, detectDuplicatesInFile,
  getQualityFlag, validateDocument, normalizePhone, parseMoneyValue, parseDate,
  IMPORT_FIELDS, type ValidatedRow
} from '@/lib/import-utils';

export default function ImportWizardPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user } = useAuth();
  const cancelledRef = useRef(false);

  const [step, setStep] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [dataRows, setDataRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<number, string>>({});
  const [validatedRows, setValidatedRows] = useState<ValidatedRow[]>([]);
  const [globalStrategy, setGlobalStrategy] = useState('create_new');
  const [portfolioId, setPortfolioId] = useState('');
  const [portfolios, setPortfolios] = useState<{ id: string; name: string }[]>([]);
  const [importOnlyValid, setImportOnlyValid] = useState(false);
  const [progress, setProgress] = useState(0);
  const [processedCount, setProcessedCount] = useState(0);
  const [processingStatus, setProcessingStatus] = useState('');
  const [results, setResults] = useState<any>(null);

  useEffect(() => {
    supabase.from('portfolios').select('id, name').order('name').then(({ data }) => {
      if (data) setPortfolios(data);
    });
  }, []);

  const handleFileProcessed = useCallback((f: File, h: string[], rows: string[][]) => {
    setFile(f);
    setHeaders(h);
    setDataRows(rows);
    setMapping(autoMapColumns(h));
    setStep(1);
  }, []);

  const runValidation = useCallback(() => {
    const validated: ValidatedRow[] = dataRows.map((row, idx) => {
      const mapped = mapRow(row, headers, mapping);
      const { status, errors, score } = validateRow(mapped);
      return {
        rowNumber: idx + 1,
        rawData: Object.fromEntries(headers.map((h, i) => [h, row[i] || ''])),
        mappedData: mapped,
        validationStatus: status,
        duplicationStatus: 'new' as const,
        qualityScore: score,
        qualityFlag: getQualityFlag(score),
        errors,
      };
    });
    detectDuplicatesInFile(validated);
    setValidatedRows(validated);
    setStep(2);
  }, [dataRows, headers, mapping]);

  const processImport = useCallback(async () => {
    if (!user) return;
    cancelledRef.current = false;
    setProcessingStatus('processing');
    setStep(6);
    setProgress(0);
    setProcessedCount(0);
    const startTime = Date.now();

    const validCount = validatedRows.filter(r => r.validationStatus === 'valid').length;
    const alertCount = validatedRows.filter(r => r.validationStatus === 'alert').length;
    const invalidCount = validatedRows.filter(r => r.validationStatus === 'invalid').length;
    const dupCount = validatedRows.filter(r => r.duplicationStatus !== 'new').length;

    const rowsToProcess = validatedRows.filter(r => {
      if (r.validationStatus === 'invalid') return false;
      if (importOnlyValid && r.validationStatus === 'alert') return false;
      if (r.duplicationStatus === 'exact_duplicate' && globalStrategy === 'ignore_duplicate') return false;
      return true;
    });

    let processed = 0;
    let imported = 0;
    let newDebtors = 0;
    let duplicates = 0;
    let importBatchId: string | null = null;
    const importErrors: Array<{ rowNumber: number; error: string }> = [];
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) {
        toast({ title: 'Erro', description: 'Sessão inválida. Faça login novamente.', variant: 'destructive' });
        setProcessingStatus('error');
        return;
      }

      const payloadCases = rowsToProcess.map((row) => {
        const mapped = row.mappedData;
        const docResult = validateDocument(mapped.cpf_cnpj || '');
        const originalAmount = parseMoneyValue(mapped.original_value) || 0;
        const totalAmount = parseMoneyValue(mapped.current_balance) || originalAmount;
        return {
          external_id: `wizard-row-${row.rowNumber}`,
          debtor: {
            name: mapped.name,
            cpf_cnpj: docResult.cleaned || mapped.cpf_cnpj || '',
            phone_primary: normalizePhone(mapped.phone_primary || '')?.normalized || null,
            phone_secondary: normalizePhone(mapped.phone_secondary || '')?.normalized || null,
            email: mapped.email || null,
            address: mapped.address || null,
            city: mapped.city || null,
            state: mapped.state || null,
            zip_code: mapped.zip_code || null,
            notes: mapped.notes || null,
          },
          debt: {
            original_value: originalAmount,
            current_balance: totalAmount,
            due_date: parseDate(mapped.due_date) || parseDate(mapped.debt_date),
            contract_number: mapped.contract_number || null,
            debt_origin: mapped.debt_origin || null,
          },
          metadata: {
            priority: mapped.priority || 'media',
            tags: mapped.tags ? mapped.tags.split(',').map((t: string) => t.trim()).filter(Boolean) : [],
          },
        };
      });

      const chunkSize = 500;
      for (let i = 0; i < payloadCases.length; i += chunkSize) {
        if (cancelledRef.current) break;
        const chunk = payloadCases.slice(i, i + chunkSize);
        const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/api-import-cases`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          },
          body: JSON.stringify({
            cases: chunk,
            options: {
              portfolio_id: portfolioId || null,
              duplicate_strategy: globalStrategy,
            },
          }),
        });

        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json?.error || `Falha no lote ${Math.floor(i / chunkSize) + 1}`);
        }

        importBatchId = json.import_batch_id || importBatchId;
        imported += json.success || 0;
        duplicates += json.duplicates || 0;
        newDebtors += json.debtors || 0;
        const offsetBase = i;
        (json.error_details || []).forEach((e: { index: number; error: string }) => {
          importErrors.push({ rowNumber: offsetBase + e.index + 1, error: e.error });
        });

        processed += chunk.length;
        setProgress(rowsToProcess.length > 0 ? Math.round((processed / rowsToProcess.length) * 100) : 100);
        setProcessedCount(processed);
      }

      setResults({
        totalRows: validatedRows.length,
        importedRows: imported,
        alertRows: alertCount,
        invalidRows: invalidCount,
        duplicateRows: duplicates || dupCount,
        conflictRows: 0,
        batchId: importBatchId,
        duration: Date.now() - startTime,
        importErrors,
        debtors: newDebtors,
      });

      setProcessingStatus(importErrors.length === rowsToProcess.length ? 'error' : 'done');
      setStep(7);
      toast({
        title: importErrors.length > 0 ? 'Importação concluída com falhas' : 'Importação concluída',
        description: importErrors.length > 0
          ? `${imported} registros importados e ${importErrors.length} falharam.`
          : `${imported} registros importados.`,
        variant: importErrors.length > 0 ? 'destructive' : 'default',
      });
    } catch (err) {
      console.error('Erro na importação via edge function', err);
      setProcessingStatus('error');
      toast({
        title: 'Erro na importação',
        description: err instanceof Error ? err.message : 'Erro desconhecido',
        variant: 'destructive',
      });
    }
  }, [user, validatedRows, file, portfolioId, globalStrategy, importOnlyValid, toast]);

  const canAdvance = useCallback(() => {
    switch (step) {
      case 0: return !!file;
      case 1: {
        const mapped = new Set(Object.values(mapping));
        return IMPORT_FIELDS.filter(f => f.required).every(f => mapped.has(f.id));
      }
      case 2: case 3: case 4: return true;
      case 5: return !!portfolioId;
      default: return false;
    }
  }, [step, file, mapping, portfolioId]);

  const handleNext = useCallback(() => {
    if (step === 1) { runValidation(); return; }
    if (step === 5) { processImport(); return; }
    setStep(s => s + 1);
  }, [step, runValidation, processImport]);

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Nova Importação</h1>
            <p className="text-sm text-muted-foreground mt-1">
              {file ? `${file.name} • ${dataRows.length} linhas` : 'Pipeline de importação de carteira'}
            </p>
          </div>
          {step < 6 && (
            <Button variant="ghost" onClick={() => {
              if (window.confirm('Abandonar importação em andamento?')) navigate('/import');
            }}>Cancelar</Button>
          )}
        </div>

        <ImportStepper currentStep={step} />

        {step === 0 && <UploadStep file={file} onFileProcessed={handleFileProcessed} onClear={() => { setFile(null); setHeaders([]); setDataRows([]); setMapping({}); }} />}
        {step === 1 && <MappingStep headers={headers} previewRows={dataRows.slice(0, 5)} mapping={mapping} onMappingChange={setMapping} />}
        {step === 2 && <ValidationStep rows={validatedRows} />}
        {step === 3 && <DeduplicationStep rows={validatedRows} />}
        {step === 4 && <StrategyStep globalStrategy={globalStrategy} onStrategyChange={setGlobalStrategy} rows={validatedRows} />}
        {step === 5 && <ReviewStep rows={validatedRows} globalStrategy={globalStrategy} portfolioId={portfolioId} portfolios={portfolios} onPortfolioChange={setPortfolioId} importOnlyValid={importOnlyValid} onImportOnlyValidChange={setImportOnlyValid} />}
        {step === 6 && <ProcessingStep totalRows={validatedRows.filter(r => r.validationStatus !== 'invalid').length} progress={progress} processedRows={processedCount} status={processingStatus} onCancel={() => { cancelledRef.current = true; }} />}
        {step === 7 && results && <ImportReport results={results} validatedRows={validatedRows} />}

        {step > 0 && step < 6 && (
          <div className="flex justify-between">
            <Button variant="outline" onClick={() => setStep(s => s - 1)}>Voltar</Button>
            <Button onClick={handleNext} disabled={!canAdvance()}>
              {step === 5 ? 'Confirmar Importação' : 'Avançar'}
            </Button>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
