import {
  LayoutDashboard, Users, FileSpreadsheet, Briefcase, MessageSquare,
  HandCoins, FileCheck, ClipboardCheck, Shield, Settings,
  BarChart3, ScrollText, Upload, Scale, Clock, Inbox, UserCog, ShieldCheck, UserCheck,
  Zap, Ban, Play, ListChecks, FileText, Receipt, LogOut, Plug, Activity,
  Bell, Target, DollarSign, FileSpreadsheet as BankIcon,
  Key, Webhook, CreditCard, BookOpen, AlertTriangle, PenTool, QrCode, Building2
} from "lucide-react";
import { NavLink } from "@/components/NavLink";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { PENDING_AGREEMENT_REVIEW_STATUS } from "@/constants/agreement-review";
import { canAccessPage } from "@/lib/permissions";
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent,
  SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem,
  SidebarHeader, SidebarFooter, useSidebar,
} from "@/components/ui/sidebar";
import { ROLE_LABELS } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

type NavItem = {
  title: string;
  url: string;
  icon: React.ElementType;
  badgeKey?: string; // key used to look up dynamic badge count
};

const mainNav: NavItem[] = [
  { title: "Dashboard Executivo", url: "/", icon: LayoutDashboard },
  { title: "Dashboard Operacional", url: "/operational", icon: ListChecks },
  { title: "Inbox", url: "/inbox", icon: Inbox },
];

const operationNav = [
  { title: "Carteiras", url: "/portfolios", icon: Building2 },
  { title: "Casos", url: "/cases", icon: Briefcase },
  { title: "Devedores", url: "/debtors", icon: Users },
  { title: "Dívidas", url: "/debts", icon: FileSpreadsheet },
  { title: "Interações", url: "/contacts", icon: MessageSquare },
];

const negotiationNav: NavItem[] = [
  { title: "Negociações", url: "/negotiations", icon: HandCoins },
  { title: "Acordos", url: "/agreements", icon: FileCheck },
  { title: "Contratos / Assinatura", url: "/signed-agreements", icon: PenTool },
  { title: "Fila de Aprovação", url: "/approval-queue", icon: ClipboardCheck, badgeKey: "pending-approvals" },
  { title: "Cobrança Automática", url: "/auto-billing", icon: QrCode },
  { title: "Promessas", url: "/promises", icon: Clock },
  { title: "Boletos", url: "/boletos", icon: Receipt },
  { title: "Documentos", url: "/documents", icon: ScrollText },
  { title: "Templates", url: "/documents/templates", icon: FileText },
];

const governanceNav = [
  { title: "Aprovações", url: "/approvals", icon: ClipboardCheck },
  { title: "Auditoria", url: "/audit", icon: Shield },
  { title: "Relatórios", url: "/reports", icon: BarChart3 },
  { title: "Restrições CPF/CNPJ", url: "/compliance/restrictions", icon: Ban },
  { title: "LGPD", url: "/compliance/lgpd", icon: ShieldCheck },
];

const aiNav = [
  { title: "Casos Escalados", url: "/escalated-cases", icon: Users },
  { title: "Inbox Operador", url: "/operator-inbox", icon: MessageSquare },
  { title: "Config. Agente IA", url: "/ai-config", icon: Zap },
  { title: "Auditoria IA", url: "/ai-audit", icon: Shield },
  { title: "Erros da Julia", url: "/errors", icon: AlertTriangle },
  { title: "Disparo Automático", url: "/settings/auto-dispatch", icon: Clock },
];

const financeNav = [
  { title: "Conciliação Bancária", url: "/finance/reconciliation", icon: BankIcon },
  { title: "Comissionamento", url: "/finance/commissions", icon: DollarSign },
];

const teamNav = [
  { title: "Produtividade", url: "/team/productivity", icon: Target },
  { title: "Metas", url: "/admin/goals", icon: Target },
  { title: "Notificações", url: "/notifications", icon: Bell },
];

const adminNav = [
  { title: "Config. Pagamentos", url: "/settings/payments", icon: CreditCard },
  { title: "Config. ZapSign", url: "/settings/zapsign", icon: PenTool },
  { title: "Cobrança Auto", url: "/settings/auto-charge", icon: Zap },
  { title: "Importação", url: "/import", icon: Upload },
  { title: "Import. Parcelas", url: "/import/parcelas", icon: FileSpreadsheet },
  { title: "Régua de Cobrança", url: "/collection-rules", icon: Scale },
  { title: "Política de Cobrança", url: "/collection-policy", icon: Shield },
  { title: "Fila de Ações", url: "/action-queue", icon: ListChecks },
  { title: "Logs de Automação", url: "/automation-logs", icon: Zap },
  { title: "Bloqueios", url: "/automation-blocks", icon: Ban },
  { title: "Simulador", url: "/rule-simulator", icon: Play },
  { title: "Integrações", url: "/integrations", icon: Plug },
  { title: "Usuários", url: "/users", icon: UserCog },
  { title: "Permissões", url: "/permissions", icon: ShieldCheck },
  { title: "Carteiras", url: "/portfolio-assignments", icon: Briefcase },
  { title: "Atribuição", url: "/case-assignment", icon: UserCheck },
  { title: "Configurações", url: "/settings", icon: Settings },
  { title: "Config. Financeira", url: "/admin/financial-config", icon: Scale },
  { title: "API Keys", url: "/admin/api-keys", icon: Key },
  { title: "Webhooks", url: "/admin/webhooks", icon: Webhook },
  { title: "Plano / Assinatura", url: "/admin/subscription", icon: CreditCard },
  { title: "Saúde do Sistema", url: "/admin/health", icon: Activity },
  { title: "Docs API", url: "/docs/api", icon: BookOpen },
];

