import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Zap } from "lucide-react";
import { JuliaDispatchModal } from "./JuliaDispatchModal";

export function JuliaDispatchSection() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Card className="bg-muted/30 border-dashed">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Zap className="h-4 w-4 text-primary" /> Disparo de Cobrança pela Júlia
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Selecione uma carteira e dispare mensagens de cobrança automatizadas pela Júlia para os devedores escolhidos via WhatsApp.
          </p>
          <Button onClick={() => setOpen(true)} className="bg-primary hover:bg-primary/90">
            <Zap className="h-4 w-4 mr-2" />
            Selecionar Carteira e Disparar
          </Button>
        </CardContent>
      </Card>

      <JuliaDispatchModal open={open} onOpenChange={setOpen} />
    </>
  );
}
