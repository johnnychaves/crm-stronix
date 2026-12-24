-- Etapa 4 da divisão, passo 4: o login do Firebase entra no Supabase.
--
-- O projeto stronix-2-0 aceita o ID token do Firebase (crm-stronix) como login
-- de terceiro. Quem é da Gestão leva o claim role 'authenticated'
-- (src/lib/loginSupabase.js) e vira o papel authenticated aqui; sem o claim, o
-- Supabase trata a pessoa como anônima, e o anônimo não tem nada.
--
-- O Firebase é o mesmo do Stronilead. Se um login do Stronilead chegasse com a
-- marca por engano, o tenantId dele apontaria para uma academia que não está
-- neste banco, e a regra antiga (só o tenantId) deixaria ele gravar linhas com
-- a academia dele. Agora a pessoa só está "na academia" quando a academia tem a
-- linha em gestao.academias: o banco é só da Gestão.
--
-- Troca a privado.na_academia da migration gestao_regras (gerada do
-- supabase/gestao/regras.js, que fica como estava: esta substitui só a função).
-- Toda regra de leitura e de gravação passa por ela.

create function privado.academia_da_gestao() returns boolean language sql stable security definer set search_path = '' as $f$
  select exists (select 1 from gestao.academias a where a.id = privado.academia_atual())
$f$;

comment on function privado.academia_da_gestao() is
  'A academia do token tem a linha em gestao.academias (o banco é só da Gestão). Security definer: a leitura de gestao.academias passa pela própria regra.';

create or replace function privado.na_academia() returns boolean language sql stable set search_path = '' as $f$
  select privado.academia_atual() is not null and privado.academia_da_gestao()
$f$;

revoke all on function privado.academia_da_gestao() from public, anon;
grant execute on function privado.academia_da_gestao() to authenticated, service_role;
