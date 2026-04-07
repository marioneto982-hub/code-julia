export interface PipelineStage {
  id: string;
  name: string;
  description: string;
  color: string;
  order: number;
  allowedNext: string[];
  suggestedActions: { label: string; action: string }[];
}

export const PIPELINE_STAGES: PipelineStage[] = [
  {
    id: 'imported', name: 'Importado', order: 1, color: 'gray',
    description: 'Caso recém-criado via importação ou manualmente. Aguarda validação.',
    allowedNext: ['em_validacao_cadastral'],
    suggestedActions: [
      { label: 'Iniciar validação cadastral', action: 'change_stage' },
    ],
  },
  {
    id: 'em_validacao_cadastral', name: 'Em validação cadastral', order: 2, color: 'blue',
    description: 'Dados do devedor sendo verificados e enriquecidos.',
    allowedNext: ['pronto_para_contato', 'contato_invalido'],
    suggestedActions: [
      { label: 'Validar dados cadastrais', action: 'validate' },
      { label: 'Enriquecer dados', action: 'enrich' },
    ],
  },
  {
    id: 'pronto_para_contato', name: 'Pronto para contato', order: 3, color: 'teal',
    description: 'Cadastro validado. Aguarda primeira abordagem.',
    allowedNext: ['primeira_tentativa'],
    suggestedActions: [
      { label: 'Realizar primeira ligação', action: 'register_contact' },
      { label: 'Enviar SMS de boas-vindas', action: 'send_sms' },
    ],
  },
  {
    id: 'primeira_tentativa', name: 'Primeira tentativa', order: 4, color: 'teal',
    description: 'Primeiro contato realizado ou tentado.',
    allowedNext: ['contato_estabelecido', 'sem_resposta', 'contato_invalido'],
    suggestedActions: [
      { label: 'Registrar resultado do contato', action: 'register_contact' },
    ],
  },
  {
    id: 'contato_estabelecido', name: 'Contato estabelecido', order: 5, color: 'blue',
    description: 'Devedor respondeu e reconheceu o contato.',
    allowedNext: ['em_negociacao', 'recusa_de_reconhecimento', 'contestacao'],
    suggestedActions: [
      { label: 'Iniciar negociação', action: 'change_stage' },
      { label: 'Enviar proposta', action: 'new_negotiation' },
    ],
  },
  {
    id: 'em_negociacao', name: 'Em negociação', order: 6, color: 'purple',
    description: 'Proposta em discussão ativa com o devedor.',
    allowedNext: ['promessa_de_pagamento', 'recusa_de_reconhecimento', 'contestacao', 'escalado_supervisor'],
    suggestedActions: [
      { label: 'Enviar proposta formalizada', action: 'new_negotiation' },
      { label: 'Agendar retorno em 48h', action: 'create_task' },
      { label: 'Registrar promessa de pagamento', action: 'new_promise' },
    ],
  },
  {
    id: 'promessa_de_pagamento', name: 'Promessa de pagamento', order: 7, color: 'amber',
    description: 'Devedor comprometeu-se com pagamento em data definida.',
    allowedNext: ['aguardando_pagamento', 'quebra_de_acordo'],
    suggestedActions: [
      { label: 'Emitir boleto', action: 'new_boleto' },
      { label: 'Confirmar pagamento amanhã', action: 'create_task' },
    ],
  },
  {
    id: 'aguardando_pagamento', name: 'Aguardando pagamento', order: 8, color: 'amber',
    description: 'Boleto emitido ou acordo assinado. Aguardando confirmação de pagamento.',
    allowedNext: ['pago_parcial', 'pago_total', 'quebra_de_acordo'],
    suggestedActions: [
      { label: 'Verificar pagamento', action: 'check_payment' },
      { label: 'Enviar lembrete', action: 'send_reminder' },
    ],
  },
  {
    id: 'pago_parcial', name: 'Pago parcial', order: 9, color: 'green',
    description: 'Pagamento parcial confirmado. Saldo residual em aberto.',
    allowedNext: ['aguardando_pagamento', 'em_negociacao', 'quebra_de_acordo', 'encerrado_com_recuperacao'],
    suggestedActions: [
      { label: 'Registrar pagamento parcial', action: 'register_payment' },
      { label: 'Renegociar saldo residual', action: 'new_negotiation' },
    ],
  },
  {
    id: 'pago_total', name: 'Pago total', order: 10, color: 'green',
    description: 'Dívida quitada integralmente.',
    allowedNext: ['encerrado_com_recuperacao'],
    suggestedActions: [
      { label: 'Encerrar caso com recuperação', action: 'change_stage' },
    ],
  },
  {
    id: 'quebra_de_acordo', name: 'Quebra de acordo', order: 11, color: 'red',
    description: 'Devedor não cumpriu promessa ou acordo firmado.',
    allowedNext: ['em_negociacao', 'escalado_supervisor', 'encerrado_sem_recuperacao'],
    suggestedActions: [
      { label: 'Escalar para supervisor', action: 'change_stage' },
      { label: 'Tentar renegociação', action: 'new_negotiation' },
      { label: 'Registrar inadimplência', action: 'add_note' },
    ],
  },
  {
    id: 'sem_resposta', name: 'Sem resposta', order: 12, color: 'gray',
    description: 'Múltiplas tentativas sem retorno do devedor.',
    allowedNext: ['primeira_tentativa', 'contato_invalido', 'encerrado_sem_recuperacao'],
    suggestedActions: [
      { label: 'Nova tentativa de contato', action: 'register_contact' },
      { label: 'Tentar outro canal', action: 'register_contact' },
    ],
  },
  {
    id: 'contato_invalido', name: 'Contato inválido', order: 13, color: 'red',
    description: 'Dados de contato inválidos ou desatualizados.',
    allowedNext: ['em_validacao_cadastral', 'encerrado_sem_recuperacao'],
    suggestedActions: [
      { label: 'Atualizar dados cadastrais', action: 'edit_debtor' },
      { label: 'Enriquecer dados', action: 'enrich' },
    ],
  },
  {
    id: 'recusa_de_reconhecimento', name: 'Recusa de reconhecimento', order: 14, color: 'red',
    description: 'Devedor nega a dívida ou se recusa a negociar.',
    allowedNext: ['contestacao', 'escalado_supervisor', 'encerrado_sem_recuperacao'],
    suggestedActions: [
      { label: 'Registrar contestação', action: 'change_stage' },
      { label: 'Escalar para supervisor', action: 'change_stage' },
    ],
  },
  {
    id: 'contestacao', name: 'Contestação', order: 15, color: 'red',
    description: 'Dívida em disputa formal ou jurídica.',
    allowedNext: ['escalado_humano', 'encerrado_sem_recuperacao'],
    suggestedActions: [
      { label: 'Escalar para atendente especializado', action: 'change_stage' },
      { label: 'Registrar documentação', action: 'upload_document' },
    ],
  },
  {
    id: 'escalado_humano', name: 'Escalado para humano', order: 16, color: 'purple',
    description: 'Caso requer intervenção de atendente humano especializado.',
    allowedNext: ['em_negociacao', 'contestacao', 'encerrado_sem_recuperacao'],
    suggestedActions: [
      { label: 'Assumir caso', action: 'assign' },
      { label: 'Registrar contato', action: 'register_contact' },
    ],
  },
  {
    id: 'escalado_supervisor', name: 'Escalado para supervisor', order: 17, color: 'purple',
    description: 'Caso requer decisão ou aprovação de supervisor.',
    allowedNext: ['em_negociacao', 'encerrado_sem_recuperacao'],
    suggestedActions: [
      { label: 'Revisar caso', action: 'review' },
      { label: 'Aprovar desconto especial', action: 'approve' },
    ],
  },
  {
    id: 'encerrado_sem_recuperacao', name: 'Encerrado sem recuperação', order: 18, color: 'gray',
    description: 'Caso encerrado sem recuperação do valor.',
    allowedNext: [],
    suggestedActions: [],
  },
  {
    id: 'encerrado_com_recuperacao', name: 'Encerrado com recuperação', order: 19, color: 'green',
    description: 'Caso encerrado com recuperação total ou parcial confirmada.',
    allowedNext: [],
    suggestedActions: [],
  },
];

