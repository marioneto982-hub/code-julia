import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Ban, Plus, Trash2 } from "lucide-react";
import { useAutomationBlocks, useCreateBlock, useRemoveBlock } from "@/hooks/useAutomation";
import { format } from "date-fns";

const CHANNEL_LABELS: Record<string, string> = { all: 'Todos', whatsapp: 'WhatsApp', email: 'E-mail', sms: 'SMS', call_trigger: 'Ligação' };

export default function AutomationBlocksPage() {
  const { data: blocks, isLoading } = useAutomationBlocks();
  const createBlock = useCreateBlock();
  const removeBlock = useRemoveBlock();
  const [showCreate, setShowCreate] = useState(false);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [removeReason, setRemoveReason] = useState('');
  const [form, setForm] = useState({ target_type: 'case', target_id: '', channel: 'all', reason: '', expires_at: '' });

  const handleCreate = () => {
    createBlock.mutate(form, {
      onSuccess: () => { setShowCreate(false); setForm({ target_type: 'case', target_id: '', channel: 'all', reason: '', expires_at: '' }); },
    });
  };

  const handleRemove = () => {
    if (removeId && removeReason) {
      removeBlock.mutate({ id: removeId, reason: removeReason }, {
        onSuccess: () => { setRemoveId(null); setRemoveReason(''); },
      });
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Bloqueios e Exceções</h1>
            <p className="text-sm text-muted-foreground mt-1">Gestão de bloqueios manuais de automação</p>
          </div>
          <Button onClick={() => setShowCreate(true)}><Plus className="h-4 w-4 mr-2" />Novo Bloqueio</Button>
        </div>

        {isLoading ? <Skeleton className="h-40 w-full" /> : (blocks || []).length === 0 ? (
          <Card><CardContent className="py-12 text-center text-muted-foreground">Nenhum bloqueio ativo.</CardContent></Card>
        ) : (
          <Card>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Alvo</TableHead>
                  <TableHead>Canal</TableHead>
                  <TableHead>Motivo</TableHead>
                  <TableHead>Expira em</TableHead>
                  <TableHead>Criado em</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(blocks || []).map((b: any) => (
                  <TableRow key={b.id}>
                    <TableCell><Badge variant="outline">{b.target_type === 'case' ? 'Caso' : 'Devedor'}</Badge></TableCell>
                    <TableCell className="text-xs font-mono">{b.target_id.slice(0, 8)}...</TableCell>
                    <TableCell>{CHANNEL_LABELS[b.channel] || b.channel}</TableCell>
                    <TableCell className="text-sm max-w-[200px] truncate">{b.reason}</TableCell>
                    <TableCell className="text-xs">{b.expires_at ? format(new Date(b.expires_at), 'dd/MM/yy') : 'Indefinido'}</TableCell>
                    <TableCell className="text-xs">{format(new Date(b.created_at), 'dd/MM/yy')}</TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setRemoveId(b.id)}><Trash2 className="h-3 w-3" /></Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )}
      </div>

      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent>
          <DialogHeader><DialogTitle>Novo Bloqueio</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div><Label>Tipo</Label>
              <Select value={form.target_type} onValueChange={v => setForm(p => ({ ...p, target_type: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="case">Caso</SelectItem><SelectItem value="debtor">Devedor</SelectItem></SelectContent>
              </Select>
            </div>
            <div><Label>ID do alvo</Label><Input value={form.target_id} onChange={e => setForm(p => ({ ...p, target_id: e.target.value }))} placeholder="UUID do caso ou devedor" /></div>
            <div><Label>Canal bloqueado</Label>
              <Select value={form.channel} onValueChange={v => setForm(p => ({ ...p, channel: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(CHANNEL_LABELS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label>Motivo</Label><Textarea value={form.reason} onChange={e => setForm(p => ({ ...p, reason: e.target.value }))} placeholder="Justificativa do bloqueio" /></div>
            <div><Label>Expiração (opcional)</Label><Input type="date" value={form.expires_at} onChange={e => setForm(p => ({ ...p, expires_at: e.target.value }))} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)}>Cancelar</Button>
            <Button onClick={handleCreate} disabled={!form.target_id || !form.reason || createBlock.isPending}>Criar Bloqueio</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!removeId} onOpenChange={() => { setRemoveId(null); setRemoveReason(''); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Remover Bloqueio</DialogTitle></DialogHeader>
          <Textarea placeholder="Justificativa obrigatória..." value={removeReason} onChange={e => setRemoveReason(e.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoveId(null)}>Voltar</Button>
            <Button variant="destructive" onClick={handleRemove} disabled={!removeReason || removeBlock.isPending}>Remover</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
