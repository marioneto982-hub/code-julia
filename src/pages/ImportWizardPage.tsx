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

    const { data: profile } = await supabase.from('profiles').select('tenant_id').eq('user_id', user.id).single();
    const tenantId = profile?.tenant_id;
    if (!tenantId) {
      toast({ title: 'Erro', description: 'Empresa não encontrada', variant: 'destructive' });
      setProcessingStatus('error');
      return;
    }

    const validCount = validatedRows.filter(r => r.validationStatus === 'valid').length;
    const alertCount = validatedRows.filter(r => r.validationStatus === 'alert').length;
    const invalidCount = validatedRows.filter(r => r.validationStatus === 'invalid').length;
    const dupCount = validatedRows.filter(r => r.duplicationStatus !== 'new').length;

    // Create batch record
    const { data: batch, error: batchErr } = await (supabase as any).from('import_batches')
      .insert({
        tenant_id: tenantId,
        imported_by: user.id,
        portfolio_id: portfolioId || null,
        file_name: file!.name,
        total_rows: validatedRows.length,
        valid_rows: validCount,
        alert_rows: alertCount,
        invalid_rows: invalidCount,
        duplicate_rows: dupCount,
        global_strategy: globalStrategy,
        status: 'processing',
        started_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (batchErr || !batch) {
      console.error('Batch creation error:', batchErr);
      toast({ title: 'Erro', description: 'Falha ao criar lote de importação', variant: 'destructive' });
      setProcessingStatus('error');
      return;
    }

    const rowsToProcess = validatedRows.filter(r => {
      if (r.validationStatus === 'invalid') return false;
      if (importOnlyValid && r.validationStatus === 'alert') return false;
      if (r.duplicationStatus === 'exact_duplicate' && globalStrategy === 'ignore_duplicate') return false;
      return true;
    });

    let processed = 0;
    let imported = 0;

    for (const row of rowsToProcess) {
      if (cancelledRef.current) break;
      const mapped = row.mappedData;
      const docResult = validateDocument(mapped.cpf_cnpj || '');

      try {
        // Find existing debtor
        const { data: existing } = await supabase
          .from('debtors')
          .select('id')
          .eq('document_number', docResult.cleaned)
          .eq('tenant_id', tenantId)
          .maybeSingle();

        let debtorId: string;

        if (existing && globalStrategy !== 'create_new') {
          debtorId = existing.id;
          if (globalStrategy === 'update_debtor') {
            const phoneResult = mapped.phone_primary ? normalizePhone(mapped.phone_primary) : null;
            await supabase.from('debtors').update({
              name: mapped.name,
              ...(phoneResult ? { phone_primary: phoneResult.normalized } : {}),
              ...(mapped.email ? { email: mapped.email.toLowerCase() } : {}),
              ...(mapped.address ? { address_street: mapped.address } : {}),
              ...(mapped.city ? { address_city: mapped.city } : {}),
              ...(mapped.state ? { address_state: mapped.state.toUpperCase() } : {}),
              ...(mapped.zip_code ? { address_zip: mapped.zip_code.replace(/\D/g, '') } : {}),
            }).eq('id', debtorId);
          }
        } else {
          const phoneResult = mapped.phone_primary ? normalizePhone(mapped.phone_primary) : null;
          const phoneResult2 = mapped.phone_secondary ? normalizePhone(mapped.phone_secondary) : null;
          const { data: newDebtor } = await supabase.from('debtors').insert({
            tenant_id: tenantId,
            name: mapped.name,
            document_type: docResult.type || 'cpf',
            document_number: docResult.cleaned,
            phone_primary: phoneResult?.normalized || null,
            phone_secondary: phoneResult2?.normalized || null,
            email: mapped.email?.toLowerCase() || null,
            address_street: mapped.address || null,
            address_city: mapped.city || null,
            address_state: mapped.state?.toUpperCase() || null,
            address_zip: mapped.zip_code?.replace(/\D/g, '') || null,
            tags: mapped.tags ? mapped.tags.split(',').map((t: string) => t.trim()).filter(Boolean) : [],
            notes: mapped.notes || null,
          }).select('id').single();

          if (!newDebtor) { processed++; continue; }
          debtorId = newDebtor.id;
        }

        const originalAmount = parseMoneyValue(mapped.original_value) || 0;
        const totalAmount = parseMoneyValue(mapped.current_balance) || originalAmount;

        await supabase.from('debts').insert({
          tenant_id: tenantId,
          debtor_id: debtorId,
          portfolio_id: portfolioId || null,
          original_amount: originalAmount,
          total_amount: totalAmount,
          due_date: parseDate(mapped.due_date) || new Date().toISOString().split('T')[0],
          external_reference: mapped.contract_number || null,
          creditor_name: mapped.debt_origin || null,
        });

        await supabase.from('collection_cases').insert({
          tenant_id: tenantId,
          debtor_id: debtorId,
          portfolio_id: portfolioId || null,
          total_debt: totalAmount,
          debts_count: 1,
          priority: mapped.priority === 'alta' ? 'alta' : mapped.priority === 'baixa' ? 'baixa' : 'media',
        });

        imported++;
      } catch (err) {
        console.error('Error processing row', row.rowNumber, err);
      }

      processed++;
      setProgress(rowsToProcess.length > 0 ? Math.round((processed / rowsToProcess.length) * 100) : 100);
      setProcessedCount(processed);
    }

    // Update batch
    await (supabase as any).from('import_batches')
      .update({
        status: cancelledRef.current ? 'cancelled' : 'done',
        imported_rows: imported,
        finished_at: new Date().toISOString(),
      })
      .eq('id', (batch as any).id);

    setResults({
      totalRows: validatedRows.length,
      importedRows: imported,
      alertRows: alertCount,
      invalidRows: invalidCount,
      duplicateRows: dupCount,
      conflictRows: 0,
      batchId: (batch as any).id,
      duration: Date.now() - startTime,
    });

    setProcessingStatus('done');
    setStep(7);
    toast({ title: 'Importação concluída', description: `${imported} registros importados.` });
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
