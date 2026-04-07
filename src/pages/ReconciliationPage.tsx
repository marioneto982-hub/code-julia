import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Upload, CheckCircle, AlertTriangle, XCircle, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";

export default function ReconciliationPage() {
  const { profile } = useAuth();
  const [fileContent, setFileContent] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [fileType, setFileType] = useState("csv_custom");
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [items, setItems] = useState<any[]>([]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => setFileContent(ev.target?.result as string);
    reader.readAsText(file);
  };

  const processFile = async () => {
    if (!fileContent || !profile?.tenant_id) return;
    setProcessing(true);
    try {
      const { data, error } = await supabase.functions.invoke("parse-bank-file", {
        body: { file_content: fileContent, file_type: fileType, file_name: fileName, company_id: profile.tenant_id },
      });
      if (error) throw error;
      setResult(data);
      // Fetch items
      if (data.batch_id) {
        const { data: batchItems } = await supabase.from("bank_reconciliation_items").select("*").eq("batch_id", data.batch_id);
        setItems(batchItems || []);
      }
      toast.success("Arquivo processado com sucesso");
    } catch (err: any) {
      toast.error(err.message || "Erro ao processar arquivo");
    }
    setProcessing(false);
  };

  const matched = items.filter((i) => i.match_status === "matched");
  const divergent = items.filter((i) => i.match_status === "divergent_value");
  const unmatched = items.filter((i) => i.match_status === "unmatched");

  return (
    <AppLayout>
      <div className="p-6 space-y-6">
        <div className="flex items-center gap-3">
          <FileSpreadsheet className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold text-foreground">Conciliação Bancária</h1>
        </div>

        {!result ? (
          <Card>
            <CardHeader><CardTitle className="text-base">Upload de Arquivo de Retorno</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div><Label>Tipo de arquivo</Label>
                <Select value={fileType} onValueChange={setFileType}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cnab240">CNAB 240</SelectItem>
                    <SelectItem value="cnab400">CNAB 400</SelectItem>
                    <SelectItem value="csv_custom">CSV (referência;valor;data)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Arquivo</Label>
                <Input type="file" accept=".txt,.csv,.ret,.rem" onChange={handleFileUpload} />
              </div>
              <Button onClick={processFile} disabled={!fileContent || processing}>
                <Upload className="h-4 w-4 mr-1" /> {processing ? "Processando..." : "Processar Arquivo"}
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <Card><CardContent className="pt-4"><div className="text-sm text-muted-foreground">Total registros</div><div className="text-2xl font-bold">{result.total_records}</div></CardContent></Card>
              <Card className="border-green-200"><CardContent className="pt-4"><div className="flex items-center gap-1 text-sm text-green-600"><CheckCircle className="h-4 w-4" /> Conciliados</div><div className="text-2xl font-bold text-green-600">{result.matched}</div></CardContent></Card>
              <Card className="border-yellow-200"><CardContent className="pt-4"><div className="flex items-center gap-1 text-sm text-yellow-600"><AlertTriangle className="h-4 w-4" /> Divergências</div><div className="text-2xl font-bold text-yellow-600">{result.divergent}</div></CardContent></Card>
              <Card className="border-red-200"><CardContent className="pt-4"><div className="flex items-center gap-1 text-sm text-destructive"><XCircle className="h-4 w-4" /> Não encontrados</div><div className="text-2xl font-bold text-destructive">{result.unmatched}</div></CardContent></Card>
            </div>

            <Tabs defaultValue="matched">
              <TabsList>
                <TabsTrigger value="matched">Conciliados ({matched.length})</TabsTrigger>
                <TabsTrigger value="divergent">Divergências ({divergent.length})</TabsTrigger>
                <TabsTrigger value="unmatched">Não encontrados ({unmatched.length})</TabsTrigger>
              </TabsList>

              {[
                { key: "matched", data: matched },
                { key: "divergent", data: divergent },
                { key: "unmatched", data: unmatched },
              ].map(({ key, data }) => (
                <TabsContent key={key} value={key}>
                  <Card><CardContent className="pt-4">
                    {data.length === 0 ? <div className="text-center py-8 text-muted-foreground">Nenhum registro</div> : (
                      <Table>
                        <TableHeader><TableRow>
                          <TableHead>Referência</TableHead>
                          <TableHead className="text-right">Valor Banco</TableHead>
                          <TableHead className="text-right">Valor Sistema</TableHead>
                          <TableHead className="text-right">Diferença</TableHead>
                          <TableHead>Data</TableHead>
                          <TableHead>Status</TableHead>
                        </TableRow></TableHeader>
                        <TableBody>
                          {data.map((item: any) => (
                            <TableRow key={item.id}>
                              <TableCell className="font-mono text-sm">{item.bank_reference}</TableCell>
                              <TableCell className="text-right">R$ {Number(item.bank_paid_value).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</TableCell>
                              <TableCell className="text-right">{item.system_expected_value ? `R$ ${Number(item.system_expected_value).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : "—"}</TableCell>
                              <TableCell className="text-right">{item.value_difference ? `R$ ${Number(item.value_difference).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : "—"}</TableCell>
                              <TableCell>{item.bank_paid_date}</TableCell>
                              <TableCell>
                                <Badge variant={key === "matched" ? "default" : key === "divergent" ? "secondary" : "destructive"}>
                                  {key === "matched" ? "Conciliado" : key === "divergent" ? "Divergente" : "Não encontrado"}
                                </Badge>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    )}
                  </CardContent></Card>
                </TabsContent>
              ))}
            </Tabs>

            <Button variant="outline" onClick={() => { setResult(null); setItems([]); setFileContent(null); }}>
              Nova conciliação
            </Button>
          </>
        )}
      </div>
    </AppLayout>
  );
}
