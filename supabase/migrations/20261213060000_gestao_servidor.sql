-- Etapa 4 da divisão (https://claude.ai/artifact/1LgyLPWsJGMCXkFoqRwRih), passo 3,
-- parte 4: o servidor (a api/ com a chave service_role) lê e grava na Gestão.
--
-- 1. Os caminhos das tabelas só do servidor (migration gestao_tabelas_servidor):
--      tenants/<academia>/<coleção>/<id>   (convites, perfil privado da academia)
--      <coleção>/<id>                      (limites de pedidos, código de senha)
--    O acoes.lote e o acoes.ler acham a tabela por privado.alvo e
--    privado.alvo_da_consulta, que passam a conhecer essas duas formas.
-- 2. O service_role lê as tabelas: o acoes.ler roda como quem chama, e o
--    service_role não tinha acesso aos schemas gestao e privado (só o acoes.lote,
--    que roda como dono, gravava). Só leitura: a gravação continua só pelo
--    acoes.lote. O service_role já passa por cima da RLS (é a chave do servidor).

-- O caminho do Firestore para a tabela e a chave.
--   tenants/<academia>                                          (academias)
--   tenants/<academia>/<coleção>/<id>                           (subcoleção da academia)
--   artifacts/<academia>/public/data/<coleção>/<id>
--   artifacts/<academia>/public/data/<pai>/<id do pai>/<coleção>/<id>
--   <coleção>/<id>                                              (coleção do topo, sem academia)
create or replace function privado.alvo(p_caminho text,
  out tabela text, out academia text, out pai_id text, out id text, out global boolean, out chave_pai text)
language plpgsql stable security definer set search_path = '' as $f$
declare m text[];
begin
  m := regexp_match(coalesce(p_caminho, ''), '^tenants/([^/]+)$');
  if m is not null then
    select t.tabela, t.global, t.chave_pai into tabela, global, chave_pai
      from espelho.gestao_tabelas t where t.global and t.colecao = 'tenants';
    academia := m[1]; id := m[1];
  else
    m := regexp_match(coalesce(p_caminho, ''), '^tenants/([^/]+)/([^/]+)/([^/]+)$');
    if m is not null then
      select t.tabela, t.global, t.chave_pai into tabela, global, chave_pai
        from espelho.gestao_tabelas t where t.pai = 'tenants' and t.colecao = m[2];
      academia := m[1]; id := m[3];
    else
      m := regexp_match(coalesce(p_caminho, ''), '^artifacts/([^/]+)/public/data/([^/]+)/([^/]+)$');
      if m is not null then
        select t.tabela, t.global, t.chave_pai into tabela, global, chave_pai
          from espelho.gestao_tabelas t where not t.global and t.pai is null and t.colecao = m[2];
        academia := m[1]; id := m[3];
      else
        m := regexp_match(coalesce(p_caminho, ''), '^artifacts/([^/]+)/public/data/([^/]+)/([^/]+)/([^/]+)/([^/]+)$');
        if m is not null then
          select t.tabela, t.global, t.chave_pai into tabela, global, chave_pai
            from espelho.gestao_tabelas t where t.pai = m[2] and t.colecao = m[4];
          academia := m[1]; pai_id := m[3]; id := m[5];
        else
          m := regexp_match(coalesce(p_caminho, ''), '^([^/]+)/([^/]+)$');
          if m is not null and m[1] not in ('tenants', 'artifacts') then
            select t.tabela, t.global, t.chave_pai into tabela, global, chave_pai
              from espelho.gestao_tabelas t where t.global and t.colecao = m[1];
            id := m[2];
          end if;
        end if;
      end if;
    end if;
  end if;
  if tabela is null then
    raise exception using errcode = 'P0001', message = 'caminho-desconhecido', detail = coalesce(p_caminho, '');
  end if;
end $f$;

-- O alvo de uma consulta: a coleção (com a academia e o pai) ou um documento.
--   tenants
--   tenants/<academia>/<coleção>[/<id>]
--   artifacts/<academia>/public/data/<coleção>[/<id>]
--   artifacts/<academia>/public/data/<pai>/<id do pai>/<coleção>[/<id>]
--   <coleção>[/<id>]                    (coleção do topo, sem academia)
create or replace function privado.alvo_da_consulta(p_caminho text,
  out tabela text, out academia text, out pai_id text, out id text, out global boolean, out chave_pai text, out um boolean)
language plpgsql stable security definer set search_path = '' as $f$
declare m text[];
begin
  um := false;
  if p_caminho = 'tenants' then
    select t.tabela, t.global, t.chave_pai into tabela, global, chave_pai
      from espelho.gestao_tabelas t where t.global and t.colecao = 'tenants';
  elsif p_caminho ~ '^[^/]+$' and p_caminho <> 'artifacts' then
    select t.tabela, t.global, t.chave_pai into tabela, global, chave_pai
      from espelho.gestao_tabelas t where t.global and t.colecao = p_caminho and t.colecao <> 'tenants';
  else
    m := regexp_match(coalesce(p_caminho, ''), '^tenants/([^/]+)/([^/]+)$');
    if m is not null then
      select t.tabela, t.global, t.chave_pai into tabela, global, chave_pai
        from espelho.gestao_tabelas t where t.pai = 'tenants' and t.colecao = m[2];
      academia := m[1];
    else
      m := regexp_match(coalesce(p_caminho, ''), '^artifacts/([^/]+)/public/data/([^/]+)$');
      if m is not null then
        select t.tabela, t.global, t.chave_pai into tabela, global, chave_pai
          from espelho.gestao_tabelas t where not t.global and t.pai is null and t.colecao = m[2];
        academia := m[1];
      else
        m := regexp_match(coalesce(p_caminho, ''), '^artifacts/([^/]+)/public/data/([^/]+)/([^/]+)/([^/]+)$');
        if m is not null then
          select t.tabela, t.global, t.chave_pai into tabela, global, chave_pai
            from espelho.gestao_tabelas t where t.pai = m[2] and t.colecao = m[4];
          academia := m[1]; pai_id := m[3];
        else
          select a.tabela, a.academia, a.pai_id, a.id, a.global, a.chave_pai
            into tabela, academia, pai_id, id, global, chave_pai from privado.alvo(p_caminho) a;
          um := true;
        end if;
      end if;
    end if;
  end if;
  if tabela is null then
    raise exception using errcode = 'P0001', message = 'caminho-desconhecido', detail = coalesce(p_caminho, '');
  end if;
end $f$;

-- O servidor lê (o acoes.ler roda como quem chama). Grava só pelo acoes.lote.
grant usage on schema gestao, privado to service_role;
grant execute on all functions in schema privado to service_role;
grant select on all tables in schema gestao to service_role;
alter default privileges in schema gestao grant select on tables to service_role;
