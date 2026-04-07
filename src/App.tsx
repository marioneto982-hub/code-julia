import { lazy, Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes, useParams } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { Sentry } from "@/lib/sentry";
import { LoadingState } from "@/components/ui/loading-state";

// ─── Lazy-loaded pages ────────────────────────────────────
// Cada página só é carregada quando o usuário acessa a rota.
// Isso reduz o bundle inicial em ~40-60%.
const LoginPage = lazy(() => import("./pages/LoginPage"));
const ResetPasswordPage = lazy(() => import("./pages/ResetPasswordPage"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const DebtorsPage = lazy(() => import("./pages/DebtorsPage"));
const DebtorDetailPage = lazy(() => import("./pages/DebtorDetailPage"));
const DebtsPage = lazy(() => import("./pages/DebtsPage"));
const BoletosPage = lazy(() => import("./pages/BoletosPage"));
const CasesPage = lazy(() => import("./pages/CasesPage"));
const CaseDetailPage = lazy(() => import("./pages/CaseDetailPage"));
const CasesKanbanPage = lazy(() => import("./pages/CasesKanbanPage"));
const NegotiationsPage = lazy(() => import("./pages/NegotiationsPage"));
const AgreementsPage = lazy(() => import("./pages/AgreementsPage"));
const NegotiationDetailPage = lazy(() => import("./pages/NegotiationDetailPage"));
const ApprovalsPage = lazy(() => import("./pages/ApprovalsPage"));
const AuditPage = lazy(() => import("./pages/AuditPage"));
const InboxPage = lazy(() => import("./pages/InboxPage"));
const ImportPage = lazy(() => import("./pages/ImportPage"));
const ImportWizardPage = lazy(() => import("./pages/ImportWizardPage"));
const ManualCasePage = lazy(() => import("./pages/ManualCasePage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));
const EnhancedReportsPage = lazy(() => import("./pages/EnhancedReportsPage"));
const CollectionRulesPage = lazy(() => import("./pages/CollectionRulesPage"));
const CollectionPolicyPage = lazy(() => import("./pages/CollectionPolicyPage"));
const AutomationLogsPage = lazy(() => import("./pages/AutomationLogsPage"));
const ActionQueuePage = lazy(() => import("./pages/ActionQueuePage"));
const AutomationBlocksPage = lazy(() => import("./pages/AutomationBlocksPage"));
const RuleSimulatorPage = lazy(() => import("./pages/RuleSimulatorPage"));
const UserManagementPage = lazy(() => import("./pages/UserManagementPage"));
const PermissionsPage = lazy(() => import("./pages/PermissionsPage"));
const PortfolioAssignmentsPage = lazy(() => import("./pages/PortfolioAssignmentsPage"));
const CaseAssignmentPage = lazy(() => import("./pages/CaseAssignmentPage"));
const PromisesFullPage = lazy(() => import("./pages/PromisesFullPage"));
const AutoDispatchPage = lazy(() => import("./pages/AutoDispatchPage"));
const TemplateLibraryPage = lazy(() => import("./pages/TemplateLibraryPage"));
const TemplateEditorPage = lazy(() => import("./pages/TemplateEditorPage"));
const DocumentHistoryPage = lazy(() => import("./pages/DocumentHistoryPage"));
const DocumentGenerationPage = lazy(() => import("./pages/DocumentGenerationPage"));
const AgentConfigPage = lazy(() => import("./pages/AgentConfigPage"));
const EscalatedCasesPage = lazy(() => import("./pages/EscalatedCasesPage"));
const OperatorInboxPage = lazy(() => import("./pages/OperatorInboxPage"));
const AIAuditPage = lazy(() => import("./pages/AIAuditPage"));
const OperationalDashboardPage = lazy(() => import("./pages/OperationalDashboardPage"));
const IntegrationSettingsPage = lazy(() => import("./pages/IntegrationSettingsPage"));
const IntegrationLogsPage = lazy(() => import("./pages/IntegrationLogsPage"));
const SetupPage = lazy(() => import("./pages/SetupPage"));
const LGPDCompliancePage = lazy(() => import("./pages/LGPDCompliancePage"));
const RenegotiationPage = lazy(() => import("./pages/RenegotiationPage"));
const HealthDashboardPage = lazy(() => import("./pages/HealthDashboardPage"));
const RestrictionsPage = lazy(() => import("./pages/RestrictionsPage"));
const FinancialConfigPage = lazy(() => import("./pages/FinancialConfigPage"));
const NotificationsPage = lazy(() => import("./pages/NotificationsPage"));
const NotificationSettingsPage = lazy(() => import("./pages/NotificationSettingsPage"));
const TeamProductivityPage = lazy(() => import("./pages/TeamProductivityPage"));
const GoalsPage = lazy(() => import("./pages/GoalsPage"));
const ReconciliationPage = lazy(() => import("./pages/ReconciliationPage"));
const CommissionsPage = lazy(() => import("./pages/CommissionsPage"));
const DebtorPortalPage = lazy(() => import("./pages/DebtorPortalPage"));
const ApiKeysPage = lazy(() => import("./pages/ApiKeysPage"));
const WebhooksPage = lazy(() => import("./pages/WebhooksPage"));
const SubscriptionPage = lazy(() => import("./pages/SubscriptionPage"));
const ApiDocsPage = lazy(() => import("./pages/ApiDocsPage"));
const HelpPage = lazy(() => import("./pages/HelpPage"));
const NegativationProtestPage = lazy(() => import("./pages/NegativationProtestPage"));
const NegativationConfigPage = lazy(() => import("./pages/NegativationConfigPage"));
const VoIPDashboardPage = lazy(() => import("./pages/VoIPDashboardPage"));
const VoIPConfigPage = lazy(() => import("./pages/VoIPConfigPage"));
const AITestPage = lazy(() => import("./pages/AITestPage"));
const MassDispatchPage = lazy(() => import("./pages/MassDispatchPage"));
const ConversationErrorsPage = lazy(() => import("./pages/ConversationErrorsPage"));
const PaymentSettingsPage = lazy(() => import("./pages/PaymentSettingsPage"));
const ZapSignSettingsPage = lazy(() => import("./pages/ZapSignSettingsPage"));
const ClaudeSettingsPage = lazy(() => import("./pages/ClaudeSettingsPage"));
const SignedAgreementsPage = lazy(() => import("./pages/SignedAgreementsPage"));
const AgreementReviewPage = lazy(() => import("./pages/AgreementReviewPage"));
const ApprovalQueuePage = lazy(() => import("./pages/ApprovalQueuePage"));
const AutoBillingPage = lazy(() => import("./pages/AutoBillingPage"));
const ImportParcelasPage = lazy(() => import("./pages/ImportParcelasPage"));
const AutoChargeConfigPage = lazy(() => import("./pages/AutoChargeConfigPage"));
const PortfoliosPage = lazy(() => import("./pages/PortfoliosPage"));
const PortfolioDetailPage = lazy(() => import("./pages/PortfolioDetailPage"));
const OnboardingPage = lazy(() => import("./pages/OnboardingPage"));
const NotFound = lazy(() => import("./pages/NotFound"));

// ContactsPage é named export — wrapper para lazy
const ContactsPageLazy = lazy(() =>
  import("./pages/PlaceholderPages").then((mod) => ({ default: mod.ContactsPage }))
);

// ─── Redirect helpers ────────────────────────────────────
const PortfolioDetailRedirect = () => {
  const { id } = useParams<{ id: string }>();
  return <Navigate to={`/portfolios/${id}`} replace />;
};

// ─── Query Client ─────────────────────────────────────────
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      staleTime: 30_000, // 30s — evita refetch desnecessário
      refetchOnWindowFocus: false,
    },
  },
});

