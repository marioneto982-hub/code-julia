import { useState, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, ArrowRight, FileText, CheckCircle } from 'lucide-react';
import {
  useDocTemplates, useDocTemplateCurrentVersion, useGenerateDocument,
  DOC_TYPE_LABELS, DOC_TYPE_COLORS, DYNAMIC_VARIABLE_GROUPS,
} from '@/hooks/useDocuments';
import { sanitizeHtml } from '@/lib/sanitize';

export default function DocumentGenerationPage() {
  const [searchParams] = useSearchParams();
  const caseId = searchParams.get('case_id') || '';
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [agreementId, setAgreementId] = useState('');
  const [manualVars, setManualVars] = useState<Record<string, string>>({});

  const { data: templates = [], isLoading: tLoading } = useDocTemplates();
  const { data: currentVersion } = useDocTemplateCurrentVersion(selectedTemplateId || undefined);
  const generateDoc = useGenerateDocument();
  const [result, setResult] = useState<any>(null);

  const filteredTemplates = templates.filter(t => t.status === 'active' && (typeFilter === 'all' || t.document_type === typeFilter));
  const selectedTemplate = templates.find(t => t.id === selectedTemplateId);

  const previewHtml = useMemo(() => {
    if (!currentVersion) return '';
    const exampleData: Record<string, string> = {
      'devedor.nome': 'João da Silva Santos', 'devedor.cpf_cnpj': '123.456.789-00',
      'divida.valor_original': 'R$ 15.000,00', 'divida.saldo_atual': 'R$ 18.500,00',
      'sistema.data_geracao': new Date().toLocaleDateString('pt-BR'),
      ...manualVars,
    };
    const sub = (text: string) => text.replace(/\{\{([^}]+)\}\}/g, (_, key) => {
      const k = key.trim();
      return manualVars[k] || exampleData[k] || `<span style="background:#fef3c7;padding:0 2px">[${k}]</span>`;
    });
    return `${sub(currentVersion.header_html || '')}${sub(currentVersion.content_html)}${sub(currentVersion.footer_html || '')}`;
  }, [currentVersion, manualVars]);

  const handleGenerate = async () => {
    const res = await generateDoc.mutateAsync({
      template_id: selectedTemplateId,
      case_id: caseId,
      agreement_id: agreementId || undefined,
      manual_variables: Object.keys(manualVars).length > 0 ? manualVars : undefined,
    });
    setResult(res);
    setStep(4);
  };

  if (!caseId) {
    return (
      <AppLayout>
        <Card><CardContent className="p-12 text-center">
          <p className="text-sm text-muted-foreground">Parâmetro case_id é obrigatório na URL</p>
          <Button variant="outline" className="mt-4" onClick={() => navigate('/cases')}>Ir para Casos</Button>
        </CardContent></Card>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate(-1)}><ArrowLeft className="h-4 w-4" /></Button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Gerar Documento</h1>
            <p className="text-sm text-muted-foreground">Passo {step} de 4</p>
          </div>
        </div>

        {/* Progress */}
        <div className="flex gap-2">
          {['Template', 'Contexto', 'Preview', 'Resultado'].map((label, i) => (
            <div key={i} className={`flex-1 h-1.5 rounded-full ${i + 1 <= step ? 'bg-primary' : 'bg-muted'}`} />
          ))}
        </div>

        {step === 1 && (
          <div className="space-y-4">
            <div className="flex gap-3">
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger className="w-[200px]"><SelectValue placeholder="Tipo" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os tipos</SelectItem>
                  {Object.entries(DOC_TYPE_LABELS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {tLoading ? <Skeleton className="h-48" /> : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredTemplates.map(t => (
                  <Card key={t.id} className={`cursor-pointer transition-all ${selectedTemplateId === t.id ? 'ring-2 ring-primary' : 'hover:shadow-md'}`} onClick={() => setSelectedTemplateId(t.id)}>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm">{t.name}</CardTitle>
                      <Badge variant="outline" className={`text-[10px] w-fit ${DOC_TYPE_COLORS[t.document_type]}`}>{DOC_TYPE_LABELS[t.document_type]}</Badge>
                    </CardHeader>
                    <CardContent className="pt-0">
                      {t.description && <p className="text-xs text-muted-foreground line-clamp-2">{t.description}</p>}
                      <div className="flex gap-1 mt-2">
                        {t.is_default && <Badge variant="secondary" className="text-[10px]">Padrão</Badge>}
                        {t.requires_approval && <Badge variant="secondary" className="text-[10px]">Aprovação</Badge>}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
            <div className="flex justify-end">
              <Button disabled={!selectedTemplateId} onClick={() => setStep(2)}>Próximo <ArrowRight className="h-4 w-4 ml-2" /></Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm">Vínculo e Contexto</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <p className="text-xs text-muted-foreground">Caso: {caseId}</p>
                <div>
                  <Label className="text-xs">ID do Acordo (opcional)</Label>
                  <Input value={agreementId} onChange={e => setAgreementId(e.target.value)} placeholder="UUID do acordo, se aplicável" />
                </div>
              </CardContent>
            </Card>

            {currentVersion && currentVersion.variables_used?.length > 0 && (
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-sm">Variáveis manuais</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  <p className="text-xs text-muted-foreground">Preencha variáveis sem fonte automática:</p>
                  {currentVersion.variables_used.filter(v => !['devedor.', 'divida.', 'sistema.'].some(p => v.startsWith(p))).map(v => (
                    <div key={v}>
                      <Label className="text-xs">{`{{${v}}}`}</Label>
                      <Input value={manualVars[v] || ''} onChange={e => setManualVars(prev => ({ ...prev, [v]: e.target.value }))} placeholder={v} />
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(1)}><ArrowLeft className="h-4 w-4 mr-2" />Voltar</Button>
              <Button onClick={() => setStep(3)}>Próximo <ArrowRight className="h-4 w-4 ml-2" /></Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm">Preview do Documento</CardTitle></CardHeader>
              <CardContent>
                <div className="border rounded-md p-6 bg-white min-h-[300px]" style={{ fontFamily: '"Times New Roman", serif' }} dangerouslySetInnerHTML={{ __html: sanitizeHtml(previewHtml) }} />
              </CardContent>
            </Card>
            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(2)}><ArrowLeft className="h-4 w-4 mr-2" />Voltar</Button>
              <Button onClick={handleGenerate} disabled={generateDoc.isPending}>
                <FileText className="h-4 w-4 mr-2" />{generateDoc.isPending ? 'Gerando...' : 'Gerar Documento'}
              </Button>
            </div>
          </div>
        )}

        {step === 4 && (
          <Card>
            <CardContent className="p-12 text-center">
              <CheckCircle className="h-12 w-12 text-green-600 mx-auto mb-4" />
              <h3 className="text-lg font-semibold mb-2">Documento Gerado</h3>
              {result?.document && (
                <p className="text-sm text-muted-foreground mb-4">Número: <strong>{result.document.document_number}</strong></p>
              )}
              {selectedTemplate?.requires_approval && (
                <Badge variant="outline" className="bg-amber-100 text-amber-800 mb-4">Aguardando aprovação</Badge>
              )}
              <div className="flex gap-3 justify-center mt-4">
                <Button variant="outline" onClick={() => navigate(-1)}>Voltar ao caso</Button>
                <Button onClick={() => navigate('/documents/history')}>Ver documentos</Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </AppLayout>
  );
}
