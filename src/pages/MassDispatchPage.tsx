import { useState, useEffect, useCallback } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Send, MessageSquare, Users, Clock, CheckCircle, XCircle, Ban, Filter, Eye, Play, History, Plus, Loader2, AlertTriangle } from "lucide-react";

/** Radix Select não permite SelectItem com value="". */
const MASS_DISPATCH_ALL_STAGES = "__mass_dispatch_all_stages__";

// ── Default templates ──
const DEFAULT_TEMPLATES = [
  {
    name: "Primeiro Contato",
    content: "Olá {nome}! 😊 Aqui é a Julia do RecuperaCRM. Gostaria de conversar sobre uma pendência no seu nome de {valor}. Temos condições especiais para resolver isso. Posso te apresentar as opções?",
    category: "cobranca",
  },
  {
    name: "Lembrete",
    content: "Oi {nome}! 👋 Passando para lembrar que sua pendência de {valor} está em aberto há {dias} dias. Temos desconto especial esta semana. Me responde que te ajudo! ✅",
    category: "cobranca",
  },
  {
    name: "Urgência",
    content: "Olá {nome}, sua pendência de {valor} com {dias} dias de atraso precisa ser regularizada com urgência. Ainda temos condições especiais. Entre em contato agora para evitar medidas adicionais.",
    category: "cobranca",
  },
];

interface Debtor {
  id: string;
  name: string;
  phone: string | null;
  cpf_cnpj: string | null;
}

interface CaseWithDebtor {
  id: string;
  debtor_id: string;
  stage: string;
  days_overdue: number;
  recovery_score: number | null;
  portfolio_id: string | null;
  debtors: Debtor;
  total_debt: number;
}

interface Template {
  id: string;
  name: string;
  body: string;
  channel: string;
  category: string | null;
  is_active: boolean | null;
}

