-- GERADO por scripts/gerar-tabelas-gestao.js (gerarMigrationEnsaio em
-- supabase/gestao/gerar.js). Não edite à mão.
--
-- Ensaio da Gestão no Supabase antes da virada (etapa 4 da divisão,
-- https://claude.ai/artifact/1LgyLPWsJGMCXkFoqRwRih): academias que só existem
-- aqui, com dados inventados. O preenchimento de hora em hora apaga a linha cujo
-- documento não está no espelho; com esta troca, ele deixa em paz as academias
-- de espelho.academias_de_ensaio. Academia de verdade (no espelho, com a Gestão)
-- não fica protegida mesmo que entre na lista.

create table if not exists espelho.academias_de_ensaio (
  id text primary key,
  criada_em timestamptz not null default now()
);
comment on table espelho.academias_de_ensaio is 'Academias só do Supabase, para ensaiar a Gestão; o preenchimento pelo espelho não apaga as linhas delas.';
alter table espelho.academias_de_ensaio enable row level security;
revoke all on espelho.academias_de_ensaio from public, anon, authenticated;

-- Preenche as tabelas pelo espelho. Grava só o documento que mudou (pela hora
-- de atualização do Firestore); com p_tudo, regrava tudo. Apaga a linha cujo
-- documento sumiu ou cuja academia saiu da Gestão. Uma execução por vez.
create or replace function espelho.preencher_tabelas(p_tudo boolean default false) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_academias text[];
  v_ensaio text[];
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
  v_ensaio := array(select e.id from espelho.academias_de_ensaio e where e.id <> all(v_academias));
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
    execute format('delete from gestao.%I x where %s and not exists (select 1 from espelho.documentos d where %s and %s)',
      t.tabela, case when t.global then 'x.id <> all($2)' else 'x.academia_id <> all($2)' end,
      espelho.gestao_liga(t), espelho.gestao_filtro(t, '= any($1)'))
      using v_academias, v_ensaio;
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
