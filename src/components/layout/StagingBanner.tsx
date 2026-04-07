export function StagingBanner() {
  const isStaging = import.meta.env.VITE_APP_ENV === "staging";
  if (!isStaging) return null;

  return (
    <div className="bg-warning text-warning-foreground text-center text-sm font-medium py-1.5 px-4 shrink-0 z-50">
      ⚠ AMBIENTE DE TESTES — Nenhuma ação aqui afeta clientes ou devedores reais
    </div>
  );
}
