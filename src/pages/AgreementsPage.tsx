import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, FileText, Loader2, Plus } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { formatCurrency as formatCurrencyNum } from "@/lib/formatting";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type AgreementStatus = "rascunho" | "gerando" | "aguardando_revisao" | "enviado_assinatura" | "assinado" | "recusado" | string;

type AgreementRow = {
  id: string; tenant_id: string; caso_id: string | null; status: AgreementStatus;
  criado_em: string;
  dados_preenchidos: { valor_total?: number | string; num_parcelas?: number | string } | null;
  debtors: { name: string | null } | null;
  collection_cases: { id: string } | null;
};

type CollectionCaseCandidate = { id: string; tenant_id: string };

type GenerateAgreementPayload = {
  case_id: string; tenant_id: string;
  dados_acordo: { valor_total: number; num_parcelas: number; valor_parcela: number; data_primeiro_vencimento: string };
};

const STATUS_OPTIONS = [
  { label: "Todos", value: "todos" },
  { label: "Rascunho", value: "rascunho" },
  { label: "Gerando", value: "gerando" },
  { label: "Aguardando revisão", value: "aguardando_revisao" },
  { label: "Enviado assinatura", value: "enviado_assinatura" },
  { label: "Assinado", value: "assinado" },
  { label: "Recusado", value: "recusado" },
];

function formatCurrency(value: number | string | undefined) {
  return formatCurrencyNum(Number(value ?? 0));
}

function formatDate(value: string) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "-" : d.toLocaleString("pt-BR");
}

function getStatusBadge(status: AgreementStatus) {
  switch (status) {
    case "rascunho": return <Badge variant="secondary">rascunho</Badge>;
    case "gerando": return <Badge>gerando</Badge>;
    case "aguardando_revisao": return <Badge className="border-yellow-200 bg-yellow-100 text-yellow-800 hover:bg-yellow-100">aguardando revisão</Badge>;
    case "enviado_assinatura": return <Badge className="border-orange-200 bg-orange-100 text-orange-800 hover:bg-orange-100">enviado assinatura</Badge>;
    case "assinado": return <Badge className="border-green-200 bg-green-100 text-green-800 hover:bg-green-100">assinado</Badge>;
    case "recusado": return <Badge variant="destructive">recusado</Badge>;
    default: return <Badge variant="outline">{status}</Badge>;
  }
}

