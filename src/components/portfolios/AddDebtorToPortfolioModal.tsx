import { useState, useCallback } from "react";
import { format, differenceInDays } from "date-fns";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { validateDocument, normalizePhone } from "@/lib/import-utils";
import {
  Search, UserPlus, Loader2, CheckCircle, AlertTriangle, CalendarIcon,
} from "lucide-react";

/* ── Formatting helpers ────────────────────────────────────── */

function formatCpfCnpj(value: string): string {
  const d = value.replace(/\D/g, "").slice(0, 11);
  return d
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}

function formatCurrency(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (!digits) return "";
  const num = parseInt(digits, 10) / 100;
  return num.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function parseCurrencyToNumber(value: string): number {
  const digits = value.replace(/\D/g, "");
  if (!digits) return 0;
  return parseInt(digits, 10) / 100;
}

function formatPhone(value: string): string {
  const d = value.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 10) {
    return d.replace(/(\d{2})(\d)/, "($1) $2").replace(/(\d{4})(\d)/, "$1-$2");
  }
  return d.replace(/(\d{2})(\d)/, "($1) $2").replace(/(\d{5})(\d)/, "$1-$2");
}

/* ── Props ─────────────────────────────────────────────────── */

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  portfolioId: string;
  tenantId: string;
  onSuccess: () => void;
}

/* ── Component ─────────────────────────────────────────────── */

