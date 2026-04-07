import type { Debtor, Debt, CollectionCase, Contact, Negotiation, Agreement, ApprovalRequest, AuditEntry } from '@/types';

export const mockDebtors: Debtor[] = [
  { id: '1', name: 'Carlos Alberto Mendes', document: '123.456.789-00', documentType: 'cpf', email: 'carlos.mendes@email.com', phonePrimary: '(11) 98765-4321', city: 'São Paulo', state: 'SP', contactScore: 78, tags: ['prioritário', 'whatsapp-ativo'], createdAt: '2024-08-15' },
  { id: '2', name: 'Maria Silva Transportes LTDA', document: '12.345.678/0001-90', documentType: 'cnpj', email: 'financeiro@mariasilva.com', phonePrimary: '(21) 97654-3210', city: 'Rio de Janeiro', state: 'RJ', contactScore: 45, tags: ['empresa', 'recusa-anterior'], createdAt: '2024-06-20' },
  { id: '3', name: 'José Pereira dos Santos', document: '987.654.321-00', documentType: 'cpf', email: 'jose.santos@email.com', phonePrimary: '(31) 99876-5432', city: 'Belo Horizonte', state: 'MG', contactScore: 92, tags: ['bom-pagador-historico'], createdAt: '2024-09-01' },
  { id: '4', name: 'Ana Beatriz Ferreira', document: '456.789.123-00', documentType: 'cpf', email: 'ana.ferreira@email.com', phonePrimary: '(41) 98234-5678', city: 'Curitiba', state: 'PR', contactScore: 33, tags: ['sem-contato', 'telefone-inválido'], createdAt: '2024-07-10' },
  { id: '5', name: 'Distribuidora Nordeste EIRELI', document: '98.765.432/0001-10', documentType: 'cnpj', email: 'cobranca@distnordeste.com', phonePrimary: '(85) 99123-4567', city: 'Fortaleza', state: 'CE', contactScore: 61, tags: ['empresa', 'alto-valor'], createdAt: '2024-05-03' },
  { id: '6', name: 'Roberto Lima Oliveira', document: '321.654.987-00', documentType: 'cpf', email: 'roberto.lima@email.com', phonePrimary: '(71) 98456-7890', city: 'Salvador', state: 'BA', contactScore: 55, tags: ['promessa-quebrada'], createdAt: '2024-10-22' },
];

export const mockDebts: Debt[] = [
  { id: 'd1', debtorId: '1', debtorName: 'Carlos Alberto Mendes', creditorName: 'Banco Nacional', externalReference: 'BN-2023-45678', originalAmount: 15420.00, totalAmount: 22135.80, dueDate: '2023-03-15', daysOverdue: 742, agingBucket: '360+', status: 'em_negociacao', portfolioName: 'Carteira Banco Nacional Q1' },
  { id: 'd2', debtorId: '1', debtorName: 'Carlos Alberto Mendes', creditorName: 'Financeira Crédito Fácil', externalReference: 'CF-2023-11234', originalAmount: 8750.00, totalAmount: 12460.50, dueDate: '2023-06-20', daysOverdue: 645, agingBucket: '360+', status: 'aberta', portfolioName: 'Carteira Crédito Fácil' },
  { id: 'd3', debtorId: '2', debtorName: 'Maria Silva Transportes LTDA', creditorName: 'Leasing Corp', externalReference: 'LC-2024-78901', originalAmount: 145000.00, totalAmount: 178350.00, dueDate: '2024-01-10', daysOverdue: 441, agingBucket: '360+', status: 'em_negociacao', portfolioName: 'Carteira Leasing Corp' },
  { id: 'd4', debtorId: '3', debtorName: 'José Pereira dos Santos', creditorName: 'Banco Nacional', externalReference: 'BN-2024-56789', originalAmount: 3200.00, totalAmount: 4150.40, dueDate: '2024-06-15', daysOverdue: 284, agingBucket: '181-360', status: 'acordo_firmado', portfolioName: 'Carteira Banco Nacional Q1' },
  { id: 'd5', debtorId: '4', debtorName: 'Ana Beatriz Ferreira', creditorName: 'Telecom Plus', externalReference: 'TP-2024-33445', originalAmount: 1890.00, totalAmount: 2456.70, dueDate: '2024-08-01', daysOverdue: 237, agingBucket: '181-360', status: 'aberta', portfolioName: 'Carteira Telecom Plus' },
  { id: 'd6', debtorId: '5', debtorName: 'Distribuidora Nordeste EIRELI', creditorName: 'Indústria Nacional', externalReference: 'IN-2023-99001', originalAmount: 287500.00, totalAmount: 352125.00, dueDate: '2023-09-30', daysOverdue: 543, agingBucket: '360+', status: 'judicial', portfolioName: 'Carteira Indústria Nacional' },
  { id: 'd7', debtorId: '6', debtorName: 'Roberto Lima Oliveira', creditorName: 'Financeira Crédito Fácil', externalReference: 'CF-2024-22334', originalAmount: 6300.00, totalAmount: 8190.00, dueDate: '2024-04-20', daysOverdue: 340, agingBucket: '181-360', status: 'em_negociacao', portfolioName: 'Carteira Crédito Fácil' },
];

