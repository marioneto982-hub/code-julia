import { useState, useCallback, useRef } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Upload, FileSpreadsheet, X, Layers } from 'lucide-react';
import { cn } from '@/lib/utils';
import * as XLSX from 'xlsx';
import { detectHeaderRow } from '@/lib/import-utils';

interface UploadStepProps {
  file: File | null;
  /** headerRowIndex: índice 0-based da linha de cabeçalho no sheet (para _rowNumber / reconciliação). */
  onFileProcessed: (file: File, headers: string[], dataRows: string[][], headerRowIndex: number) => void;
  onClear: () => void;
}

// ── Sheet helpers ──────────────────────────────────────────────────────────────

/** Returns true if a row contains something that looks like an 11- or 14-digit CPF/CNPJ */
function rowHasCpf(row: string[]): boolean {
  return row.some(cell => /^\d{11}$|^\d{14}$|^\d{3}\.\d{3}\.\d{3}-\d{2}$|^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/.test(String(cell).replace(/\s/g, '')));
}

/** Parse a single sheet → return all rows as string[][] */
function parseSheet(wb: XLSX.WorkBook, sheetName: string): string[][] {
  const sheet = wb.Sheets[sheetName];
  const raw: string[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false });
  return raw.map(r => r.map(c => String(c)));
}

/**
 * Return the sheet name that most likely contains the real data:
 * - Skip sheets whose name matches common "instructions" patterns
 * - Pick the first sheet that has at least one row with a CPF/CNPJ value
 * - Fall back to the first sheet if none qualifies
 */
function findBestSheetName(wb: XLSX.WorkBook): string {
  const SKIP_PATTERNS = /instru[cç][aã]o|instruc|instru[cç]/i;
  const candidates = wb.SheetNames.filter(n => !SKIP_PATTERNS.test(n));
  const pool = candidates.length ? candidates : wb.SheetNames;

  for (const name of pool) {
    const rows = parseSheet(wb, name);
    if (rows.some(r => rowHasCpf(r))) return name;
  }
  // Fall back: first non-instructions sheet, or first sheet
  return pool[0] ?? wb.SheetNames[0];
}

/** Extract headers + data rows from a parsed sheet, skipping instruction rows at the top */
function extractHeadersAndRows(raw: string[][]): {
  headers: string[];
  dataRows: string[][];
  headerRowIndex: number;
} {
  const headerIdx = detectHeaderRow(raw);
  const headers = (raw[headerIdx] ?? []).map(h => String(h).trim()).filter(Boolean);
  const dataRows = raw
    .slice(headerIdx + 1)
    .filter(row => row.some(cell => String(cell).trim() !== ''));
  return { headers, dataRows, headerRowIndex: headerIdx };
}

// ── Component ──────────────────────────────────────────────────────────────────

