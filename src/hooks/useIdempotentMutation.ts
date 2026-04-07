// ARCHIVED: Hook sem uso HOJE, mas tem valor estratégico para operações financeiras.
// Reativar quando integrar pagamentos Asaas.
// Se não for necessário, deletar via: git rm src/hooks/useIdempotentMutation.ts

import { useRef, useCallback } from 'react';

/**
 * Hook that generates and manages idempotency keys for financial operations.
 * Currently unused — preserved for future Asaas payment integration.
 */
export function useIdempotentMutation() {
  const keyRef = useRef(crypto.randomUUID());
  const regenerate = useCallback(() => { keyRef.current = crypto.randomUUID(); }, []);
  return { key: keyRef.current, regenerate };
}
