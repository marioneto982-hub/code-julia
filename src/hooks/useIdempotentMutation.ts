import { useRef, useCallback } from 'react';

/**
 * Hook that generates and manages idempotency keys for financial operations.
 * Automatically generates a UUID v4 key for each mutation attempt.
 * On retry, reuses the same key to prevent duplicate operations.
 */
export function useIdempotentMutation() {
  const keyRef = useRef<string | null>(null);

  const generateKey = useCallback(() => {
    keyRef.current = crypto.randomUUID();
    return keyRef.current;
  }, []);

  const getKey = useCallback(() => {
    if (!keyRef.current) {
      return generateKey();
    }
    return keyRef.current;
  }, [generateKey]);

  const clearKey = useCallback(() => {
    keyRef.current = null;
  }, []);

  const getHeaders = useCallback(() => {
    return {
      'Idempotency-Key': getKey(),
    };
  }, [getKey]);

  return {
    generateKey,
    getKey,
    clearKey,
    getHeaders,
  };
}
