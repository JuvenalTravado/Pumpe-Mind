-- Teste de acesso cruzado das tabelas da etapa 2. Rode depois do 03-banco-etapa2.sql.
-- Passou: aparece uma linha com PASSOU. Falhou: erro começando com FALHOU.

do $teste$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  ca uuid; cb uuid; da uuid; db uuid; ta uuid; n integer; bloqueou boolean;
begin
  insert into auth.users (id, email) values
    (a, 'teste-a-' || a || '@exemplo.invalid'),
    (b, 'teste-b-' || b || '@exemplo.invalid');

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a::text, true);
  set local role authenticated;
  insert into public.concursos (nome) values ('A') returning id into ca;
  insert into public.disciplinas (concurso_id, nome) values (ca, 'D') returning id into da;
  insert into public.topicos (concurso_id, disciplina_id, codigo, titulo) values (ca, da, '1', 't') returning id into ta;
  perform public.salvar_programa(ca,
    '{"tipo":"ciclo","minutos_dias":[],"minutos_semana":60,"desde":"2026-01-01"}',
    json_build_array(json_build_object('disciplina_id', da, 'minutos', 60, 'ordem', 1))::jsonb);
  insert into public.registros (concurso_id, disciplina_id, topico_id, data, categoria, segundos)
  values (ca, da, ta, '2026-01-01', 'teoria', 60);

  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', b::text, true);
  set local role authenticated;

  select (select count(*) from public.programas where user_id = a)
       + (select count(*) from public.blocos    where user_id = a)
       + (select count(*) from public.registros where user_id = a) into n;
  if n <> 0 then raise exception 'FALHOU: B lê dados de A'; end if;

  update public.blocos set voltas = 9 where concurso_id = ca;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHOU: B altera blocos de A'; end if;

  delete from public.registros where concurso_id = ca;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHOU: B apaga registros de A'; end if;

  bloqueou := false;
  begin
    insert into public.registros (concurso_id, disciplina_id, data, categoria) values (ca, da, '2026-01-01', 'teoria');
  exception when foreign_key_violation or insufficient_privilege then bloqueou := true;
  end;
  if not bloqueou then raise exception 'FALHOU: B registra estudo no concurso de A'; end if;

  insert into public.concursos (nome) values ('B') returning id into cb;
  insert into public.disciplinas (concurso_id, nome) values (cb, 'E') returning id into db;
  bloqueou := false;
  begin
    insert into public.blocos (concurso_id, disciplina_id, topico_id, minutos, ordem) values (cb, db, ta, 60, 1);
  exception when foreign_key_violation then bloqueou := true;
  end;
  if not bloqueou then raise exception 'FALHOU: B aponta bloco para tópico de A'; end if;

  bloqueou := false;
  begin
    perform public.salvar_programa(ca, '{}', '[]');
  exception when raise_exception then bloqueou := true;
  end;
  if not bloqueou then raise exception 'FALHOU: B troca o programa de A'; end if;

  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  set local role anon;
  bloqueou := false;
  begin
    select count(*) into n from public.registros;
  exception when insufficient_privilege then bloqueou := true;
  end;
  if not bloqueou then raise exception 'FALHOU: visitante sem login consulta registros'; end if;

  reset role;
  select count(*) into n from public.registros where concurso_id = ca;
  if n <> 1 then raise exception 'FALHOU: registros de A foram alterados'; end if;

  delete from auth.users where id in (a, b);
end
$teste$;

select 'PASSOU: etapa 2, 7 verificações de acesso' as resultado;