interface Campaign {
  id: string;
  name: string;
  template_content: string;
  status: string;
  total_recipients: number;
  sent_count: number;
  failed_count: number;
  blocked_count: number;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

interface DispatchLog {
  id: string;
  debtor_id: string;
  phone: string | null;
  status: string;
  failure_reason: string | null;
  sent_at: string | null;
}

export default function MassDispatchPage() {
  const { tenantId } = useAuth();
  const [tab, setTab] = useState("config");

  // Config state
  const [portfolioId, setPortfolioId] = useState("");
  const [stageFilter, setStageFilter] = useState("");
  const [minDays, setMinDays] = useState("");
  const [maxDays, setMaxDays] = useState("");
  const [minScore, setMinScore] = useState("");
  const [onlyWithPhone, setOnlyWithPhone] = useState(true);
  const [dailyLimit, setDailyLimit] = useState("10");
  const [intervalSeconds, setIntervalSeconds] = useState("30");

  // Template state
  const [templates, setTemplates] = useState<Template[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [messageContent, setMessageContent] = useState("");
  const [newTemplateName, setNewTemplateName] = useState("");
  const [newTemplateContent, setNewTemplateContent] = useState("");
  const [showNewTemplate, setShowNewTemplate] = useState(false);

  // Recipients
  const [recipients, setRecipients] = useState<CaseWithDebtor[]>([]);
  const [loadingRecipients, setLoadingRecipients] = useState(false);

  // Portfolios
  const [portfolios, setPortfolios] = useState<{ id: string; name: string }[]>([]);

  // Execution state
  const [isRunning, setIsRunning] = useState(false);
  const [currentCampaignId, setCurrentCampaignId] = useState<string | null>(null);
  const [dispatchLogs, setDispatchLogs] = useState<DispatchLog[]>([]);
  const [progress, setProgress] = useState(0);

  // History
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [showReview, setShowReview] = useState(false);

  // ── Load portfolios and templates ──
  useEffect(() => {
    if (!tenantId) return;
    loadPortfolios();
    loadTemplates();
    loadCampaigns();
  }, [tenantId]);

  async function loadPortfolios() {
    const { data } = await supabase
      .from("client_portfolios")
      .select("id, name")
      .eq("tenant_id", tenantId!)
      .neq("status", "arquivada")
      .order("name");
    setPortfolios(data || []);
  }

  async function loadTemplates() {
    const { data } = await supabase
      .from("message_templates")
      .select("*")
      .eq("tenant_id", tenantId!)
      .eq("channel", "whatsapp")
      .order("name");

    if (!data || data.length === 0) {
      // Seed default templates
      const inserts = DEFAULT_TEMPLATES.map((t) => ({
        name: t.name,
        body: t.content,
        channel: "whatsapp" as const,
        category: t.category,
        tenant_id: tenantId!,
        is_active: true,
      }));
      const { data: seeded } = await supabase.from("message_templates").insert(inserts).select();
      setTemplates((seeded as unknown as Template[]) || []);
    } else {
      setTemplates(data as unknown as Template[]);
    }
  }

  async function loadCampaigns() {
    const { data } = await supabase
      .from("mass_dispatch_campaigns")
      .select("*")
      .eq("tenant_id", tenantId!)
      .order("created_at", { ascending: false })
      .limit(50);
    setCampaigns((data as Campaign[]) || []);
  }

  // ── Select template ──
  useEffect(() => {
    const tpl = templates.find((t) => t.id === selectedTemplateId);
    if (tpl) setMessageContent(tpl.body);
  }, [selectedTemplateId, templates]);

  // ── Load recipients ──
  async function loadRecipients() {
    if (!portfolioId) {
      toast.error("Selecione uma carteira");
      return;
    }
    setLoadingRecipients(true);
    try {
      let query = supabase
        .from("collection_cases")
        .select("id, debtor_id, stage, days_overdue, recovery_score, portfolio_id, debtors(id, name, phone, cpf_cnpj)")
        .eq("tenant_id", tenantId!)
        .eq("portfolio_id", portfolioId)
        .not("stage", "in", "(encerrado,encerrado_sem_recuperacao,encerrado_com_recuperacao)")
        .is("deleted_at", null);

      if (stageFilter) query = query.eq("stage", stageFilter as any);
      if (minDays) query = query.gte("days_overdue", parseInt(minDays));
      if (maxDays) query = query.lte("days_overdue", parseInt(maxDays));
      if (minScore) query = query.gte("recovery_score", parseInt(minScore));

      const { data, error } = await query.limit(500);
      if (error) throw error;

      let results = (data || []) as any[];
      // Flatten debtors
      results = results.map((r: any) => ({
        ...r,
        debtors: Array.isArray(r.debtors) ? r.debtors[0] : r.debtors,
      }));

      if (onlyWithPhone) {
        results = results.filter((r: any) => r.debtors?.phone);
      }

      setRecipients(results as CaseWithDebtor[]);
      toast.success(`${results.length} devedores encontrados`);
    } catch (err) {
      toast.error("Erro ao buscar devedores");
    }
    setLoadingRecipients(false);
  }

  // ── Preview message ──
  function previewMessage(debtor: Debtor, totalDebt?: number, daysOverdue?: number): string {
    const firstName = debtor.name?.split(" ")[0] || "Cliente";
    return messageContent
      .replace(/\{nome\}/g, firstName)
      .replace(/\{valor\}/g, `R$ ${(totalDebt || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`)
      .replace(/\{dias\}/g, String(daysOverdue || 0));
  }

  // ── Create new template ──
  async function handleCreateTemplate() {
    if (!newTemplateName || !newTemplateContent) {
      toast.error("Preencha nome e conteúdo do template");
      return;
    }
    const { error } = await supabase.from("message_templates").insert({
      tenant_id: tenantId!,
      name: newTemplateName,
      body: newTemplateContent,
      channel: "whatsapp" as const,
      category: "cobranca",
      is_active: true,
    });
    if (error) {
      toast.error("Erro ao criar template");
      return;
    }
    toast.success("Template criado!");
    setShowNewTemplate(false);
    setNewTemplateName("");
    setNewTemplateContent("");
    loadTemplates();
  }

  // ── Start dispatch ──
  async function startDispatch() {
    if (!messageContent) {
      toast.error("Selecione ou escreva uma mensagem");
      return;
    }
    if (recipients.length === 0) {
      toast.error("Nenhum destinatário selecionado");
      return;
    }

    setIsRunning(true);
    setTab("execution");
    setDispatchLogs([]);
    setProgress(0);

    try {
      // Create campaign
      const { data: campaign, error: cErr } = await supabase
        .from("mass_dispatch_campaigns")
        .insert({
          tenant_id: tenantId!,
          name: `Disparo ${new Date().toLocaleDateString("pt-BR")}`,
          template_id: selectedTemplateId || null,
          template_content: messageContent,
          portfolio_id: portfolioId,
          filters: { stageFilter, minDays, maxDays, minScore, onlyWithPhone },
          status: "pending",
          total_recipients: recipients.length,
          daily_limit: parseInt(dailyLimit) || 10,
          interval_seconds: parseInt(intervalSeconds) || 30,
          created_by: null,
        })
        .select()
        .single();

      if (cErr || !campaign) throw new Error("Failed to create campaign");

      // Create dispatch logs for each recipient
      const logInserts = recipients.map((r) => ({
        campaign_id: campaign.id,
        tenant_id: tenantId!,
        debtor_id: r.debtor_id,
        case_id: r.id,
        phone: r.debtors?.phone || null,
        message_sent: previewMessage(r.debtors, r.total_debt, r.days_overdue),
        status: "pending",
      }));

      await supabase.from("mass_dispatch_logs").insert(logInserts);

      setCurrentCampaignId(campaign.id);

      // Subscribe to realtime updates
      const channel = supabase
        .channel(`dispatch-${campaign.id}`)
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "mass_dispatch_logs", filter: `campaign_id=eq.${campaign.id}` },
          (payload: any) => {
            const updated = payload.new as DispatchLog;
            setDispatchLogs((prev) => {
              const existing = prev.findIndex((l) => l.id === updated.id);
              if (existing >= 0) {
                const copy = [...prev];
                copy[existing] = updated;
                return copy;
              }
              return [...prev, updated];
            });
          },
        )
        .subscribe();

      // Trigger edge function
      const { data: result, error: fErr } = await supabase.functions.invoke("send-message", {
        body: { action: "mass_dispatch", campaign_id: campaign.id },
      });

      if (fErr) throw fErr;

      toast.success(
        `Disparo concluído: ${result?.sent || 0} enviados, ${result?.failed || 0} falhas, ${result?.blocked || 0} bloqueados`,
      );

      // Cleanup — sem Realtime, recarrega logs do banco após o disparo
      supabase.removeChannel(channel);
      await loadCampaignLogs(campaign.id);
      loadCampaigns();
    } catch (err: any) {
      toast.error(`Erro no disparo: ${err.message || err}`);
    }
    setIsRunning(false);
  }