export const mockCases: CollectionCase[] = [
  { id: 'c1', debtorId: '1', debtorName: 'Carlos Alberto Mendes', debtorDocument: '123.456.789-00', totalDebt: 34596.30, debtsCount: 2, stage: 'em_negociacao', assignedTo: 'IA RecuperaBot', assignedType: 'ai', portfolioName: 'Carteira Banco Nacional Q1', lastContact: '2026-03-25T14:30:00', nextAction: 'Enviar contraproposta via WhatsApp', nextActionDate: '2026-03-26T09:00:00', contactScore: 78, priority: 'alta' },
  { id: 'c2', debtorId: '2', debtorName: 'Maria Silva Transportes LTDA', debtorDocument: '12.345.678/0001-90', totalDebt: 178350.00, debtsCount: 1, stage: 'proposta_enviada', assignedTo: 'Fernanda Costa', assignedType: 'human', portfolioName: 'Carteira Leasing Corp', lastContact: '2026-03-24T11:15:00', nextAction: 'Aguardar resposta da proposta', nextActionDate: '2026-03-27T09:00:00', contactScore: 45, priority: 'alta' },
  { id: 'c3', debtorId: '3', debtorName: 'José Pereira dos Santos', debtorDocument: '987.654.321-00', totalDebt: 4150.40, debtsCount: 1, stage: 'acordo', assignedTo: 'IA RecuperaBot', assignedType: 'ai', portfolioName: 'Carteira Banco Nacional Q1', lastContact: '2026-03-22T16:45:00', nextAction: 'Acompanhar 1ª parcela', nextActionDate: '2026-04-05T09:00:00', contactScore: 92, priority: 'baixa' },
  { id: 'c4', debtorId: '4', debtorName: 'Ana Beatriz Ferreira', debtorDocument: '456.789.123-00', totalDebt: 2456.70, debtsCount: 1, stage: 'contato_inicial', assignedTo: 'IA RecuperaBot', assignedType: 'ai', portfolioName: 'Carteira Telecom Plus', lastContact: '2026-03-20T10:00:00', nextAction: 'Tentativa de contato por e-mail', nextActionDate: '2026-03-26T10:00:00', contactScore: 33, priority: 'media' },
  { id: 'c5', debtorId: '5', debtorName: 'Distribuidora Nordeste EIRELI', debtorDocument: '98.765.432/0001-10', totalDebt: 352125.00, debtsCount: 1, stage: 'juridico', assignedTo: 'Dr. Ricardo Alves', assignedType: 'human', portfolioName: 'Carteira Indústria Nacional', lastContact: '2026-03-18T09:30:00', nextAction: 'Protocolar notificação extrajudicial', nextActionDate: '2026-03-28T09:00:00', contactScore: 61, priority: 'alta' },
  { id: 'c6', debtorId: '6', debtorName: 'Roberto Lima Oliveira', debtorDocument: '321.654.987-00', totalDebt: 8190.00, debtsCount: 1, stage: 'em_negociacao', assignedTo: 'Fernanda Costa', assignedType: 'human', portfolioName: 'Carteira Crédito Fácil', lastContact: '2026-03-25T16:20:00', nextAction: 'Ligar para reforçar proposta', nextActionDate: '2026-03-26T14:00:00', contactScore: 55, priority: 'media' },
];

