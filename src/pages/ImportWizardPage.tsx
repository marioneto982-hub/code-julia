import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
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
import { importChunkSizeForOffset } from '@/lib/import-batch-config';
import {
  attachSheetRowNumbers,
  computeParcelasReconciliation,
  looksLikeParcelasHeaders,
} from '@/lib/import-parcelas-expectations';

function formatApiImportBatchError(
  json: Record<string, unknown>,
  httpStatus: number,
  batchNum: number,
): string {
  const core = typeof json.error === 'string' ? json.error.trim() : '';
  const code = typeof json.error_code === 'string' ? json.error_code : '';
  const det = json.error_details != null && json.error_details !== ''
    ? String(json.error_details)
    : '';
  const hint = typeof json.error_hint === 'string' ? json.error_hint.trim() : '';
  const step = typeof json.step === 'string' ? json.step : '';
  const tbl = typeof json.table === 'string' ? json.table : '';
  const occ = Array.isArray(json.on_conflict_columns)
    ? (json.on_conflict_columns as unknown[]).map(String).join(", ")
    : "";
  const parts: string[] = [];
  if (core) parts.push(core);
  if (code) parts.push(`[${code}]`);
  if (det) parts.push(det);
  if (hint) parts.push(`Dica: ${hint}`);
  if (step) parts.push(`(etapa: ${step})`);
  if (tbl) parts.push(`tabela: ${tbl}`);
  if (occ) parts.push(`onConflict: ${occ}`);
  const built = parts.join(' ').trim();
  return built || `HTTP ${httpStatus} no lote ${batchNum}`;
}

