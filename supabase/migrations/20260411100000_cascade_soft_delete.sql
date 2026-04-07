-- ═══════════════════════════════════════════════════════════════
-- Cascade soft-delete triggers + recalculo automático de totais
-- 2026-04-04
-- ═══════════════════════════════════════════════════════════════

-- ─── 1. Recalcular total_debt de um collection_case ───────────
CREATE OR REPLACE FUNCTION public.recalculate_case_total_debt(p_case_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  UPDATE collection_cases
  SET total_debt = (
    SELECT COALESCE(SUM(d.original_amount), 0)
    FROM debts d
    WHERE d.debtor_id = collection_cases.debtor_id
      AND d.portfolio_id = collection_cases.portfolio_id
      AND d.deleted_at IS NULL
      AND d.status NOT IN ('paga', 'cancelada', 'prescrita')
  )
  WHERE id = p_case_id;
$$;

-- ─── 2. Trigger: quando debt é soft-deletada → recalcula case ─
CREATE OR REPLACE FUNCTION public.fn_debt_soft_delete_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- Só dispara quando deleted_at muda de NULL para NOT NULL
  IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
    -- Recalcula total_debt de todos os cases do mesmo devedor+portfolio
    UPDATE collection_cases
    SET total_debt = (
      SELECT COALESCE(SUM(d.original_amount), 0)
      FROM debts d
      WHERE d.debtor_id = NEW.debtor_id
        AND d.portfolio_id = NEW.portfolio_id
        AND d.deleted_at IS NULL
        AND d.status NOT IN ('paga', 'cancelada', 'prescrita')
    )
    WHERE debtor_id = NEW.debtor_id
      AND portfolio_id = NEW.portfolio_id
      AND deleted_at IS NULL;
  END IF;

  -- Também recalcula quando debt é restaurada (deleted_at volta a NULL)
  IF OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL THEN
    UPDATE collection_cases
    SET total_debt = (
      SELECT COALESCE(SUM(d.original_amount), 0)
      FROM debts d
      WHERE d.debtor_id = NEW.debtor_id
        AND d.portfolio_id = NEW.portfolio_id
        AND d.deleted_at IS NULL
        AND d.status NOT IN ('paga', 'cancelada', 'prescrita')
    )
    WHERE debtor_id = NEW.debtor_id
      AND portfolio_id = NEW.portfolio_id
      AND deleted_at IS NULL;
  END IF;

  -- Recalcula quando status muda para paga/cancelada/prescrita
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    UPDATE collection_cases
    SET total_debt = (
      SELECT COALESCE(SUM(d.original_amount), 0)
      FROM debts d
      WHERE d.debtor_id = NEW.debtor_id
        AND d.portfolio_id = NEW.portfolio_id
        AND d.deleted_at IS NULL
        AND d.status NOT IN ('paga', 'cancelada', 'prescrita')
    )
    WHERE debtor_id = NEW.debtor_id
      AND portfolio_id = NEW.portfolio_id
      AND deleted_at IS NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_debt_soft_delete_sync ON debts;
CREATE TRIGGER trg_debt_soft_delete_sync
  AFTER UPDATE OF deleted_at, status ON debts
  FOR EACH ROW
  EXECUTE FUNCTION fn_debt_soft_delete_sync();

-- ─── 3. Trigger: quando case é soft-deletado → cascade debts ──
CREATE OR REPLACE FUNCTION public.fn_case_soft_delete_cascade()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- Só dispara quando deleted_at muda de NULL para NOT NULL
  IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
    -- Soft-delete debts do mesmo devedor+portfolio
    UPDATE debts
    SET deleted_at = NEW.deleted_at
    WHERE debtor_id = NEW.debtor_id
      AND portfolio_id = NEW.portfolio_id
      AND deleted_at IS NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_case_soft_delete_cascade ON collection_cases;
CREATE TRIGGER trg_case_soft_delete_cascade
  AFTER UPDATE OF deleted_at ON collection_cases
  FOR EACH ROW
  EXECUTE FUNCTION fn_case_soft_delete_cascade();

-- ─── 4. Trigger: quando debtor é soft-deletado → cascade tudo ─
CREATE OR REPLACE FUNCTION public.fn_debtor_soft_delete_cascade()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- Só dispara quando deleted_at muda de NULL para NOT NULL
  IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
    -- Soft-delete todos os cases do devedor
    UPDATE collection_cases
    SET deleted_at = NEW.deleted_at
    WHERE debtor_id = NEW.id
      AND deleted_at IS NULL;

    -- Soft-delete todas as debts do devedor
    UPDATE debts
    SET deleted_at = NEW.deleted_at
    WHERE debtor_id = NEW.id
      AND deleted_at IS NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_debtor_soft_delete_cascade ON debtors;
CREATE TRIGGER trg_debtor_soft_delete_cascade
  AFTER UPDATE OF deleted_at ON debtors
  FOR EACH ROW
  EXECUTE FUNCTION fn_debtor_soft_delete_cascade();

-- ─── 5. Habilitar Realtime nas tabelas criticas ───────────────
DO $$
BEGIN
  -- collection_cases
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'collection_cases'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.collection_cases;
  END IF;

  -- debts
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'debts'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.debts;
  END IF;

  -- debtors
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'debtors'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.debtors;
  END IF;
END;
$$;

-- ─── 6. Replica identity FULL para Realtime funcionar ─────────
-- Necessário para postgres_changes capturar UPDATE/DELETE corretamente
ALTER TABLE public.collection_cases REPLICA IDENTITY FULL;
ALTER TABLE public.debts REPLICA IDENTITY FULL;
ALTER TABLE public.debtors REPLICA IDENTITY FULL;
