-- GERADO por scripts/gerar-tabelas-gestao.js a partir de TABELAS_SERVIDOR em
-- supabase/gestao/tabelas.js. Não edite à mão: mude a lista e gere de novo.
--
-- Etapa 4 da divisão (https://claude.ai/artifact/1LgyLPWsJGMCXkFoqRwRih), passo 3,
-- parte 4: as tabelas das coleções que só a api/ usa (perfil privado da academia,
-- convites, NPS, transferências, limites de pedidos e o código do Esqueci a senha).
--
-- Entram em espelho.gestao_tabelas com espelho = false: o acoes.lote e o acoes.ler
-- as acham pela lista, e o preenchimento de hora em hora e a conferência do dia
-- pulam essas linhas (o espelho não copia essas coleções, e o preenchimento
-- apagaria o que a api/ gravou). Ninguém de fora lê: RLS ligado sem política, e a
-- regra de gravação (privado.pode_gravar) recusa o navegador.

alter table espelho.gestao_tabelas add column if not exists espelho boolean not null default true;
comment on column espelho.gestao_tabelas.espelho is 'false: tabela só do servidor, que o espelho não preenche nem confere.';

insert into espelho.gestao_tabelas (ordem, tabela, colecao, global, pai, chave_pai, comentario, indices, somas, espelho) values
  (101, 'academias_privado', 'private', false, 'tenants', null, 'Dados privados da academia (o documento profile): perfil e WhatsApp do responsável.', '[]', '[]', false),
  (102, 'convites', 'invites', false, 'tenants', null, 'Convites da equipe (o link que o gestor manda).', '[["token"]]', '[]', false),
  (103, 'nps_respostas', 'stronix_nps_respostas', false, null, null, 'Respostas da pesquisa de NPS (id é pesquisa_lead).', '[["pesquisa_id"]]', '[]', false),
  (104, 'nps_totais', 'stronix_nps_totais', false, null, null, 'Totais da pesquisa de NPS por professor (id é pesquisa_professor).', '[["professor_id"]]', '[]', false),
  (105, 'transferencias', 'stronix_transferencias', false, null, null, 'Transferências de carteira, para o Desfazer de 24 horas.', '[["em"]]', '[]', false),
  (106, 'limites', '_ratelimit', true, null, null, 'Limite de pedidos por chave (janela fixa).', '[["expira_em"]]', '[]', false),
  (107, 'senha_codigos', '_password_reset', true, null, null, 'Código do Esqueci a senha (id é o uid; o código só como HMAC).', '[]', '[]', false);

insert into espelho.gestao_colunas (tabela, ordem, coluna, campo, tipo) values
  ('academias_privado', 1, 'perfil', 'profile', 'json'),
  ('academias_privado', 2, 'telefone_responsavel', 'responsiblePhone', 't'),
  ('convites', 1, 'email', 'email', 't'),
  ('convites', 2, 'papel', 'role', 't'),
  ('convites', 3, 'token', 'token', 't'),
  ('convites', 4, 'status', 'status', 't'),
  ('convites', 5, 'expira_em', 'expiresAt', 'ts'),
  ('convites', 6, 'professor_id', 'professorId', 't'),
  ('convites', 7, 'ficha_id', 'fichaId', 't'),
  ('convites', 8, 'perfil_id', 'perfilId', 't'),
  ('convites', 9, 'extra_aprovado', 'extraApproved', 'bool'),
  ('convites', 10, 'criado_em', 'createdAt', 'ts'),
  ('convites', 11, 'criado_por', 'createdBy', 't'),
  ('nps_respostas', 1, 'pesquisa_id', 'pesquisaId', 't'),
  ('nps_respostas', 2, 'professor_id', 'professorId', 't'),
  ('nps_respostas', 3, 'lead_id', 'leadId', 't'),
  ('nps_respostas', 4, 'nome', 'nome', 't'),
  ('nps_respostas', 5, 'notas', 'notas', 'json'),
  ('nps_respostas', 6, 'comentario', 'comentario', 't'),
  ('nps_respostas', 7, 'criada_em', 'criadaEm', 'ts'),
  ('nps_totais', 1, 'pesquisa_id', 'pesquisaId', 't'),
  ('nps_totais', 2, 'professor_id', 'professorId', 't'),
  ('nps_totais', 3, 'turma', 'turma', 'int'),
  ('nps_totais', 4, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('transferencias', 1, 'tipo', 'tipo', 't'),
  ('transferencias', 2, 'de', 'de', 't'),
  ('transferencias', 3, 'de_nome', 'deNome', 't'),
  ('transferencias', 4, 'de_auth_uid', 'deAuthUid', 't'),
  ('transferencias', 5, 'itens', 'itens', 'json'),
  ('transferencias', 6, 'nomes', 'nomes', 'json'),
  ('transferencias', 7, 'total', 'total', 'int'),
  ('transferencias', 8, 'em', 'em', 'ts'),
  ('transferencias', 9, 'por_id', 'porId', 't'),
  ('transferencias', 10, 'por_nome', 'porNome', 't'),
  ('transferencias', 11, 'por_auth_uid', 'porAuthUid', 't'),
  ('transferencias', 12, 'desfeita_em', 'desfeitaEm', 'ts'),
  ('limites', 1, 'contagem', 'count', 'int'),
  ('limites', 2, 'janela_inicio_ms', 'windowStartMs', 'num'),
  ('limites', 3, 'expira_em', 'expiresAt', 'ts'),
  ('senha_codigos', 1, 'academia', 'tenantId', 't'),
  ('senha_codigos', 2, 'codigo_hash', 'codeHash', 't'),
  ('senha_codigos', 3, 'expira_em_ms', 'expiresAtMs', 'num'),
  ('senha_codigos', 4, 'tentativas', 'attempts', 'int'),
  ('senha_codigos', 5, 'usado_em_ms', 'usedAtMs', 'num'),
  ('senha_codigos', 6, 'atualizado_em', 'updatedAt', 'ts');

create table gestao.academias_privado (
  academia_id text not null,
  id text not null,
  perfil jsonb,
  telefone_responsavel text,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.academias_privado is 'Dados privados da academia (o documento profile): perfil e WhatsApp do responsável. Só o servidor. Firestore: tenants/{academia}/private/{id}.';
comment on column gestao.academias_privado.perfil is 'Firestore: profile';
comment on column gestao.academias_privado.telefone_responsavel is 'Firestore: responsiblePhone';
alter table gestao.academias_privado enable row level security;

create table gestao.convites (
  academia_id text not null,
  id text not null,
  email text,
  papel text,
  token text,
  status text,
  expira_em timestamptz,
  professor_id text,
  ficha_id text,
  perfil_id text,
  extra_aprovado boolean,
  criado_em timestamptz,
  criado_por text,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.convites is 'Convites da equipe (o link que o gestor manda). Só o servidor. Firestore: tenants/{academia}/invites/{id}.';
comment on column gestao.convites.email is 'Firestore: email';
comment on column gestao.convites.papel is 'Firestore: role';
comment on column gestao.convites.token is 'Firestore: token';
comment on column gestao.convites.status is 'Firestore: status';
comment on column gestao.convites.expira_em is 'Firestore: expiresAt';
comment on column gestao.convites.professor_id is 'Firestore: professorId';
comment on column gestao.convites.ficha_id is 'Firestore: fichaId';
comment on column gestao.convites.perfil_id is 'Firestore: perfilId';
comment on column gestao.convites.extra_aprovado is 'Firestore: extraApproved';
comment on column gestao.convites.criado_em is 'Firestore: createdAt';
comment on column gestao.convites.criado_por is 'Firestore: createdBy';
alter table gestao.convites enable row level security;
create index convites_token on gestao.convites (academia_id, token);

create table gestao.nps_respostas (
  academia_id text not null,
  id text not null,
  pesquisa_id text,
  professor_id text,
  lead_id text,
  nome text,
  notas jsonb,
  comentario text,
  criada_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.nps_respostas is 'Respostas da pesquisa de NPS (id é pesquisa_lead). Só o servidor. Firestore: artifacts/{academia}/public/data/stronix_nps_respostas/{id}.';
comment on column gestao.nps_respostas.pesquisa_id is 'Firestore: pesquisaId';
comment on column gestao.nps_respostas.professor_id is 'Firestore: professorId';
comment on column gestao.nps_respostas.lead_id is 'Firestore: leadId';
comment on column gestao.nps_respostas.nome is 'Firestore: nome';
comment on column gestao.nps_respostas.notas is 'Firestore: notas';
comment on column gestao.nps_respostas.comentario is 'Firestore: comentario';
comment on column gestao.nps_respostas.criada_em is 'Firestore: criadaEm';
alter table gestao.nps_respostas enable row level security;
create index nps_respostas_pesquisa_id on gestao.nps_respostas (academia_id, pesquisa_id);

create table gestao.nps_totais (
  academia_id text not null,
  id text not null,
  pesquisa_id text,
  professor_id text,
  turma integer,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.nps_totais is 'Totais da pesquisa de NPS por professor (id é pesquisa_professor). Só o servidor. Firestore: artifacts/{academia}/public/data/stronix_nps_totais/{id}.';
comment on column gestao.nps_totais.pesquisa_id is 'Firestore: pesquisaId';
comment on column gestao.nps_totais.professor_id is 'Firestore: professorId';
comment on column gestao.nps_totais.turma is 'Firestore: turma';
comment on column gestao.nps_totais.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.nps_totais enable row level security;
create index nps_totais_professor_id on gestao.nps_totais (academia_id, professor_id);

create table gestao.transferencias (
  academia_id text not null,
  id text not null,
  tipo text,
  de text,
  de_nome text,
  de_auth_uid text,
  itens jsonb,
  nomes jsonb,
  total integer,
  em timestamptz,
  por_id text,
  por_nome text,
  por_auth_uid text,
  desfeita_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.transferencias is 'Transferências de carteira, para o Desfazer de 24 horas. Só o servidor. Firestore: artifacts/{academia}/public/data/stronix_transferencias/{id}.';
comment on column gestao.transferencias.tipo is 'Firestore: tipo';
comment on column gestao.transferencias.de is 'Firestore: de';
comment on column gestao.transferencias.de_nome is 'Firestore: deNome';
comment on column gestao.transferencias.de_auth_uid is 'Firestore: deAuthUid';
comment on column gestao.transferencias.itens is 'Firestore: itens';
comment on column gestao.transferencias.nomes is 'Firestore: nomes';
comment on column gestao.transferencias.total is 'Firestore: total';
comment on column gestao.transferencias.em is 'Firestore: em';
comment on column gestao.transferencias.por_id is 'Firestore: porId';
comment on column gestao.transferencias.por_nome is 'Firestore: porNome';
comment on column gestao.transferencias.por_auth_uid is 'Firestore: porAuthUid';
comment on column gestao.transferencias.desfeita_em is 'Firestore: desfeitaEm';
alter table gestao.transferencias enable row level security;
create index transferencias_em on gestao.transferencias (academia_id, em);

create table gestao.limites (
  id text not null,
  contagem integer,
  janela_inicio_ms numeric,
  expira_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (id)
);
comment on table gestao.limites is 'Limite de pedidos por chave (janela fixa). Só o servidor. Firestore: _ratelimit/{id}.';
comment on column gestao.limites.contagem is 'Firestore: count';
comment on column gestao.limites.janela_inicio_ms is 'Firestore: windowStartMs';
comment on column gestao.limites.expira_em is 'Firestore: expiresAt';
alter table gestao.limites enable row level security;
create index limites_expira_em on gestao.limites (expira_em);

create table gestao.senha_codigos (
  id text not null,
  academia text,
  codigo_hash text,
  expira_em_ms numeric,
  tentativas integer,
  usado_em_ms numeric,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (id)
);
comment on table gestao.senha_codigos is 'Código do Esqueci a senha (id é o uid; o código só como HMAC). Só o servidor. Firestore: _password_reset/{id}.';
comment on column gestao.senha_codigos.academia is 'Firestore: tenantId';
comment on column gestao.senha_codigos.codigo_hash is 'Firestore: codeHash';
comment on column gestao.senha_codigos.expira_em_ms is 'Firestore: expiresAtMs';
comment on column gestao.senha_codigos.tentativas is 'Firestore: attempts';
comment on column gestao.senha_codigos.usado_em_ms is 'Firestore: usedAtMs';
comment on column gestao.senha_codigos.atualizado_em is 'Firestore: updatedAt';
alter table gestao.senha_codigos enable row level security;

-- Preenche as tabelas pelo espelho. Grava só o documento que mudou (pela hora
-- de atualização do Firestore); com p_tudo, regrava tudo. Apaga a linha cujo
-- documento sumiu ou cuja academia saiu da Gestão. Uma execução por vez.
create or replace function espelho.preencher_tabelas(p_tudo boolean default false) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_academias text[];
  t espelho.gestao_tabelas;
  v_chaves text[];
  v_cols text[];
  v_exprs text[];
  v_campos text[];
  v_g integer;
  v_a integer;
  v_gravados integer := 0;
  v_apagados integer := 0;
  v_por jsonb := '{}'::jsonb;
  v_copia bigint;
begin
  if not pg_try_advisory_xact_lock(hashtext('espelho.preencher_tabelas')) then
    return jsonb_build_object('pulada', true);
  end if;
  v_academias := espelho.academias_da_gestao();
  insert into espelho.copias (tipo, cursor) values ('tabelas', jsonb_build_object('tudo', p_tudo))
  returning id into v_copia;

  for t in select * from espelho.gestao_tabelas where espelho order by ordem loop
    v_chaves := case when t.global then array['id']
      else array['academia_id'] || coalesce(array[t.chave_pai], '{}') || array['id'] end;
    select coalesce(array_agg(g.coluna order by g.ordem), '{}'),
           coalesce(array_agg(espelho.gestao_expr(g.tipo, g.campo) order by g.ordem), '{}'),
           coalesce(array_agg(g.campo order by g.ordem), '{}')
      into v_cols, v_exprs, v_campos
      from espelho.gestao_colunas g where g.tabela = t.tabela;
    execute format('insert into gestao.%I as x (%s) select %s from espelho.documentos d where %s'
      ' on conflict (%s) do update set %s'
      ' where $1 or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em',
      t.tabela,
      array_to_string(v_chaves || v_cols || array['outros', 'doc_criado_em', 'doc_atualizado_em'], ', '),
      array_to_string(
        case when t.global then '{}'::text[]
          else array['d.tenant_id'] || case when t.chave_pai is null then '{}'::text[] else array['substring(d.pai from ''[^/]+$'')'] end end
        || array['d.doc_id'] || v_exprs
        || array[case when cardinality(v_campos) = 0 then 'd.dados' else format('d.dados - %L::text[]', v_campos) end,
                 'd.criado_em', 'd.atualizado_em'], ', '),
      espelho.gestao_filtro(t, '= any($2)'),
      array_to_string(v_chaves, ', '),
      (select string_agg(format('%I = excluded.%I', c, c), ', ')
         from unnest(v_cols || array['outros', 'doc_criado_em', 'doc_atualizado_em']) c))
      using p_tudo, v_academias;
    get diagnostics v_g = row_count;
    execute format('delete from gestao.%I x where not exists (select 1 from espelho.documentos d where %s and %s)',
      t.tabela, espelho.gestao_liga(t), espelho.gestao_filtro(t, '= any($1)'))
      using v_academias;
    get diagnostics v_a = row_count;
    v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
    if v_g + v_a > 0 then v_por := v_por || jsonb_build_object(t.tabela, jsonb_build_array(v_g, v_a)); end if;
  end loop;

  -- presenca_dias (depois de presencas_mes)
  insert into gestao.presenca_dias as x (academia_id, lead_id, dia, hora, origens, modalidades, mes_id)
  select distinct on (p.academia_id, p.lead_id, espelho.dia(e.key))
         p.academia_id, p.lead_id, espelho.dia(e.key), e.value->>'hora',
         espelho.textos(e.value->'origens'), espelho.textos(e.value->'modalidades'), p.id
    from gestao.presencas_mes p
   cross join lateral jsonb_each(case when jsonb_typeof(p.dias) = 'object' then p.dias else '{}'::jsonb end) e
   where p.mes is not null and p.lead_id is not null and espelho.dia(e.key) is not null
     and jsonb_typeof(e.value) = 'object'
   order by p.academia_id, p.lead_id, espelho.dia(e.key), p.id
  on conflict (academia_id, lead_id, dia) do update set
      hora = excluded.hora, origens = excluded.origens, modalidades = excluded.modalidades, mes_id = excluded.mes_id
    where (x.hora, x.origens, x.modalidades, x.mes_id)
          is distinct from (excluded.hora, excluded.origens, excluded.modalidades, excluded.mes_id);
  get diagnostics v_g = row_count;
  delete from gestao.presenca_dias x
   where not exists (select 1 from gestao.presencas_mes p
                      where p.academia_id = x.academia_id and p.id = x.mes_id and p.lead_id = x.lead_id
                        and p.mes is not null and jsonb_typeof(p.dias) = 'object'
                        and jsonb_typeof(p.dias->to_char(x.dia, 'YYYY-MM-DD')) = 'object');
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('presenca_dias', jsonb_build_array(v_g, v_a)); end if;

  update espelho.copias
     set fim = now(), gravados = v_gravados, apagados = v_apagados,
         cursor = jsonb_build_object('tudo', p_tudo, 'academias', to_jsonb(v_academias), 'tabelas', v_por)
   where id = v_copia;
  return jsonb_build_object('gravados', v_gravados, 'apagados', v_apagados, 'tabelas', v_por);
end;
$$;

revoke all on function espelho.preencher_tabelas(boolean) from public, anon, authenticated;

-- A conferência do dia: preenche (o que mudou) e compara cada tabela com o
-- espelho. Grava em espelho.conferencias_tabelas, substituindo as linhas do dia,
-- e devolve as medidas. Não devolve dado de aluno: só contagens e somas.
create or replace function espelho.conferir_tabelas(p_dia date)
returns table (academia_id text, tabela text, medida text, no_espelho numeric, na_tabela numeric, bate boolean)
language plpgsql
set search_path = ''
as $$
declare
  v_academias text[];
  t espelho.gestao_tabelas;
  v_docs text;
  v_daqui text;
  v_falhas text;
  s jsonb;
  v_ins constant text := 'insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)'
    ' select $1, a, %L, %L, %s, %s from unnest($2) as u(a)';
begin
  -- Espera um preenchimento que esteja rodando; o de baixo pega a mesma trava.
  perform pg_advisory_xact_lock(hashtext('espelho.preencher_tabelas'));
  perform espelho.preencher_tabelas(false);
  v_academias := espelho.academias_da_gestao();
  delete from espelho.conferencias_tabelas c where c.dia = p_dia;

  for t in select * from espelho.gestao_tabelas where espelho order by ordem loop
    v_docs := 'from espelho.documentos d where ' || espelho.gestao_filtro(t, '= a');
    v_daqui := format('from gestao.%I x where %s', t.tabela, case when t.global then 'x.id = a' else 'x.academia_id = a' end);
    execute format(v_ins, t.tabela, 'linhas', format('(select count(*) %s)', v_docs), format('(select count(*) %s)', v_daqui))
      using p_dia, v_academias;
    execute format(v_ins, t.tabela, 'desatualizadas', '0',
      format('(select count(*) %s and not exists (select 1 from gestao.%I x where %s and x.doc_atualizado_em is not distinct from d.atualizado_em))',
        v_docs, t.tabela, espelho.gestao_liga(t)))
      using p_dia, v_academias;
    select string_agg(f || '::int', ' + ' order by g.ordem) into v_falhas
      from espelho.gestao_colunas g, lateral espelho.gestao_falha(g.tipo, g.campo) f
     where g.tabela = t.tabela and f is not null;
    if v_falhas is not null then
      execute format(v_ins, t.tabela, 'valores_que_nao_converteram', '0',
        format('(select coalesce(sum(%s), 0) %s)', v_falhas, v_docs))
        using p_dia, v_academias;
    end if;
    for s in select * from jsonb_array_elements(t.somas) loop
      execute format(v_ins, t.tabela, 'soma_' || (s->>0),
        format('(select coalesce(sum(%s), 0) %s)', espelho.gestao_expr(s->>2, s->>1), v_docs),
        format('(select coalesce(sum(x.%I), 0) %s)', s->>0, v_daqui))
        using p_dia, v_academias;
    end loop;
  end loop;

  -- presenca_dias: os dias de cada mês no espelho contra as linhas
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'presenca_dias', 'linhas',
         (select count(*) from espelho.documentos d
           cross join lateral jsonb_each(case when jsonb_typeof(d.dados->'dias') = 'object' then d.dados->'dias' else '{}'::jsonb end) e
           where d.colecao = 'stronix_presencas' and d.apagado_em is null and d.tenant_id = a
             and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_presencas/' || d.doc_id
             and d.dados ? 'mes' and coalesce(d.dados->>'leadId', '') <> ''
             and espelho.dia(e.key) is not null and jsonb_typeof(e.value) = 'object'),
         (select count(*) from gestao.presenca_dias x where x.academia_id = a)
    from unnest(v_academias) as u(a);

  -- Documento de academia da Gestão que nenhuma tabela recebe (coleção nova).
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, '*', 'documentos_sem_tabela',
         (select count(*) from espelho.documentos d
           where d.tenant_id = a and d.apagado_em is null and d.colecao <> 'tenants'
             and not exists (select 1 from espelho.gestao_tabelas g
                              where not g.global and d.colecao = g.colecao
                                and case when g.pai is null
                                      then d.caminho = 'artifacts/' || d.tenant_id || '/public/data/' || d.colecao || '/' || d.doc_id
                                      else d.pai ~ ('^artifacts/[^/]+/public/data/' || g.pai || '/[^/]+$') end)),
         0
    from unnest(v_academias) as u(a);

  return query
    select c.academia_id, c.tabela, c.medida, c.no_espelho, c.na_tabela, c.bate
      from espelho.conferencias_tabelas c
     where c.dia = p_dia
     order by c.bate, c.tabela, c.medida, c.academia_id;
end;
$$;

revoke all on function espelho.conferir_tabelas(date) from public, anon, authenticated;
