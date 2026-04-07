import { useState, useRef, useCallback } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { Upload, FileSpreadsheet, AlertTriangle, CheckCircle2, Download, X, Store } from "lucide-react";
import * as XLSX from "xlsx";

// ─── Types ───────────────────────────────────────────────────────────────────

interface StoreRow { id: string; name: string; fantasy_name: string | null; cnpj: string; city: string | null; state: string | null; }

interface PreviewRow { [key: string]: string | number | null; }

interface ImportResult {
  imported: number;
  skipped: number;
  errors: Array<{ row: number; cpf: string; reason: string }>;
  total_rows: number;
  error_report_url: string | null;
}

type Step = "select" | "upload" | "preview" | "importing" | "done";

// ─── Hook: lojas ─────────────────────────────────────────────────────────────

function useStores(tenantId: string | undefined) {
  return useQuery({
    queryKey: ["stores", tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("stores" as any)
        .select("id, name, fantasy_name, cnpj, city, state")
        .eq("tenant_id", tenantId)
        .eq("active", true)
        .order("name");
      if (error) throw error;
      return (data || []) as StoreRow[];
    },
  });
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function maskCnpj(cnpj: string) {
  const d = cnpj.replace(/\D/g, "");
  if (d.length !== 14) return cnpj;
  return `${d.slice(0,2)}.${d.slice(2,5)}.${d.slice(5,8)}/${d.slice(8,12)}-${d.slice(12)}`;
}

function readXlsx(file: File): Promise<{ headers: string[]; rows: PreviewRow[] }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target!.result as ArrayBuffer);
        const wb = XLSX.read(data, { type: "array" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const json: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
        if (json.length === 0) return reject(new Error("Planilha vazia"));
        const headers = (json[0] as any[]).map(h => String(h ?? "").trim());
        const rows = json.slice(1).map(r =>
          Object.fromEntries(headers.map((h, i) => [h, (r as any[])[i] ?? ""]))
        );
        resolve({ headers, rows });
      } catch (err) { reject(err); }
    };
    reader.onerror = reject;
    reader.readAsArrayBuffer(file);
  });
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function ImportStorePage() {
  const { profile } = useAuth();
  const tenantId = (profile as any)?.tenant_id as string | undefined;

  const { data: stores = [], isLoading: storesLoading } = useStores(tenantId);

  const [step, setStep] = useState<Step>("select");
  const [selectedStoreId, setSelectedStoreId] = useState<string>("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<{ headers: string[]; rows: PreviewRow[] } | null>(null);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedStore = stores.find(s => s.id === selectedStoreId);

  // ── Step 1 → 2: confirmar loja ──
  const handleConfirmStore = () => {
    if (!selectedStoreId) return;
    setStep("upload");
  };

  // ── Step 2: receber arquivo ──
  const handleFile = useCallback(async (f: File) => {
    if (!f.name.match(/\.(xlsx|xls)$/i)) {
      setError("Apenas arquivos .xlsx ou .xls são aceitos.");
      return;
    }
    setError(null);
    setFile(f);
    try {
      const parsed = await readXlsx(f);
      setPreview(parsed);
      setStep("preview");
    } catch {
      setError("Não foi possível ler o arquivo. Verifique se é um .xlsx válido.");
    }
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) handleFile(f);
  }, [handleFile]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) handleFile(f);
  };

  // ── Step 3 → 4: importar ──
  const handleImport = async () => {
    if (!file || !selectedStoreId || !tenantId) return;
    setStep("importing");
    setProgress(10);
    setError(null);

    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("store_id", selectedStoreId);
      fd.append("tenant_id", tenantId);

      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;

      setProgress(30);

      const resp = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/import-debtors-spreadsheet`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: fd,
        }
      );

      setProgress(90);

      if (!resp.ok) {
        const body = await resp.text();
        throw new Error(body || `HTTP ${resp.status}`);
      }

      const json = await resp.json();
      setProgress(100);
      setResult(json);
      setStep("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro desconhecido na importação.");
      setStep("preview");
      setProgress(0);
    }
  };

  // ── Reset ──
  const handleReset = () => {
    setStep("select");
    setSelectedStoreId("");
    setFile(null);
    setPreview(null);
    setProgress(0);
    setResult(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <AppLayout>
      <div className="space-y-6 max-w-4xl">

        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Importar Planilha por Loja</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Importe devedores de uma loja específica da Rede A Econômica via arquivo .xlsx
          </p>
        </div>

        {/* Stepper */}
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {(["select", "upload", "preview", "importing", "done"] as Step[]).map((s, i) => {
            const labels: Record<Step, string> = {
              select: "1. Loja", upload: "2. Arquivo", preview: "3. Preview",
              importing: "4. Importando", done: "5. Concluído",
            };
            const steps: Step[] = ["select","upload","preview","importing","done"];
            const currentIdx = steps.indexOf(step);
            const thisIdx    = steps.indexOf(s);
            const isCurrent  = step === s;
            const isDone     = thisIdx < currentIdx;
            return (
              <span key={s} className={`flex items-center gap-1 ${isCurrent ? "text-foreground font-medium" : isDone ? "text-green-600" : ""}`}>
                {isDone && <CheckCircle2 className="h-3 w-3" />}
                {labels[s]}
                {i < 4 && <span className="mx-1">›</span>}
              </span>
            );
          })}
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {/* ── STEP 1: Selecionar loja ── */}
        {step === "select" && (
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><Store className="h-5 w-5" /> Selecionar Loja</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              {storesLoading ? (
                <p className="text-sm text-muted-foreground">Carregando lojas…</p>
              ) : stores.length === 0 ? (
                <Alert>
                  <AlertDescription>Nenhuma loja cadastrada. Cadastre as lojas antes de importar.</AlertDescription>
                </Alert>
              ) : (
                <>
                  <Select value={selectedStoreId} onValueChange={setSelectedStoreId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione a loja…" />
                    </SelectTrigger>
                    <SelectContent>
                      {stores.map(s => (
                        <SelectItem key={s.id} value={s.id}>
                          <span className="font-medium">{s.fantasy_name || s.name}</span>
                          <span className="text-muted-foreground ml-2 text-xs">{maskCnpj(s.cnpj)}</span>
                          {s.city && <span className="text-muted-foreground ml-1 text-xs">— {s.city}/{s.state}</span>}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  {selectedStore && (
                    <div className="rounded-md border bg-muted/40 p-3 text-sm space-y-1">
                      <p><span className="text-muted-foreground">Razão social:</span> {selectedStore.name}</p>
                      <p><span className="text-muted-foreground">CNPJ:</span> {maskCnpj(selectedStore.cnpj)}</p>
                      {selectedStore.city && <p><span className="text-muted-foreground">Cidade:</span> {selectedStore.city}/{selectedStore.state}</p>}
                    </div>
                  )}

                  <Button onClick={handleConfirmStore} disabled={!selectedStoreId}>
                    Continuar
                  </Button>
                </>
              )}
            </CardContent>
          </Card>
        )}

        {/* ── STEP 2: Upload arquivo ── */}
        {step === "upload" && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Upload className="h-5 w-5" /> Selecionar Arquivo
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                Loja: <strong>{selectedStore?.fantasy_name || selectedStore?.name}</strong>
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              <div
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-lg p-12 text-center cursor-pointer transition-colors
                  ${isDragging ? "border-primary bg-primary/5" : "border-muted-foreground/25 hover:border-primary/50"}`}
              >
                <FileSpreadsheet className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
                <p className="font-medium text-sm">Arraste o arquivo aqui ou clique para selecionar</p>
                <p className="text-xs text-muted-foreground mt-1">Apenas .xlsx ou .xls</p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls"
                className="hidden"
                onChange={handleInputChange}
              />

              <div className="text-xs text-muted-foreground space-y-1">
                <p className="font-medium">Colunas esperadas na planilha:</p>
                <p className="text-muted-foreground/80">
                  Nome Completo • CPF • Tel. Principal • Tel. Secundario • Endereco •
                  E-mail • No Parcela • Vencimento • Valor Parcela • No Contrato • Produto • Observacoes
                </p>
              </div>

              <Button variant="outline" onClick={() => setStep("select")}>← Voltar</Button>
            </CardContent>
          </Card>
        )}

        {/* ── STEP 3: Preview ── */}
        {step === "preview" && preview && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span className="flex items-center gap-2"><FileSpreadsheet className="h-5 w-5" /> Preview — {file?.name}</span>
                <Button variant="ghost" size="icon" onClick={handleReset}><X className="h-4 w-4" /></Button>
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                {preview.rows.length} linha(s) encontrada(s) · Loja: <strong>{selectedStore?.fantasy_name || selectedStore?.name}</strong>
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="overflow-x-auto rounded border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      {preview.headers.slice(0, 8).map(h => (
                        <TableHead key={h} className="whitespace-nowrap text-xs">{h}</TableHead>
                      ))}
                      {preview.headers.length > 8 && <TableHead className="text-xs text-muted-foreground">+{preview.headers.length - 8} colunas</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.rows.slice(0, 5).map((row, i) => (
                      <TableRow key={i}>
                        {preview.headers.slice(0, 8).map(h => (
                          <TableCell key={h} className="text-xs whitespace-nowrap max-w-[140px] truncate">
                            {String(row[h] ?? "")}
                          </TableCell>
                        ))}
                        {preview.headers.length > 8 && <TableCell className="text-xs text-muted-foreground">…</TableCell>}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {preview.rows.length > 5 && (
                <p className="text-xs text-muted-foreground">Exibindo 5 de {preview.rows.length} linhas</p>
              )}

              <div className="flex gap-3">
                <Button onClick={handleImport}>Confirmar e Importar</Button>
                <Button variant="outline" onClick={() => setStep("upload")}>← Trocar arquivo</Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* ── STEP 4: Importando ── */}
        {step === "importing" && (
          <Card>
            <CardContent className="py-12 space-y-4 text-center">
              <FileSpreadsheet className="h-10 w-10 mx-auto text-primary animate-pulse" />
              <p className="font-medium">Importando planilha…</p>
              <Progress value={progress} className="max-w-sm mx-auto" />
              <p className="text-xs text-muted-foreground">{progress}% concluído</p>
            </CardContent>
          </Card>
        )}

        {/* ── STEP 5: Resultado ── */}
        {step === "done" && result && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-green-700">
                <CheckCircle2 className="h-5 w-5" /> Importação Concluída
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-3 gap-4">
                <div className="rounded-lg bg-green-50 border border-green-200 p-4 text-center">
                  <p className="text-2xl font-bold text-green-700">{result.imported}</p>
                  <p className="text-xs text-green-600 mt-1">Importados</p>
                </div>
                <div className="rounded-lg bg-yellow-50 border border-yellow-200 p-4 text-center">
                  <p className="text-2xl font-bold text-yellow-700">{result.skipped}</p>
                  <p className="text-xs text-yellow-600 mt-1">Ignorados</p>
                </div>
                <div className={`rounded-lg border p-4 text-center ${result.errors.length > 0 ? "bg-red-50 border-red-200" : "bg-muted border-muted-foreground/20"}`}>
                  <p className={`text-2xl font-bold ${result.errors.length > 0 ? "text-red-700" : "text-muted-foreground"}`}>{result.errors.length}</p>
                  <p className={`text-xs mt-1 ${result.errors.length > 0 ? "text-red-600" : "text-muted-foreground"}`}>Erros</p>
                </div>
              </div>

              <p className="text-sm text-muted-foreground">
                Total de linhas processadas: <strong>{result.total_rows}</strong>
              </p>

              {result.errors.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-red-700 flex items-center gap-1">
                      <AlertTriangle className="h-4 w-4" /> Erros encontrados
                    </p>
                    {result.error_report_url && (
                      <a href={result.error_report_url} download>
                        <Button variant="outline" size="sm">
                          <Download className="h-3.5 w-3.5 mr-1.5" /> Baixar relatório CSV
                        </Button>
                      </a>
                    )}
                  </div>
                  <div className="max-h-48 overflow-y-auto rounded border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-xs">Linha</TableHead>
                          <TableHead className="text-xs">CPF</TableHead>
                          <TableHead className="text-xs">Motivo</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {result.errors.map((e, i) => (
                          <TableRow key={i}>
                            <TableCell className="text-xs">{e.row}</TableCell>
                            <TableCell className="text-xs font-mono">{e.cpf}</TableCell>
                            <TableCell className="text-xs text-red-600">{e.reason}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}

              <div className="flex gap-3">
                <Button onClick={handleReset}>Nova Importação</Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </AppLayout>
  );
}
