import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Construction } from "lucide-react";

function PlaceholderPage({ title, description }: { title: string; description: string }) {
  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground mt-1">{description}</p>
        </div>
        <Card>
          <CardContent className="p-12 flex flex-col items-center justify-center text-center">
            <Construction className="h-10 w-10 text-muted-foreground mb-4" />
            <h3 className="font-semibold text-sm mb-1">Módulo em Construção</h3>
            <p className="text-xs text-muted-foreground max-w-md">
              Este módulo está planejado e será implementado nas próximas iterações.
              A estrutura de navegação e banco de dados já estão preparados.
            </p>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}

export function ContactsPage() {
  return <PlaceholderPage title="Timeline de Interações" description="Histórico completo de todos os contatos por canal, operador e IA" />;
}

export function PromisesPage() {
  return <PlaceholderPage title="Promessas de Pagamento" description="Acompanhamento de promessas feitas por devedores" />;
}

