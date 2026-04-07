import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ShieldAlert, Plus, Search, ShieldCheck, AlertTriangle, Ban, Clock } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

const RESTRICTION_TYPES = [
  { value: "deceased", label: "Falecido", severity: "critical" },
  { value: "civilly_incapable", label: "Incapaz civilmente", severity: "critical" },
  { value: "judicial_protection", label: "Proteção judicial", severity: "critical" },
  { value: "minor", label: "Menor de idade", severity: "critical" },
  { value: "bankruptcy_protection", label: "Recuperação judicial", severity: "high" },
  { value: "special_creditor", label: "Credor especial", severity: "medium" },
  { value: "opted_out_all_channels", label: "Opt-out total", severity: "high" },
  { value: "legal_dispute_active", label: "Disputa judicial ativa", severity: "high" },
  { value: "do_not_contact", label: "Não contatar", severity: "medium" },
  { value: "other", label: "Outro", severity: "low" },
];

const SOURCES = [
  { value: "manual", label: "Manual" },
  { value: "enrichment_api", label: "API de Enriquecimento" },
  { value: "judicial_system", label: "Sistema Judicial" },
  { value: "debtor_request", label: "Solicitação do Devedor" },
  { value: "import", label: "Importação" },
];

function SeverityBadge({ type }: { type: string }) {
  const config = RESTRICTION_TYPES.find(r => r.value === type);
  if (!config) return <Badge variant="outline">{type}</Badge>;
  const variantMap: Record<string, "destructive" | "secondary" | "default" | "outline"> = {
    critical: "destructive",
    high: "secondary",
    medium: "default",
    low: "outline",
  };
  return <Badge variant={variantMap[config.severity] || "outline"}>{config.label}</Badge>;
}

