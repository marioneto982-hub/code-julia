-- UNIQUE parcial (tenant_id, document_number) para devedores ativos — alinha upsert PostgREST / api-import-cases.
-- Antes: deduplicação por (tenant_id, document_number) com deleted_at IS NULL, repontando FKs via catálogo.

DO $$
DECLARE
  r RECORD;
  merge_count integer;
BEGIN
  CREATE TEMP TABLE _debtor_dup_merge (loser_id uuid PRIMARY KEY, keeper_id uuid NOT NULL);

  INSERT INTO _debtor_dup_merge (loser_id, keeper_id)
  SELECT id, keeper_id
  FROM (
    SELECT id,
      FIRST_VALUE(id) OVER (
        PARTITION BY tenant_id, document_number
        ORDER BY created_at ASC NULLS LAST, id ASC
      ) AS keeper_id
    FROM public.debtors
    WHERE deleted_at IS NULL
  ) z
  WHERE id <> keeper_id;

  SELECT COUNT(*)::integer INTO merge_count FROM _debtor_dup_merge;

  IF merge_count > 0 THEN
    FOR r IN
      SELECT c.conrelid::regclass AS tbl, a.attname AS col
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
      WHERE c.confrelid = 'public.debtors'::regclass
        AND c.contype = 'f'
        AND c.conrelid <> 'public.debtors'::regclass
    LOOP
      EXECUTE format(
        'UPDATE %s AS t SET %I = m.keeper_id FROM _debtor_dup_merge m WHERE t.%I = m.loser_id',
        r.tbl,
        r.col,
        r.col
      );
    END LOOP;

    DELETE FROM public.debtors d USING _debtor_dup_merge m WHERE d.id = m.loser_id;
  END IF;

  DROP TABLE IF EXISTS _debtor_dup_merge;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_debtors_tenant_document_unique_active
  ON public.debtors (tenant_id, document_number)
  WHERE deleted_at IS NULL;
