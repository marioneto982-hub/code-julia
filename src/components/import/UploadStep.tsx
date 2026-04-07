import { useState, useCallback, useRef } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Upload, FileSpreadsheet, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import * as XLSX from 'xlsx';

interface UploadStepProps {
  file: File | null;
  onFileProcessed: (file: File, headers: string[], dataRows: string[][]) => void;
  onClear: () => void;
}

export function UploadStep({ file, onFileProcessed, onClear }: UploadStepProps) {
  const [parsing, setParsing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const processFile = useCallback(async (f: File) => {
    setError('');
    if (f.size > 20 * 1024 * 1024) {
      setError('Arquivo excede o limite de 20MB');
      return;
    }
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
      const workbook = XLSX.read(buffer, { type: 'array', codepage: 65001 });
      setProgress(70);
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const data: string[][] = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' });
      setProgress(90);

      const headers = (data[0] || []).map(h => String(h).trim());
      const dataRows = data.slice(1).filter(row => row.some(cell => String(cell).trim()));
      setProgress(100);

      setTimeout(() => {
        setParsing(false);
        onFileProcessed(f, headers, dataRows.map(r => r.map(c => String(c))));
      }, 300);
    } catch (err) {
      setParsing(false);
      setError('Erro ao processar arquivo. Verifique o formato.');
    }
  }, [onFileProcessed]);

  const openFilePicker = useCallback(() => {
    if (inputRef.current) {
      inputRef.current.value = '';
      inputRef.current.click();
    }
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
            <Button variant="ghost" size="icon" onClick={onClear}><X className="h-4 w-4" /></Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <Card
        className={cn("border-dashed border-2 transition-colors cursor-pointer", dragOver && "border-primary bg-primary/5")}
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
                type="button"
                variant="outline"
                size="sm"
                className="gap-2"
                onClick={(e) => {
                  e.stopPropagation();
                  openFilePicker();
                }}
              >
                <FileSpreadsheet className="h-4 w-4" /> Selecionar Arquivo
              </Button>
              <p className="text-xs text-muted-foreground mt-3">Formatos: .xlsx, .xls, .csv • Máximo: 20MB</p>
            </>
          )}
        </CardContent>
      </Card>
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={handleSelect}
      />
      {error && <p className="text-sm text-destructive text-center">{error}</p>}
    </div>
  );
}
