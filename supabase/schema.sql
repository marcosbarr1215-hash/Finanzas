-- Finanzas personales · esquema de Supabase
-- Pegá todo esto en Supabase → SQL Editor → New query → Run.
-- Cada fila queda atada al usuario logueado (Row Level Security).

create extension if not exists "pgcrypto";

-- Categorías de gastos e ingresos
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  color text not null default '#6b7280',
  kind text not null default 'gasto' check (kind in ('gasto','ingreso')),
  sort int not null default 0,
  created_at timestamptz not null default now()
);

-- Movimientos (gastos e ingresos)
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  type text not null check (type in ('gasto','ingreso')),
  amount numeric(14,2) not null check (amount >= 0),
  category_id uuid references public.categories(id) on delete set null,
  date date not null default current_date,
  note text,
  method text,
  income_kind text check (income_kind in ('fijo','variable')),
  recurring_id uuid,
  import_hash text,          -- evita duplicados (importaciones y recurrentes)
  source text default 'manual',
  created_at timestamptz not null default now(),
  constraint transactions_user_hash_unique unique (user_id, import_hash)
);
create index if not exists transactions_user_date on public.transactions (user_id, date desc);

-- Gastos e ingresos fijos que se cargan solos cada mes
create table if not exists public.recurring (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  type text not null check (type in ('gasto','ingreso')),
  name text not null,
  amount numeric(14,2) not null check (amount >= 0),
  category_id uuid references public.categories(id) on delete set null,
  method text,
  day int not null default 1 check (day between 1 and 31),
  active boolean not null default true,
  start_month text not null,          -- 'YYYY-MM'
  last_generated text,                -- 'YYYY-MM'
  created_at timestamptz not null default now()
);

-- Presupuesto mensual por categoría
create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  amount numeric(14,2) not null default 0,
  created_at timestamptz not null default now(),
  constraint budgets_user_cat_unique unique (user_id, category_id)
);

-- Reglas aprendidas: "carrefour" -> Supermercado
create table if not exists public.rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  pattern text not null,
  category_id uuid not null references public.categories(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint rules_user_pattern_unique unique (user_id, pattern)
);

-- Row Level Security: cada usuario ve y toca solo lo suyo
do $$
declare t text;
begin
  foreach t in array array['categories','transactions','recurring','budgets','rules'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format('create policy "own rows" on public.%I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;
