import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import type { CaseChargeType } from "@/hooks/useCaseCharges";
import {
  addCalendarDaysYmd,
  centsToAmountNumber,
  parseMoneyStringToCents,
  splitTotalCentsAcrossInstallments,
} from "@/hooks/useCaseCharges";
import { CASE_CHARGE_STATUS_INITIAL_LOCAL } from "@/lib/case-charges-state";

/** Intervalo fixo entre vencimentos do parcelado (dias corridos no calendário civil, não “mês civil”). */
const INSTALLMENT_STEP_DAYS = 30;

export interface NewCaseChargeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function NewCaseChargeModal({ open, onOpenChange }: NewCaseChargeModalProps) {
  const { profile } = useAuth();
  const tenantId = profile?.tenant_id ?? null;
  const queryClient = useQueryClient();

  const [debtorId, setDebtorId] = useState("");
  const [caseId, setCaseId] = useState("");
  const [agreementId, setAgreementId] = useState<string>("__none__");
  const [chargeKind, setChargeKind] = useState<"entry" | "single" | "installment">("single");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [installmentCount, setInstallmentCount] = useState("3");

  const { data: debtors = [] } = useQuery({
    queryKey: ["case-charges-debtors", tenantId],
    enabled: !!tenantId && open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("debtors")
        .select("id, name, document_number")
        .eq("tenant_id", tenantId!)
        .is("deleted_at", null)
        .order("name")
        .limit(400);
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: cases = [] } = useQuery({
    queryKey: ["case-charges-cases", tenantId, debtorId],
    enabled: !!tenantId && !!debtorId && open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("collection_cases")
        .select("id, stage")
        .eq("tenant_id", tenantId!)
        .eq("debtor_id", debtorId)
        .is("deleted_at", null);
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: agreements = [] } = useQuery({
    queryKey: ["case-charges-agreements", tenantId, caseId],
    enabled: !!tenantId && !!caseId && open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("signed_agreements")
        .select("id")
        .eq("tenant_id", tenantId!)
        .eq("caso_id", caseId);
      if (error) throw error;
      return data ?? [];
    },
  });

  useEffect(() => {
    if (!open) return;
    setDebtorId("");
    setCaseId("");
    setAgreementId("__none__");
    setChargeKind("single");
    setDescription("");
    setAmount("");
    setDueDate("");
    setInstallmentCount("3");
  }, [open]);

  useEffect(() => {
    setCaseId("");
    setAgreementId("__none__");
  }, [debtorId]);

  useEffect(() => {
    setAgreementId("__none__");
  }, [caseId]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId) throw new Error("Tenant não encontrado");
      if (!debtorId) throw new Error("Selecione o devedor");
      if (!caseId) throw new Error("Selecione o caso");
      if (!description.trim()) throw new Error("Descrição é obrigatória");
      if (!dueDate) throw new Error("Data de vencimento é obrigatória");

      if (!cases.some((c) => c.id === caseId)) {
        throw new Error("Caso inválido para este devedor");
      }

      const { data: caseRow, error: caseFetchErr } = await supabase
        .from("collection_cases")
        .select("debtor_id")
        .eq("id", caseId)
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .maybeSingle();
      if (caseFetchErr || !caseRow) throw new Error("Caso inválido ou indisponível");
      const resolvedDebtorId = caseRow.debtor_id as string;
      if (resolvedDebtorId !== debtorId) {
        throw new Error("Devedor e caso não conferem — selecione novamente.");
      }

      if (agreementId && agreementId !== "__none__") {
        const { data: agRow, error: agErr } = await supabase
          .from("signed_agreements")
          .select("id")
          .eq("id", agreementId)
          .eq("tenant_id", tenantId)
          .eq("caso_id", caseId)
          .maybeSingle();
        if (agErr || !agRow) throw new Error("Acordo não pertence a este caso.");
      }

      const agreement =
        agreementId && agreementId !== "__none__" ? agreementId : null;

      const base = {
        tenant_id: tenantId,
        case_id: caseId,
        debtor_id: resolvedDebtorId,
        agreement_id: agreement,
        description: description.trim(),
        status: CASE_CHARGE_STATUS_INITIAL_LOCAL,
        metadata: {} as Record<string, unknown>,
      };

      if (chargeKind === "installment") {
        const parsedTotal = parseMoneyStringToCents(amount);
        if (!parsedTotal.ok) throw new Error((parsedTotal as any).message);
        const n = Number.parseInt(installmentCount, 10);
        if (!Number.isFinite(n) || n < 2 || n > 120) {
          throw new Error("Informe de 2 a 120 parcelas.");
        }
        const installmentCents = splitTotalCentsAcrossInstallments(parsedTotal.cents, n);
        const sumCents = installmentCents.reduce((a, b) => a + b, 0);
        if (sumCents !== parsedTotal.cents) {
          throw new Error("Erro interno ao dividir o valor — tente novamente.");
        }
        const groupId = crypto.randomUUID();
        const rows = Array.from({ length: n }, (_, i) => ({
          ...base,
          charge_type: "installment" as CaseChargeType,
          installment_group_id: groupId,
          installment_number: i + 1,
          amount: centsToAmountNumber(installmentCents[i]!),
          due_date: addCalendarDaysYmd(dueDate, i * INSTALLMENT_STEP_DAYS),
          metadata: {
            local_batch: true,
            parcel_index: i + 1,
            parcel_total: n,
            interval_days: INSTALLMENT_STEP_DAYS,
            total_cents_input: parsedTotal.cents,
          },
        }));
        const { error } = await (supabase as any).from("case_charges").insert(rows);
        if (error) throw error;
        return rows.length;
      }

      const parsedAmount = parseMoneyStringToCents(amount);
      if (!parsedAmount.ok) throw new Error((parsedAmount as any).message);
      const amt = centsToAmountNumber(parsedAmount.cents);

      const chargeType: CaseChargeType = chargeKind === "entry" ? "entry" : "single";
      const row = {
        ...base,
        charge_type: chargeType,
        installment_number: null as number | null,
        installment_group_id: null as string | null,
        amount: amt,
        due_date: dueDate,
        metadata: { local_single: true },
      };
      const { error } = await (supabase as any).from("case_charges").insert(row);
      if (error) throw error;
      return 1;
    },
    onSuccess: (n) => {
      toast.success(n > 1 ? `${n} cobranças locais criadas` : "Cobrança local criada");
      queryClient.invalidateQueries({ queryKey: ["case-charges-list"] });
      queryClient.invalidateQueries({ queryKey: ["case-charges-summary"] });
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message || "Erro ao salvar"),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Nova cobrança (local)</DialogTitle>
          <DialogDescription>
            Registro na base interna com status Rascunho. Pendente, Gerada e Vencida (status) entram na etapa de integração;
            o atraso visível hoje nas métricas é por data de vencimento (calendário), não por mudança de status.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label>Devedor</Label>
            <Select value={debtorId || undefined} onValueChange={setDebtorId}>
              <SelectTrigger>
                <SelectValue placeholder="Selecione o devedor" />
              </SelectTrigger>
              <SelectContent>
                {debtors.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name} — {d.document_number}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Caso</Label>
            <Select value={caseId || undefined} onValueChange={setCaseId} disabled={!debtorId}>
              <SelectTrigger>
                <SelectValue placeholder={debtorId ? "Selecione o caso" : "Escolha o devedor primeiro"} />
              </SelectTrigger>
              <SelectContent>
                {cases.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.id.slice(0, 8)}… {c.stage ? `(${c.stage})` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Acordo (opcional)</Label>
            <Select value={agreementId} onValueChange={setAgreementId} disabled={!caseId}>
              <SelectTrigger>
                <SelectValue placeholder="Nenhum acordo vinculado" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">— Nenhum —</SelectItem>
                {agreements.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    Acordo {a.id.slice(0, 8)}…
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Tipo</Label>
            <Select
              value={chargeKind}
              onValueChange={(v) => setChargeKind(v as typeof chargeKind)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="entry">Entrada</SelectItem>
                <SelectItem value="single">Cobrança única</SelectItem>
                <SelectItem value="installment">Parcelado (valor total · várias linhas)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Descrição</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex.: Parcela 3 do acordo informal"
              rows={2}
            />
          </div>

          {chargeKind === "installment" ? (
            <>
              <p className="text-sm text-muted-foreground rounded-md border bg-muted/40 px-3 py-2">
                O valor total é dividido automaticamente em parcelas iguais (com ajuste de centavos). Cada vencimento após
                o primeiro ocorre a cada <strong>30 dias corridos</strong> (não é por mês civil).
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>Valor total</Label>
                  <Input
                    inputMode="decimal"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0,00"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Nº de parcelas</Label>
                  <Input
                    type="number"
                    min={2}
                    max={120}
                    value={installmentCount}
                    onChange={(e) => setInstallmentCount(e.target.value)}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label>1º vencimento</Label>
                <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>Valor</Label>
                  <Input
                    inputMode="decimal"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0,00"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Vencimento</Label>
                  <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                </div>
              </div>
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" type="button" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="button" disabled={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
            {saveMutation.isPending ? "Salvando…" : "Salvar localmente"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