function NavGroup({
  label,
  items,
  badges = {},
}: {
  label: string;
  items: NavItem[];
  badges?: Record<string, number>;
}) {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const location = useLocation();
  const { role } = useAuth();

  const filteredItems = items.filter(item => canAccessPage(role, item.url));
  if (filteredItems.length === 0) return null;

  return (
    <SidebarGroup>
      {!collapsed && (
        <SidebarGroupLabel className="text-sidebar-muted text-2xs uppercase tracking-[0.08em] font-medium px-3 mt-4 mb-1">
          {label}
        </SidebarGroupLabel>
      )}
      <SidebarGroupContent>
        <SidebarMenu>
          {filteredItems.map((item) => {
            const isActive = location.pathname === item.url || (item.url !== '/' && location.pathname.startsWith(item.url));
            const badgeCount = item.badgeKey ? (badges[item.badgeKey] ?? 0) : 0;
            return (
              <SidebarMenuItem key={item.url}>
                <SidebarMenuButton asChild isActive={isActive}>
                  <NavLink
                    to={item.url}
                    end={item.url === "/"}
                    className="flex items-center gap-3 text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent/50 rounded-md mx-2 px-3 h-9 transition-colors duration-[120ms]"
                    activeClassName="bg-sidebar-accent text-sidebar-primary font-medium"
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    {!collapsed && (
                      <span className="flex-1 text-sm truncate">{item.title}</span>
                    )}
                    {!collapsed && badgeCount > 0 && (
                      <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive text-destructive-foreground text-[10px] font-semibold px-1">
                        {badgeCount}
                      </span>
                    )}
                  </NavLink>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

export function AppSidebar() {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const { profile, role, signOut, tenantId } = useAuth();
  const navigate = useNavigate();

  // ── Badge counts ────────────────────────────────────────────
  const { data: pendingApprovals = 0 } = useQuery<number>({
    queryKey: ["pending-approvals-count", tenantId],
    queryFn: async () => {
      const { count } = await supabase
        .from("signed_agreements")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId!)
        .eq("status", PENDING_AGREEMENT_REVIEW_STATUS);
      return count ?? 0;
    },
    enabled: !!tenantId,
    refetchInterval: 30_000,
  });

  const sidebarBadges: Record<string, number> = {
    "pending-approvals": pendingApprovals,
  };

  const initials = profile?.full_name
    ? profile.full_name.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase()
    : '??';

  const handleSignOut = async () => {
    await signOut();
    navigate('/login');
  };

  return (
    <Sidebar collapsible="icon" className="border-r-0">
      <SidebarHeader className="h-14 flex items-center px-4 border-b border-sidebar-border">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-[hsl(var(--color-accent-500))] to-[hsl(var(--color-accent-700))] flex items-center justify-center shrink-0">
            <span className="text-white font-semibold text-sm">R</span>
          </div>
          {!collapsed && (
            <div>
              <h1 className="text-sm font-semibold text-sidebar-foreground tracking-tight">RecuperaCRM</h1>
              <p className="text-2xs text-sidebar-muted">Recuperação de Crédito</p>
            </div>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent className="px-1 py-1">
        <NavGroup label="Principal" items={mainNav} />
        <NavGroup label="Operação" items={operationNav} />
        <NavGroup label="Negociação" items={negotiationNav} badges={sidebarBadges} />
        <NavGroup label="Governança" items={governanceNav} />
        <NavGroup label="IA Negociadora" items={aiNav} />
        <NavGroup label="Financeiro" items={financeNav} />
        <NavGroup label="Equipe" items={teamNav} />
        <NavGroup label="Administração" items={adminNav} />
      </SidebarContent>

      <SidebarFooter className="px-3 py-3 border-t border-sidebar-border">
        {!collapsed ? (
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-full bg-sidebar-accent flex items-center justify-center shrink-0">
              <span className="text-2xs font-medium text-sidebar-accent-foreground">{initials}</span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-sidebar-foreground truncate">{profile?.full_name || 'Usuário'}</p>
              <p className="text-2xs text-sidebar-muted">{role ? ROLE_LABELS[role] : 'Carregando...'}</p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 shrink-0 text-sidebar-muted hover:text-sidebar-foreground hover:bg-sidebar-accent/50"
              onClick={handleSignOut}
              title="Sair"
            >
              <LogOut className="h-3.5 w-3.5" />
            </Button>
          </div>
        ) : (
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-sidebar-muted hover:text-sidebar-foreground hover:bg-sidebar-accent/50 mx-auto"
            onClick={handleSignOut}
            title="Sair"
          >
            <LogOut className="h-4 w-4" />
          </Button>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}