// Also map old stages from existing data
const LEGACY_STAGE_MAP: Record<string, string> = {
  novo: 'imported',
  contato_inicial: 'primeira_tentativa',
  proposta_enviada: 'em_negociacao',
  acordo: 'aguardando_pagamento',
  pagamento: 'pago_parcial',
  inadimplente: 'quebra_de_acordo',
  encerrado: 'encerrado_sem_recuperacao',
  juridico: 'contestacao',
};

export const STAGE_MAP = Object.fromEntries(PIPELINE_STAGES.map(s => [s.id, s]));

export function resolveStage(stageId: string | null | undefined): PipelineStage {
  if (!stageId) return STAGE_MAP['imported'];
  return STAGE_MAP[stageId] || STAGE_MAP[LEGACY_STAGE_MAP[stageId]] || STAGE_MAP['imported'];
}

export function canTransition(from: string, to: string): boolean {
  const stage = STAGE_MAP[from];
  return stage?.allowedNext.includes(to) ?? false;
}

export function getAvailableTransitions(from: string): PipelineStage[] {
  const stage = STAGE_MAP[from];
  return (stage?.allowedNext ?? []).map(id => STAGE_MAP[id]).filter(Boolean);
}

export function getStageColor(color: string): string {
  const map: Record<string, string> = {
    gray: 'bg-muted text-muted-foreground',
    blue: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
    teal: 'bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-300',
    purple: 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300',
    amber: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
    green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300',
    red: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
  };
  return map[color] || map.gray;
}

export const KANBAN_VISIBLE_STAGES = PIPELINE_STAGES.filter(
  s => !['encerrado_sem_recuperacao', 'encerrado_com_recuperacao'].includes(s.id)
);

export function formatCurrency(v: number) {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
