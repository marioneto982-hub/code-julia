import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { CaseHeader } from '@/components/cases/CaseHeader';
import { CaseSummary } from '@/components/cases/CaseSummary';
import { CaseDebtorInfo } from '@/components/cases/CaseDebtorInfo';
import { CaseDebts } from '@/components/cases/CaseDebts';
import { CaseContactsTimeline } from '@/components/cases/CaseContactsTimeline';
import { InteractionTimeline } from '@/components/timeline/InteractionTimeline';
import { MessageComposer } from '@/components/timeline/MessageComposer';
import { CaseNegotiations } from '@/components/cases/CaseNegotiations';
import { CasePromises } from '@/components/cases/CasePromises';
import { CaseAgreements } from '@/components/cases/CaseAgreements';
import { CaseBoletos } from '@/components/cases/CaseBoletos';
import { CaseDocuments } from '@/components/cases/CaseDocuments';
import { CaseTasks } from '@/components/cases/CaseTasks';
import { CaseNotes } from '@/components/cases/CaseNotes';
import { CaseApprovals } from '@/components/cases/CaseApprovals';
import { CaseAuditSummary } from '@/components/cases/CaseAuditSummary';
import { CasePayments } from '@/components/cases/CasePayments';
import { CaseSidebar } from '@/components/cases/CaseSidebar';
import { StageTransitionDialog } from '@/components/cases/StageTransitionDialog';
import {
  useCaseDetail, useCaseDebts, useCaseContacts, useCaseNegotiations,
  useCasePromises, useCaseAgreements, useCaseBoletos, useCaseDocuments,
  useCaseTasks, useCaseNotes, useCaseApprovals, useCaseStageHistory, useCaseAlerts,
} from '@/hooks/useCaseData';