// ─── Protected Route wrapper ──────────────────────────────
function P({ children }: { children: React.ReactNode }) {
  return <ProtectedRoute>{children}</ProtectedRoute>;
}

// ─── Suspense fallback ────────────────────────────────────
function PageLoader() {
  return (
    <div className="flex items-center justify-center min-h-screen">
      <LoadingState rows={3} type="card" />
    </div>
  );
}

// ─── Error fallback (Sentry) ──────────────────────────────
function ErrorFallback() {
  return (
    <div className="flex flex-col items-center justify-center min-h-screen text-center p-8">
      <div className="h-16 w-16 rounded-full bg-destructive/10 flex items-center justify-center mb-4">
        <span className="text-2xl">⚠️</span>
      </div>
      <h2 className="text-lg font-semibold mb-2">Algo deu errado</h2>
      <p className="text-muted-foreground mb-4 max-w-md">
        Ocorreu um erro inesperado. Nossa equipe já foi notificada.
      </p>
      <button
        onClick={() => window.location.reload()}
        className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm"
      >
        Recarregar página
      </button>
    </div>
  );
}

// ─── App ──────────────────────────────────────────────────
const App = () => (
  <Sentry.ErrorBoundary fallback={<ErrorFallback />}>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <AuthProvider>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                {/* Rotas públicas */}
                <Route path="/login" element={<LoginPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/portal" element={<DebtorPortalPage />} />
                <Route path="/docs/api" element={<ApiDocsPage />} />

                {/* Dashboard & Operacional */}
                <Route path="/" element={<P><Dashboard /></P>} />
                <Route path="/operational" element={<P><OperationalDashboardPage /></P>} />
                <Route path="/inbox" element={<P><InboxPage /></P>} />

                {/* Carteiras — aliases /carteiras → /portfolios */}
                <Route path="/carteiras" element={<Navigate to="/portfolios" replace />} />
                <Route path="/carteiras/:id" element={<PortfolioDetailRedirect />} />
                <Route path="/portfolios" element={<P><PortfoliosPage /></P>} />
                <Route path="/portfolios/:id" element={<P><PortfolioDetailPage /></P>} />

                {/* Casos */}
                <Route path="/cases" element={<P><CasesPage /></P>} />
                <Route path="/cases/kanban" element={<P><CasesKanbanPage /></P>} />
                <Route path="/cases/new" element={<P><ManualCasePage /></P>} />
                <Route path="/cases/:id" element={<P><CaseDetailPage /></P>} />
                <Route path="/cases/:id/negotiation" element={<P><NegotiationDetailPage /></P>} />
                <Route path="/cases/:id/renegotiation" element={<P><RenegotiationPage /></P>} />

                {/* Devedores & Dívidas */}
                <Route path="/debtors" element={<P><DebtorsPage /></P>} />
                <Route path="/debtors/:id" element={<P><DebtorDetailPage /></P>} />
                <Route path="/debts" element={<P><DebtsPage /></P>} />
                <Route path="/contacts" element={<P><ContactsPageLazy /></P>} />

                {/* Negociações & Acordos */}
                <Route path="/negotiations" element={<P><NegotiationsPage /></P>} />
                <Route path="/agreements" element={<P><AgreementsPage /></P>} />
                <Route path="/agreements/:id" element={<P><AgreementReviewPage /></P>} />
                <Route path="/promises" element={<P><PromisesFullPage /></P>} />
                <Route path="/signed-agreements" element={<P><SignedAgreementsPage /></P>} />
                <Route path="/approval-queue" element={<P><ApprovalQueuePage /></P>} />
                <Route path="/auto-billing" element={<P><AutoBillingPage /></P>} />
                <Route path="/boletos" element={<P><BoletosPage /></P>} />

                {/* Documentos */}
                <Route path="/documents" element={<P><DocumentHistoryPage /></P>} />
                <Route path="/documents/templates" element={<P><TemplateLibraryPage /></P>} />
                <Route path="/documents/templates/:id" element={<P><TemplateEditorPage /></P>} />
                <Route path="/documents/history" element={<P><DocumentHistoryPage /></P>} />
                <Route path="/documents/generate" element={<P><DocumentGenerationPage /></P>} />

                {/* Governança */}
                <Route path="/approvals" element={<P><ApprovalsPage /></P>} />
                <Route path="/approvals/settings" element={<P><ApprovalsPage /></P>} />
                <Route path="/audit" element={<P><AuditPage /></P>} />
                <Route path="/audit/dashboard" element={<P><AuditPage /></P>} />
                <Route path="/reports" element={<P><EnhancedReportsPage /></P>} />

                {/* Importação */}
                <Route path="/import" element={<P><ImportPage /></P>} />
                <Route path="/import/wizard" element={<P><ImportWizardPage /></P>} />
                <Route path="/import/parcelas" element={<P><ImportParcelasPage /></P>} />

                {/* Automação & Regras */}
                <Route path="/collection-rules" element={<P><CollectionRulesPage /></P>} />
                <Route path="/collection-policy" element={<P><CollectionPolicyPage /></P>} />
                <Route path="/automation-logs" element={<P><AutomationLogsPage /></P>} />
                <Route path="/action-queue" element={<P><ActionQueuePage /></P>} />
                <Route path="/automation-blocks" element={<P><AutomationBlocksPage /></P>} />
                <Route path="/rule-simulator" element={<P><RuleSimulatorPage /></P>} />

                {/* IA & Atendimento */}
                <Route path="/ai-config" element={<P><AgentConfigPage /></P>} />
                <Route path="/escalated-cases" element={<P><EscalatedCasesPage /></P>} />
                <Route path="/operator-inbox" element={<P><OperatorInboxPage /></P>} />
                <Route path="/ai-audit" element={<P><AIAuditPage /></P>} />
                <Route path="/ai-test" element={<P><AITestPage /></P>} />
                <Route path="/errors" element={<P><ConversationErrorsPage /></P>} />
                <Route path="/settings/auto-dispatch" element={<Navigate to="/ai-config" replace />} />
                <Route path="/mass-dispatch" element={<P><MassDispatchPage /></P>} />

                {/* Configurações & Admin */}
                <Route path="/settings" element={<P><SettingsPage /></P>} />
                <Route path="/settings/payments" element={<P><PaymentSettingsPage /></P>} />
                <Route path="/settings/zapsign" element={<P><ZapSignSettingsPage /></P>} />
                <Route path="/settings/claude" element={<P><ClaudeSettingsPage /></P>} />
                <Route path="/settings/auto-charge" element={<P><AutoChargeConfigPage /></P>} />
                <Route path="/settings/notifications" element={<P><NotificationSettingsPage /></P>} />
                <Route path="/users" element={<P><UserManagementPage /></P>} />
                <Route path="/permissions" element={<P><PermissionsPage /></P>} />
                <Route path="/portfolio-assignments" element={<P><PortfolioAssignmentsPage /></P>} />
                <Route path="/case-assignment" element={<P><CaseAssignmentPage /></P>} />
                <Route path="/setup" element={<P><SetupPage /></P>} />

                {/* Integrações */}
                <Route path="/integrations" element={<P><IntegrationSettingsPage /></P>} />
                <Route path="/integrations/logs" element={<P><IntegrationLogsPage /></P>} />

                {/* Compliance */}
                <Route path="/compliance/lgpd" element={<P><LGPDCompliancePage /></P>} />
                <Route path="/compliance/restrictions" element={<P><RestrictionsPage /></P>} />

                {/* Admin avançado */}
                <Route path="/admin/health" element={<P><HealthDashboardPage /></P>} />
                <Route path="/admin/financial-config" element={<P><FinancialConfigPage /></P>} />
                <Route path="/admin/goals" element={<P><GoalsPage /></P>} />
                <Route path="/admin/api-keys" element={<P><ApiKeysPage /></P>} />
                <Route path="/admin/webhooks" element={<P><WebhooksPage /></P>} />
                <Route path="/admin/subscription" element={<P><SubscriptionPage /></P>} />

                {/* Financeiro */}
                <Route path="/finance/reconciliation" element={<P><ReconciliationPage /></P>} />
                <Route path="/finance/commissions" element={<P><CommissionsPage /></P>} />

                {/* Equipe */}
                <Route path="/team/productivity" element={<P><TeamProductivityPage /></P>} />
                <Route path="/notifications" element={<P><NotificationsPage /></P>} />

                {/* Negativação & VoIP */}
                <Route path="/negativation" element={<P><NegativationProtestPage /></P>} />
                <Route path="/negativation/config" element={<P><NegativationConfigPage /></P>} />
                <Route path="/voip" element={<P><VoIPDashboardPage /></P>} />
                <Route path="/voip/config" element={<P><VoIPConfigPage /></P>} />

                {/* Onboarding */}
                <Route path="/onboarding" element={<P><OnboardingPage /></P>} />

                {/* Ajuda */}
                <Route path="/help" element={<P><HelpPage /></P>} />

                {/* 404 */}
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </AuthProvider>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  </Sentry.ErrorBoundary>
);

export default App;
