import { useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";

interface CursorPaginationOptions {
  table: string;
  pageSize?: number;
  orderColumn?: string;
  orderDirection?: "asc" | "desc";
  filters?: Record<string, string>;
  select?: string;
}

export function useCursorPagination(options: CursorPaginationOptions) {
  const {
    table,
    pageSize = 50,
    orderColumn = "created_at",
    orderDirection = "desc",
    filters = {},
    select = "*",
  } = options;

  const [items, setItems] = useState<any[]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchPage = useCallback(
    async (cursor?: { value: string; id: string } | null) => {
      setLoading(true);
      setError(null);
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const tbl = table as any;
        let query = supabase.from(tbl).select(select) as any;

        Object.entries(filters).forEach(([key, val]) => {
          if (val !== undefined && val !== null) {
            query = query.eq(key, val);
          }
        });

        if (cursor) {
          const op = orderDirection === "desc" ? "lt" : "gt";
          query = query.or(
            `${orderColumn}.${op}.${cursor.value},and(${orderColumn}.eq.${cursor.value},id.${op}.${cursor.id})`
          );
        }

        query = query
          .order(orderColumn, { ascending: orderDirection === "asc" })
          .order("id", { ascending: orderDirection === "asc" })
          .limit(pageSize);

        const { data, error: queryError } = await query;

        if (queryError) throw queryError;

        const newItems = data || [];
        setHasMore(newItems.length === pageSize);

        if (cursor) {
          setItems((prev) => [...prev, ...newItems]);
        } else {
          setItems(newItems);
        }
      } catch (err: any) {
        setError(err.message || "Erro ao carregar dados");
      } finally {
        setLoading(false);
      }
    },
    [table, pageSize, orderColumn, orderDirection, filters, select]
  );

  const loadMore = useCallback(() => {
    const lastItem = items[items.length - 1];
    if (!lastItem || !hasMore) return;
    fetchPage({
      value: lastItem[orderColumn],
      id: lastItem.id,
    });
  }, [items, hasMore, fetchPage, orderColumn]);

  const reset = useCallback(() => {
    setItems([]);
    setHasMore(true);
    fetchPage(null);
  }, [fetchPage]);

  return { items, hasMore, loading, error, loadMore, reset, fetchPage: () => fetchPage(null) };
}