export default function CaseDetailPage() {
  const { id: caseId } = useParams<{ id: string }>();
  const [stageDialogOpen, setStageDialogOpen] = useState(false);
  const [contactFormOpen, setContactFormOpen] = useState(false);
  const [taskFormOpen, setTaskFormOpen] = useState(false);
  const [noteFormOpen, setNoteFormOpen] = useState(false);

  const { data: caseData, isLoading: caseLoading } = useCaseDetail(caseId || '');
  const { data: debts = [], isLoading: debtsLoading } = useCaseDebts(caseData?.debtor_id);
  const { data: contacts = [], isLoading: contactsLoading } = useCaseContacts(caseId || '');
  const { data: negotiations = [], isLoading: negLoading } = useCaseNegotiations(caseId || '');
  const { data: promises = [], isLoading: promLoading } = useCasePromises(caseId || '');
  const { data: agreements = [], isLoading: agrLoading } = useCaseAgreements(caseId || '');
  const { data: boletos = [], isLoading: bolLoading } = useCaseBoletos(caseId || '');
  const { data: documents = [], isLoading: docLoading } = useCaseDocuments(caseId || '');
  const { data: tasks = [], isLoading: taskLoading } = useCaseTasks(caseId || '');
  const { data: notes = [], isLoading: noteLoading } = useCaseNotes(caseId || '');
  const { data: approvals = [], isLoading: apprLoading } = useCaseApprovals(caseId || '');
  const { data: stageHistory = [], isLoading: histLoading } = useCaseStageHistory(caseId || '');
  const { data: alerts = [] } = useCaseAlerts(caseId || '');

  if (caseLoading || !caseData) {
    return (
      <AppLayout>
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </AppLayout>
    );
  }

  const tenantId = caseData.tenant_id;

  return (
    <AppLayout>
      <div className="space-y-6">
        <CaseHeader
          caseData={caseData}
          onChangeStage={() => setStageDialogOpen(true)}
          onRegisterContact={() => setContactFormOpen(true)}
          onCreateTask={() => setTaskFormOpen(true)}
          onAddNote={() => setNoteFormOpen(true)}
        />

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-6">
          <div className="space-y-6">
            <CaseSummary caseData={caseData} debtsData={debts} alerts={alerts} />
            <CaseDebtorInfo debtor={caseData.debtors} />
            <CaseDebts debts={debts} isLoading={debtsLoading} />

            <Tabs defaultValue="timeline">
              <TabsList className="flex flex-wrap h-auto gap-1">
                <TabsTrigger value="timeline" className="text-xs">Timeline</TabsTrigger>
                <TabsTrigger value="contacts" className="text-xs">Contatos ({contacts.length})</TabsTrigger>
                <TabsTrigger value="negotiations" className="text-xs">Negociações ({negotiations.length})</TabsTrigger>
                <TabsTrigger value="promises" className="text-xs">Promessas ({promises.length})</TabsTrigger>
                <TabsTrigger value="agreements" className="text-xs">Acordos ({agreements.length})</TabsTrigger>
                <TabsTrigger value="boletos" className="text-xs">Boletos ({boletos.length})</TabsTrigger>
                <TabsTrigger value="documents" className="text-xs">Documentos ({documents.length})</TabsTrigger>
                <TabsTrigger value="tasks" className="text-xs">Tarefas ({tasks.length})</TabsTrigger>
                <TabsTrigger value="notes" className="text-xs">Notas ({notes.length})</TabsTrigger>
                <TabsTrigger value="approvals" className="text-xs">Aprovações ({approvals.length})</TabsTrigger>
                <TabsTrigger value="payments" className="text-xs">Pagamentos</TabsTrigger>
                <TabsTrigger value="audit" className="text-xs">Auditoria</TabsTrigger>
              </TabsList>

              <TabsContent value="timeline">
                <div className="space-y-4">
                  <InteractionTimeline caseId={caseId!} />
                  <MessageComposer caseId={caseId!} tenantId={tenantId} />
                </div>
              </TabsContent>
              <TabsContent value="contacts">
                <CaseContactsTimeline caseId={caseId!} tenantId={tenantId} contacts={contacts} isLoading={contactsLoading} showForm={contactFormOpen} onToggleForm={setContactFormOpen} />
              </TabsContent>
              <TabsContent value="negotiations">
                <CaseNegotiations caseId={caseId!} tenantId={tenantId} negotiations={negotiations} isLoading={negLoading} />
              </TabsContent>
              <TabsContent value="promises">
                <CasePromises caseId={caseId!} tenantId={tenantId} promises={promises} isLoading={promLoading} />
              </TabsContent>
              <TabsContent value="agreements">
                <CaseAgreements agreements={agreements} isLoading={agrLoading} />
              </TabsContent>
              <TabsContent value="boletos">
                <CaseBoletos caseId={caseId!} tenantId={tenantId} boletos={boletos} isLoading={bolLoading} />
              </TabsContent>
              <TabsContent value="documents">
                <CaseDocuments documents={documents} isLoading={docLoading} caseId={caseId} tenantId={tenantId} />
              </TabsContent>
              <TabsContent value="tasks">
                <CaseTasks caseId={caseId!} tenantId={tenantId} tasks={tasks} isLoading={taskLoading} showForm={taskFormOpen} onToggleForm={setTaskFormOpen} />
              </TabsContent>
              <TabsContent value="notes">
                <CaseNotes caseId={caseId!} tenantId={tenantId} notes={notes} isLoading={noteLoading} showForm={noteFormOpen} onToggleForm={setNoteFormOpen} />
              </TabsContent>
              <TabsContent value="approvals">
                <CaseApprovals approvals={approvals} isLoading={apprLoading} />
              </TabsContent>
              <TabsContent value="payments">
                <CasePayments caseId={caseId!} tenantId={tenantId} />
              </TabsContent>
              <TabsContent value="audit">
                <CaseAuditSummary history={stageHistory} isLoading={histLoading} />
              </TabsContent>
            </Tabs>
          </div>

          <CaseSidebar
            caseData={caseData}
            stageHistory={stageHistory}
            alerts={alerts}
            onChangeStage={() => setStageDialogOpen(true)}
            onRegisterContact={() => setContactFormOpen(true)}
            onCreateTask={() => setTaskFormOpen(true)}
            onAddNote={() => setNoteFormOpen(true)}
          />
        </div>
      </div>

      <StageTransitionDialog
        caseId={caseId!}
        tenantId={tenantId}
        currentStage={caseData.stage || 'imported'}
        open={stageDialogOpen}
        onOpenChange={setStageDialogOpen}
      />
    </AppLayout>
  );
}
