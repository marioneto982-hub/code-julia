import { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Save, Eye, ArrowLeft, Plus } from 'lucide-react';
import {
  useDocTemplates, useDocTemplateCurrentVersion, useCreateTemplate, useUpdateTemplateVersion, useUpdateTemplate,
  DOC_TYPE_LABELS, DYNAMIC_VARIABLE_GROUPS,
} from '@/hooks/useDocuments';
import { sanitizeHtml } from '@/lib/sanitize';

export default function TemplateEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === 'new';
  const navigate = useNavigate();

  const { data: templates = [] } = useDocTemplates();
  const template = templates.find(t => t.id === id);
  const { data: currentVersion, isLoading: versionLoading } = useDocTemplateCurrentVersion(isNew ? undefined : id);

  const createTemplate = useCreateTemplate();
  const updateVersion = useUpdateTemplateVersion();
  const updateTemplate = useUpdateTemplate();

  const [name, setName] = useState('');
  const [docType, setDocType] = useState('agreement_term');
  const [description, setDescription] = useState('');
  const [reqApproval, setReqApproval] = useState(false);
  const [reqSignature, setReqSignature] = useState(false);
  const [contentHtml, setContentHtml] = useState('');
  const [headerHtml, setHeaderHtml] = useState('');
  const [footerHtml, setFooterHtml] = useState('');
  const [changeSummary, setChangeSummary] = useState('');

  useEffect(() => {
    if (template) {
      setName(template.name);
      setDocType(template.document_type);
      setDescription(template.description || '');
      setReqApproval(template.requires_approval);
      setReqSignature(template.requires_signature);
    }
  }, [template]);

  useEffect(() => {
    if (currentVersion) {
      setContentHtml(currentVersion.content_html);
      setHeaderHtml(currentVersion.header_html || '');
      setFooterHtml(currentVersion.footer_html || '');
    }
  }, [currentVersion]);

  const detectedVars = useMemo(() => {
    const all = `${contentHtml}${headerHtml}${footerHtml}`;
    return [...new Set((all.match(/\{\{([^}]+)\}\}/g) || []).map(v => v.replace(/\{\{|\}\}/g, '').trim()))];
  }, [contentHtml, headerHtml, footerHtml]);

  const previewHtml = useMemo(() => {
    const exampleData: Record<string, string> = {
      'devedor.nome': 'João da Silva Santos', 'devedor.cpf_cnpj': '123.456.789-00',
      'devedor.endereco': 'Rua das Flores, 123, Centro', 'devedor.cidade': 'São Paulo',
      'devedor.estado': 'SP', 'devedor.cep': '01234-567', 'devedor.email': 'joao@email.com',
      'devedor.telefone': '(11) 99999-8888', 'divida.valor_original': 'R$ 15.000,00',
      'divida.saldo_atual': 'R$ 18.500,00', 'divida.vencimento': '15/01/2025',
      'divida.dias_atraso': '90', 'divida.numero_contrato': 'CTR-2024-001',
      'acordo.valor_total': 'R$ 16.000,00', 'acordo.desconto_percentual': '13,5%',
      'acordo.numero_parcelas': '6', 'acordo.valor_parcela': 'R$ 2.666,67',
      'acordo.data_formalizacao': '27/03/2026', 'sistema.data_geracao': new Date().toLocaleDateString('pt-BR'),
      'sistema.hora_geracao': new Date().toLocaleTimeString('pt-BR'), 'sistema.id_documento': 'DOC-2026-00001',
    };
    const sub = (text: string) => text.replace(/\{\{([^}]+)\}\}/g, (_, key) => exampleData[key.trim()] || `[${key.trim()}]`);
    return `${sub(headerHtml)}<div>${sub(contentHtml)}</div>${sub(footerHtml)}`;
  }, [contentHtml, headerHtml, footerHtml]);

  const insertVariable = (key: string) => {
    setContentHtml(prev => prev + `{{${key}}}`);
  };

  const handleSave = async () => {
    if (isNew) {
      await createTemplate.mutateAsync({ name, document_type: docType, description, requires_approval: reqApproval, requires_signature: reqSignature, content_html: contentHtml, header_html: headerHtml || undefined, footer_html: footerHtml || undefined });
      navigate('/documents/templates');
    } else if (id) {
      await updateTemplate.mutateAsync({ id, updates: { name, description, requires_approval: reqApproval, requires_signature: reqSignature } as any });
      await updateVersion.mutateAsync({ template_id: id, content_html: contentHtml, header_html: headerHtml || undefined, footer_html: footerHtml || undefined, change_summary: changeSummary || undefined });
      navigate('/documents/templates');
    }
  };

  const loading = !isNew && versionLoading;

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate('/documents/templates')}><ArrowLeft className="h-4 w-4" /></Button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{isNew ? 'Novo Template' : 'Editar Template'}</h1>
            <p className="text-sm text-muted-foreground mt-1">Editor de template com variáveis dinâmicas</p>
          </div>
        </div>

        {loading ? <Skeleton className="h-96" /> : (
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_400px] gap-6">
            {/* Editor */}
            <div className="space-y-4">
              <Card>
                <CardHeader className="pb-3"><CardTitle className="text-sm">Configurações</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div><Label className="text-xs">Nome</Label><Input value={name} onChange={e => setName(e.target.value)} placeholder="Nome do template" /></div>
                    <div><Label className="text-xs">Tipo</Label>
                      <Select value={docType} onValueChange={setDocType}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>{Object.entries(DOC_TYPE_LABELS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div><Label className="text-xs">Descrição</Label><Input value={description} onChange={e => setDescription(e.target.value)} placeholder="Descrição do template" /></div>
                  <div className="flex gap-6">
                    <div className="flex items-center gap-2"><Switch checked={reqApproval} onCheckedChange={setReqApproval} /><Label className="text-xs">Requer aprovação</Label></div>
                    <div className="flex items-center gap-2"><Switch checked={reqSignature} onCheckedChange={setReqSignature} /><Label className="text-xs">Requer assinatura</Label></div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm">Conteúdo do Template</CardTitle>
                    <Badge variant="secondary" className="text-[10px]">{detectedVars.length} variáveis</Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div><Label className="text-xs">Cabeçalho (HTML)</Label><Textarea value={headerHtml} onChange={e => setHeaderHtml(e.target.value)} placeholder="<h1>Cabeçalho do documento</h1>" rows={3} className="font-mono text-xs" /></div>
                  <div><Label className="text-xs">Corpo (HTML com variáveis {'{{chave}}'})</Label><Textarea value={contentHtml} onChange={e => setContentHtml(e.target.value)} placeholder="Corpo do template..." rows={12} className="font-mono text-xs" /></div>
                  <div><Label className="text-xs">Rodapé (HTML)</Label><Textarea value={footerHtml} onChange={e => setFooterHtml(e.target.value)} placeholder="<p>Rodapé</p>" rows={3} className="font-mono text-xs" /></div>

                  {/* Variable inserter */}
                  <div className="border-t pt-3">
                    <p className="text-xs font-medium mb-2">Inserir variável:</p>
                    <div className="space-y-2">
                      {DYNAMIC_VARIABLE_GROUPS.map(g => (
                        <div key={g.name}>
                          <p className="text-[10px] font-semibold text-muted-foreground uppercase mb-1">{g.name}</p>
                          <div className="flex flex-wrap gap-1">
                            {g.variables.map(v => (
                              <Button key={v.key} variant="outline" size="sm" className="text-[10px] h-6 px-2" onClick={() => insertVariable(v.key)}>
                                <Plus className="h-3 w-3 mr-0.5" />{v.label}
                              </Button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </CardContent>
              </Card>

              {!isNew && (
                <Card>
                  <CardContent className="pt-4">
                    <Label className="text-xs">Resumo de alterações</Label>
                    <Input value={changeSummary} onChange={e => setChangeSummary(e.target.value)} placeholder="Descreva o que mudou nesta versão..." />
                  </CardContent>
                </Card>
              )}

              <div className="flex gap-3">
                <Button onClick={handleSave} disabled={!name || createTemplate.isPending || updateVersion.isPending}>
                  <Save className="h-4 w-4 mr-2" />{isNew ? 'Criar Template' : 'Publicar Versão'}
                </Button>
                <Button variant="outline" onClick={() => navigate('/documents/templates')}>Cancelar</Button>
              </div>
            </div>

            {/* Preview */}
            <div className="space-y-4">
              <Card className="sticky top-4">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2"><Eye className="h-4 w-4" />Preview</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="border rounded-md p-4 bg-white min-h-[300px] text-sm" style={{ fontFamily: '"Times New Roman", serif' }} dangerouslySetInnerHTML={{ __html: sanitizeHtml(previewHtml) }} />
                </CardContent>
              </Card>

              {detectedVars.length > 0 && (
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-xs">Variáveis detectadas</CardTitle></CardHeader>
                  <CardContent>
                    <div className="flex flex-wrap gap-1">
                      {detectedVars.map(v => <Badge key={v} variant="secondary" className="text-[10px]">{`{{${v}}}`}</Badge>)}
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
