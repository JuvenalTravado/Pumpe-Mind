-- Teste de acesso cruzado. Rode no SQL Editor DEPOIS do 01-banco.sql.
-- Cria dois usuários falsos, tenta invadir os dados de um com o outro e apaga tudo.
-- Passou: aparece uma linha com PASSOU. Falhou: erro começando com FALHOU
-- (e o banco desfaz sozinho o que o teste criou).

do $teste$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  ca uuid; cb uuid; da uuid; n integer; bloqueou boolean;
begin
  insert into auth.users (id, email) values
    (a, 'teste-a-' || a || '@exemplo.invalid'),
    (b, 'teste-b-' || b || '@exemplo.invalid');

  -- usuário A cria os próprios dados
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a::text, true);
  set local role authenticated;
  insert into public.concursos (nome) values ('Concurso de A') returning id into ca;
  perform public.importar_edital(ca,
    '[{"nome":"Disciplina A","peso":2,"topicos":[{"codigo":"1","titulo":"t"},{"codigo":"1.1","titulo":"s"}]}]');
  select id into da from public.disciplinas where concurso_id = ca;
  select count(*) into n from public.topicos where concurso_id = ca;
  if n <> 2 then raise exception 'FALHOU: A não enxerga os próprios tópicos'; end if;

  -- usuário B tenta acessar
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', b::text, true);
  set local role authenticated;

  select (select count(*) from public.concursos   where user_id = a)
       + (select count(*) from public.disciplinas where user_id = a)
       + (select count(*) from public.topicos     where user_id = a) into n;
  if n <> 0 then raise exception 'FALHOU: B lê dados de A'; end if;

  update public.concursos set nome = 'invadido' where id = ca;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHOU: B altera dados de A'; end if;

  delete from public.topicos where concurso_id = ca;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHOU: B apaga dados de A'; end if;

  bloqueou := false;
  begin
    insert into public.concursos (user_id, nome) values (a, 'plantado');
  exception when insufficient_privilege then bloqueou := true;
  end;
  if not bloqueou then raise exception 'FALHOU: B cria linha em nome de A'; end if;

  bloqueou := false;
  begin
    insert into public.disciplinas (concurso_id, nome) values (ca, 'pendurada');
  exception when foreign_key_violation or insufficient_privilege then bloqueou := true;
  end;
  if not bloqueou then raise exception 'FALHOU: B pendura disciplina no concurso de A'; end if;

  bloqueou := false;
  begin
    perform public.importar_edital(ca, '[{"nome":"X","topicos":[]}]');
  exception when raise_exception then bloqueou := true;
  end;
  if not bloqueou then raise exception 'FALHOU: B importa no concurso de A'; end if;

  insert into public.concursos (nome) values ('Concurso de B') returning id into cb;
  bloqueou := false;
  begin
    update public.concursos set user_id = a where id = cb;
  exception when insufficient_privilege then bloqueou := true;
  end;
  if not bloqueou then raise exception 'FALHOU: B transfere linha para A'; end if;

  -- visitante sem login
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  set local role anon;
  bloqueou := false;
  begin
    select count(*) into n from public.concursos;
  exception when insufficient_privilege then bloqueou := true;
  end;
  if not bloqueou then raise exception 'FALHOU: visitante sem login consulta a tabela'; end if;

  reset role;
  select count(*) into n from public.concursos where id = ca and nome = 'Concurso de A';
  if n <> 1 then raise exception 'FALHOU: dados de A foram alterados'; end if;

  delete from auth.users where id in (a, b);  -- apaga em cascata
end
$teste$;

select 'PASSOU: 9 verificações de acesso' as resultado;
