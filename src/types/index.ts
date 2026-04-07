export type DebtStatus = 'aberta' | 'em_negociacao' | 'acordo_firmado' | 'paga' | 'prescrita' | 'judicial' | 'cancelada';
export type AgingBucket = '0-30' | '31-60' | '61-90' | '91-180' | '181-360' | '360+';
export type ChannelType = 'whatsapp' | 'email' | 'phone' | 'sms' | 'letter';
export type AgentType = 'ai' | 'human';
export type NegotiationStatus = 'proposta_enviada' | 'contraproposta' | 'aceito' | 'rejeitado' | 'expirado' | 'cancelado';
export type PaymentStatus = 'pending' | 'paid' | 'overdue' | 'cancelled';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected';
export type CaseStage = 'novo' | 'contato_inicial' | 'em_negociacao' | 'proposta_enviada' | 'acordo' | 'pagamento' | 'inadimplente' | 'encerrado' | 'juridico';
export type ContactDirection = 'inbound' | 'outbound';
export type AIIntent = 'aceite' | 'recusa' | 'duvida' | 'agressividade' | 'silencio' | 'contestacao' | 'promessa';

export interface Debtor {
  id: string;
  name: string;
  document: string;
  documentType: 'cpf' | 'cnpj';
  email: string;
  phonePrimary: string;
  phoneSecondary?: string;
  city: string;
  state: string;
  contactScore: number;
  tags: string[];
  createdAt: string;
}

export interface Debt {
  id: string;
  debtorId: string;
  debtorName: string;
  creditorName: string;
  externalReference: string;
  originalAmount: number;
  totalAmount: number;
  dueDate: string;
  daysOverdue: number;
  agingBucket: AgingBucket;
  status: DebtStatus;
  portfolioName: string;
}

export interface CollectionCase {
  id: string;
  debtorId: string;
  debtorName: string;
  debtorDocument: string;
  totalDebt: number;
  debtsCount: number;
  stage: CaseStage;
  assignedTo: string;
  assignedType: AgentType;
  portfolioName: string;
  lastContact: string;
  nextAction: string;
  nextActionDate: string;
  contactScore: number;
  priority: 'alta' | 'media' | 'baixa';
}

export interface Contact {
  id: string;
  caseId: string;
  channel: ChannelType;
  direction: ContactDirection;
  agentType: AgentType;
  agentName: string;
  content: string;
  aiIntent?: AIIntent;
  escalated?: boolean;
  createdAt: string;
}

export interface Negotiation {
  id: string;
  caseId: string;
  debtorName: string;
  originalTotal: number;
  discountPercent: number;
  finalAmount: number;
  installments: number;
  status: NegotiationStatus;
  requiresApproval: boolean;
  approvalStatus?: ApprovalStatus;
  proposedBy: 'system' | 'operator' | 'debtor';
  createdAt: string;
  expiresAt: string;
}

export interface Agreement {
  id: string;
  negotiationId: string;
  debtorName: string;
  totalAmount: number;
  installments: number;
  paidInstallments: number;
  nextDueDate: string;
  status: 'ativo' | 'quitado' | 'quebrado' | 'cancelado';
}

export interface ApprovalRequest {
  id: string;
  action: string;
  entityType: string;
  entityDescription: string;
  requestedBy: string;
  requestedAt: string;
  status: ApprovalStatus;
  details: string;
}

export interface AuditEntry {
  id: string;
  userId: string;
  userName: string;
  entityType: string;
  entityId: string;
  action: string;
  description: string;
  createdAt: string;
}

export interface MetricCard {
  label: string;
  value: string | number;
  change?: number;
  changeLabel?: string;
  icon?: string;
}
