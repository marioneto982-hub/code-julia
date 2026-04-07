import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { BookOpen, Upload, MessageSquare, FileText, Shield, Bot, Scale } from "lucide-react";

const SECTIONS = [
  {
    id: "getting-started",
    title: "Primeiros Passos",
    icon: BookOpen,
    items: [
      {
        q: "Como importar uma carteira?",
        a: "Acesse Importação no menu lateral, clique em 'Nova Importação' e faça upload de uma planilha CSV ou XLSX. O sistema guiará você pelo mapeamento de colunas, validação e revisão antes de confirmar a importação.",
      },
      {
        q: "Como atribuir casos a operadores?",
        a: "Acesse Atribuições de Carteira no menu Operação. Selecione uma carteira e atribua operadores. Os casos da carteira serão visíveis apenas para os operadores atribuídos.",
      },
      {
        q: "Como registrar um contato?",
        a: "Abra o caso desejado, acesse a aba Timeline e use o compositor de mensagem para registrar um contato por WhatsApp, telefone, e-mail ou SMS.",
      },
      {
        q: "Como enviar uma proposta?",
        a: "Na aba Negociação do caso, clique em 'Nova Proposta'. Defina os termos (desconto, parcelas, entrada). Se estiver dentro da política, a proposta será enviada automaticamente. Caso contrário, será direcionada para aprovação.",
      },
      {
        q: "Como formalizar um acordo?",
        a: "Quando o devedor aceitar a proposta, clique em 'Formalizar Acordo'. O sistema criará automaticamente as parcelas, boletos e o termo de acordo (se houver template configurado).",
      },
    ],
  },
  {
    id: "special-flows",
    title: "Fluxos Especiais",
    icon: MessageSquare,
    items: [
      {
        q: "O que acontece quando a IA faz handoff?",
        a: "Quando o agente de IA detecta necessidade de intervenção humana (contestação, risco legal, baixa confiança), ele cria um briefing e notifica o operador. Abra o caso no Inbox do Operador para ver o resumo da conversa e continuar o atendimento.",
      },
      {
        q: "Como aprovar uma proposta excepcional?",
        a: "Propostas fora da política geram automaticamente uma solicitação de aprovação. Supervisores e gestores recebem notificação e podem aprovar, rejeitar ou solicitar ajuste na página de Aprovações.",
      },
      {
        q: "Como resolver uma violação de SLA?",
        a: "Violações de SLA aparecem no Dashboard Operacional. Para resolver, realize a ação pendente (contato, follow-up, etc.) e o sistema marcará a violação como resolvida automaticamente.",
      },
      {
        q: "Como processar conciliação bancária?",
        a: "Acesse Finanças > Conciliação, faça upload do arquivo retorno do banco (CNAB 240/400). O sistema cruza pagamentos com boletos, identificando pagamentos confirmados, divergentes e não identificados.",
      },
    ],
  },
  {
    id: "compliance",
    title: "Conformidade Legal",
    icon: Scale,
    items: [
      {
        q: "Regras de horário de cobrança",
        a: "O sistema respeita a janela de 08h às 20h de segunda a sexta, conforme CDC. Contatos fora do horário são bloqueados ou exigem justificativa, conforme política configurada.",
      },
      {
        q: "Como registrar opt-out de canal?",
        a: "Na aba do devedor, acesse LGPD > Opt-outs e registre a preferência do devedor. O sistema bloqueará automaticamente envios pelo canal selecionado.",
      },
      {
        q: "Como adicionar CPF à blacklist?",
        a: "Acesse Compliance > Restrições e clique em 'Nova Restrição'. Informe o CPF/CNPJ e o motivo (falecido, liminar, não cobrar). Toda tentativa de contato será bloqueada automaticamente.",
      },
    ],
  },
];

export default function HelpPage() {
  return (
    <AppLayout>
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center gap-3">
          <BookOpen className="h-6 w-6 text-primary" />
          <div>
            <h1 className="text-xl font-semibold text-foreground">Central de Ajuda</h1>
            <p className="text-sm text-muted-foreground">Documentação operacional do RecuperaCRM</p>
          </div>
        </div>

        {SECTIONS.map((section) => {
          const Icon = section.icon;
          return (
            <Card key={section.id}>
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <Icon className="h-4 w-4" /> {section.title}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Accordion type="single" collapsible>
                  {section.items.map((item, i) => (
                    <AccordionItem key={i} value={`${section.id}-${i}`}>
                      <AccordionTrigger className="text-sm text-left">{item.q}</AccordionTrigger>
                      <AccordionContent className="text-sm text-muted-foreground">{item.a}</AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </AppLayout>
  );
}
