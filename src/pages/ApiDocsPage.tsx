import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const API_VERSION = "1.0.0";

const endpoints = [
  {
    method: "POST",
    path: "/functions/v1/api-import-cases",
    summary: "Importar casos via API",
    auth: "Bearer API Key",
    body: `{
  "cases": [
    {
      "external_id": "EXT-001",
      "debtor": {
        "name": "João da Silva",
        "cpf_cnpj": "123.456.789-00",
        "phone_primary": "(11) 99999-0000",
        "email": "joao@email.com"
      },
      "debt": {
        "original_value": 5000.00,
        "current_balance": 5500.00,
        "due_date": "2025-01-15"
      },
      "metadata": {
        "priority": "high",
        "tags": ["urgente"]
      }
    }
  ],
  "options": {
    "duplicate_strategy": "create_new"
  }
}`,
    response: `{
  "import_batch_id": "uuid",
  "status": "done",
  "total": 1,
  "success": 1,
  "success_count": 1,
  "errors": 0,
  "error_details": []
}`,
    statuses: ["202 Accepted", "400 Bad Request", "401 Unauthorized", "403 Forbidden", "429 Too Many Requests"],
  },
  {
    method: "GET",
    path: "/functions/v1/health-check",
    summary: "Verificar status do sistema",
    auth: "Nenhuma (público)",
    body: null,
    response: `{
  "status": "healthy",
  "version": "1.0.0",
  "jobs": {
    "promise-alerts": "healthy",
    "boleto-overdue-detection": "healthy"
  }
}`,
    statuses: ["200 OK", "503 Service Unavailable"],
  },
];