export function AddDebtorToPortfolioModal({ open, onOpenChange, portfolioId, tenantId, onSuccess }: Props) {
  const { toast } = useToast();
  const { user } = useAuth();

  // ── Search tab state ──
  const [searchCpf, setSearchCpf] = useState("");
  const [searching, setSearching] = useState(false);
  const [foundDebtor, setFoundDebtor] = useState<any>(null);
  const [existingActiveCases, setExistingActiveCases] = useState<number>(0);
  const [searchDebtAmount, setSearchDebtAmount] = useState("");
  const [searchDebtTotalAmount, setSearchDebtTotalAmount] = useState("");
  const [searchDueDate, setSearchDueDate] = useState<Date | undefined>();

  // ── New debtor tab state ──
  const [newName, setNewName] = useState("");
  const [newCpf, setNewCpf] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newStreet, setNewStreet] = useState("");
  const [newCity, setNewCity] = useState("");
  const [newState, setNewState] = useState("");
  const [newCep, setNewCep] = useState("");
  const [newDebtAmount, setNewDebtAmount] = useState("");
  const [newDebtTotalAmount, setNewDebtTotalAmount] = useState("");
  const [newDueDate, setNewDueDate] = useState<Date | undefined>();
  const [newCpfValid, setNewCpfValid] = useState<boolean | null>(null);
  const [newDuplicate, setNewDuplicate] = useState<any>(null);

  const [saving, setSaving] = useState(false);

  // ── Reset on open/close ──
  const handleOpenChange = useCallback((o: boolean) => {
    if (!o) {
      setSearchCpf(""); setFoundDebtor(null); setExistingActiveCases(0);
      setSearchDebtAmount(""); setSearchDebtTotalAmount(""); setSearchDueDate(undefined);
      setNewName(""); setNewCpf(""); setNewPhone(""); setNewEmail("");
      setNewStreet(""); setNewCity(""); setNewState(""); setNewCep("");
      setNewDebtAmount(""); setNewDebtTotalAmount(""); setNewDueDate(undefined);
      setNewCpfValid(null); setNewDuplicate(null);
      setSaving(false);
    }
    onOpenChange(o);
  }, [onOpenChange]);

  /* ════════════════════════════════════════════════════════════
     SEARCH EXISTING DEBTOR
     ════════════════════════════════════════════════════════════ */

  async function handleSearch() {
    const cleaned = searchCpf.replace(/\D/g, "");
    if (cleaned.length < 11) {
      toast({ title: "CPF incompleto", description: "Digite os 11 digitos do CPF.", variant: "destructive" });
      return;
    }
    setSearching(true);
    setFoundDebtor(null);
    // alreadyLinked state removed - using existingActiveCases instead
    try {
      const { data: debtor } = await supabase
        .from("debtors")
        .select("id, name, document_number, phone_primary")
        .eq("document_number", cleaned)
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .maybeSingle();

      if (!debtor) {
        toast({ title: "Devedor nao encontrado", description: "Nenhum devedor com este CPF. Use a aba 'Cadastrar novo'." });
        return;
      }

      setFoundDebtor(debtor);

      // Count active cases in this portfolio (informational, not blocking)
      const { count } = await supabase
        .from("collection_cases")
        .select("id", { count: "exact", head: true })
        .eq("debtor_id", debtor.id)
        .eq("portfolio_id", portfolioId)
        .eq("tenant_id", tenantId)
        .is("deleted_at", null);

      setExistingActiveCases(count ?? 0);
    } catch (err) {
      toast({ title: "Erro na busca", description: String(err), variant: "destructive" });
    } finally {
      setSearching(false);
    }
  }

  async function handleLinkExisting() {
    if (!foundDebtor || !searchDueDate) return;
    const debtAmount = parseCurrencyToNumber(searchDebtAmount);
    if (debtAmount <= 0) {
      toast({ title: "Valor invalido", description: "Informe o valor da divida.", variant: "destructive" });
      return;
    }
    const totalAmount = parseCurrencyToNumber(searchDebtTotalAmount) || debtAmount;

    setSaving(true);
    try {
      const dueStr = format(searchDueDate, "yyyy-MM-dd");
      const overdue = Math.max(0, differenceInDays(new Date(), searchDueDate));

      // Block only exact duplicate: same debtor + portfolio + amount + due date + active
      const { data: exactDup } = await supabase
        .from("debts")
        .select("id")
        .eq("debtor_id", foundDebtor.id)
        .eq("portfolio_id", portfolioId)
        .eq("tenant_id", tenantId)
        .eq("original_amount", debtAmount)
        .eq("due_date", dueStr)
        .is("deleted_at", null)
        .maybeSingle();
      if (exactDup) {
        toast({ title: "Divida duplicada", description: "Ja existe uma divida identica (mesmo valor e vencimento) para este devedor nesta carteira.", variant: "destructive" });
        setSaving(false);
        return;
      }

      // Create debt
      const { data: newDebt, error: debtErr } = await supabase.from("debts").insert({
        tenant_id: tenantId,
        debtor_id: foundDebtor.id,
        portfolio_id: portfolioId,
        original_amount: debtAmount,
        total_amount: totalAmount,
        due_date: dueStr,
        days_overdue: overdue,
        status: "aberta" as any,
      }).select("id").single();
      if (debtErr) throw debtErr;

      // Create case
      const { data: newCase, error: caseErr } = await supabase.from("collection_cases").insert({
        tenant_id: tenantId,
        debtor_id: foundDebtor.id,
        portfolio_id: portfolioId,
        stage: "novo" as any,
        priority: "media",
        total_original_value: debtAmount,
        total_current_balance: debtAmount,
        total_debt: debtAmount,
        debts_count: 1,
        overdue_days: overdue,
        created_by: user?.id || null,
      }).select("id").single();
      if (caseErr) throw caseErr;

      // Audit log
      await supabase.from("audit_logs").insert({
        tenant_id: tenantId,
        entity_type: "debtor",
        entity_id: foundDebtor.id,
        action: "debtor.linked_to_portfolio",
        action_description: `Devedor ${foundDebtor.name} vinculado manualmente a carteira. Case ${newCase.id} criado.`,
        user_id: user?.id,
        actor_type: "user",
        source: "portfolio_add_debtor",
        criticality: "low",
        debtor_id: foundDebtor.id,
        debtor_name: foundDebtor.name,
        case_id: newCase.id,
      }).then(() => {}, () => {});

      toast({ title: "Devedor vinculado", description: `Case criado para ${foundDebtor.name}.` });
      handleOpenChange(false);
      onSuccess();
    } catch (err: any) {
      toast({ title: "Erro ao vincular", description: err.message || String(err), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  /* ════════════════════════════════════════════════════════════
     CREATE NEW DEBTOR
     ════════════════════════════════════════════════════════════ */

  async function handleCpfBlur() {
    const cleaned = newCpf.replace(/\D/g, "");
    if (cleaned.length !== 11) { setNewCpfValid(null); setNewDuplicate(null); return; }
    const doc = validateDocument(cleaned);
    setNewCpfValid(doc.valid);
    if (!doc.valid) return;

    // Check for duplicate
    const { data } = await supabase
      .from("debtors")
      .select("id, name")
      .eq("document_number", cleaned)
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .maybeSingle();
    setNewDuplicate(data);
  }

  async function handleCreateNew() {
    if (!newName.trim() || !newDueDate) return;
    const cpfCleaned = newCpf.replace(/\D/g, "");
    const doc = validateDocument(cpfCleaned);
    if (!doc.valid) {
      toast({ title: "CPF invalido", variant: "destructive" });
      return;
    }
    const debtAmount = parseCurrencyToNumber(newDebtAmount);
    if (debtAmount <= 0) {
      toast({ title: "Valor invalido", description: "Informe o valor da divida.", variant: "destructive" });
      return;
    }
    const totalAmount = parseCurrencyToNumber(newDebtTotalAmount) || debtAmount;

    setSaving(true);
    try {
      const phone = newPhone ? normalizePhone(newPhone) : null;
      const dueStr = format(newDueDate, "yyyy-MM-dd");
      const overdue = Math.max(0, differenceInDays(new Date(), newDueDate));

      // Always check for duplicate inline (fixes race condition with onBlur)
      const { data: existingDebtor } = await supabase
        .from("debtors")
        .select("id, name")
        .eq("document_number", doc.cleaned)
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .maybeSingle();

      let debtorId: string;
      let debtorName: string;

      if (existingDebtor) {
        debtorId = existingDebtor.id;
        debtorName = existingDebtor.name;

        // Block only exact duplicate: same debtor + portfolio + amount + due date
        const { data: exactDup } = await supabase
          .from("debts")
          .select("id")
          .eq("debtor_id", debtorId)
          .eq("portfolio_id", portfolioId)
          .eq("tenant_id", tenantId)
          .eq("original_amount", debtAmount)
          .eq("due_date", dueStr)
          .is("deleted_at", null)
          .maybeSingle();
        if (exactDup) {
          toast({ title: "Divida duplicada", description: "Ja existe uma divida identica (mesmo valor e vencimento) para este devedor nesta carteira.", variant: "destructive" });
          setSaving(false);
          return;
        }
      } else {
        // Create new debtor
        const { data: newDebtor, error: debErr } = await supabase.from("debtors").insert({
          tenant_id: tenantId,
          name: newName.trim(),
          document_type: doc.type || "cpf",
          document_number: doc.cleaned,
          phone_primary: phone?.normalized || null,
          email: newEmail.trim().toLowerCase() || null,
          address_street: newStreet.trim() || null,
          address_city: newCity.trim() || null,
          address_state: newState.trim().toUpperCase() || null,
          address_zip: newCep.replace(/\D/g, "") || null,
        }).select("id").single();
        if (debErr) throw debErr;
        debtorId = newDebtor.id;
        debtorName = newName.trim();
      }

      // Create debt
      const { error: debtErr } = await supabase.from("debts").insert({
        tenant_id: tenantId,
        debtor_id: debtorId,
        portfolio_id: portfolioId,
        original_amount: debtAmount,
        total_amount: totalAmount,
        due_date: dueStr,
        days_overdue: overdue,
        status: "aberta" as any,
      });
      if (debtErr) throw debtErr;

      // Create case
      const { data: newCase, error: caseErr } = await supabase.from("collection_cases").insert({
        tenant_id: tenantId,
        debtor_id: debtorId,
        portfolio_id: portfolioId,
        stage: "novo" as any,
        priority: "media",
        total_original_value: debtAmount,
        total_current_balance: debtAmount,
        total_debt: debtAmount,
        debts_count: 1,
        overdue_days: overdue,
        created_by: user?.id || null,
      }).select("id").single();
      if (caseErr) throw caseErr;

      // Audit log
      await supabase.from("audit_logs").insert({
        tenant_id: tenantId,
        entity_type: "debtor",
        entity_id: debtorId,
        action: existingDebtor ? "debtor.linked_to_portfolio" : "debtor.created",
        action_description: `Devedor ${debtorName} ${existingDebtor ? "vinculado" : "cadastrado"} manualmente na carteira. Case ${newCase.id} criado.`,
        user_id: user?.id,
        actor_type: "user",
        source: "portfolio_add_debtor",
        criticality: "low",
        debtor_id: debtorId,
        debtor_name: debtorName,
        case_id: newCase.id,
      }).then(() => {}, () => {});

      toast({ title: existingDebtor ? "Devedor vinculado" : "Devedor cadastrado", description: `Case criado para ${debtorName}.` });
      handleOpenChange(false);
      onSuccess();
    } catch (err: any) {
      toast({ title: "Erro ao cadastrar", description: err.message || String(err), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  /* ════════════════════════════════════════════════════════════
     RENDER
     ════════════════════════════════════════════════════════════ */

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Adicionar devedor a carteira</DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="search" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="search" className="gap-1.5"><Search className="h-3.5 w-3.5" />Buscar existente</TabsTrigger>
            <TabsTrigger value="new" className="gap-1.5"><UserPlus className="h-3.5 w-3.5" />Cadastrar novo</TabsTrigger>
          </TabsList>

          {/* ── TAB: Search existing ── */}
          <TabsContent value="search" className="space-y-4 mt-4">
            <div className="flex gap-2">
              <div className="flex-1">
                <Label htmlFor="search-cpf">CPF do devedor</Label>
                <Input
                  id="search-cpf"
                  placeholder="000.000.000-00"
                  value={formatCpfCnpj(searchCpf)}
                  onChange={(e) => setSearchCpf(e.target.value.replace(/\D/g, ""))}
                  onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                />
              </div>
              <div className="flex items-end">
                <Button onClick={handleSearch} disabled={searching || searchCpf.replace(/\D/g, "").length < 11}>
                  {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                </Button>
              </div>
            </div>

            {foundDebtor && (
              <div className="space-y-3">
                <Alert>
                  <CheckCircle className="h-4 w-4 text-green-600" />
                  <AlertDescription>
                    <span className="font-medium">{foundDebtor.name}</span>
                    <span className="text-muted-foreground ml-2">
                      {foundDebtor.phone_primary || "Sem telefone"}
                    </span>
                  </AlertDescription>
                </Alert>

                {(() => {
                  return (
                  <>
                    {existingActiveCases > 0 && (
                      <Alert>
                        <AlertTriangle className="h-4 w-4 text-amber-600" />
                        <AlertDescription>
                          Este devedor ja possui {existingActiveCases} case{existingActiveCases > 1 ? "s" : ""} ativo{existingActiveCases > 1 ? "s" : ""} nesta carteira. Voce pode criar outro caso com divida diferente.
                        </AlertDescription>
                      </Alert>
                    )}
                    <Separator />
                    <p className="text-sm text-muted-foreground">Preencha os dados da divida para criar o case:</p>

                    <div className="space-y-2">
                      <Label>Valor da divida (R$) *</Label>
                      <Input
                        placeholder="0,00"
                        value={searchDebtAmount}
                        onChange={(e) => setSearchDebtAmount(formatCurrency(e.target.value))}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label className="flex items-center gap-1.5">
                        Valor atual com juros (R$)
                        <span className="text-xs text-muted-foreground font-normal" title="Valor cobrado do devedor incluindo juros e multas. Usado pela IA como ponto de partida da negociacao.">[?]</span>
                      </Label>
                      <Input
                        placeholder="0,00"
                        value={searchDebtTotalAmount}
                        onChange={(e) => setSearchDebtTotalAmount(formatCurrency(e.target.value))}
                      />
                      <p className="text-xs text-muted-foreground">Se vazio, sera igual ao valor principal.</p>
                    </div>

                    <div className="space-y-2">
                      <Label>Vencimento original *</Label>
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button variant="outline" className="w-full justify-start text-left font-normal">
                            <CalendarIcon className="mr-2 h-4 w-4" />
                            {searchDueDate ? format(searchDueDate, "dd/MM/yyyy") : "Selecionar data"}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar mode="single" selected={searchDueDate} onSelect={setSearchDueDate} />
                        </PopoverContent>
                      </Popover>
                    </div>

                    <Button
                      className="w-full"
                      disabled={saving || !searchDueDate || parseCurrencyToNumber(searchDebtAmount) <= 0}
                      onClick={handleLinkExisting}
                    >
                      {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                      Vincular e criar case
                    </Button>
                  </>
                  );
                })()}
              </div>
            )}
          </TabsContent>

          {/* ── TAB: Create new ── */}
          <TabsContent value="new" className="space-y-4 mt-4">
            <div className="space-y-2">
              <Label>Nome completo *</Label>
              <Input
                placeholder="Nome do devedor"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label>CPF *</Label>
              <div className="relative">
                <Input
                  placeholder="000.000.000-00"
                  value={formatCpfCnpj(newCpf)}
                  onChange={(e) => { setNewCpf(e.target.value.replace(/\D/g, "")); setNewCpfValid(null); setNewDuplicate(null); }}
                  onBlur={handleCpfBlur}
                />
                {newCpfValid === true && !newDuplicate && (
                  <CheckCircle className="absolute right-3 top-2.5 h-4 w-4 text-green-600" />
                )}
                {newCpfValid === false && (
                  <AlertTriangle className="absolute right-3 top-2.5 h-4 w-4 text-destructive" />
                )}
              </div>
              {newCpfValid === false && (
                <p className="text-xs text-destructive">CPF invalido.</p>
              )}
              {newDuplicate && (
                <Alert>
                  <AlertTriangle className="h-4 w-4" />
                  <AlertDescription>
                    CPF ja cadastrado: <span className="font-medium">{newDuplicate.name}</span>. Ao salvar, sera criado um case para este devedor existente.
                  </AlertDescription>
                </Alert>
              )}
            </div>

            <div className="space-y-2">
              <Label>Telefone</Label>
              <Input
                placeholder="(00) 90000-0000"
                value={formatPhone(newPhone)}
                onChange={(e) => setNewPhone(e.target.value.replace(/\D/g, ""))}
              />
            </div>

            <div className="space-y-2">
              <Label>E-mail</Label>
              <Input
                type="email"
                placeholder="email@exemplo.com"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label>Endereco</Label>
              <Input
                placeholder="Rua, numero, bairro"
                value={newStreet}
                onChange={(e) => setNewStreet(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-1 space-y-2">
                <Label>Cidade</Label>
                <Input
                  placeholder="Cidade"
                  value={newCity}
                  onChange={(e) => setNewCity(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label>UF</Label>
                <Input
                  placeholder="GO"
                  maxLength={2}
                  value={newState}
                  onChange={(e) => setNewState(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label>CEP</Label>
                <Input
                  placeholder="00000-000"
                  value={newCep}
                  onChange={(e) => setNewCep(e.target.value.replace(/\D/g, "").slice(0, 8))}
                />
              </div>
            </div>

            <Separator />

            <div className="space-y-2">
              <Label>Valor da divida (R$) *</Label>
              <Input
                placeholder="0,00"
                value={newDebtAmount}
                onChange={(e) => setNewDebtAmount(formatCurrency(e.target.value))}
              />
            </div>

            <div className="space-y-2">
              <Label className="flex items-center gap-1.5">
                Valor atual com juros (R$)
                <span className="text-xs text-muted-foreground font-normal" title="Valor cobrado do devedor incluindo juros e multas. Usado pela IA como ponto de partida da negociacao.">[?]</span>
              </Label>
              <Input
                placeholder="0,00"
                value={newDebtTotalAmount}
                onChange={(e) => setNewDebtTotalAmount(formatCurrency(e.target.value))}
              />
              <p className="text-xs text-muted-foreground">Se vazio, sera igual ao valor principal.</p>
            </div>

            <div className="space-y-2">
              <Label>Vencimento original *</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className="w-full justify-start text-left font-normal">
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {newDueDate ? format(newDueDate, "dd/MM/yyyy") : "Selecionar data"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar mode="single" selected={newDueDate} onSelect={setNewDueDate} />
                </PopoverContent>
              </Popover>
            </div>

            <Button
              className="w-full"
              disabled={
                saving ||
                !newName.trim() ||
                newCpf.replace(/\D/g, "").length !== 11 ||
                newCpfValid === false ||
                !newDueDate ||
                parseCurrencyToNumber(newDebtAmount) <= 0
              }
              onClick={handleCreateNew}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              {newDuplicate ? "Vincular devedor existente" : "Cadastrar e criar case"}
            </Button>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