export const mockContacts: Contact[] = [
  { id: 'ct1', caseId: 'c1', channel: 'whatsapp', direction: 'outbound', agentType: 'ai', agentName: 'IA RecuperaBot', content: 'Olá Carlos, tudo bem? Estamos entrando em contato sobre uma pendência financeira. Gostaríamos de encontrar a melhor solução para resolver essa situação. Posso apresentar algumas opções?', createdAt: '2026-03-25T14:30:00' },
  { id: 'ct2', caseId: 'c1', channel: 'whatsapp', direction: 'inbound', agentType: 'human', agentName: 'Carlos Alberto', content: 'Boa tarde. Qual o valor? Posso parcelar?', aiIntent: 'duvida', escalated: false, createdAt: '2026-03-25T14:35:00' },
  { id: 'ct3', caseId: 'c1', channel: 'whatsapp', direction: 'outbound', agentType: 'ai', agentName: 'IA RecuperaBot', content: 'Claro, Carlos! O valor total atualizado é de R$ 34.596,30. Temos condições especiais: à vista com 35% de desconto (R$ 22.487,60) ou em até 12x de R$ 3.179,94. Qual opção te interessa mais?', createdAt: '2026-03-25T14:36:00' },
  { id: 'ct4', caseId: 'c1', channel: 'whatsapp', direction: 'inbound', agentType: 'human', agentName: 'Carlos Alberto', content: 'Em 12x fica pesado. Consigo em 18x? E com um desconto melhor?', aiIntent: 'aceite', escalated: false, createdAt: '2026-03-25T14:40:00' },
  { id: 'ct5', caseId: 'c1', channel: 'whatsapp', direction: 'outbound', agentType: 'ai', agentName: 'IA RecuperaBot', content: 'Entendo, Carlos. Vou verificar essa possibilidade com nosso supervisor. Um momento, por favor.', escalated: true, createdAt: '2026-03-25T14:41:00' },
  { id: 'ct6', caseId: 'c2', channel: 'email', direction: 'outbound', agentType: 'human', agentName: 'Fernanda Costa', content: 'Prezados, conforme negociação, segue proposta formal de acordo para quitação do débito referente ao contrato de leasing LC-2024-78901. Valor: R$ 142.680,00 (20% de desconto) em 24 parcelas.', createdAt: '2026-03-24T11:15:00' },
  { id: 'ct7', caseId: 'c6', channel: 'phone', direction: 'outbound', agentType: 'human', agentName: 'Fernanda Costa', content: 'Ligação realizada. Devedor informou que está passando por dificuldades mas quer negociar. Solicitou proposta com desconto maior. Duração: 8min.', createdAt: '2026-03-25T16:20:00' },
];

export const mockNegotiations: Negotiation[] = [
  { id: 'n1', caseId: 'c1', debtorName: 'Carlos Alberto Mendes', originalTotal: 34596.30, discountPercent: 35, finalAmount: 22487.60, installments: 1, status: 'proposta_enviada', requiresApproval: false, proposedBy: 'system', createdAt: '2026-03-25T14:36:00', expiresAt: '2026-03-28T14:36:00' },
  { id: 'n2', caseId: 'c1', debtorName: 'Carlos Alberto Mendes', originalTotal: 34596.30, discountPercent: 8, finalAmount: 31828.60, installments: 12, status: 'contraproposta', requiresApproval: false, proposedBy: 'system', createdAt: '2026-03-25T14:36:00', expiresAt: '2026-03-28T14:36:00' },
  { id: 'n3', caseId: 'c2', debtorName: 'Maria Silva Transportes LTDA', originalTotal: 178350.00, discountPercent: 20, finalAmount: 142680.00, installments: 24, status: 'proposta_enviada', requiresApproval: true, approvalStatus: 'approved', proposedBy: 'operator', createdAt: '2026-03-24T11:15:00', expiresAt: '2026-03-31T11:15:00' },
  { id: 'n4', caseId: 'c3', debtorName: 'José Pereira dos Santos', originalTotal: 4150.40, discountPercent: 25, finalAmount: 3112.80, installments: 6, status: 'aceito', requiresApproval: false, proposedBy: 'system', createdAt: '2026-03-22T16:45:00', expiresAt: '2026-03-25T16:45:00' },
  { id: 'n5', caseId: 'c6', debtorName: 'Roberto Lima Oliveira', originalTotal: 8190.00, discountPercent: 15, finalAmount: 6961.50, installments: 10, status: 'proposta_enviada', requiresApproval: false, proposedBy: 'operator', createdAt: '2026-03-25T16:20:00', expiresAt: '2026-03-28T16:20:00' },
];

export const mockAgreements: Agreement[] = [
  { id: 'a1', negotiationId: 'n4', debtorName: 'José Pereira dos Santos', totalAmount: 3112.80, installments: 6, paidInstallments: 0, nextDueDate: '2026-04-05', status: 'ativo' },
];