export default function ApiDocsPage() {
  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-5xl mx-auto px-6 py-12">
        <div className="mb-12">
          <h1 className="text-4xl font-bold text-foreground mb-2">RecuperaCRM API</h1>
          <p className="text-lg text-muted-foreground mb-4">
            Documentação da API REST para integração com sistemas externos
          </p>
          <div className="flex items-center gap-3">
            <Badge>Versão {API_VERSION}</Badge>
            <Badge variant="outline">Base URL: /functions/v1/</Badge>
          </div>
        </div>

        <Tabs defaultValue="getting-started" className="space-y-6">
          <TabsList className="grid grid-cols-4 w-full">
            <TabsTrigger value="getting-started">Primeiros Passos</TabsTrigger>
            <TabsTrigger value="endpoints">Endpoints</TabsTrigger>
            <TabsTrigger value="webhooks">Webhooks</TabsTrigger>
            <TabsTrigger value="limits">Limites</TabsTrigger>
          </TabsList>

          <TabsContent value="getting-started" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>🚀 Integre em 15 minutos</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <h3 className="font-semibold mb-2">1. Obtenha sua API Key</h3>
                  <p className="text-sm text-muted-foreground">Acesse <code className="bg-muted px-1 rounded">/admin/api-keys</code> no painel e gere uma nova chave.</p>
                </div>
                <div>
                  <h3 className="font-semibold mb-2">2. Autenticação</h3>
                  <p className="text-sm text-muted-foreground mb-2">Inclua a API key no header de todas as requisições:</p>
                  <pre className="bg-muted p-3 rounded text-xs font-mono">Authorization: Bearer rcm_live_abc1...</pre>
                </div>
                <div>
                  <h3 className="font-semibold mb-2">3. Importe seus casos</h3>
                  <pre className="bg-muted p-3 rounded text-xs font-mono overflow-x-auto">{`curl -X POST \\
  ${import.meta.env.VITE_SUPABASE_URL}/functions/v1/api-import-cases \\
  -H "Authorization: Bearer rcm_live_..." \\
  -H "Content-Type: application/json" \\
  -d '{"cases": [...]}'`}</pre>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="endpoints" className="space-y-6">
            {endpoints.map((ep, i) => (
              <Card key={i}>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Badge variant={ep.method === "GET" ? "outline" : "default"}>{ep.method}</Badge>
                    <code className="text-sm font-mono">{ep.path}</code>
                  </CardTitle>
                  <CardDescription>{ep.summary}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <p className="text-sm font-medium mb-1">Autenticação</p>
                    <p className="text-sm text-muted-foreground">{ep.auth}</p>
                  </div>
                  {ep.body && (
                    <div>
                      <p className="text-sm font-medium mb-1">Request Body</p>
                      <pre className="bg-muted p-3 rounded text-xs font-mono overflow-x-auto max-h-64">{ep.body}</pre>
                    </div>
                  )}
                  <div>
                    <p className="text-sm font-medium mb-1">Response</p>
                    <pre className="bg-muted p-3 rounded text-xs font-mono overflow-x-auto">{ep.response}</pre>
                  </div>
                  <div>
                    <p className="text-sm font-medium mb-1">Status Codes</p>
                    <div className="flex flex-wrap gap-2">
                      {ep.statuses.map(s => <Badge key={s} variant="outline">{s}</Badge>)}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </TabsContent>

          <TabsContent value="webhooks" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Eventos Disponíveis</CardTitle>
                <CardDescription>Configure webhooks para receber notificações de eventos</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-2">
                  {["case.payment_confirmed", "case.agreement_formalized", "case.agreement_completed",
                    "case.agreement_broken", "case.closed_recovered", "case.closed_no_recovery",
                    "promise.registered", "promise.broken", "boleto.issued", "boleto.paid"].map(e => (
                    <Badge key={e} variant="outline" className="justify-start">{e}</Badge>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Validação HMAC</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-muted-foreground">Cada webhook inclui assinatura HMAC-SHA256 nos headers.</p>
                <div>
                  <p className="text-sm font-medium mb-2">Node.js</p>
                  <pre className="bg-muted p-3 rounded text-xs font-mono overflow-x-auto">{`const crypto = require('crypto');
const timestamp = req.headers['x-recuperacrm-timestamp'];
const signature = req.headers['x-recuperacrm-signature'];
const expected = 'sha256=' + crypto
  .createHmac('sha256', SECRET)
  .update(timestamp + '.' + JSON.stringify(req.body))
  .digest('hex');
if (signature !== expected) throw new Error('Invalid signature');`}</pre>
                </div>
                <div>
                  <p className="text-sm font-medium mb-2">Python</p>
                  <pre className="bg-muted p-3 rounded text-xs font-mono overflow-x-auto">{`import hmac, hashlib
timestamp = request.headers['X-RecuperaCRM-Timestamp']
signature = request.headers['X-RecuperaCRM-Signature']
expected = 'sha256=' + hmac.new(
    SECRET.encode(), f'{timestamp}.{request.data.decode()}'.encode(),
    hashlib.sha256).hexdigest()
assert signature == expected`}</pre>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="limits" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Rate Limits</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <div className="flex justify-between items-center py-2 border-b">
                    <span className="text-sm">API Import (por key)</span>
                    <Badge variant="outline">1000 req/hora</Badge>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b">
                    <span className="text-sm">Máximo de casos por requisição</span>
                    <Badge variant="outline">1000 casos</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground mt-4">
                    Ao exceder o limite, a API retorna <code className="bg-muted px-1 rounded">429 Too Many Requests</code> com headers:
                  </p>
                  <pre className="bg-muted p-3 rounded text-xs font-mono">{`X-RateLimit-Limit: 1000
X-RateLimit-Remaining: 0
X-RateLimit-Reset: 1711497600
Retry-After: 3600`}</pre>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Idempotency</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-muted-foreground">Operações financeiras exigem o header <code className="bg-muted px-1 rounded">Idempotency-Key</code>.</p>
                <pre className="bg-muted p-3 rounded text-xs font-mono">Idempotency-Key: 550e8400-e29b-41d4-a716-446655440000</pre>
                <p className="text-sm text-muted-foreground">Se a mesma key for enviada novamente com o mesmo payload, a resposta original é retornada sem executar a operação novamente.</p>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
