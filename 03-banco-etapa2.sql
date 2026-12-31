-- Etapa 2. Rode no SQL Editor DEPOIS do 01-banco.sql e ANTES de enviar os novos arquivos.
-- Pode rodar de novo sem apagar dados.

alter table public.disciplinas add column if not exists conhecimento smallint check (conhecimento between 1 and 5);
alter table public.disciplinas add column if not exists no_programa boolean not null default true;
alter table public.topicos     add column if not exists concluido_em date;

create table if not exists public.programas (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  concurso_id      uuid not null,
  tipo             text not null check (tipo in ('ciclo','semanal')),
  minutos_dias     jsonb not null default '[]',      -- semanal: 7 números, segunda a domingo
  minutos_semana   integer not null check (minutos_semana between 45 and 6000),
  ciclos_anteriores integer not null default 0,
  desde            date not null,
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  unique (concurso_id),
  foreign key (concurso_id, user_id) references public.concursos (id, user_id) on delete cascade
);

create table if not exists public.blocos (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  concurso_id   uuid not null,
  disciplina_id uuid not null,
  topico_id     uuid,                                -- escolha manual; vazio = ordem do edital
  minutos       integer not null check (minutos between 45 and 90),
  ordem         double precision not null,
  dia           smallint check (dia between 0 and 6),-- semanal: 0 = segunda
  voltas        integer not null default 0 check (voltas >= 0),  -- ciclo
  feito_na      date,                                -- semanal
  adiado_para   date,                                -- semanal: replanejado
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (id, user_id),
  foreign key (disciplina_id, concurso_id, user_id)
    references public.disciplinas (id, concurso_id, user_id) on delete cascade,
  foreign key (topico_id, disciplina_id, user_id)
    references public.topicos (id, disciplina_id, user_id) on delete set null (topico_id)
);
create index if not exists blocos_por_concurso on public.blocos (concurso_id);

create table if not exists public.registros (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  concurso_id   uuid not null,
  disciplina_id uuid not null,
  topico_id     uuid,
  data          date not null,
  categoria     text not null check (categoria in ('teoria','revisao','questoes')),
  segundos      integer not null default 0 check (segundos between 0 and 86400),
  paginas       integer not null default 0 check (paginas between 0 and 10000),
  acertos       integer not null default 0 check (acertos between 0 and 10000),
  erros         integer not null default 0 check (erros between 0 and 10000),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  foreign key (disciplina_id, concurso_id, user_id)
    references public.disciplinas (id, concurso_id, user_id) on delete cascade,
  foreign key (topico_id, disciplina_id, user_id)
    references public.topicos (id, disciplina_id, user_id) on delete set null (topico_id)
);
create index if not exists registros_por_concurso on public.registros (concurso_id, data);

do $$
declare t text;
begin
  foreach t in array array['programas','blocos','registros'] loop
    execute format('drop trigger if exists atualiza on public.%I', t);
    execute format('create trigger atualiza before update on public.%I
                    for each row execute function public.marcar_atualizacao()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists dono on public.%I', t);
    execute format('create policy dono on public.%I for all to authenticated
                    using ((select auth.uid()) = user_id)
                    with check ((select auth.uid()) = user_id)', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Troca o programa inteiro de uma vez (ou tudo, ou nada), sem perder a contagem de ciclos.
create or replace function public.salvar_programa(p_concurso uuid, p_programa jsonb, p_blocos jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare v_ciclos integer; b jsonb;
begin
  if not exists (select 1 from public.concursos where id = p_concurso) then
    raise exception 'Concurso não encontrado';
  end if;
  select coalesce(min(voltas), 0) into v_ciclos from public.blocos
   where concurso_id = p_concurso and dia is null;
  delete from public.blocos where concurso_id = p_concurso;

  insert into public.programas (concurso_id, tipo, minutos_dias, minutos_semana, desde)
  values (p_concurso, p_programa->>'tipo', p_programa->'minutos_dias',
          (p_programa->>'minutos_semana')::int, (p_programa->>'desde')::date)
  on conflict (concurso_id) do update set
    tipo = excluded.tipo, minutos_dias = excluded.minutos_dias,
    minutos_semana = excluded.minutos_semana, desde = excluded.desde,
    ciclos_anteriores = public.programas.ciclos_anteriores + v_ciclos;

  for b in select * from jsonb_array_elements(p_blocos) loop
    insert into public.blocos (concurso_id, disciplina_id, minutos, ordem, dia)
    values (p_concurso, (b->>'disciplina_id')::uuid, (b->>'minutos')::int,
            (b->>'ordem')::double precision, (b->>'dia')::smallint);
  end loop;
end $$;

revoke all on function public.salvar_programa(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.salvar_programa(uuid, jsonb, jsonb) to authenticated;
