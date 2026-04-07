import { useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Search, Filter, Plus, Phone, Mail, AlertTriangle } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { SensitiveData } from "@/components/auth/SensitiveData";
import { NewDebtorModal } from "@/components/debtors/NewDebtorModal";
import { formatCurrency } from "@/hooks/useDashboardMetrics";

type DebtorRow = {
  id: string;
  name: string;
  document_type: string | null;
  document_number: string;
  phone_primary: string | null;
  email: string | null;
  address_city: string | null;
  address_state: string | null;
  contact_score: number | null;
  tags: string[] | null;
  total_principal: number;
  total_with_interest: number;
};

export default function DebtorsPage() {
  const { tenantId } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const { data: debtors = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ['debtors', tenantId, search],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data, error: rpcError } = await (supabase as any).rpc('list_debtors_with_debt_totals', {
        p_tenant_id: tenantId,
        p_limit: 2000,
        p_offset: 0,
        p_search: search.trim() || null,
      });
      if (rpcError) throw rpcError;
      return (data || []) as DebtorRow[];
    },
    enabled: !!tenantId,
  });

  const handleCreated = useCallback(() => {
    refetch();
  }, [refetch]);

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Devedores</h1>
            <p className="text-sm text-muted-foreground mt-1">
              {debtors.length.toLocaleString("pt-BR")} devedores
              {search.trim() ? " (filtro aplicado)" : ""}
            </p>
          </div>
          <Button size="sm" className="gap-2" onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" /> Novo Devedor
          </Button>
        </div>

        <div className="flex gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Buscar por nome, CPF/CNPJ, telefone..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
          </div>
          <Button variant="outline" size="icon"><Filter className="h-4 w-4" /></Button>
        </div>

        {isLoading ? (
          <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-20 w-full" />)}</div>
        ) : isError ? (
          <Card>
            <CardContent className="p-12 text-center text-destructive flex flex-col items-center gap-2">
              <AlertTriangle className="h-5 w-5" />
              <span>{(error as Error)?.message || "Erro ao carregar devedores."}</span>
              <Button variant="outline" size="sm" onClick={() => refetch()}>Tentar novamente</Button>
            </CardContent>
          </Card>
        ) : debtors.length === 0 ? (
          <Card><CardContent className="p-12 text-center text-sm text-muted-foreground">Nenhum devedor encontrado</CardContent></Card>
        ) : (
          <div className="grid gap-4">
            {debtors.map((d) => (
              <Card key={d.id} className="hover:shadow-md transition-shadow cursor-pointer" onClick={() => navigate(`/debtors/${d.id}`)}>
                <CardContent className="p-4">
                  <div className="flex items-start justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <h3 className="font-semibold text-sm">{d.name}</h3>
                        <Badge variant="outline" className="text-[10px]">{d.document_type?.toUpperCase()}</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground"><SensitiveData value={d.document_number} type="cpf" /></p>
                      <div className="flex items-center gap-4 mt-2 flex-wrap">
                        {d.phone_primary && (
                          <span className="flex items-center gap-1 text-xs text-muted-foreground">
                            <Phone className="h-3 w-3" /> {d.phone_primary}
                          </span>
                        )}
                        {d.email && (
                          <span className="flex items-center gap-1 text-xs text-muted-foreground">
                            <Mail className="h-3 w-3" /> {d.email}
                          </span>
                        )}
                        {(d.address_city || d.address_state) && (
                          <span className="text-xs text-muted-foreground">{[d.address_city, d.address_state].filter(Boolean).join('/')}</span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-3 mt-2 text-xs">
                        <span className="text-muted-foreground">
                          Principal:{" "}
                          <span className="font-semibold tabular-nums text-foreground">
                            {formatCurrency(Number(d.total_principal ?? 0))}
                          </span>
                        </span>
                        <span className="text-muted-foreground">
                          Com juros:{" "}
                          <span className="font-semibold tabular-nums text-foreground">
                            {formatCurrency(Number(d.total_with_interest ?? 0))}
                          </span>
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">Score</span>
                        <div className="flex items-center gap-1.5">
                          <div className="h-1.5 w-16 bg-muted rounded-full">
                            <div
                              className={`h-full rounded-full ${(d.contact_score ?? 50) > 70 ? 'bg-primary' : (d.contact_score ?? 50) > 40 ? 'bg-accent' : 'bg-destructive'}`}
                              style={{ width: `${d.contact_score ?? 50}%` }}
                            />
                          </div>
                          <span className="text-xs font-medium">{d.contact_score ?? 50}</span>
                        </div>
                      </div>
                      {d.tags && d.tags.length > 0 && (
                        <div className="flex gap-1 flex-wrap justify-end">
                          {d.tags.slice(0, 3).map((tag) => (
                            <Badge key={tag} variant="secondary" className="text-[10px]">{tag}</Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <NewDebtorModal open={modalOpen} onOpenChange={setModalOpen} onCreated={handleCreated} />
    </AppLayout>
  );
}