  // ── Load logs for campaign ──
  async function loadCampaignLogs(campaignId: string) {
    const { data } = await supabase
      .from("mass_dispatch_logs")
      .select("*")
      .eq("campaign_id", campaignId)
      .order("created_at");
    setDispatchLogs((data as DispatchLog[]) || []);
    setCurrentCampaignId(campaignId);
    setTab("execution");
  }

  // ── Progress calculation ──
  useEffect(() => {
    if (recipients.length === 0) return;
    const completed = dispatchLogs.filter((l) => l.status !== "pending").length;
    setProgress((completed / recipients.length) * 100);
  }, [dispatchLogs, recipients.length]);

  const sentLogs = dispatchLogs.filter((l) => l.status === "sent");
  const failedLogs = dispatchLogs.filter((l) => l.status === "failed");
  const blockedLogs = dispatchLogs.filter((l) => l.status === "blocked");

  const stages = [
    { value: "novo", label: "Novo" },
    { value: "contato_inicial", label: "Contato Inicial" },
    { value: "negociacao", label: "Negociação" },
    { value: "promessa", label: "Promessa" },
    { value: "acordo", label: "Acordo" },
    { value: "inadimplente", label: "Inadimplente" },
  ];

  return (
    <AppLayout>
      <div className="space-y-6 p-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Disparo em Massa</h1>
            <p className="text-sm text-muted-foreground">Envie mensagens via WhatsApp para devedores em lote</p>
          </div>
          <Badge variant="outline" className="gap-1">
            <MessageSquare className="h-3 w-3" />
            Z-API WhatsApp
          </Badge>
        </div>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="config" className="gap-1">
              <Filter className="h-4 w-4" /> Configuração
            </TabsTrigger>
            <TabsTrigger value="execution" className="gap-1">
              <Play className="h-4 w-4" /> Execução
            </TabsTrigger>
            <TabsTrigger value="history" className="gap-1">
              <History className="h-4 w-4" /> Histórico
            </TabsTrigger>
          </TabsList>

          {/* ── CONFIG TAB ── */}
          <TabsContent value="config" className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Filters */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Filtros</CardTitle>
                  <CardDescription>Selecione os devedores para o disparo</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <Label>Carteira *</Label>
                    <Select value={portfolioId} onValueChange={setPortfolioId}>
                      <SelectTrigger>
                        <SelectValue placeholder="Selecione a carteira" />
                      </SelectTrigger>
                      <SelectContent>
                        {portfolios.map((p) => (
                          <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Estágio</Label>
                    <Select
                      value={stageFilter || MASS_DISPATCH_ALL_STAGES}
                      onValueChange={(v) => setStageFilter(v === MASS_DISPATCH_ALL_STAGES ? "" : v)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Todos os estágios" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={MASS_DISPATCH_ALL_STAGES}>Todos</SelectItem>
                        {stages.map((s) => (
                          <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label>Dias atraso mín.</Label>
                      <Input type="number" value={minDays} onChange={(e) => setMinDays(e.target.value)} placeholder="0" />
                    </div>
                    <div>
                      <Label>Dias atraso máx.</Label>
                      <Input type="number" value={maxDays} onChange={(e) => setMaxDays(e.target.value)} placeholder="999" />
                    </div>
                  </div>
                  <div>
                    <Label>Score mínimo</Label>
                    <Input type="number" value={minScore} onChange={(e) => setMinScore(e.target.value)} placeholder="0" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label>Limite diário</Label>
                      <Input type="number" value={dailyLimit} onChange={(e) => setDailyLimit(e.target.value)} />
                    </div>
                    <div>
                      <Label>Intervalo (seg)</Label>
                      <Input type="number" value={intervalSeconds} onChange={(e) => setIntervalSeconds(e.target.value)} />
                    </div>
                  </div>
                  <Button onClick={loadRecipients} disabled={loadingRecipients} className="w-full">
                    {loadingRecipients ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Users className="h-4 w-4 mr-2" />}
                    Buscar Devedores
                  </Button>
                  {recipients.length > 0 && (
                    <div className="rounded-lg bg-primary/10 p-3 text-center">
                      <span className="font-semibold text-primary">{recipients.length}</span>
                      <span className="text-sm text-muted-foreground ml-1">devedores serão contactados</span>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Template */}
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="text-lg">Mensagem</CardTitle>
                      <CardDescription>Escolha ou crie um template</CardDescription>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => setShowNewTemplate(true)}>
                      <Plus className="h-4 w-4 mr-1" /> Novo
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <Label>Template</Label>
                    <Select value={selectedTemplateId} onValueChange={setSelectedTemplateId}>
                      <SelectTrigger>
                        <SelectValue placeholder="Selecione um template" />
                      </SelectTrigger>
                      <SelectContent>
                        {templates.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Conteúdo da mensagem</Label>
                    <Textarea
                      value={messageContent}
                      onChange={(e) => setMessageContent(e.target.value)}
                      rows={5}
                      placeholder="Use {nome}, {valor}, {dias} como variáveis"
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      Variáveis: {"{nome}"} = primeiro nome, {"{valor}"} = valor da dívida, {"{dias}"} = dias de atraso
                    </p>
                  </div>
                  {messageContent && recipients.length > 0 && (
                    <div>
                      <Label className="text-xs">Preview</Label>
                      <div className="rounded-lg bg-muted p-3 text-sm">
                        {previewMessage(recipients[0].debtors, recipients[0].total_debt, recipients[0].days_overdue)}
                      </div>
                    </div>
                  )}

                  <Separator />

                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <AlertTriangle className="h-3 w-3" />
                    <span>Envio apenas entre 8h e 20h • Opt-out verificado • Blacklist verificada</span>
                  </div>

                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      className="flex-1"
                      disabled={recipients.length === 0}
                      onClick={() => setShowReview(true)}
                    >
                      <Eye className="h-4 w-4 mr-1" /> Revisar ({recipients.length})
                    </Button>
                    <Button
                      className="flex-1"
                      disabled={recipients.length === 0 || !messageContent || isRunning}
                      onClick={() => setShowReview(true)}
                    >
                      <Send className="h-4 w-4 mr-1" /> Disparar
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* ── EXECUTION TAB ── */}
          <TabsContent value="execution" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Progresso do Disparo</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <Progress value={progress} className="h-3" />
                <div className="grid grid-cols-4 gap-4 text-center">
                  <div>
                    <div className="text-2xl font-bold text-foreground">{recipients.length || dispatchLogs.length}</div>
                    <div className="text-xs text-muted-foreground">Total</div>
                  </div>
                  <div>
                    <div className="text-2xl font-bold text-green-600">{sentLogs.length}</div>
                    <div className="text-xs text-muted-foreground flex items-center justify-center gap-1">
                      <CheckCircle className="h-3 w-3" /> Enviados
                    </div>
                  </div>
                  <div>
                    <div className="text-2xl font-bold text-destructive">{failedLogs.length}</div>
                    <div className="text-xs text-muted-foreground flex items-center justify-center gap-1">
                      <XCircle className="h-3 w-3" /> Falhas
                    </div>
                  </div>
                  <div>
                    <div className="text-2xl font-bold text-amber-600">{blockedLogs.length}</div>
                    <div className="text-xs text-muted-foreground flex items-center justify-center gap-1">
                      <Ban className="h-3 w-3" /> Bloqueados
                    </div>
                  </div>
                </div>

                {isRunning && (
                  <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Enviando mensagens...
                  </div>
                )}

                <ScrollArea className="h-[400px]">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Telefone</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Motivo</TableHead>
                        <TableHead>Horário</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {dispatchLogs.map((log) => (
                        <TableRow key={log.id}>
                          <TableCell className="font-mono text-sm">{log.phone || "—"}</TableCell>
                          <TableCell>
                            <Badge
                              variant={log.status === "sent" ? "default" : log.status === "failed" ? "destructive" : "secondary"}
                            >
                              {log.status === "sent" && <CheckCircle className="h-3 w-3 mr-1" />}
                              {log.status === "failed" && <XCircle className="h-3 w-3 mr-1" />}
                              {log.status === "blocked" && <Ban className="h-3 w-3 mr-1" />}
                              {log.status === "pending" && <Clock className="h-3 w-3 mr-1" />}
                              {log.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">{log.failure_reason || "—"}</TableCell>
                          <TableCell className="text-xs">
                            {log.sent_at ? new Date(log.sent_at).toLocaleTimeString("pt-BR") : "—"}
                          </TableCell>
                        </TableRow>
                      ))}
                      {dispatchLogs.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={4} className="text-center text-muted-foreground py-8">
                            Nenhum disparo em andamento
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </ScrollArea>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── HISTORY TAB ── */}
          <TabsContent value="history" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Histórico de Campanhas</CardTitle>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Data</TableHead>
                      <TableHead>Nome</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Total</TableHead>
                      <TableHead>Enviados</TableHead>
                      <TableHead>Falhas</TableHead>
                      <TableHead>Bloqueados</TableHead>
                      <TableHead>Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {campaigns.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="text-sm">
                          {new Date(c.created_at).toLocaleDateString("pt-BR")}
                        </TableCell>
                        <TableCell className="font-medium">{c.name || "—"}</TableCell>
                        <TableCell>
                          <Badge variant={c.status === "completed" ? "default" : c.status === "running" ? "secondary" : "outline"}>
                            {c.status}
                          </Badge>
                        </TableCell>
                        <TableCell>{c.total_recipients}</TableCell>
                        <TableCell className="text-green-600">{c.sent_count}</TableCell>
                        <TableCell className="text-destructive">{c.failed_count}</TableCell>
                        <TableCell className="text-amber-600">{c.blocked_count}</TableCell>
                        <TableCell>
                          <Button variant="ghost" size="sm" onClick={() => loadCampaignLogs(c.id)}>
                            <Eye className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                    {campaigns.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={8} className="text-center text-muted-foreground py-8">
                          Nenhuma campanha realizada
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* ── Review Dialog ── */}
        <Dialog open={showReview} onOpenChange={setShowReview}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Revisar Disparo</DialogTitle>
              <DialogDescription>
                {recipients.length} destinatários serão contactados via WhatsApp
              </DialogDescription>
            </DialogHeader>
            <ScrollArea className="h-[400px]">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nome</TableHead>
                    <TableHead>Telefone</TableHead>
                    <TableHead>Preview</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recipients.slice(0, 50).map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium">{r.debtors?.name}</TableCell>
                      <TableCell className="font-mono text-sm">{r.debtors?.phone || "—"}</TableCell>
                      <TableCell className="text-xs text-muted-foreground max-w-[200px] truncate">
                        {previewMessage(r.debtors, r.total_debt, r.days_overdue)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {recipients.length > 50 && (
                <p className="text-xs text-muted-foreground text-center py-2">
                  ... e mais {recipients.length - 50} destinatários
                </p>
              )}
            </ScrollArea>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowReview(false)}>Cancelar</Button>
              <Button
                onClick={() => {
                  setShowReview(false);
                  startDispatch();
                }}
                disabled={isRunning}
              >
                <Send className="h-4 w-4 mr-1" />
                Confirmar e Disparar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* ── New Template Dialog ── */}
        <Dialog open={showNewTemplate} onOpenChange={setShowNewTemplate}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Novo Template</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <Label>Nome</Label>
                <Input value={newTemplateName} onChange={(e) => setNewTemplateName(e.target.value)} placeholder="Ex: Follow-up" />
              </div>
              <div>
                <Label>Conteúdo</Label>
                <Textarea
                  value={newTemplateContent}
                  onChange={(e) => setNewTemplateContent(e.target.value)}
                  rows={4}
                  placeholder="Use {nome}, {valor}, {dias}"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowNewTemplate(false)}>Cancelar</Button>
              <Button onClick={handleCreateTemplate}>Salvar</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}