export default function AgreementsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { tenantId } = useAuth();
  const [statusFilter, setStatusFilter] = useState("todos");
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);

  const agreementsQuery = useQuery({
    queryKey: ["agreements", tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("signed_agreements")
        .select("id, tenant_id, caso_id, status, criado_em, dados_preenchidos, debtors:devedor_id (name), collection_cases:caso_id (id)")
        .order("criado_em", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as AgreementRow[];
    },
  });

  const casesQuery = useQuery({
    queryKey: ["agreement-case-candidates", tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("collection_cases").select("id, tenant_id")
        .eq("tenant_id", tenantId as string)
        .is("deleted_at", null)
        .order("created_at", { ascending: false }).limit(20);
      if (error) throw error;
      return (data ?? []) as CollectionCaseCandidate[];
    },
  });

  useEffect(() => {
    const list = casesQuery.data;
    if (!list?.length) {
      setSelectedCaseId(null);
      return;
    }
    setSelectedCaseId((prev) => (prev && list.some((c) => c.id === prev) ? prev : list[0].id));
  }, [casesQuery.data]);

  const generateMutation = useMutation({
    mutationFn: async () => {
      const candidate = casesQuery.data?.find((c) => c.id === selectedCaseId);
      if (!candidate) throw new Error("Nenhum case disponível.");
      const payload: GenerateAgreementPayload = {
        case_id: candidate.id, tenant_id: candidate.tenant_id,
        dados_acordo: { valor_total: 1000, num_parcelas: 4, valor_parcela: 250,
          data_primeiro_vencimento: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10) },
      };
      const { data, error } = await supabase.functions.invoke("generate-agreement", { body: payload });
      if (error) throw error;
      const parsed = data as { ok?: boolean; success?: boolean; error?: string };
      if (parsed?.ok === false || parsed?.success === false) {
        throw new Error(parsed.error ?? "Falha ao gerar acordo.");
      }
      return parsed;
    },
    onSuccess: async () => {
      toast({ title: "Confissão de dívida criada", description: "Acordo enviado para geração." });
      await queryClient.invalidateQueries({ queryKey: ["agreements", tenantId] });
    },
    onError: (error: unknown) => {
      toast({ title: "Erro ao gerar acordo", description: error instanceof Error ? error.message : "Erro desconhecido.", variant: "destructive" });
    },
  });

  const agreements = agreementsQuery.data ?? [];
  const filtered = useMemo(() => statusFilter === "todos" ? agreements : agreements.filter(a => a.status === statusFilter), [agreements, statusFilter]);

  return (
    <AppLayout>
      <div className="space-y-6 p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Confissões de dívida</h1>
            <p className="text-muted-foreground">Acompanhe o status dos acordos gerados.</p>
          </div>
          <div className="flex w-full flex-col gap-2 md:w-auto md:items-end">
            {(casesQuery.data?.length ?? 0) > 1 && (
              <div className="w-full md:w-72">
                <Select value={selectedCaseId ?? ""} onValueChange={setSelectedCaseId}>
                  <SelectTrigger><SelectValue placeholder="Casos para nova confissão" /></SelectTrigger>
                  <SelectContent>
                    {casesQuery.data?.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.id.slice(0, 8)}…</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <Button onClick={() => generateMutation.mutate()} disabled={generateMutation.isPending || casesQuery.isLoading || !selectedCaseId}>
              {generateMutation.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Gerando...</> : <><Plus className="mr-2 h-4 w-4" />Nova Confissão de Dívida</>}
            </Button>
          </div>
        </div>
        <Card>
          <CardHeader className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <CardTitle>Lista de acordos</CardTitle>
              <CardDescription>Devedor, valores, parcelas e status de cada contrato.</CardDescription>
            </div>
            <div className="w-full md:w-64">
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger><SelectValue placeholder="Filtrar por status" /></SelectTrigger>
                <SelectContent>{STATUS_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            {agreementsQuery.isLoading ? (
              <div className="space-y-3">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="grid grid-cols-5 gap-3">{[0,1,2,3,4].map(j => <Skeleton key={j} className="h-10 w-full" />)}</div>)}</div>
            ) : agreementsQuery.isError ? (
              <div className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-destructive">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                <div><p className="font-medium">Erro ao carregar acordos</p><p className="text-sm">{agreementsQuery.error instanceof Error ? agreementsQuery.error.message : "Erro."}</p></div>
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-16 text-center">
                <CheckCircle2 className="mb-3 h-10 w-10 text-muted-foreground" />
                <p className="text-lg font-semibold">Nenhum acordo encontrado</p>
                <p className="text-sm text-muted-foreground">Não há registros para o filtro selecionado.</p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Nome devedor</TableHead><TableHead>Valor total</TableHead>
                      <TableHead>Parcelas</TableHead><TableHead>Data criação</TableHead><TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map(a => (
                      <TableRow key={a.id}>
                        <TableCell className="font-medium">{a.debtors?.name ?? "Não informado"}</TableCell>
                        <TableCell>{formatCurrency(a.dados_preenchidos?.valor_total)}</TableCell>
                        <TableCell>{a.dados_preenchidos?.num_parcelas ?? 0}</TableCell>
                        <TableCell>{formatDate(a.criado_em)}</TableCell>
                        <TableCell>{getStatusBadge(a.status)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            {!casesQuery.isLoading && (casesQuery.data?.length ?? 0) === 0 && (
              <div className="mt-4 flex items-start gap-3 rounded-lg border bg-muted/30 p-4">
                <FileText className="mt-0.5 h-5 w-5 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">Nenhum case disponível para gerar nova confissão.</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
