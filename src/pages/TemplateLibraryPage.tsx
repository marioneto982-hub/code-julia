import { useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Plus, FileText, Eye, Copy, Star, Search } from 'lucide-react';
import { useDocTemplates, useDocTemplateVersions, useUpdateTemplate, DOC_TYPE_LABELS, DOC_TYPE_COLORS } from '@/hooks/useDocuments';
import { useNavigate } from 'react-router-dom';
import type { DocTemplate } from '@/hooks/useDocuments';

const STATUS_LABELS: Record<string, string> = { active: 'Ativo', inactive: 'Inativo', draft: 'Rascunho' };
const STATUS_COLORS: Record<string, string> = { active: 'bg-green-100 text-green-800', inactive: 'bg-muted text-muted-foreground', draft: 'bg-amber-100 text-amber-800' };

export default function TemplateLibraryPage() {
  const { data: templates = [], isLoading } = useDocTemplates();
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [versionModal, setVersionModal] = useState<string | null>(null);
  const navigate = useNavigate();
  const updateTemplate = useUpdateTemplate();

  const filtered = templates.filter(t => {
    if (typeFilter !== 'all' && t.document_type !== typeFilter) return false;
    if (statusFilter !== 'all' && t.status !== statusFilter) return false;
    if (search && !t.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const grouped = Object.entries(
    filtered.reduce((acc, t) => { (acc[t.document_type] = acc[t.document_type] || []).push(t); return acc; }, {} as Record<string, DocTemplate[]>)
  );

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Biblioteca de Templates</h1>
            <p className="text-sm text-muted-foreground mt-1">Gerencie templates de documentos operacionais</p>
          </div>
          <Button onClick={() => navigate('/documents/templates/new')}><Plus className="h-4 w-4 mr-2" />Novo Template</Button>
        </div>

        <div className="flex gap-3 flex-wrap">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Buscar template..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
          </div>
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-[200px]"><SelectValue placeholder="Tipo" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os tipos</SelectItem>
              {Object.entries(DOC_TYPE_LABELS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[160px]"><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              <SelectItem value="active">Ativo</SelectItem>
              <SelectItem value="draft">Rascunho</SelectItem>
              <SelectItem value="inactive">Inativo</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-40" />)}
          </div>
        ) : filtered.length === 0 ? (
          <Card><CardContent className="p-12 text-center">
            <FileText className="h-10 w-10 mx-auto text-muted-foreground mb-4" />
            <p className="text-sm text-muted-foreground">Nenhum template encontrado</p>
          </CardContent></Card>
        ) : (
          <div className="space-y-6">
            {grouped.map(([type, tmpls]) => (
              <div key={type}>
                <h3 className="text-sm font-semibold text-muted-foreground mb-3">{DOC_TYPE_LABELS[type] || type} ({tmpls.length})</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {tmpls.map(t => (
                    <Card key={t.id} className="hover:shadow-md transition-shadow cursor-pointer" onClick={() => navigate(`/documents/templates/${t.id}`)}>
                      <CardHeader className="pb-2">
                        <div className="flex items-start justify-between">
                          <CardTitle className="text-sm font-medium">{t.name}</CardTitle>
                          {t.is_default && <Star className="h-4 w-4 text-amber-500 fill-amber-500 shrink-0" />}
                        </div>
                        <div className="flex gap-1.5 flex-wrap mt-1">
                          <Badge variant="outline" className={DOC_TYPE_COLORS[t.document_type] || ''}>{DOC_TYPE_LABELS[t.document_type] || t.document_type}</Badge>
                          <Badge variant="outline" className={STATUS_COLORS[t.status] || ''}>{STATUS_LABELS[t.status] || t.status}</Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="pt-0">
                        {t.description && <p className="text-xs text-muted-foreground line-clamp-2 mb-3">{t.description}</p>}
                        <div className="flex gap-2 text-xs">
                          {t.requires_approval && <Badge variant="secondary" className="text-[10px]">Requer aprovação</Badge>}
                          {t.requires_signature && <Badge variant="secondary" className="text-[10px]">Requer assinatura</Badge>}
                        </div>
                        <div className="flex gap-2 mt-3">
                          <Button variant="ghost" size="sm" className="text-xs h-7" onClick={e => { e.stopPropagation(); setVersionModal(t.id); }}>
                            <Eye className="h-3 w-3 mr-1" />Versões
                          </Button>
                          <Button variant="ghost" size="sm" className="text-xs h-7" onClick={e => { e.stopPropagation(); updateTemplate.mutate({ id: t.id, updates: { status: t.status === 'active' ? 'inactive' : 'active' } as any }); }}>
                            {t.status === 'active' ? 'Desativar' : 'Ativar'}
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {versionModal && <VersionsModal templateId={versionModal} onClose={() => setVersionModal(null)} />}
    </AppLayout>
  );
}

function VersionsModal({ templateId, onClose }: { templateId: string; onClose: () => void }) {
  const { data: versions = [], isLoading } = useDocTemplateVersions(templateId);
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Histórico de Versões</DialogTitle></DialogHeader>
        {isLoading ? <Skeleton className="h-32" /> : versions.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma versão encontrada</p>
        ) : (
          <div className="space-y-3 max-h-[400px] overflow-y-auto">
            {versions.map(v => (
              <div key={v.id} className="border rounded-md p-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Versão {v.version_number}</span>
                  <span className="text-xs text-muted-foreground">{new Date(v.created_at).toLocaleDateString('pt-BR')}</span>
                </div>
                {v.change_summary && <p className="text-xs text-muted-foreground mt-1">{v.change_summary}</p>}
                <p className="text-xs text-muted-foreground mt-1">Variáveis: {v.variables_used?.length || 0}</p>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
