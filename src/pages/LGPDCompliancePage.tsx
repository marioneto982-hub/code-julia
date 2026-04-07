import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Shield, Download, AlertTriangle, Eye } from "lucide-react";

const mockRequests = [
  { id: "1", name: "João da Silva", document: "123.456.789-00", requestedAt: "2026-03-20", status: "pending", hasActiveDept: true },
  { id: "2", name: "Maria Santos", document: "987.654.321-00", requestedAt: "2026-03-18", status: "pending", hasActiveDept: false },
  { id: "3", name: "Carlos Oliveira", document: "456.789.123-00", requestedAt: "2026-03-15", status: "processed", hasActiveDept: false },
];

export default function LGPDCompliancePage() {
  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Conformidade LGPD</h1>
          <p className="text-sm text-muted-foreground mt-1">Gestão de dados pessoais — Lei 13.709/2018</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[
            { label: "Solicitações Pendentes", value: "2", variant: "warning" as const },
            { label: "Processadas (30d)", value: "5", variant: "default" as const },
            { label: "Devedores com Retenção Legal", value: "1.247", variant: "default" as const },
            { label: "Dados Exportados (30d)", value: "3", variant: "default" as const },
          ].map(m => (
            <Card key={m.label}>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground uppercase tracking-wider">{m.label}</p>
                <p className="text-2xl font-semibold mt-1">{m.value}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="text-base flex items-center gap-2">
              <Shield className="h-4 w-4" />
              Solicitações de Exclusão de Dados
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Devedor</TableHead>
                  <TableHead>CPF/CNPJ</TableHead>
                  <TableHead>Solicitado em</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Retenção Legal</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {mockRequests.map(r => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium text-sm">{r.name}</TableCell>
                    <TableCell className="text-sm font-mono text-muted-foreground">{r.document}</TableCell>
                    <TableCell className="text-sm">{r.requestedAt}</TableCell>
                    <TableCell>
                      <Badge variant={r.status === "pending" ? "destructive" : "secondary"} className="text-xs">
                        {r.status === "pending" ? "Pendente" : "Processada"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {r.hasActiveDept ? (
                        <span className="flex items-center gap-1 text-xs text-amber-600">
                          <AlertTriangle className="h-3 w-3" /> Dívida ativa
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">Sem impedimento</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex gap-1 justify-end">
                        <Button variant="ghost" size="sm" className="h-7 gap-1">
                          <Eye className="h-3 w-3" /> Analisar
                        </Button>
                        <Button variant="ghost" size="sm" className="h-7 gap-1">
                          <Download className="h-3 w-3" /> Exportar
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Base Legal para Retenção</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground space-y-2">
            <p>• <strong>Obrigação legal</strong> — Dados mantidos para cumprimento de obrigações legais e regulatórias</p>
            <p>• <strong>Execução contratual</strong> — Dados necessários para execução de contratos de cobrança</p>
            <p>• <strong>Interesse legítimo</strong> — Recuperação de crédito como interesse legítimo documentado</p>
            <p>• <strong>Consentimento</strong> — Dados coletados mediante consentimento explícito do titular</p>
            <p className="pt-2 text-xs">Dívidas ativas constituem base legal para retenção de dados conforme Art. 7°, II e V da LGPD.</p>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
