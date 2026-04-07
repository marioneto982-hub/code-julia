import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import LoginPage from "./pages/LoginPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import Dashboard from "./pages/Dashboard";
import DebtorsPage from "./pages/DebtorsPage";
import DebtorDetailPage from "./pages/DebtorDetailPage";
import DebtsPage from "./pages/DebtsPage";
import BoletosPage from "./pages/BoletosPage";
import CasesPage from "./pages/CasesPage";
import CaseDetailPage from "./pages/CaseDetailPage";
import CasesKanbanPage from "./pages/CasesKanbanPage";
import NegotiationsPage from "./pages/NegotiationsPage";
import AgreementsPage from "./pages/AgreementsPage";
import NegotiationDetailPage from "./pages/NegotiationDetailPage";
import ApprovalsPage from "./pages/ApprovalsPage";
import AuditPage from "./pages/AuditPage";
import InboxPage from "./pages/InboxPage";
import ImportPage from "./pages/ImportPage";
import ImportWizardPage from "./pages/ImportWizardPage";
import ManualCasePage from "./pages/ManualCasePage";
import SettingsPage from "./pages/SettingsPage";
import EnhancedReportsPage from "./pages/EnhancedReportsPage";
import CollectionRulesPage from "./pages/CollectionRulesPage";
import CollectionPolicyPage from "./pages/CollectionPolicyPage";
import AutomationLogsPage from "./pages/AutomationLogsPage";
import ActionQueuePage from "./pages/ActionQueuePage";
import AutomationBlocksPage from "./pages/AutomationBlocksPage";
import RuleSimulatorPage from "./pages/RuleSimulatorPage";
import UserManagementPage from "./pages/UserManagementPage";
import PermissionsPage from "./pages/PermissionsPage";
import PortfolioAssignmentsPage from "./pages/PortfolioAssignmentsPage";
import CaseAssignmentPage from "./pages/CaseAssignmentPage";
import { ContactsPage } from "./pages/PlaceholderPages";
import PromisesFullPage from "./pages/PromisesFullPage";
import AutoDispatchPage from "./pages/AutoDispatchPage";
import TemplateLibraryPage from "./pages/TemplateLibraryPage";
import TemplateEditorPage from "./pages/TemplateEditorPage";
import DocumentHistoryPage from "./pages/DocumentHistoryPage";
import DocumentGenerationPage from "./pages/DocumentGenerationPage";
import AgentConfigPage from "./pages/AgentConfigPage";
import EscalatedCasesPage from "./pages/EscalatedCasesPage";
import OperatorInboxPage from "./pages/OperatorInboxPage";
import AIAuditPage from "./pages/AIAuditPage";
import OperationalDashboardPage from "./pages/OperationalDashboardPage";
import IntegrationSettingsPage from "./pages/IntegrationSettingsPage";
import IntegrationLogsPage from "./pages/IntegrationLogsPage";
import SetupPage from "./pages/SetupPage";
import LGPDCompliancePage from "./pages/LGPDCompliancePage";
import RenegotiationPage from "./pages/RenegotiationPage";
import HealthDashboardPage from "./pages/HealthDashboardPage";
import RestrictionsPage from "./pages/RestrictionsPage";
import FinancialConfigPage from "./pages/FinancialConfigPage";
import NotificationsPage from "./pages/NotificationsPage";
import NotificationSettingsPage from "./pages/NotificationSettingsPage";
import TeamProductivityPage from "./pages/TeamProductivityPage";
import GoalsPage from "./pages/GoalsPage";
import ReconciliationPage from "./pages/ReconciliationPage";
import CommissionsPage from "./pages/CommissionsPage";
import DebtorPortalPage from "./pages/DebtorPortalPage";
import ApiKeysPage from "./pages/ApiKeysPage";
import WebhooksPage from "./pages/WebhooksPage";
import SubscriptionPage from "./pages/SubscriptionPage";
import ApiDocsPage from "./pages/ApiDocsPage";
import HelpPage from "./pages/HelpPage";
import NegativationProtestPage from "./pages/NegativationProtestPage";
import NegativationConfigPage from "./pages/NegativationConfigPage";
import VoIPDashboardPage from "./pages/VoIPDashboardPage";
import VoIPConfigPage from "./pages/VoIPConfigPage";
import AITestPage from "./pages/AITestPage";
import MassDispatchPage from "./pages/MassDispatchPage";
import ConversationErrorsPage from "./pages/ConversationErrorsPage";
import PaymentSettingsPage from "./pages/PaymentSettingsPage";
import ZapSignSettingsPage from "./pages/ZapSignSettingsPage";
import SignedAgreementsPage from "./pages/SignedAgreementsPage";
import AgreementReviewPage from "./pages/AgreementReviewPage";
import ImportStorePage from "./pages/ImportStorePage";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

