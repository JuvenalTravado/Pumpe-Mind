-- Etapa 1. Cole inteiro no SQL Editor do Supabase e clique em Run.
-- Pode rodar de novo sem apagar dados.

create table if not exists public.concursos (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome          text not null check (char_length(btrim(nome)) between 1 and 200),
  data_prova    date,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (id, user_id)
);

create table if not exists public.disciplinas (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  concurso_id   uuid not null,
  nome          text not null check (char_length(btrim(nome)) between 1 and 300),
  peso          smallint check (peso between 1 and 5),          -- null = sem peso ("?")
  pontos        numeric(7,2) check (pontos > 0),                -- opcional: pontos na prova
  ordem         integer not null default 0,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (id, concurso_id, user_id),
  -- chave composta: impede pendurar disciplina no concurso de outra pessoa
  foreign key (concurso_id, user_id) references public.concursos (id, user_id) on delete cascade
);
create unique index if not exists disciplinas_nome_unico
  on public.disciplinas (concurso_id, lower(btrim(nome)));

create table if not exists public.topicos (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  concurso_id   uuid not null,
  disciplina_id uuid not null,
  pai_id        uuid,
  codigo        text not null check (codigo ~ '^[0-9]+(\.[0-9]+)*$'),
  titulo        text not null check (char_length(btrim(titulo)) between 1 and 2000),
  ordem         integer not null default 0,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (id, disciplina_id, user_id),
  unique (disciplina_id, codigo),
  foreign key (disciplina_id, concurso_id, user_id)
    references public.disciplinas (id, concurso_id, user_id) on delete cascade,
  foreign key (pai_id, disciplina_id, user_id)
    references public.topicos (id, disciplina_id, user_id) on delete cascade
);
create index if not exists topicos_por_concurso on public.topicos (concurso_id);

create or replace function public.marcar_atualizacao()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.atualizado_em := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['concursos','disciplinas','topicos'] loop
    execute format('drop trigger if exists atualiza on public.%I', t);
    execute format('create trigger atualiza before update on public.%I
                    for each row execute function public.marcar_atualizacao()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists dono on public.%I', t);
    execute format('create policy dono on public.%I for all to authenticated
                    using ((select auth.uid()) = user_id)
                    with check ((select auth.uid()) = user_id)', t);
    -- Visitante sem login não acessa nada. Usuário logado passa pelo RLS.
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Importação atômica: ou entra o edital inteiro, ou nada.
create or replace function public.importar_edital(p_concurso uuid, p_disciplinas jsonb)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  d jsonb; t jsonb;
  v_disc uuid; v_pai uuid; v_cod text; v_ordem integer; i integer; v_total integer := 0;
begin
  -- com security invoker o RLS vale aqui: concurso alheio "não existe"
  if not exists (select 1 from public.concursos where id = p_concurso) then
    raise exception 'Concurso não encontrado';
  end if;
  select coalesce(max(ordem), 0) into v_ordem from public.disciplinas where concurso_id = p_concurso;

  for d in select * from jsonb_array_elements(p_disciplinas) loop
    v_ordem := v_ordem + 1;
    insert into public.disciplinas (concurso_id, nome, peso, pontos, ordem)
    values (p_concurso, btrim(d->>'nome'), (d->>'peso')::smallint, (d->>'pontos')::numeric, v_ordem)
    returning id into v_disc;

    i := 0;
    for t in select * from jsonb_array_elements(coalesce(d->'topicos', '[]'::jsonb)) loop
      i := i + 1;
      v_cod := t->>'codigo';
      v_pai := null;
      if position('.' in v_cod) > 0 then
        select id into v_pai from public.topicos
         where disciplina_id = v_disc and codigo = regexp_replace(v_cod, '\.[0-9]+$', '');
        if v_pai is null then raise exception 'Subtópico % sem tópico pai', v_cod; end if;
      end if;
      insert into public.topicos (concurso_id, disciplina_id, pai_id, codigo, titulo, ordem)
      values (p_concurso, v_disc, v_pai, v_cod, btrim(t->>'titulo'), i);
      v_total := v_total + 1;
    end loop;
  end loop;
  return v_total;
end $$;

revoke all on function public.importar_edital(uuid, jsonb) from public, anon;
grant execute on function public.importar_edital(uuid, jsonb) to authenticated;