export function UploadStep({ file, onFileProcessed, onClear }: UploadStepProps) {
  const [parsing, setParsing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState('');

  // Multi-sheet state
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  const emitSheet = useCallback((wb: XLSX.WorkBook, sheetName: string, f: File) => {
    const raw = parseSheet(wb, sheetName);
    const { headers, dataRows, headerRowIndex } = extractHeadersAndRows(raw);
    onFileProcessed(f, headers, dataRows.map(r => r.map(c => String(c))), headerRowIndex);
  }, [onFileProcessed]);

  const processFile = useCallback(async (f: File) => {
    setError('');
    if (f.size > 20 * 1024 * 1024) { setError('Arquivo excede o limite de 20MB'); return; }
    const ext = f.name.split('.').pop()?.toLowerCase();
    if (!['xlsx', 'xls', 'csv'].includes(ext || '')) {
      setError('Formato não suportado. Use .xlsx, .xls ou .csv');
      return;
    }

    setParsing(true);
    setProgress(10);

    try {
      const buffer = await f.arrayBuffer();
      setProgress(40);
      const wb = XLSX.read(buffer, { type: 'array', codepage: 65001 });
      setProgress(70);

      const names = wb.SheetNames;
      if (names.length === 1) {
        // Single sheet — auto-process immediately
        setProgress(90);
        emitSheet(wb, names[0], f);
        setProgress(100);
        setTimeout(() => setParsing(false), 300);
      } else {
        // Multiple sheets — let user confirm the best one
        const best = findBestSheetName(wb);
        setWorkbook(wb);
        setSheetNames(names);
        setSelectedSheet(best);
        setPendingFile(f);
        setProgress(100);
        setParsing(false);
      }
    } catch {
      setParsing(false);
      setError('Erro ao processar arquivo. Verifique o formato.');
    }
  }, [emitSheet]);

  const confirmSheet = useCallback(() => {
    if (workbook && pendingFile && selectedSheet) {
      emitSheet(workbook, selectedSheet, pendingFile);
      setWorkbook(null);
      setSheetNames([]);
    }
  }, [workbook, pendingFile, selectedSheet, emitSheet]);

  const openFilePicker = useCallback(() => {
    if (inputRef.current) { inputRef.current.value = ''; inputRef.current.click(); }
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files[0];
    if (f) processFile(f);
  }, [processFile]);

  const handleSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) processFile(f);
  }, [processFile]);

  const handleClear = useCallback(() => {
    setWorkbook(null);
    setSheetNames([]);
    setSelectedSheet('');
    setPendingFile(null);
    setError('');
    onClear();
  }, [onClear]);

  // ── Sheet selector (shown after parsing multi-sheet file) ────────────────────
  if (sheetNames.length > 1 && !file) {
    return (
      <Card>
        <CardContent className="p-6 space-y-4">
          <div className="flex items-center gap-3">
            <Layers className="h-8 w-8 text-primary shrink-0" />
            <div>
              <p className="font-medium">{pendingFile?.name}</p>
              <p className="text-sm text-muted-foreground">{sheetNames.length} abas encontradas — selecione qual contém os dados</p>
            </div>
          </div>
          <div className="space-y-2">
            <Label>Aba com os dados</Label>
            <Select value={selectedSheet} onValueChange={setSelectedSheet}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sheetNames.map(n => (
                  <SelectItem key={n} value={n}>{n}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Aba sugerida automaticamente: <strong>{findBestSheetName(workbook!)}</strong>
            </p>
          </div>
          <div className="flex gap-2">
            <Button onClick={confirmSheet} disabled={!selectedSheet}>
              Usar esta aba
            </Button>
            <Button variant="ghost" onClick={handleClear}>Cancelar</Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  // ── File confirmed state ─────────────────────────────────────────────────────
  if (file) {
    return (
      <Card>
        <CardContent className="p-6">
          <div className="flex items-center gap-4">
            <FileSpreadsheet className="h-10 w-10 text-primary" />
            <div className="flex-1">
              <p className="font-medium">{file.name}</p>
              <p className="text-sm text-muted-foreground">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
            </div>
            <Button variant="ghost" size="icon" onClick={handleClear}><X className="h-4 w-4" /></Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  // ── Upload dropzone ──────────────────────────────────────────────────────────
  return (
    <div className="space-y-3">
      <Card
        className={cn('border-dashed border-2 transition-colors cursor-pointer', dragOver && 'border-primary bg-primary/5')}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        onClick={openFilePicker}
      >
        <CardContent className="p-12 flex flex-col items-center justify-center text-center">
          {parsing ? (
            <div className="w-full max-w-xs space-y-3">
              <p className="text-sm font-medium">Processando arquivo...</p>
              <Progress value={progress} className="h-2" />
            </div>
          ) : (
            <>
              <Upload className="h-12 w-12 text-muted-foreground mb-4" />
              <h3 className="font-semibold mb-1">Arraste o arquivo aqui</h3>
              <p className="text-sm text-muted-foreground mb-4">ou clique para selecionar</p>
              <Button
                type="button" variant="outline" size="sm" className="gap-2"
                onClick={(e) => { e.stopPropagation(); openFilePicker(); }}
              >
                <FileSpreadsheet className="h-4 w-4" /> Selecionar Arquivo
              </Button>
              <p className="text-xs text-muted-foreground mt-3">Formatos: .xlsx, .xls, .csv • Máximo: 20MB</p>
            </>
          )}
        </CardContent>
      </Card>
      <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleSelect} />
      {error && <p className="text-sm text-destructive text-center">{error}</p>}
    </div>
  );
}