function P({ children }: { children: React.ReactNode }) {
  return <ProtectedRoute>{children}</ProtectedRoute>;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/" element={<P><Dashboard /></P>} />
            <Route path="/operational" element={<P><OperationalDashboardPage /></P>} />
            <Route path="/inbox" element={<P><InboxPage /></P>} />
            <Route path="/cases" element={<P><CasesPage /></P>} />
            <Route path="/cases/kanban" element={<P><CasesKanbanPage /></P>} />
            <Route path="/cases/new" element={<P><ManualCasePage /></P>} />
            <Route path="/cases/:id" element={<P><CaseDetailPage /></P>} />
            <Route path="/cases/:id/negotiation" element={<P><NegotiationDetailPage /></P>} />
            <Route path="/cases/:id/renegotiation" element={<P><RenegotiationPage /></P>} />
            <Route path="/debtors" element={<P><DebtorsPage /></P>} />
            <Route path="/debtors/:id" element={<P><DebtorDetailPage /></P>} />
            <Route path="/debts" element={<P><DebtsPage /></P>} />
            <Route path="/contacts" element={<P><ContactsPage /></P>} />
            <Route path="/negotiations" element={<P><NegotiationsPage /></P>} />
            <Route path="/agreements" element={<P><AgreementsPage /></P>} />
            <Route path="/promises" element={<P><PromisesFullPage /></P>} />
            <Route path="/documents" element={<P><DocumentHistoryPage /></P>} />
            <Route path="/documents/templates" element={<P><TemplateLibraryPage /></P>} />
            <Route path="/documents/templates/:id" element={<P><TemplateEditorPage /></P>} />
            <Route path="/documents/history" element={<P><DocumentHistoryPage /></P>} />
            <Route path="/documents/generate" element={<P><DocumentGenerationPage /></P>} />
            <Route path="/approvals" element={<P><ApprovalsPage /></P>} />
            <Route path="/approvals/settings" element={<P><ApprovalsPage /></P>} />
            <Route path="/audit" element={<P><AuditPage /></P>} />
            <Route path="/audit/dashboard" element={<P><AuditPage /></P>} />
            <Route path="/boletos" element={<P><BoletosPage /></P>} />
            <Route path="/reports" element={<P><EnhancedReportsPage /></P>} />
            <Route path="/import" element={<P><ImportPage /></P>} />
            <Route path="/import/wizard" element={<P><ImportWizardPage /></P>} />
            <Route path="/import/store" element={<P><ImportStorePage /></P>} />
            <Route path="/collection-rules" element={<P><CollectionRulesPage /></P>} />
            <Route path="/collection-policy" element={<P><CollectionPolicyPage /></P>} />
            <Route path="/automation-logs" element={<P><AutomationLogsPage /></P>} />
            <Route path="/action-queue" element={<P><ActionQueuePage /></P>} />
            <Route path="/automation-blocks" element={<P><AutomationBlocksPage /></P>} />
            <Route path="/rule-simulator" element={<P><RuleSimulatorPage /></P>} />
            <Route path="/settings" element={<P><SettingsPage /></P>} />
            <Route path="/users" element={<P><UserManagementPage /></P>} />
            <Route path="/permissions" element={<P><PermissionsPage /></P>} />
            <Route path="/portfolio-assignments" element={<P><PortfolioAssignmentsPage /></P>} />
            <Route path="/case-assignment" element={<P><CaseAssignmentPage /></P>} />
            <Route path="/ai-config" element={<P><AgentConfigPage /></P>} />
            <Route path="/escalated-cases" element={<P><EscalatedCasesPage /></P>} />
            <Route path="/operator-inbox" element={<P><OperatorInboxPage /></P>} />
            <Route path="/ai-audit" element={<P><AIAuditPage /></P>} />
            <Route path="/integrations" element={<P><IntegrationSettingsPage /></P>} />
            <Route path="/integrations/logs" element={<P><IntegrationLogsPage /></P>} />
            <Route path="/setup" element={<P><SetupPage /></P>} />
            <Route path="/compliance/lgpd" element={<P><LGPDCompliancePage /></P>} />
            <Route path="/admin/health" element={<P><HealthDashboardPage /></P>} />
            <Route path="/compliance/restrictions" element={<P><RestrictionsPage /></P>} />
            <Route path="/admin/financial-config" element={<P><FinancialConfigPage /></P>} />
            <Route path="/notifications" element={<P><NotificationsPage /></P>} />
            <Route path="/settings/notifications" element={<P><NotificationSettingsPage /></P>} />
            <Route path="/team/productivity" element={<P><TeamProductivityPage /></P>} />
            <Route path="/admin/goals" element={<P><GoalsPage /></P>} />
            <Route path="/finance/reconciliation" element={<P><ReconciliationPage /></P>} />
            <Route path="/finance/commissions" element={<P><CommissionsPage /></P>} />
            <Route path="/portal" element={<DebtorPortalPage />} />
            <Route path="/admin/api-keys" element={<P><ApiKeysPage /></P>} />
            <Route path="/admin/webhooks" element={<P><WebhooksPage /></P>} />
            <Route path="/admin/subscription" element={<P><SubscriptionPage /></P>} />
            <Route path="/docs/api" element={<ApiDocsPage />} />
            <Route path="/help" element={<P><HelpPage /></P>} />
            <Route path="/negativation" element={<P><NegativationProtestPage /></P>} />
            <Route path="/negativation/config" element={<P><NegativationConfigPage /></P>} />
            <Route path="/voip" element={<P><VoIPDashboardPage /></P>} />
            <Route path="/voip/config" element={<P><VoIPConfigPage /></P>} />
            <Route path="/ai-test" element={<P><AITestPage /></P>} />
            <Route path="/settings/auto-dispatch" element={<P><AutoDispatchPage /></P>} />
            <Route path="/mass-dispatch" element={<P><MassDispatchPage /></P>} />
            <Route path="/errors" element={<P><ConversationErrorsPage /></P>} />
            <Route path="/settings/payments" element={<P><PaymentSettingsPage /></P>} />
            <Route path="/settings/zapsign" element={<P><ZapSignSettingsPage /></P>} />
            <Route path="/signed-agreements" element={<P><SignedAgreementsPage /></P>} />
            <Route path="/agreements/:id" element={<P><AgreementReviewPage /></P>} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
