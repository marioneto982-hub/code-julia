import { useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { FileText, Search, CheckCircle, XCircle, Clock, Send, FileSignature, Download } from 'lucide-react';
import {
  useAllGeneratedDocuments, usePendingApprovalDocs, useDocumentEvents,
  useApproveDocument, useRefuseDocument, useSendDocument, useRegisterSignature,
  DOC_TYPE_LABELS, DOC_TYPE_COLORS, DOC_STATUS_LABELS, DOC_STATUS_COLORS,
} from '@/hooks/useDocuments';
import type { GeneratedDocument } from '@/hooks/useDocuments';
import { escapeHtmlText, sanitizeHtml } from '@/lib/sanitize';

export default function DocumentHistoryPage() {
  const { data: docs = [], isLoading } = useAllGeneratedDocuments();
  const { data: pendingDocs = [] } = usePendingApprovalDocs();
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedDoc, setSelectedDoc] = useState<GeneratedDocument | null>(null);
  const [approvalDialog, setApprovalDialog] = useState<GeneratedDocument | null>(null);
  const [refuseReason, setRefuseReason] = useState('');
  const [sendChannel, setSendChannel] = useState('email');

  const approveDoc = useApproveDocument();
  const refuseDoc = useRefuseDocument();
  const sendDoc = useSendDocument();
  const signDoc = useRegisterSignature();

  const filtered = docs.filter(d => {
    if (typeFilter !== 'all' && d.document_type !== typeFilter) return false;
    if (statusFilter !== 'all' && d.status !== statusFilter) return false;
    if (search && !d.document_number.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const byStatus = (s: string) => docs.filter(d => d.status === s).length;

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Histórico de Documentos</h1>
          <p className="text-sm text-muted-foreground mt-1">Visão consolidada de todos os documentos gerados</p>
        </div>

        {/* Metrics */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Total</p><p className="text-2xl font-bold">{docs.length}</p></CardContent></Card>
          <Card className={pendingDocs.length > 0 ? 'border-amber-300' : ''}><CardContent className="p-4"><p className="text-xs text-muted-foreground">Pendentes aprovação</p><p className="text-2xl font-bold text-amber-600">{pendingDocs.length}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Enviados</p><p className="text-2xl font-bold text-teal-600">{byStatus('sent')}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Assinados</p><p className="text-2xl font-bold text-green-600">{byStatus('signed')}</p></CardContent></Card>
        </div>

        {/* Pending Approvals */}
        {pendingDocs.length > 0 && (
          <Card className="border-amber-200 bg-amber-50/30">
            <CardHeader className="pb-2"><CardTitle className="text-sm text-amber-800 flex items-center gap-2"><Clock className="h-4 w-4" />Aprovações Pendentes ({pendingDocs.length})</CardTitle></CardHeader>
            <CardContent>
              <div className="space-y-2">
                {pendingDocs.map(d => (
                  <div key={d.id} className="flex items-center justify-between bg-background rounded-md p-3 border">
                    <div>
                      <p className="text-sm font-medium">{d.document_number}</p>
                      <p className="text-xs text-muted-foreground">{DOC_TYPE_LABELS[d.document_type] || d.document_type} · {new Date(d.generated_at).toLocaleDateString('pt-BR')}</p>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" className="text-xs h-7" onClick={() => approveDoc.mutate({ document_id: d.id })}><CheckCircle className="h-3 w-3 mr-1" />Aprovar</Button>
                      <Button size="sm" variant="outline" className="text-xs h-7 text-red-600" onClick={() => { setApprovalDialog(d); setRefuseReason(''); }}><XCircle className="h-3 w-3 mr-1" />Recusar</Button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Filters */}
        <div className="flex gap-3 flex-wrap">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Buscar por número..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
          </div>
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-[200px]"><SelectValue placeholder="Tipo" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os tipos</SelectItem>
              {Object.entries(DOC_TYPE_LABELS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[180px]"><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              {Object.entries(DOC_STATUS_LABELS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        {/* Table */}
        {isLoading ? <Skeleton className="h-64" /> : (
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs">Número</TableHead>
                    <TableHead className="text-xs">Tipo</TableHead>
                    <TableHead className="text-xs">Status</TableHead>
                    <TableHead className="text-xs">Gerado em</TableHead>
                    <TableHead className="text-xs">Enviado</TableHead>
                    <TableHead className="text-xs">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.length === 0 ? (
                    <TableRow><TableCell colSpan={6} className="text-center text-sm text-muted-foreground py-8">Nenhum documento encontrado</TableCell></TableRow>
                  ) : filtered.map(d => (
                    <TableRow key={d.id} className="cursor-pointer hover:bg-muted/30" onClick={() => setSelectedDoc(d)}>
                      <TableCell className="text-sm font-medium">{d.document_number}</TableCell>
                      <TableCell><Badge variant="outline" className={`text-[10px] ${DOC_TYPE_COLORS[d.document_type] || ''}`}>{DOC_TYPE_LABELS[d.document_type] || d.document_type}</Badge></TableCell>
                      <TableCell><Badge variant="outline" className={`text-[10px] ${DOC_STATUS_COLORS[d.status] || ''}`}>{DOC_STATUS_LABELS[d.status] || d.status}</Badge></TableCell>
                      <TableCell className="text-xs">{new Date(d.generated_at).toLocaleDateString('pt-BR')}</TableCell>
                      <TableCell className="text-xs">{d.sent_at ? `${new Date(d.sent_at).toLocaleDateString('pt-BR')} via ${d.sent_via}` : '—'}</TableCell>
                      <TableCell>
                        <div className="flex gap-1" onClick={e => e.stopPropagation()}>
                          {(d.status === 'approved' || (d.status === 'draft')) && (
                            <Button size="sm" variant="ghost" className="text-xs h-6 px-2" onClick={() => { sendDoc.mutate({ document_id: d.id, channel: 'email' }); }}><Send className="h-3 w-3" /></Button>
                          )}
                          {d.status === 'sent' && (
                            <Button size="sm" variant="ghost" className="text-xs h-6 px-2" onClick={() => signDoc.mutate({ document_id: d.id, confirmation: 'Confirmado' })}><FileSignature className="h-3 w-3" /></Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Document Detail Modal */}
      {selectedDoc && (
        <Dialog open onOpenChange={() => setSelectedDoc(null)}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />{selectedDoc.document_number}
                <Badge variant="outline" className={DOC_STATUS_COLORS[selectedDoc.status]}>{DOC_STATUS_LABELS[selectedDoc.status]}</Badge>
              </DialogTitle>
            </DialogHeader>
            <Tabs defaultValue="doc">
              <TabsList><TabsTrigger value="doc" className="text-xs">Documento</TabsTrigger><TabsTrigger value="info" className="text-xs">Informações</TabsTrigger><TabsTrigger value="history" className="text-xs">Histórico</TabsTrigger></TabsList>
              <TabsContent value="doc">
                <div className="border rounded-md p-6 bg-white min-h-[400px]" style={{ fontFamily: '"Times New Roman", serif' }} dangerouslySetInnerHTML={{ __html: sanitizeHtml(selectedDoc.content_html || '') }} />
                <div className="flex gap-2 mt-4">
                  <Button variant="outline" size="sm" onClick={() => { const w = window.open('', '_blank'); if (w) { const safeBody = sanitizeHtml(selectedDoc.content_html || ''); const safeTitle = escapeHtmlText(selectedDoc.document_number || ''); w.document.write(`<html><head><title>${safeTitle}</title><style>body{font-family:"Times New Roman",serif;padding:40px;}</style></head><body>${safeBody}</body></html>`); w.document.close(); w.print(); } }}>
                    <Download className="h-4 w-4 mr-2" />Imprimir / PDF
                  </Button>
                </div>
              </TabsContent>
              <TabsContent value="info">
                <div className="space-y-2 text-sm">
                  <p><strong>Tipo:</strong> {DOC_TYPE_LABELS[selectedDoc.document_type]}</p>
                  <p><strong>Gerado em:</strong> {new Date(selectedDoc.generated_at).toLocaleString('pt-BR')}</p>
                  {selectedDoc.approved_at && <p><strong>Aprovado em:</strong> {new Date(selectedDoc.approved_at).toLocaleString('pt-BR')}</p>}
                  {selectedDoc.sent_at && <p><strong>Enviado em:</strong> {new Date(selectedDoc.sent_at).toLocaleString('pt-BR')} via {selectedDoc.sent_via}</p>}
                  {selectedDoc.signed_at && <p><strong>Assinado em:</strong> {new Date(selectedDoc.signed_at).toLocaleString('pt-BR')}</p>}
                  {selectedDoc.refusal_reason && <p className="text-red-600"><strong>Motivo da recusa:</strong> {selectedDoc.refusal_reason}</p>}
                  <div className="border-t pt-2 mt-4"><p className="font-medium mb-1">Snapshot de variáveis:</p>
                    <pre className="text-xs bg-muted p-3 rounded overflow-auto max-h-[200px]">{JSON.stringify(selectedDoc.variables_snapshot, null, 2)}</pre>
                  </div>
                </div>
              </TabsContent>
              <TabsContent value="history"><DocEventsTimeline documentId={selectedDoc.id} /></TabsContent>
            </Tabs>
          </DialogContent>
        </Dialog>
      )}

      {/* Refuse Dialog */}
      {approvalDialog && (
        <Dialog open onOpenChange={() => setApprovalDialog(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>Recusar Documento</DialogTitle></DialogHeader>
            <div><Textarea value={refuseReason} onChange={e => setRefuseReason(e.target.value)} placeholder="Motivo da recusa (obrigatório)..." /></div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setApprovalDialog(null)}>Cancelar</Button>
              <Button variant="destructive" disabled={!refuseReason} onClick={() => { refuseDoc.mutate({ document_id: approvalDialog.id, reason: refuseReason }); setApprovalDialog(null); }}>Recusar</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </AppLayout>
  );
}

function DocEventsTimeline({ documentId }: { documentId: string }) {
  const { data: events = [], isLoading } = useDocumentEvents(documentId);
  if (isLoading) return <Skeleton className="h-24" />;
  if (events.length === 0) return <p className="text-sm text-muted-foreground">Nenhum evento registrado</p>;
  return (
    <div className="space-y-2">
      {events.map(e => (
        <div key={e.id} className="flex items-start gap-3 p-2 border-l-2 border-muted pl-4">
          <div>
            <p className="text-sm">{e.description}</p>
            <p className="text-xs text-muted-foreground">{new Date(e.created_at).toLocaleString('pt-BR')} · {e.performer_type}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
