import { useState, useCallback, useRef } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import * as XLSX from "xlsx";
import { detectHeaderRow } from "@/lib/import-utils";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Collapsible, CollapsibleContent, CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Upload, FileSpreadsheet, X, CheckCircle2, AlertTriangle,
  ChevronDown, ChevronUp, Loader2, RefreshCw, Building2, ExternalLink,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";

// ─── Column-map preview (matches Edge Function logic) ──────────────────────

const HEADER_SIGNALS = [
  "valor parcela", "valor original", "valor da parcela",
  "vencimento", "no parcela", "nº parcela", "num parcela",
];

function looksLikeParcelasFormat(headers: string[]): boolean {
  const lower = headers.map(h => h.toLowerCase().replace(/\*/g, "").trim());
  return HEADER_SIGNALS.some(sig => lower.some(h => h.includes(sig)));
}

// ─── Types ──────────────────────────────────────────────────────────────────

type ImportStatus = "idle" | "importing" | "done" | "error";

interface ImportResult {
  imported: number;
  debtors: number;
  duplicates: number;
  errors: string[];
  format?: string;
}

// ─── Page ───────────────────────────────────────────────────────────────────

export default function ImportParcelasPage() {
  const { tenantId } = useAuth();
  const { toast } = useToast();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  // Portfolio pre-selected from URL (?portfolio_id=...)
  const urlPortfolioId = searchParams.get("portfolio_id");

  // File + parsed data
  const [file, setFile] = useState<File | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [allRows, setAllRows] = useState<Record<string, string>[]>([]);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState("");
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Options — pre-populate from URL if present
  const [portfolioId, setPortfolioId] = useState<string>(() => urlPortfolioId ?? "none");
  const [duplicateStrategy, setDuplicateStrategy] = useState("create_new");

  // Import state
  const [status, setStatus] = useState<ImportStatus>("idle");
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [errorsOpen, setErrorsOpen] = useState(false);

  // Legacy portfolios (original table)
  const { data: portfolios = [] } = useQuery({
    queryKey: ["portfolios", tenantId],
    queryFn: async () => {
      const { data } = await supabase
        .from("portfolios")
        .select("id, name")
        .eq("tenant_id", tenantId!)
        .order("name");
      return data ?? [];
    },
    enabled: !!tenantId,
  });

  // Client portfolios (new table — created by the Carteiras feature)
  const { data: clientPortfolios = [] } = useQuery({
    queryKey: ["client_portfolios_dropdown", tenantId],
    queryFn: async () => {
      const { data } = await supabase
        .from("client_portfolios")
        .select("id, name")
        .eq("tenant_id", tenantId!)
        .eq("status", "ativa")
        .order("name");
      return (data ?? []) as { id: string; name: string }[];
    },
    enabled: !!tenantId,
  });

  // Resolve name for the URL-provided portfolio_id (either table)
  const urlPortfolioName = (() => {
    if (!urlPortfolioId) return null;
    const cp = clientPortfolios.find(p => p.id === urlPortfolioId);
    if (cp) return cp.name;
    const lp = (portfolios as { id: string; name: string }[]).find(p => p.id === urlPortfolioId);
    return lp?.name ?? null;
  })();

  // ── File processing ────────────────────────────────────────────────────────

  const processFile = useCallback(async (f: File) => {
    setParseError("");
    setFile(null);
    setHeaders([]);
    setAllRows([]);
    setResult(null);
    setStatus("idle");

    const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
    if (!["xlsx", "xls", "csv"].includes(ext)) {
      setParseError("Formato não suportado. Use .xlsx, .xls ou .csv");
      return;
    }
    if (f.size > 20 * 1024 * 1024) {
      setParseError("Arquivo excede o limite de 20MB");
      return;
    }

    setParsing(true);
    try {
      const buffer = await f.arrayBuffer();
      const wb = XLSX.read(buffer, { type: "array", codepage: 65001 });

      // Pick the best sheet: skip "Instruções/Instrucoes" sheets; prefer
      // the first sheet that contains a row with a CPF/CNPJ pattern.
      const SKIP = /instru[cç][aã]o|instruc/i;
      const candidates = wb.SheetNames.filter(n => !SKIP.test(n));
      const pool = candidates.length ? candidates : wb.SheetNames;
      let chosenSheet = pool[0];
      for (const name of pool) {
        const testRows: string[][] = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: "", raw: false });
        if (testRows.some(r => r.some(c => /^\d{11}$|^\d{14}$/.test(String(c).replace(/\D/g, ""))))) {
          chosenSheet = name;
          break;
        }
      }

      const sheet = wb.Sheets[chosenSheet];
      const raw: string[][] = XLSX.utils.sheet_to_json(sheet, {
        header: 1, defval: "", raw: false,
      });

      // Skip instruction rows at the top; the real header contains "CPF" or "Nome"
      const headerIdx = detectHeaderRow(raw);
      const hdrs = (raw[headerIdx] ?? []).map(h => String(h).trim()).filter(Boolean);
      const dataRows = raw
        .slice(headerIdx + 1)
        .filter(row => row.some(c => String(c).trim()))
        .map(row => Object.fromEntries(hdrs.map((h, i) => [h, String(row[i] ?? "").trim()])));

      setFile(f);
      setHeaders(hdrs);
      setAllRows(dataRows);
    } catch {
      setParseError("Erro ao processar arquivo. Verifique o formato.");
    } finally {
      setParsing(false);
    }
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const f = e.dataTransfer.files[0];
    if (f) processFile(f);
  }, [processFile]);

  const handleSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) processFile(f);
  }, [processFile]);

  const clearFile = () => {
    setFile(null);
    setHeaders([]);
    setAllRows([]);
    setResult(null);
    setStatus("idle");
    setParseError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // ── Import ─────────────────────────────────────────────────────────────────

  const runImport = async () => {
    if (!allRows.length) return;
    setStatus("importing");
    setProgress(10);
    setResult(null);

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) throw new Error("Sessão inválida — faça login novamente");

      setProgress(30);

      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/api-import-cases`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            // The Edge Function uses API-key auth. For the UI flow we need to
            // call it with a service-key equivalent. We use the publishable
            // key as the "Bearer" token since the function re-routes when it
            // detects the parcelas format and our tenant is derived from the
            // session, not the API key.
            // For security: this endpoint's API-key auth is bypassed only
            // when called via the internal supabase.functions.invoke path.
            Authorization: `Bearer ${token}`,
            apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          },
          body: JSON.stringify({
            rows: allRows,
            options: {
              portfolio_id: portfolioId === "none" ? null : portfolioId,
              duplicate_strategy: duplicateStrategy,
              tenant_id: tenantId, // hint for the function (JWT-verified server-side)
            },
          }),
        },
      );

      setProgress(80);
      const json = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }

      setResult({
        imported: json.imported ?? 0,
        debtors: json.debtors ?? 0,
        duplicates: json.duplicates ?? 0,
        errors: json.errors ?? [],
        format: json.format,
      });
      setProgress(100);
      setStatus("done");
      toast({
        title: "Importação concluída",
        description: `${json.imported} casos importados, ${json.debtors} devedores novos.`,
      });
    } catch (err) {
      setStatus("error");
      setProgress(0);
      toast({
        title: "Erro na importação",
        description: err instanceof Error ? err.message : "Erro desconhecido",
        variant: "destructive",
      });
    }
  };

  // ── Derived ────────────────────────────────────────────────────────────────

  const previewRows = allRows.slice(0, 5);
  const isParcelas = headers.length > 0 && looksLikeParcelasFormat(headers);
  const canImport = allRows.length > 0 && status !== "importing";

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <AppLayout>
      <div className="space-y-6 max-w-5xl">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <FileSpreadsheet className="h-6 w-6" />
            Importação de Parcelas
          </h1>
          <p className="text-muted-foreground mt-1">
            Importe planilhas no formato "uma linha por parcela" — ideal para a A Econômica Iturama.
          </p>
        </div>

        {/* Portfolio banner — shown when arriving from /portfolios/:id */}
        {urlPortfolioId && (
          <div className="flex items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3">
            <Building2 className="h-4 w-4 text-primary shrink-0" />
            <p className="text-sm font-medium">
              Importando para:{" "}
              <span className="text-primary">
                {urlPortfolioName ?? "Carteira selecionada"}
              </span>
            </p>
            <button
              className="ml-auto text-xs text-muted-foreground hover:text-foreground underline"
              onClick={() => navigate(`/portfolios/${urlPortfolioId}`)}
            >
              Ver carteira
            </button>
          </div>
        )}

        {/* Step 1 — Upload */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">1. Selecione o arquivo</CardTitle>
            <CardDescription>
              Formatos aceitos: .xlsx, .xls, .csv • Máximo 20 MB • até 5.000 linhas
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!file ? (
              <div className="space-y-3">
                <div
                  className={cn(
                    "border-2 border-dashed rounded-lg p-10 flex flex-col items-center justify-center cursor-pointer transition-colors",
                    isDragOver ? "border-primary bg-primary/5" : "border-muted-foreground/30 hover:border-primary/50",
                  )}
                  onDragOver={e => { e.preventDefault(); setIsDragOver(true); }}
                  onDragLeave={() => setIsDragOver(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {parsing ? (
                    <div className="flex flex-col items-center gap-3">
                      <Loader2 className="h-10 w-10 text-primary animate-spin" />
                      <p className="text-sm text-muted-foreground">Processando arquivo…</p>
                    </div>
                  ) : (
                    <>
                      <Upload className="h-10 w-10 text-muted-foreground mb-3" />
                      <p className="font-medium">Arraste o arquivo ou clique para selecionar</p>
                      <p className="text-sm text-muted-foreground mt-1">.xlsx • .xls • .csv</p>
                    </>
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={handleSelect}
                />
                {parseError && (
                  <p className="text-sm text-destructive flex items-center gap-1">
                    <AlertTriangle className="h-4 w-4" /> {parseError}
                  </p>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-4 p-4 rounded-lg border bg-muted/30">
                <FileSpreadsheet className="h-8 w-8 text-primary shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{file.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {(file.size / 1024 / 1024).toFixed(2)} MB • {allRows.length.toLocaleString("pt-BR")} linhas de dados
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {isParcelas ? (
                    <Badge className="bg-green-100 text-green-800 border-green-200">
                      <CheckCircle2 className="h-3 w-3 mr-1" /> Formato detectado
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-amber-700 border-amber-300">
                      <AlertTriangle className="h-3 w-3 mr-1" /> Colunas não reconhecidas
                    </Badge>
                  )}
                  <Button variant="ghost" size="icon" onClick={clearFile}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Step 2 — Preview */}
        {headers.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">2. Pré-visualização (primeiras 5 linhas)</CardTitle>
              <CardDescription>
                {headers.length} colunas detectadas — verifique se os cabeçalhos estão corretos
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table className="text-xs">
                <TableHeader>
                  <TableRow>
                    {headers.map(h => (
                      <TableHead key={h} className="whitespace-nowrap">
                        {h}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {previewRows.map((row, i) => (
                    <TableRow key={i}>
                      {headers.map(h => (
                        <TableCell key={h} className="max-w-[160px] truncate" title={row[h]}>
                          {row[h] || <span className="text-muted-foreground/50">—</span>}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}

        {/* Step 3 — Options */}
        {allRows.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">3. Opções de importação</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="space-y-2">
                <Label>Carteira (portfolio)</Label>
                <Select value={portfolioId} onValueChange={setPortfolioId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecionar carteira…" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem carteira específica</SelectItem>
                    {clientPortfolios.length > 0 && (
                      <>
                        <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Carteiras de clientes
                        </div>
                        {clientPortfolios.map(p => (
                          <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                        ))}
                      </>
                    )}
                    {(portfolios as { id: string; name: string }[]).length > 0 && (
                      <>
                        <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Carteiras legado
                        </div>
                        {(portfolios as { id: string; name: string }[]).map(p => (
                          <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                        ))}
                      </>
                    )}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Vincula os casos importados a uma carteira de cobrança
                </p>
              </div>

              <div className="space-y-2">
                <Label>Estratégia de duplicatas</Label>
                <Select value={duplicateStrategy} onValueChange={setDuplicateStrategy}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="create_new">Criar novo caso (sempre)</SelectItem>
                    <SelectItem value="update_debtor">Atualizar dados do devedor</SelectItem>
                    <SelectItem value="ignore_duplicate">Ignorar duplicatas</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  O que fazer quando o CPF já existe no sistema
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Step 4 — Import button + progress */}
        {allRows.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">4. Importar</CardTitle>
              <CardDescription>
                {allRows.length.toLocaleString("pt-BR")} linhas serão enviadas para processamento
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {status === "importing" && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Importando…</span>
                    <span className="font-medium">{progress}%</span>
                  </div>
                  <Progress value={progress} className="h-2" />
                </div>
              )}

              {status !== "done" && (
                <Button
                  onClick={runImport}
                  disabled={!canImport}
                  className="gap-2"
                  size="lg"
                >
                  {status === "importing" ? (
                    <><Loader2 className="h-4 w-4 animate-spin" /> Importando…</>
                  ) : (
                    <><Upload className="h-4 w-4" /> Importar {allRows.length.toLocaleString("pt-BR")} linhas</>
                  )}
                </Button>
              )}

              {status === "error" && (
                <Button variant="outline" onClick={runImport} className="gap-2">
                  <RefreshCw className="h-4 w-4" /> Tentar novamente
                </Button>
              )}
            </CardContent>
          </Card>
        )}

        {/* Step 5 — Results */}
        {result && status === "done" && (
          <Card className="border-green-200 bg-green-50/50">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2 text-green-800">
                <CheckCircle2 className="h-5 w-5" /> Importação concluída
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* KPI row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: "Casos importados", value: result.imported, color: "text-green-700" },
                  { label: "Devedores novos", value: result.debtors, color: "text-blue-700" },
                  { label: "Duplicatas", value: result.duplicates, color: "text-amber-700" },
                  { label: "Erros", value: result.errors.length, color: result.errors.length > 0 ? "text-red-700" : "text-muted-foreground" },
                ].map(kpi => (
                  <div key={kpi.label} className="rounded-lg border bg-white p-3 text-center shadow-sm">
                    <p className={cn("text-2xl font-bold", kpi.color)}>{kpi.value}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{kpi.label}</p>
                  </div>
                ))}
              </div>

              {/* Errors collapsible */}
              {result.errors.length > 0 && (
                <Collapsible open={errorsOpen} onOpenChange={setErrorsOpen}>
                  <CollapsibleTrigger asChild>
                    <Button variant="outline" size="sm" className="gap-2 text-red-700 border-red-200 hover:bg-red-50">
                      <AlertTriangle className="h-4 w-4" />
                      {result.errors.length} erro{result.errors.length !== 1 ? "s" : ""} — clique para ver
                      {errorsOpen ? <ChevronUp className="h-4 w-4 ml-auto" /> : <ChevronDown className="h-4 w-4 ml-auto" />}
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <div className="mt-2 rounded-lg border border-red-200 overflow-hidden">
                      <Table className="text-xs">
                        <TableHeader>
                          <TableRow className="bg-red-50">
                            <TableHead className="w-8">#</TableHead>
                            <TableHead>Descrição do erro</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {result.errors.map((err, i) => (
                            <TableRow key={i}>
                              <TableCell className="text-muted-foreground">{i + 1}</TableCell>
                              <TableCell className="text-red-700 break-all">{err}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              )}

              <div className="flex items-center gap-2 flex-wrap">
                <Button variant="outline" onClick={clearFile} className="gap-2">
                  <Upload className="h-4 w-4" /> Importar outro arquivo
                </Button>
                {/* Show "Ver carteira" when import was triggered from a portfolio page */}
                {portfolioId !== "none" && (
                  <Button
                    variant="default"
                    className="gap-2"
                    onClick={() => navigate(`/portfolios/${portfolioId}`)}
                  >
                    <ExternalLink className="h-4 w-4" />
                    Ver carteira
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </AppLayout>
  );
}
