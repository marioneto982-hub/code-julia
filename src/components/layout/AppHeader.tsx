import { Search } from "lucide-react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { ROLE_LABELS } from "@/lib/permissions";
import { WhatsAppTestButton } from "@/components/whatsapp/WhatsAppTestButton";
import { ErrorNotificationBell } from "@/components/layout/ErrorNotificationBell";

export function AppHeader() {
  const { role } = useAuth();

  return (
    <header className="h-14 border-b bg-card flex items-center justify-between px-4 gap-4 shrink-0">
      <div className="flex items-center gap-3">
        <SidebarTrigger className="text-muted-foreground hover:text-foreground" />
        <div className="relative w-60 hidden md:block">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            placeholder="Buscar devedor, CPF, caso..."
            className="pl-9 h-8 bg-secondary border-0 text-sm placeholder:text-muted-foreground/60 focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>
      </div>

      <div className="flex items-center gap-2">
        <WhatsAppTestButton />
        {role && (
          <span className="status-badge status-neutral text-2xs">
            {ROLE_LABELS[role]}
          </span>
        )}
        <ErrorNotificationBell />
      </div>
    </header>
  );
}
