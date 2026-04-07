import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Shield, FileText, CreditCard, Clock } from "lucide-react";

export default function DebtorPortalPage() {
  const [step, setStep] = useState<"login" | "summary" | "agreement">("login");
  const [cpfCnpj, setCpfCnpj] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [debtorInfo, setDebtorInfo] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const formatCpfCnpj = (value: string) => {
    const digits = value.replace(/\D/g, "");
    if (digits.length <= 11) {
      return digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
    }
    return digits.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  };

  const handleLogin = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/portal-authenticate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
          body: JSON.stringify({ cpf_cnpj: cpfCnpj, verification_data: birthDate }),
        }
      );
      const data = await response.json();
      if (!response.ok) { setError(data.error || "Erro na verificação"); return; }
      setSessionToken(data.session_token);
      setDebtorInfo(data.debtor);
      setStep("summary");
    } catch {
      setError("Erro de conexão. Tente novamente.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-background to-muted/30">
      {/* Header */}
      <header className="h-14 border-b bg-background/95 backdrop-blur flex items-center px-6">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-primary to-primary/70 flex items-center justify-center">
            <span className="text-primary-foreground font-semibold text-sm">R</span>
          </div>
          <h1 className="text-sm font-semibold text-foreground">Portal do Devedor</h1>
        </div>
      </header>

      <main className="max-w-lg mx-auto p-6 mt-8">
        {step === "login" && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2"><Shield className="h-5 w-5 text-primary" /> Consulte sua situação</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="p-3 rounded-md bg-muted/50 text-sm text-muted-foreground">
                <strong>Aviso LGPD:</strong> Seus dados pessoais são tratados conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018).
                A consulta abaixo é protegida e seus dados são exibidos de forma mascarada.
              </div>
              <div>
                <Label>CPF ou CNPJ</Label>
                <Input
                  placeholder="000.000.000-00"
                  value={cpfCnpj}
                  onChange={(e) => setCpfCnpj(formatCpfCnpj(e.target.value))}
                  maxLength={18}
                />
              </div>
              <div>
                <Label>Data de nascimento (PF) ou abertura (PJ)</Label>
                <Input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
              </div>
              {error && <p className="text-sm text-destructive">{error}</p>}
              <Button onClick={handleLogin} disabled={loading || !cpfCnpj || !birthDate} className="w-full">
                {loading ? "Verificando..." : "Consultar minha situação"}
              </Button>
            </CardContent>
          </Card>
        )}

        {step === "summary" && debtorInfo && (
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Olá, {debtorInfo.masked_name}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  Você possui débito(s) em processo de negociação. Confira abaixo as opções disponíveis.
                </p>
                <div className="flex gap-3">
                  <Button variant="outline" className="flex-1" onClick={() => setStep("agreement")}>
                    <FileText className="h-4 w-4 mr-1" /> Ver detalhes
                  </Button>
                  <Button className="flex-1">
                    <CreditCard className="h-4 w-4 mr-1" /> Falar com atendente
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-4 text-center text-sm text-muted-foreground">
                <Clock className="h-5 w-5 mx-auto mb-2 text-muted-foreground" />
                Sua sessão expira em 30 minutos por segurança.
              </CardContent>
            </Card>
          </div>
        )}

        {step === "agreement" && (
          <div className="space-y-4">
            <Card>
              <CardHeader><CardTitle className="text-lg">Detalhes da Negociação</CardTitle></CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground mb-4">
                  Caso existam propostas disponíveis, elas serão exibidas aqui.
                  Entre em contato com nosso atendimento para mais informações.
                </p>
                <Button variant="outline" onClick={() => setStep("summary")}>Voltar</Button>
              </CardContent>
            </Card>
          </div>
        )}
      </main>

      <footer className="text-center py-6 text-xs text-muted-foreground">
        Portal seguro — Dados protegidos pela LGPD (Lei 13.709/2018)
      </footer>
    </div>
  );
}