export const mockApprovals: ApprovalRequest[] = [
  { id: 'ap1', action: 'Desconto acima de 30%', entityType: 'Negociação', entityDescription: 'Carlos A. Mendes — 35% desconto à vista (R$ 22.487,60)', requestedBy: 'IA RecuperaBot', requestedAt: '2026-03-25T14:36:00', status: 'pending', details: 'Devedor demonstrou interesse em quitar à vista. Desconto de 35% proposto automaticamente por estar dentro da faixa de carteira antiga (360+ dias).' },
  { id: 'ap2', action: 'Acordo acima de 12 parcelas', entityType: 'Negociação', entityDescription: 'Maria Silva Transportes — 24x de R$ 5.945,00', requestedBy: 'Fernanda Costa', requestedAt: '2026-03-24T10:45:00', status: 'approved', details: 'Empresa com capacidade de pagamento comprovada. Contrato de leasing de alto valor. Parcelamento em 24x solicitado pelo financeiro da empresa.' },
  { id: 'ap3', action: 'Baixa manual de dívida', entityType: 'Dívida', entityDescription: 'Ana Beatriz Ferreira — R$ 2.456,70 (prescrição iminente)', requestedBy: 'Fernanda Costa', requestedAt: '2026-03-25T09:00:00', status: 'pending', details: 'Dívida próxima da prescrição (30 dias). Devedor sem contato. Score de contactabilidade: 33. Recomendação: baixa por inviabilidade de recuperação.' },
];

export const mockAuditLog: AuditEntry[] = [
  { id: 'au1', userId: 'sys', userName: 'Sistema', entityType: 'Carteira', entityId: 'p1', action: 'import', description: 'Importação de carteira "Banco Nacional Q1" — 127 devedores, R$ 2.3M em dívidas', createdAt: '2026-03-20T08:00:00' },
  { id: 'au2', userId: 'u2', userName: 'Fernanda Costa', entityType: 'Negociação', entityId: 'n3', action: 'create', description: 'Proposta de acordo criada para Maria Silva Transportes — R$ 142.680,00 em 24x', createdAt: '2026-03-24T11:15:00' },
  { id: 'au3', userId: 'u1', userName: 'Admin', entityType: 'Aprovação', entityId: 'ap2', action: 'approve', description: 'Aprovação: acordo 24x para Maria Silva Transportes LTDA', createdAt: '2026-03-24T11:30:00' },
  { id: 'au4', userId: 'ai', userName: 'IA RecuperaBot', entityType: 'Contato', entityId: 'ct1', action: 'create', description: 'Mensagem WhatsApp enviada para Carlos Alberto Mendes — contato inicial', createdAt: '2026-03-25T14:30:00' },
  { id: 'au5', userId: 'ai', userName: 'IA RecuperaBot', entityType: 'Escalação', entityId: 'c1', action: 'escalate', description: 'Caso C1 escalado para humano — devedor solicitou condições fora da faixa permitida (18x)', createdAt: '2026-03-25T14:41:00' },
  { id: 'au6', userId: 'u2', userName: 'Fernanda Costa', entityType: 'Contato', entityId: 'ct7', action: 'create', description: 'Ligação registrada para Roberto Lima Oliveira — 8min, devedor quer negociar', createdAt: '2026-03-25T16:20:00' },
];

export const dashboardMetrics = {
  totalPortfolio: 571868.40,
  totalRecovered: 3112.80,
  recoveryRate: 0.54,
  activeCases: 6,
  pendingApprovals: 2,
  todayContacts: 14,
  aiResolutionRate: 42,
  avgResponseTime: '2h 15min',
  agreementsThisMonth: 3,
  overdueAgreements: 0,
  casesbyStage: [
    { stage: 'Contato Inicial', count: 1, value: 2456.70 },
    { stage: 'Em Negociação', count: 2, value: 42786.30 },
    { stage: 'Proposta Enviada', count: 1, value: 178350.00 },
    { stage: 'Acordo', count: 1, value: 4150.40 },
    { stage: 'Jurídico', count: 1, value: 352125.00 },
  ],
  agingDistribution: [
    { bucket: '91-180d', count: 0, value: 0 },
    { bucket: '181-360d', count: 3, value: 14797.10 },
    { bucket: '360d+', count: 3, value: 565071.30 },
  ],
  channelPerformance: [
    { channel: 'WhatsApp', sent: 42, responded: 28, rate: 66.7 },
    { channel: 'E-mail', sent: 18, responded: 5, rate: 27.8 },
    { channel: 'Telefone', sent: 12, responded: 8, rate: 66.7 },
  ],
};