export default function ImportWizardPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, tenantId } = useAuth();
  const cancelledRef = useRef(false);

  const [step, setStep] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [dataRows, setDataRows] = useState<string[][]>([]);
  /** Índice 0-based da linha de cabeçalho no Excel (reconciliação / erros por linha). */
  const [headerRowIndex, setHeaderRowIndex] = useState(0);
  const [mapping, setMapping] = useState<Record<number, string>>({});
  const [validatedRows, setValidatedRows] = useState<ValidatedRow[]>([]);
  const [globalStrategy, setGlobalStrategy] = useState('create_new');
  const [portfolioId, setPortfolioId] = useState('');
  const [portfolios, setPortfolios] = useState<{ id: string; name: string }[]>([]);
  const [importOnlyValid, setImportOnlyValid] = useState(false);
  const [progress, setProgress] = useState(0);
  const [processedCount, setProcessedCount] = useState(0);
  const [processingStatus, setProcessingStatus] = useState('');
  const [processingErrorDetail, setProcessingErrorDetail] = useState<string | null>(null);
  const [results, setResults] = useState<any>(null);

  useEffect(() => {
    if (!tenantId) {
      setPortfolios([]);
      return;
    }
    supabase
      .from('client_portfolios')
      .select('id, name')
      .eq('tenant_id', tenantId)
      .eq('status', 'ativa')
      .order('name')
      .then(({ data, error }) => {
        if (error) console.error('client_portfolios:', error);
        if (data) setPortfolios(data);
      });
  }, [tenantId]);

  const handlePortfolioCreated = useCallback((p: { id: string; name: string }) => {
    setPortfolios((prev) =>
      [...prev, p].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    );
    setPortfolioId(p.id);
  }, []);

  const handleFileProcessed = useCallback((f: File, h: string[], rows: string[][], headerIdx: number) => {
    setFile(f);
    setHeaders(h);
    setDataRows(rows);
    setHeaderRowIndex(headerIdx);
    setMapping(autoMapColumns(h));
    setStep(1);
  }, []);

  const runValidation = useCallback(() => {
    const validated: ValidatedRow[] = dataRows.map((row, idx) => {
      const mapped = mapRow(row, headers, mapping);
      const { status, errors, score } = validateRow(mapped, idx + 1);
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
    setProcessingErrorDetail(null);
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

      const useParcelasApi = looksLikeParcelasHeaders(headers);

      const parcelasAllNumbered = attachSheetRowNumbers(
        dataRows.map((row) =>
          Object.fromEntries(headers.map((h, i) => [h, String(row[i] ?? '').trim()])),
        ),
        headerRowIndex,
      );

      const parcelasPayload = useParcelasApi
        ? rowsToProcess.map((row) => parcelasAllNumbered[row.rowNumber - 1])
        : null;

      if (useParcelasApi && parcelasPayload && parcelasPayload.some((r) => !r)) {
        toast({
          title: 'Erro',
          description: 'Linhas da planilha de parcelas fora de sincronia com a validação. Tente revalidar o arquivo.',
          variant: 'destructive',
        });
        setProcessingStatus('error');
        setProcessingErrorDetail('Índice de linhas inconsistente');
        return;
      }

      const payloadCases = !useParcelasApi
        ? rowsToProcess.map((row) => {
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
          })
        : [];

      const reconciliation = useParcelasApi && parcelasPayload?.length
        ? computeParcelasReconciliation(parcelasPayload, headerRowIndex)
        : null;

      const appendBodyErrors = (
        json: Record<string, unknown>,
        chunkStartInProcess: number,
        batchIndex: number,
      ) => {
        const details = json.error_details as Array<{
          index?: number;
          row_number?: number | null;
          document?: string | null;
          error?: string;
        }> | undefined;
        if (Array.isArray(details)) {
          details.forEach((e) => {
            const idxInChunk = typeof e.index === 'number' ? e.index : 0;
            const rp = rowsToProcess[chunkStartInProcess + idxInChunk];
            const rowNumber =
              typeof e.row_number === 'number'
                ? e.row_number
                : (rp?.rowNumber ?? chunkStartInProcess + idxInChunk + 1);
            const doc = e.document != null && String(e.document).length > 0
              ? `CPF/CNPJ ${e.document}: `
              : '';
            importErrors.push({
              rowNumber,
              error: `${doc}${String(e.error ?? '')}`,
            });
          });
        }
        const errArr = json.errors;
        if (Array.isArray(errArr) && errArr.length > 0 && typeof errArr[0] === 'string') {
          (errArr as string[]).forEach((msg, idx) => {
            const rp = rowsToProcess[chunkStartInProcess + idx];
            importErrors.push({
              rowNumber: rp?.rowNumber ?? chunkStartInProcess + idx + 1,
              error: msg,
            });
          });
        }
        const msg = typeof json.message === 'string' ? json.message : '';
        const topErr = typeof json.error === 'string' ? json.error : '';
        const successFailed = json.success === false;
        if ((json.ok === false || successFailed) && importErrors.length === 0) {
          const rp0 = rowsToProcess[chunkStartInProcess];
          importErrors.push({
            rowNumber: rp0?.rowNumber ?? chunkStartInProcess + 1,
            error: msg || topErr || `Lote ${batchIndex}: ok=false ou success=false (HTTP 200).`,
          });
        }
      };

      const totalToSend = useParcelasApi ? (parcelasPayload?.length ?? 0) : payloadCases.length;

      let batchSeq = 0;
      for (let i = 0; i < totalToSend; ) {
        if (cancelledRef.current) break;
        const chunkSize = importChunkSizeForOffset(totalToSend, i);
        if (chunkSize <= 0) break;
        batchSeq += 1;
        const isFirstChunk = i === 0;
        const isLastChunk = i + chunkSize >= totalToSend;

        let body: Record<string, unknown>;
        if (useParcelasApi && parcelasPayload) {
          const chunk = parcelasPayload.slice(i, i + chunkSize);
          body = {
            rows: chunk,
            finalize: isLastChunk,
            options: {
              portfolio_id: portfolioId || null,
              duplicate_strategy: globalStrategy,
              total_file_rows: parcelasPayload.length,
              ...(isFirstChunk && reconciliation ? { reconciliation } : {}),
            },
          };
          if (importBatchId) body.import_batch_id = importBatchId;
        } else {
          const chunk = payloadCases.slice(i, i + chunkSize);
          body = {
            cases: chunk,
            options: {
              portfolio_id: portfolioId || null,
              duplicate_strategy: globalStrategy,
            },
          };
        }

        const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/api-import-cases`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          },
          body: JSON.stringify(body),
        });

        const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;

        if (!res.ok) {
          const httpMsg =
            formatApiImportBatchError(json, res.status, batchSeq) ||
            (typeof json.message === 'string' && json.message) ||
            `HTTP ${res.status} no lote ${batchSeq}`;
          appendBodyErrors(json, i, batchSeq);
          throw new Error(httpMsg);
        }

        let added = 0;
        if (json.success === false) {
          added = 0;
        } else {
          const n = Number(
            json.success_count ?? json.imported ?? (typeof json.success === 'number' ? json.success : NaN),
          );
          added = Number.isFinite(n) ? n : 0;
        }
        importBatchId = (json.import_batch_id as string) || importBatchId;
        imported += added;
        duplicates += Number(json.duplicates ?? 0) || 0;
        newDebtors += Number(json.debtors ?? 0) || 0;

        appendBodyErrors(json, i, batchSeq);

        processed += chunkSize;
        i += chunkSize;
        setProgress(rowsToProcess.length > 0 ? Math.round((processed / rowsToProcess.length) * 100) : 100);
        setProcessedCount(processed);
      }

      const apiSummary =
        importErrors.length > 0
          ? importErrors
              .slice(0, 5)
              .map((e) => `Linha ${e.rowNumber}: ${e.error}`)
              .join(" · ")
          : undefined;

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
        apiMessage: apiSummary,
      });

      const fullFail = rowsToProcess.length > 0 && imported === 0;
      if (fullFail) {
        setProcessingStatus('error');
        setProcessingErrorDetail(
          importErrors[0]?.error ||
            'Nenhum registro foi importado. Verifique carteira (client_portfolios), CPF/CNPJ e valores.',
        );
        setStep(7);
        toast({
          title: 'Importação não concluída',
          description: importErrors[0]?.error ?? '0 registros importados.',
          variant: 'destructive',
        });
        return;
      }

      setProcessingStatus(importErrors.length > 0 ? 'done' : 'done');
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
      const msg = err instanceof Error ? err.message : 'Erro desconhecido';
      setProcessingErrorDetail(msg);
      setProcessingStatus('error');
      toast({
        title: 'Erro na importação',
        description: msg,
        variant: 'destructive',
      });
    }
  }, [user, validatedRows, dataRows, headers, headerRowIndex, portfolioId, globalStrategy, importOnlyValid, toast]);

  const canAdvance = useCallback(() => {
    switch (step) {
      case 0: return !!file;
      case 1: {
        const mapped = new Set(Object.values(mapping));
        return IMPORT_FIELDS.filter(f => f.required).every(f => mapped.has(f.id));
      }
      case 2: case 3: case 4: return true;
      case 5: return true;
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
              {' '}
              <Link
                to="/import/parcelas"
                className="text-primary underline-offset-4 hover:underline whitespace-nowrap"
              >
                Planilha de parcelas (Iturama)
              </Link>
            </p>
          </div>
          {step < 6 && (
            <Button variant="ghost" onClick={() => {
              if (window.confirm('Abandonar importação em andamento?')) navigate('/import');
            }}>Cancelar</Button>
          )}
        </div>

        <ImportStepper currentStep={step} />

        {step === 0 && (
          <UploadStep
            file={file}
            onFileProcessed={handleFileProcessed}
            onClear={() => {
              setFile(null);
              setHeaders([]);
              setDataRows([]);
              setHeaderRowIndex(0);
              setMapping({});
            }}
          />
        )}
        {step === 1 && <MappingStep headers={headers} previewRows={dataRows.slice(0, 5)} mapping={mapping} onMappingChange={setMapping} />}
        {step === 2 && <ValidationStep rows={validatedRows} />}
        {step === 3 && <DeduplicationStep rows={validatedRows} />}
        {step === 4 && <StrategyStep globalStrategy={globalStrategy} onStrategyChange={setGlobalStrategy} rows={validatedRows} />}
        {step === 5 && (
          <ReviewStep
            rows={validatedRows}
            globalStrategy={globalStrategy}
            portfolioId={portfolioId}
            portfolios={portfolios}
            onPortfolioChange={setPortfolioId}
            tenantId={tenantId}
            onPortfolioCreated={handlePortfolioCreated}
            importOnlyValid={importOnlyValid}
            onImportOnlyValidChange={setImportOnlyValid}
          />
        )}
        {step === 6 && (
          <ProcessingStep
            totalRows={validatedRows.filter(r => r.validationStatus !== 'invalid').length}
            progress={progress}
            processedRows={processedCount}
            status={processingStatus}
            errorMessage={processingErrorDetail}
            onCancel={() => { cancelledRef.current = true; }}
          />
        )}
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
