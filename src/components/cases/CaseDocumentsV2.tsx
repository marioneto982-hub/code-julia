import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { FileText, Plus, Send, Eye, CheckCircle, XCircle, FileSignature, Download } from 'lucide-react';
import {
  useGeneratedDocuments, useDocumentEvents,
  useApproveDocument, useRefuseDocument, useSendDocument, useRegisterSignature, useSubmitForApproval,
  DOC_TYPE_LABELS, DOC_TYPE_COLORS, DOC_STATUS_LABELS, DOC_STATUS_COLORS,
} from '@/hooks/useDocuments';
import type { GeneratedDocument } from '@/hooks/useDocuments';
import { sanitizeHtml, escapeHtmlText } from '@/lib/sanitize';

interface Props {
  caseId: string;
  onGenerateDocument?: () => void;
}

export function CaseDocumentsV2({ caseId, onGenerateDocument }: Props) {
  const { data: documents = [], isLoading } = useGeneratedDocuments(caseId);
  const [selectedDoc, setSelectedDoc] = useState<GeneratedDocument | null>(null);
  const [refuseDialog, setRefuseDialog] = useState<GeneratedDocument | null>(null);
  const [refuseReason, setRefuseReason] = useState('');
  const [sendDialog, setSendDialog] = useState<GeneratedDocument | null>(null);
  const [sendChannel, setSendChannel] = useState('email');

  const approveDoc = useApproveDocument();
  const refuseDoc = useRefuseDocument();
  const sendDoc = useSendDocument();
  const signDoc = useRegisterSignature();
  const submitApproval = useSubmitForApproval();

  const byStatus = (s: string) => documents.filter(d => d.status === s).length;

  return (
    <>
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">Documentos ({documents.length})</CardTitle>
            <Button size="sm" variant="outline" className="text-xs h-7" onClick={onGenerateDocument}>
              <Plus className="h-3 w-3 mr-1" />Gerar documento
            </Button>
          </div>
          {documents.length > 0 && (
            <div className="flex gap-1.5 flex-wrap mt-2">
              {['draft', 'pending_approval', 'approved', 'sent', 'signed'].map(s => {
                const count = byStatus(s);
                if (count === 0) return null;
                return <Badge key={s} variant="outline" className={`text-[10px] ${DOC_STATUS_COLORS[s]}`}>{DOC_STATUS_LABELS[s]} ({count})</Badge>;
              })}
            </div>
          )}
        </CardHeader>
        <CardContent>
          {isLoading ? <Skeleton className="h-24" /> :
           documents.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum documento vinculado a este caso</p> : (
            <div className="space-y-2">
              {documents.map(d => (
                <div key={d.id} className="flex items-center gap-3 p-3 rounded-md border hover:bg-muted/30 cursor-pointer" onClick={() => setSelectedDoc(d)}>
                  <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium truncate">{d.document_number}</p>
                      <Badge variant="outline" className={`text-[10px] ${DOC_TYPE_COLORS[d.document_type]}`}>{DOC_TYPE_LABELS[d.document_type] || d.document_type}</Badge>
                      <Badge variant="outline" className={`text-[10px] ${DOC_STATUS_COLORS[d.status]}`}>{DOC_STATUS_LABELS[d.status]}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">{new Date(d.generated_at).toLocaleDateString('pt-BR')}</p>
                  </div>
                  <div className="flex gap-1" onClick={e => e.stopPropagation()}>
                    {d.status === 'draft' && (
                      <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => submitApproval.mutate({ document_id: d.id })}>Enviar p/ aprovação</Button>
                    )}
                    {d.status === 'pending_approval' && (
                      <>
                        <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => approveDoc.mutate({ document_id: d.id })}><CheckCircle className="h-3 w-3" /></Button>
                        <Button size="sm" variant="ghost" className="h-6 px-2 text-xs text-destructive" onClick={() => { setRefuseDialog(d); setRefuseReason(''); }}><XCircle className="h-3 w-3" /></Button>
                      </>
                    )}
                    {(d.status === 'approved' || d.status === 'draft') && (
                      <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => setSendDialog(d)}><Send className="h-3 w-3" /></Button>
                    )}
                    {d.status === 'sent' && (
                      <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => signDoc.mutate({ document_id: d.id, confirmation: 'Confirmado' })}><FileSignature className="h-3 w-3" /></Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Document Detail */}
      {selectedDoc && (
        <Dialog open onOpenChange={() => setSelectedDoc(null)}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><FileText className="h-5 w-5" />{selectedDoc.document_number}</DialogTitle>
            </DialogHeader>
            <Tabs defaultValue="doc">
              <TabsList><TabsTrigger value="doc" className="text-xs">Documento</TabsTrigger><TabsTrigger value="info" className="text-xs">Informações</TabsTrigger><TabsTrigger value="history" className="text-xs">Histórico</TabsTrigger></TabsList>
              <TabsContent value="doc">
                <div className="border rounded-md p-6 bg-white min-h-[400px]" style={{ fontFamily: '"Times New Roman", serif' }} dangerouslySetInnerHTML={{ __html: sanitizeHtml(selectedDoc.content_html || '') }} />
                <Button variant="outline" size="sm" className="mt-3" onClick={() => { const w = window.open('', '_blank'); if (w) { const safeBody = sanitizeHtml(selectedDoc.content_html || ''); const safeTitle = escapeHtmlText(selectedDoc.document_number || ''); w.document.write(`<html><head><title>${safeTitle}</title><style>body{font-family:"Times New Roman",serif;padding:40px;max-width:800px;margin:0 auto;}@media print{body{padding:20px;}}</style></head><body>${safeBody}</body></html>`); w.document.close(); w.print(); } }}>
                  <Download className="h-4 w-4 mr-2" />Imprimir / PDF
                </Button>
              </TabsContent>
              <TabsContent value="info">
                <div className="space-y-2 text-sm">
                  <p><strong>Tipo:</strong> {DOC_TYPE_LABELS[selectedDoc.document_type]}</p>
                  <p><strong>Status:</strong> {DOC_STATUS_LABELS[selectedDoc.status]}</p>
                  <p><strong>Gerado em:</strong> {new Date(selectedDoc.generated_at).toLocaleString('pt-BR')}</p>
                  {selectedDoc.sent_at && <p><strong>Enviado:</strong> {new Date(selectedDoc.sent_at).toLocaleString('pt-BR')} via {selectedDoc.sent_via}</p>}
                  {selectedDoc.signed_at && <p><strong>Assinado:</strong> {new Date(selectedDoc.signed_at).toLocaleString('pt-BR')}</p>}
                  {selectedDoc.refusal_reason && <p className="text-destructive"><strong>Recusa:</strong> {selectedDoc.refusal_reason}</p>}
                </div>
              </TabsContent>
              <TabsContent value="history"><DocEventsTimeline documentId={selectedDoc.id} /></TabsContent>
            </Tabs>
          </DialogContent>
        </Dialog>
      )}

      {/* Refuse */}
      {refuseDialog && (
        <Dialog open onOpenChange={() => setRefuseDialog(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>Recusar Documento</DialogTitle></DialogHeader>
            <Textarea value={refuseReason} onChange={e => setRefuseReason(e.target.value)} placeholder="Motivo da recusa..." />
            <DialogFooter>
              <Button variant="outline" onClick={() => setRefuseDialog(null)}>Cancelar</Button>
              <Button variant="destructive" disabled={!refuseReason} onClick={() => { refuseDoc.mutate({ document_id: refuseDialog.id, reason: refuseReason }); setRefuseDialog(null); }}>Recusar</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Send */}
      {sendDialog && (
        <Dialog open onOpenChange={() => setSendDialog(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>Enviar Documento</DialogTitle></DialogHeader>
            <Select value={sendChannel} onValueChange={setSendChannel}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="email">E-mail</SelectItem>
                <SelectItem value="whatsapp">WhatsApp</SelectItem>
                <SelectItem value="sms">SMS</SelectItem>
                <SelectItem value="download">Download</SelectItem>
                <SelectItem value="in_person">Presencial</SelectItem>
              </SelectContent>
            </Select>
            <DialogFooter>
              <Button variant="outline" onClick={() => setSendDialog(null)}>Cancelar</Button>
              <Button onClick={() => { sendDoc.mutate({ document_id: sendDialog.id, channel: sendChannel }); setSendDialog(null); }}>Enviar</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

function DocEventsTimeline({ documentId }: { documentId: string }) {
  const { data: events = [], isLoading } = useDocumentEvents(documentId);
  if (isLoading) return <Skeleton className="h-24" />;
  if (events.length === 0) return <p className="text-sm text-muted-foreground">Nenhum evento</p>;
  return (
    <div className="space-y-2">
      {events.map(e => (
        <div key={e.id} className="flex items-start gap-3 p-2 border-l-2 border-muted pl-4">
          <div>
            <p className="text-sm">{e.description}</p>
            <p className="text-xs text-muted-foreground">{new Date(e.created_at).toLocaleString('pt-BR')}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
