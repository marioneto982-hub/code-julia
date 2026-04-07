create table if not exists public.client_portfolios (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  name text not null,
  store_name text,
  cnpj text,
  city text,
  state text,
  juros_diario numeric not null default 0.1,
  carencia_dias integer not null default 2,
  status text not null default 'ativa',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint client_portfolios_status_check check (status in ('ativa','inativa','arquivada'))
);
create index if not exists idx_client_portfolios_tenant_id on public.client_portfolios(tenant_id);
alter table public.client_portfolios enable row level security;
create policy "cp_select" on public.client_portfolios for select using (tenant_id = auth.uid());
create policy "cp_insert" on public.client_portfolios for insert with check (tenant_id = auth.uid());
create policy "cp_update" on public.client_portfolios for update using (tenant_id = auth.uid());
create policy "cp_delete" on public.client_portfolios for delete using (tenant_id = auth.uid());