export default function RestrictionsPage() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const [searchCpf, setSearchCpf] = useState("");
  const [filterType, setFilterType] = useState("all");
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [form, setForm] = useState({
    cpf_cnpj: "",
    restriction_type: "",
    reason: "",
    legal_reference: "",
    source: "manual",
    valid_until: "",
    verified: false,
  });

  const tenantId = profile?.tenant_id;

  const { data: restrictions, isLoading, isError, error } = useQuery({
    queryKey: ["debtor-restrictions", tenantId, searchCpf, filterType],
    queryFn: async () => {
      let query = supabase
        .from("debtor_restrictions")
        .select("*")
        .eq("company_id", tenantId!)
        .order("created_at", { ascending: false })
        .limit(100);

      if (searchCpf.length >= 3) {
        query = query.ilike("cpf_cnpj", `%${searchCpf}%`);
      }
      if (filterType !== "all") {
        query = query.eq("restriction_type", filterType);
      }

      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId,
  });

  const addMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("debtor_restrictions").insert({
        cpf_cnpj: form.cpf_cnpj.replace(/\D/g, ""),
        restriction_type: form.restriction_type,
        reason: form.reason,
        legal_reference: form.legal_reference || null,
        source: form.source,
        valid_until: form.valid_until || null,
        verified: form.verified,
        verified_by: form.verified ? profile?.user_id : null,
        verified_at: form.verified ? new Date().toISOString() : null,
        created_by: profile?.user_id ?? "",
        company_id: tenantId!,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Restrição adicionada com sucesso");
      setIsAddOpen(false);
      setForm({ cpf_cnpj: "", restriction_type: "", reason: "", legal_reference: "", source: "manual", valid_until: "", verified: false });
      queryClient.invalidateQueries({ queryKey: ["debtor-restrictions"] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const deactivateMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("debtor_restrictions")
        .update({ active: false })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Restrição desativada");
      queryClient.invalidateQueries({ queryKey: ["debtor-restrictions"] });
    },
  });

  const activeCount = restrictions?.filter(r => r.active).length || 0;

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-foreground">Restrições de Cobrança</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Blacklist de CPF/CNPJ e restrições especiais — {activeCount} restrições ativas
            </p>
          </div>
          <Button onClick={() => setIsAddOpen(true)} className="gap-1.5">
            <Plus className="h-3.5 w-3.5" /> Adicionar Restrição
          </Button>
        </div>

        {/* Filters */}
        <div className="flex gap-3">
          <div className="relative flex-1 max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por CPF/CNPJ..."
              value={searchCpf}
              onChange={e => setSearchCpf(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={filterType} onValueChange={setFilterType}>
            <SelectTrigger className="w-48">
              <SelectValue placeholder="Tipo" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os tipos</SelectItem>
              {RESTRICTION_TYPES.map(t => (
                <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Table */}
        <Card>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-6 space-y-3">
                {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
              </div>
            ) : isError ? (
              <div className="text-center py-12 text-destructive flex flex-col items-center gap-2">
                <AlertTriangle className="h-5 w-5" />
                <span>{(error as Error)?.message || "Erro ao carregar restrições."}</span>
              </div>
            ) : !restrictions?.length ? (
              <div className="text-center py-12">
                <ShieldCheck className="h-10 w-10 mx-auto text-muted-foreground/30 mb-3" />
                <p className="text-sm font-medium text-muted-foreground">Nenhuma restrição encontrada</p>
                <p className="text-xs text-muted-foreground mt-1">Adicione restrições para bloquear cobrança de CPF/CNPJ protegidos</p>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs uppercase">CPF/CNPJ</TableHead>
                    <TableHead className="text-xs uppercase">Tipo</TableHead>
                    <TableHead className="text-xs uppercase">Motivo</TableHead>
                    <TableHead className="text-xs uppercase">Fonte</TableHead>
                    <TableHead className="text-xs uppercase">Validade</TableHead>
                    <TableHead className="text-xs uppercase">Status</TableHead>
                    <TableHead className="text-xs uppercase text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {restrictions.map(r => (
                    <TableRow key={r.id} className={!r.active ? "opacity-50" : ""}>
                      <TableCell className="font-mono text-sm">{r.cpf_cnpj}</TableCell>
                      <TableCell><SeverityBadge type={r.restriction_type} /></TableCell>
                      <TableCell className="text-sm max-w-[200px] truncate">{r.reason}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {SOURCES.find(s => s.value === r.source)?.label || r.source}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {r.valid_until ? format(new Date(r.valid_until), "dd/MM/yyyy") : "Permanente"}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          {r.active ? (
                            <Badge variant="destructive" className="gap-1 text-xs">
                              <Ban className="h-3 w-3" /> Ativa
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-xs">Inativa</Badge>
                          )}
                          {r.verified && (
                            <Badge variant="default" className="gap-1 text-xs">
                              <ShieldCheck className="h-3 w-3" /> Verificada
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        {r.active && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-xs text-destructive"
                            onClick={() => deactivateMutation.mutate(r.id)}
                          >
                            Desativar
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* Add Restriction Dialog */}
        <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-destructive" />
                Adicionar Restrição de Cobrança
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <Label>CPF/CNPJ *</Label>
                <Input
                  placeholder="000.000.000-00"
                  value={form.cpf_cnpj}
                  onChange={e => setForm(f => ({ ...f, cpf_cnpj: e.target.value }))}
                />
              </div>
              <div>
                <Label>Tipo de Restrição *</Label>
                <Select value={form.restriction_type} onValueChange={v => setForm(f => ({ ...f, restriction_type: v }))}>
                  <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
                  <SelectContent>
                    {RESTRICTION_TYPES.map(t => (
                      <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Motivo / Justificativa *</Label>
                <Textarea
                  placeholder="Descreva o motivo da restrição..."
                  value={form.reason}
                  onChange={e => setForm(f => ({ ...f, reason: e.target.value }))}
                />
              </div>
              <div>
                <Label>Referência Legal</Label>
                <Input
                  placeholder="Ex: Processo nº 0000-00, Lei 13.709/2018..."
                  value={form.legal_reference}
                  onChange={e => setForm(f => ({ ...f, legal_reference: e.target.value }))}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Fonte</Label>
                  <Select value={form.source} onValueChange={v => setForm(f => ({ ...f, source: v }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {SOURCES.map(s => (
                        <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Válido até</Label>
                  <Input
                    type="date"
                    value={form.valid_until}
                    onChange={e => setForm(f => ({ ...f, valid_until: e.target.value }))}
                    placeholder="Permanente se vazio"
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Switch checked={form.verified} onCheckedChange={v => setForm(f => ({ ...f, verified: v }))} />
                <Label>Verificada e confirmada</Label>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsAddOpen(false)}>Cancelar</Button>
              <Button
                onClick={() => addMutation.mutate()}
                disabled={!form.cpf_cnpj || !form.restriction_type || !form.reason || addMutation.isPending}
              >
                {addMutation.isPending ? "Salvando..." : "Adicionar Restrição"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}
