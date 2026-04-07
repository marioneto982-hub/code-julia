import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { FileCheck, Clock, Send, CheckCircle, XCircle, AlertTriangle, Search, Eye } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";

const STATUS_MAP: Record<string, { label: string; color: string; icon: typeof Clock }> = {
  gerando: { label: "Gerando", color: "bg-blue-100 text-blue-800", icon: Clock },
  aguardando_revisao: { label: "Aguardando Revisão", color: "bg-yellow-100 text-yellow-800", icon: AlertTriangle },
  aprovado: { label: "Aprovado", color: "bg-green-100 text-green-800", icon: CheckCircle },
  enviado_assinatura: { label: "Enviado p/ Assinatura", color: "bg-indigo-100 text-indigo-800", icon: Send },
  assinado: { label: "Assinado", color: "bg-emerald-100 text-emerald-800", icon: CheckCircle },
  recusado: { label: "Recusado", color: "bg-red-100 text-red-800", icon: XCircle },
  cancelado: { label: "Cancelado", color: "bg-gray-100 text-gray-800", icon: XCircle },
};

function formatCurrency(v: number) {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default function SignedAgreementsPage() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const tenantId = profile?.tenant_id;
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const { data: agreements, isLoading, isError, error } = useQuery({
    queryKey: ["signed-agreements", tenantId, statusFilter],
    queryFn: async () => {
      if (!tenantId) return [];
      let q = supabase.from("signed_agreements" as any).select("*, debtors:devedor_id(name, nome)").eq("tenant_id", tenantId).order("criado_em", { ascending: false }).limit(100);
      if (statusFilter !== "all") q = q.eq("status", statusFilter);
      const { data, error } = await q;
      if (error) throw error;
      return (data || []) as any[];
    },
    enabled: !!tenantId,
  });

  const filtered = (agreements || []).filter((a: any) => {
    if (!search) return true;
    const name = (a.debtors?.name || a.debtors?.nome || "").toLowerCase();
    return name.includes(search.toLowerCase());
  });

  const counts = {
    aguardando: (agreements || []).filter((a: any) => a.status === "aguardando_revisao").length,
    enviados: (agreements || []).filter((a: any) => a.status === "enviado_assinatura").length,
    assinados: (agreements || []).filter((a: any) => a.status === "assinado").length,
    cancelados: (agreements || []).filter((a: any) => a.status === "cancelado" || a.status === "recusado").length,
  };

  if (isLoading) {
    return <AppLayout><div className="space-y-4"><Skeleton className="h-8 w-48" /><Skeleton className="h-64 w-full" /></div></AppLayout>;
  }

  if (isError) {
    return (
      <AppLayout>
        <Card>
          <CardContent className="p-8 text-center text-destructive flex flex-col items-center gap-2">
            <AlertTriangle className="h-5 w-5" />
            <span>{(error as Error)?.message || "Erro ao carregar acordos assinados."}</span>
          </CardContent>
        </Card>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <FileCheck className="h-6 w-6" /> Acordos e Contratos
          </h1>
          <p className="text-muted-foreground mt-1">Gerencie contratos de renegociação e assinaturas digitais</p>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card><CardContent className="p-4 text-center">
            <p className="text-2xl font-bold text-yellow-600">{counts.aguardando}</p>
            <p className="text-xs text-muted-foreground">Aguardando Revisão</p>
          </CardContent></Card>
          <Card><CardContent className="p-4 text-center">
            <p className="text-2xl font-bold text-indigo-600">{counts.enviados}</p>
            <p className="text-xs text-muted-foreground">Enviados p/ Assinatura</p>
          </CardContent></Card>
          <Card><CardContent className="p-4 text-center">
            <p className="text-2xl font-bold text-emerald-600">{counts.assinados}</p>
            <p className="text-xs text-muted-foreground">Assinados</p>
          </CardContent></Card>
          <Card><CardContent className="p-4 text-center">
            <p className="text-2xl font-bold text-red-600">{counts.cancelados}</p>
            <p className="text-xs text-muted-foreground">Cancelados / Recusados</p>
          </CardContent></Card>
        </div>

        <div className="flex gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Buscar por nome..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-48"><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              <SelectItem value="aguardando_revisao">Aguardando Revisão</SelectItem>
              <SelectItem value="enviado_assinatura">Enviado</SelectItem>
              <SelectItem value="assinado">Assinado</SelectItem>
              <SelectItem value="cancelado">Cancelado</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-3">
          {filtered.length === 0 && (
            <Card><CardContent className="p-8 text-center text-muted-foreground">
              <FileCheck className="h-12 w-12 mx-auto mb-4 opacity-30" />
              Nenhum acordo encontrado
            </CardContent></Card>
          )}
          {filtered.map((a: any) => {
            const st = STATUS_MAP[a.status] || STATUS_MAP.gerando;
            const Icon = st.icon;
            const dados = a.dados_preenchidos || {};
            const isNew = !a.visto_pelo_gestor && a.status === "aguardando_revisao";
            return (
              <Card key={a.id} className={`hover:shadow-md transition-shadow ${isNew ? "ring-2 ring-yellow-400 animate-pulse" : ""}`}>
                <CardContent className="p-4 flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className={`p-2 rounded-lg ${st.color}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="font-medium text-sm">{a.debtors?.name || a.debtors?.nome || "Devedor"}</p>
                      <p className="text-xs text-muted-foreground">
                        {dados.TIPO_ACORDO || "Acordo"} • {dados.VALOR_ACORDADO ? formatCurrency(parseFloat(dados.VALOR_ACORDADO)) : "—"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge className={st.color}>{st.label}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {formatDistanceToNow(new Date(a.criado_em), { addSuffix: true, locale: ptBR })}
                    </span>
                    <Button size="sm" variant="outline" onClick={() => navigate(`/agreements/${a.id}`)}>
                      <Eye className="h-3.5 w-3.5 mr-1" /> {a.status === "aguardando_revisao" ? "Revisar" : "Ver"}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </AppLayout>
  );
}
