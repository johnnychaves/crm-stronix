-- Regras de gravação da STRONIX Gestão: etapa 4, passo 3, parte 2 do plano da divisão.
--
-- As regras de gravar do firestore.rules, copiadas para o banco. Quem chama é o
-- acoes.lote (parte 1), depois de o lote inteiro estar aplicado, uma vez por
-- documento que o lote mexeu:
--   privado.pode_gravar(tabela, academia, pai, id, antes, depois)
-- A operação ('create', 'update' ou 'delete') sai do antes e do depois (como o
-- Firestore decide o set); antes é o documento de antes do lote (o resource das
-- regras) e depois o de depois do lote (o request.resource). Os documentos têm
-- os nomes de campo do Firestore, então cada regra abaixo lê como a original.
--
-- As contas do firestore.rules e o que vira aqui:
--   request.time                privado.agora() (o instante do lote, ISO de 9 casas)
--   resource.data / request...  antes / depois (null: o documento não existe)
--   get(outro documento)        privado.antes_de(tabela, id): como estava antes do lote
--   getAfter / existsAfter      privado.depois_de(tabela, id): como ficou
--   diff().affectedKeys()       privado.mudou(antes, depois)
--   keys().hasOnly / hasAll     privado.chaves(d) <@ lista / privado.tem_chaves(tabela, d, lista)
--   list.hasAll(outra)          privado.contem_todos(lista, outra) (igualdade exata)
--   x.matches(re)               privado.casa(x, re) (o texto inteiro, sem quebra de linha no '.')
--   x is int/number/string...   privado.e_int / e_num / e_texto / e_lista / e_mapa / e_bool / e_instante
--   get(campo, null) == ...     privado.igual(x, y): campo ausente vale null
-- As funções de quem pede (pode, pode_padrao, gestor, atende...) são as das
-- regras de leitura (migration gestao_regras), lidas do token.
--
-- Diferenças conhecidas para o Firestore, todas para o lado de quem já grava hoje:
-- - Campo que é coluna da tabela, gravado como null, volta ausente. Por isso
--   ausente e null valem igual: no hasAll, a coluna da tabela conta como presente,
--   e nas comparações o ausente é null.
-- - Um documento gravado duas vezes no mesmo lote é conferido uma vez, pelo estado final.
-- - O cadastro de quem pede e a academia são lidos no fim do lote. O navegador
--   não muda nenhum dos dois em campo que pese nas regras (papel, professor,
--   cópia do perfil, módulos e situação só mudam pelo servidor).
-- - O tipo Timestamp é o texto ISO; um campo que é coluna de instante aceita
--   qualquer data que o Postgres leia (e a guarda como instante).
-- Toda regra devolve false na dúvida: o null de uma conta vira recusa.

-- O instante do lote, no formato do documento. now() é o mesmo na transação inteira.
create function privado.agora() returns text language sql stable set search_path = '' as $f$
  select privado.iso9(now())
$f$;

create function privado.chaves(d jsonb) returns text[] language sql immutable set search_path = '' as $f$
  select case when jsonb_typeof(d) = 'object' then array(select jsonb_object_keys(d)) else '{}'::text[] end
$f$;

create function privado.nulo(v jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select v is null or jsonb_typeof(v) = 'null'
$f$;

-- ==, com o ausente valendo null.
create function privado.igual(x jsonb, y jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select coalesce(x, 'null'::jsonb) = coalesce(y, 'null'::jsonb)
$f$;

-- affectedKeys: as chaves que entraram, saíram ou mudaram de valor (ausente = null).
create function privado.mudou(a jsonb, d jsonb) returns text[] language sql immutable set search_path = '' as $f$
  select coalesce(array_agg(k), '{}') from (
    select k from unnest(privado.chaves(a) || privado.chaves(d)) k group by k
    having not privado.igual(a->k, d->k)) x
$f$;

-- Os campos que são coluna da tabela (os que podem voltar ausentes quando null).
create function privado.campos_tipados(p_tabela text) returns text[] language sql stable security definer set search_path = '' as $f$
  select coalesce(array_agg(c.campo), '{}') from espelho.gestao_colunas c where c.tabela = p_tabela
$f$;

-- hasAll das chaves do documento: a coluna da tabela conta como presente.
create function privado.tem_chaves(p_tabela text, d jsonb, lista text[]) returns boolean
language sql stable set search_path = '' as $f$
  select jsonb_typeof(d) = 'object' and lista <@ (privado.chaves(d) || privado.campos_tipados(p_tabela))
$f$;

create function privado.e_texto(v jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select coalesce(jsonb_typeof(v) = 'string', false)
$f$;
create function privado.e_num(v jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select coalesce(jsonb_typeof(v) = 'number', false)
$f$;
-- O número, ou null quando não é número (nunca dá erro de conversão).
create function privado.n(v jsonb) returns numeric language sql immutable set search_path = '' as $f$
  select case when jsonb_typeof(v) = 'number' then (v #>> '{}')::numeric end
$f$;
create function privado.e_int(v jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select coalesce(privado.n(v) = trunc(privado.n(v)), false)
$f$;
create function privado.e_lista(v jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select coalesce(jsonb_typeof(v) = 'array', false)
$f$;
create function privado.e_mapa(v jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select coalesce(jsonb_typeof(v) = 'object', false)
$f$;
create function privado.e_bool(v jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select coalesce(jsonb_typeof(v) = 'boolean', false)
$f$;
create function privado.e_instante(v jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select privado.e_texto(v) and (v #>> '{}') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{9}Z$'
$f$;

-- O instante do texto ISO, ou null (nunca dá erro).
create function privado.instante(v jsonb) returns timestamptz language plpgsql immutable set search_path = '' as $f$
begin
  if not privado.e_instante(v) then return null; end if;
  return (v #>> '{}')::timestamptz;
exception when others then return null;
end $f$;

-- size(): texto, lista ou mapa.
create function privado.tam(v jsonb) returns integer language sql immutable set search_path = '' as $f$
  select case jsonb_typeof(v)
    when 'string' then char_length(v #>> '{}')
    when 'array' then jsonb_array_length(v)
    when 'object' then (select count(*)::integer from jsonb_object_keys(v)) end
$f$;

-- matches: o texto inteiro casa com a expressão, e o '.' não pega quebra de linha (como no RE2).
create function privado.casa(v jsonb, re text) returns boolean language sql immutable set search_path = '' as $f$
  select privado.e_texto(v) and (v #>> '{}') ~ ('(?p)^(?:' || re || ')$')
$f$;

-- list.hasAll(outra): cada item da outra está na lista, por igualdade exata.
create function privado.contem_todos(l jsonb, sub jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select privado.e_lista(l) and privado.e_lista(sub) and not exists (
    select 1 from jsonb_array_elements(sub) s where not exists (
      select 1 from jsonb_array_elements(l) x where x.value = s.value))
$f$;

-- O documento como ficou (getAfter), na academia de quem pede. null: não existe.
create function privado.depois_de(p_tabela text, p_id text, p_pai text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $f$
declare
  t espelho.gestao_tabelas;
  l jsonb;
begin
  select * into t from espelho.gestao_tabelas where tabela = p_tabela;
  if t.tabela is null or t.global or p_id is null then return null; end if;
  execute format('select to_jsonb(x) from gestao.%I x where x.academia_id = $1 and x.id = $2%s', p_tabela,
      case when t.chave_pai is not null then format(' and x.%I = $3', t.chave_pai) else '' end)
    using privado.academia_atual(), p_id, p_pai into l;
  if l is null then return null; end if;
  return privado.doc_da_linha(p_tabela, l);
end $f$;

-- A chave de um documento no mapa dos documentos de antes do lote.
create function privado.chave_doc(p_tabela text, p_pai text, p_id text) returns text
language sql immutable set search_path = '' as $f$
  select p_tabela || '/' || coalesce(p_pai, '') || '/' || coalesce(p_id, '')
$f$;

-- O documento como estava antes do lote (get). O lote guarda os que mexeu em
-- privado.antes_do_lote antes de conferir as regras; os outros não mudaram.
create function privado.antes_de(p_tabela text, p_id text, p_pai text default null) returns jsonb
language sql stable set search_path = '' as $f$
  select case when m ? k then nullif(m->k, 'null'::jsonb) else privado.depois_de(p_tabela, p_id, p_pai) end
  from (select coalesce(nullif(current_setting('privado.antes_do_lote', true), ''), '{}')::jsonb as m,
               privado.chave_doc(p_tabela, p_pai, p_id) as k) s
$f$;

-- ===================================================================== regras
-- Cada regra recebe op ('create', 'update', 'delete'), a (antes), d (depois) e o id
-- do documento (e o do pai, na subcoleção). A academia já confere com a do token.

-- Leads ---------------------------------------------------------------------
create function privado.professor_lead_ok(a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.tem_modulo('faltosos')
    and privado.mudou(a, d) <@ array['appointmentModality', 'appointmentOutcome', 'appointmentOutcomeAt',
      'appointmentOutcomeBy', 'appointmentOwnerId', 'appointmentOwnerName', 'appointmentProfessorId',
      'appointmentProfessorName', 'appointmentScheduledFor', 'appointmentSoloTraining', 'appointmentType',
      'appointmentUnit', 'currentAulaId', 'freepassAulas', 'freepassContractAtStart', 'freepassEndsAt', 'freepassId',
      'freepassKind', 'freepassModalidadeName', 'freepassStartsAt', 'freepassStatus', 'freepassTotal',
      'freepassTypeName', 'interactionsCount', 'lastInteractionAt', 'nextFollowUp', 'nextFollowUpNote',
      'nextFollowUpOwnerId', 'nextFollowUpOwnerName', 'nextFollowUpType', 'trialClassesPlanned']
    and (not privado.mudou(a, d) && array['appointmentOutcome', 'appointmentOutcomeAt', 'appointmentOutcomeBy']
      or (privado.nulo(d->'appointmentOutcome') and privado.nulo(d->'appointmentOutcomeAt') and privado.nulo(d->'appointmentOutcomeBy')))
    and (not privado.mudou(a, d) && array['appointmentOwnerId', 'appointmentOwnerName']
      or (privado.nulo(d->'appointmentOwnerId') and privado.nulo(d->'appointmentOwnerName')))
    and (not privado.mudou(a, d) && array['lastInteractionAt'] or d->>'lastInteractionAt' = privado.agora())
    and (not privado.mudou(a, d) && array['interactionsCount']
      or privado.n(d->'interactionsCount') = coalesce(privado.n(a->'interactionsCount'), 0) + 1)
$f$;

create function privado.regra_leads(op text, a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.academia_ativa() and case op
    when 'create' then (privado.gestor() or d->>'consultantAuthUid' = privado.uid())
      and privado.pode_padrao(array['lead.criar', 'indicacao.cadastrar'])
      and not privado.professor_de_fabrica()
    when 'update' then (privado.gestor()
        or privado.igual(d->'consultantId', a->'consultantId') = privado.igual(d->'consultantAuthUid', a->'consultantAuthUid'))
      and (privado.igual(d->'consultantId', a->'consultantId') or privado.pode_padrao(array['lead.responsavel', 'cfg.manutencao']))
      and (privado.escreve_no_lead() or privado.professor_lead_ok(a, d))
    when 'delete' then privado.pode(array['lead.excluir']) and not privado.professor_de_fabrica()
  end
$f$;

-- Interações ----------------------------------------------------------------
create function privado.regra_interacoes(op text, a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.academia_ativa() and case op
    when 'create' then privado.escreve_no_lead()
      or (privado.tem_modulo('faltosos') and d->>'type' in ('absence_contact', 'note') and d->>'actorAuthUid' = privado.uid())
    else (privado.gestor() or a->>'consultantAuthUid' = privado.uid()) and privado.escreve_no_lead()
  end
$f$;

-- Cadastro da equipe (stronix_users): sem a academia ativa, como no Firestore.
create function privado.regra_usuarios(op text, a jsonb, d jsonb, p_id text) returns boolean language sql stable set search_path = '' as $f$
  select op = 'update'
    and (privado.igual(d->'authUid', a->'authUid') or (privado.uid() = p_id and d->>'authUid' = privado.uid()))
    and privado.igual(d->'role', a->'role')
    and privado.igual(d->'professorId', a->'professorId')
    and privado.igual(d->'acesso', a->'acesso')
    and (privado.gestor()
      or (privado.uid() <> p_id and (
           (privado.pode(array['cfg.diaadia']) and privado.mudou(a, d) <@ array['dailyVolumeTarget'])
        or (privado.pode(array['carreira.equipe']) and privado.mudou(a, d) <@ array['trilhaId', 'nivel', 'nivelDesde'])
        or (privado.pode(array['cfg.equipe']) and coalesce(a->>'role', '') <> 'admin'
          and privado.mudou(a, d) <@ array['name', 'email', 'shiftStart', 'shiftEnd', 'dailyVolumeTarget', 'password'])))
      or (privado.uid() = p_id
        and privado.igual(d->'tenantId', a->'tenantId')
        and privado.igual(d->'trilhaId', a->'trilhaId')
        and privado.igual(d->'nivel', a->'nivel')
        and privado.igual(d->'nivelDesde', a->'nivelDesde')))
$f$;

-- Professores do cadastro ----------------------------------------------------
create function privado.regra_professores(op text, a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.academia_ativa() and (privado.pode(array['cfg.equipe'])
    or (op = 'update' and privado.pode(array['carreira.equipe'])
      and privado.mudou(a, d) <@ array['trilhaId', 'nivel', 'nivelDesde', 'photoUrl', 'photoPath', 'photoUpdatedAt', 'npsCode', 'npsCodeEm']))
$f$;

-- Ficha da equipe -------------------------------------------------------------
create function privado.regra_equipe(op text, a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.academia_ativa() and (privado.gestor()
    or (privado.pode(array['cfg.equipe'])
      and (d is null or coalesce(d->>'funcao', '') <> 'gestor')
      and (a is null or coalesce(a->>'funcao', '') <> 'gestor')))
$f$;

-- Grades de horários ------------------------------------------------------------
create function privado.grade_so_exp(x jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select coalesce(x->>'tipo', 'aula') in ('experimental', 'visita')
$f$;

create function privado.regra_agenda_grades(op text, a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.pode(array['agenda.grade']) and privado.academia_ativa() and case op
    when 'delete' then privado.tem_modulo('faltosos') or privado.grade_so_exp(a)
    else (privado.tem_modulo('faltosos') or (privado.grade_so_exp(d) and (a is null or privado.grade_so_exp(a))))
      and privado.chaves(d) <@ array['tenantId', 'tipo', 'name', 'modalidadeId', 'unitId', 'professorId', 'professorName', 'ativo', 'order', 'prazos', 'horarios', 'atualizadoPorId', 'atualizadoEm']
      and privado.tem_chaves('agenda_grades', d, array['tenantId', 'tipo', 'name', 'modalidadeId', 'unitId', 'professorId', 'professorName', 'ativo', 'order', 'prazos', 'horarios', 'atualizadoPorId', 'atualizadoEm'])
      and d->>'tenantId' = privado.academia_atual()
      and d->>'tipo' in ('aula', 'experimental', 'visita')
      and privado.e_texto(d->'name') and privado.tam(d->'name') between 1 and 80
      and privado.e_bool(d->'ativo')
      and privado.e_mapa(d->'prazos')
      and privado.e_lista(d->'horarios') and privado.tam(d->'horarios') <= 200
      and d->>'atualizadoEm' = privado.agora()
  end
$f$;

-- Alunos de horário fixo -------------------------------------------------------
create function privado.regra_agenda_fixos(op text, a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select op <> 'delete'
    and privado.pode_padrao(array['agenda.fixo']) and privado.academia_ativa() and privado.tem_modulo('faltosos')
    and not privado.professor_de_fabrica()
    and privado.chaves(d) <@ array['tenantId', 'gradeId', 'horarioId', 'modalidadeId', 'alunos', 'alunoIds', 'atualizadoPorId', 'atualizadoEm']
    and privado.tem_chaves('agenda_fixos', d, array['tenantId', 'gradeId', 'horarioId', 'modalidadeId', 'alunos', 'alunoIds', 'atualizadoPorId', 'atualizadoEm'])
    and d->>'tenantId' = privado.academia_atual()
    and privado.e_texto(d->'gradeId') and privado.e_texto(d->'horarioId')
    and privado.e_lista(d->'alunos') and privado.tam(d->'alunos') <= 50
    and privado.e_lista(d->'alunoIds') and privado.tam(d->'alunoIds') = privado.tam(d->'alunos')
    and d->>'atualizadoPorId' = privado.uid()
    and d->>'atualizadoEm' = privado.agora()
$f$;

-- Aula de um dia ------------------------------------------------------------------
create function privado.regra_agenda_aulas(op text, a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select op <> 'delete'
    and privado.pode_padrao(array['agenda.marcar']) and privado.academia_ativa() and privado.tem_modulo('faltosos')
    and privado.chaves(d) <@ array['tenantId', 'gradeId', 'horarioId', 'modalidadeId', 'unitId', 'professorId', 'professorName', 'dia', 'inicio', 'duracaoMin', 'vagas', 'status', 'ocupadas', 'reservas', 'fila', 'alunoIds', 'atualizadoPorId', 'atualizadoEm', 'canceladaPor', 'canceladaMotivo', 'concluidaPor', 'concluidaEm', 'excecoes']
    and privado.tem_chaves('agenda_aulas', d, array['tenantId', 'gradeId', 'horarioId', 'modalidadeId', 'unitId', 'professorId', 'professorName', 'dia', 'inicio', 'duracaoMin', 'vagas', 'status', 'ocupadas', 'reservas', 'fila', 'alunoIds', 'atualizadoPorId', 'atualizadoEm'])
    and d->>'tenantId' = privado.academia_atual()
    and privado.e_int(d->'vagas') and privado.n(d->'vagas') between 1 and 50
    and privado.e_int(d->'ocupadas') and privado.n(d->'ocupadas') >= 0 and privado.n(d->'ocupadas') <= privado.n(d->'vagas')
    and d->>'status' in ('aberta', 'cancelada')
    and (d->>'status' = 'aberta' or privado.pode(array['agenda.cancelarAula']))
    and (a is null or a->>'status' = 'aberta' or d->>'status' = a->>'status')
    and privado.e_lista(coalesce(d->'excecoes', '[]'))
    and ((a is null and privado.tam(coalesce(d->'excecoes', '[]')) = 0)
      or (a is not null and coalesce(d->'excecoes', '[]') = coalesce(a->'excecoes', '[]'))
      or privado.pode(array['agenda.excecao']))
    and privado.casa(d->'dia', '[0-9]{4}-[0-9]{2}-[0-9]{2}')
    and privado.casa(d->'inicio', '[0-9]{2}:[0-9]{2}')
    and privado.e_lista(d->'reservas') and privado.tam(d->'reservas') <= 100
    and privado.e_lista(d->'fila') and privado.tam(d->'fila') <= 50
    and privado.e_lista(d->'alunoIds')
    and d->>'atualizadoPorId' = privado.uid()
    and d->>'atualizadoEm' = privado.agora()
$f$;

-- Registro geral -----------------------------------------------------------------
create function privado.regra_registro(op text, a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select op = 'create' and privado.academia_ativa() and privado.mexe_no_financeiro()
    and privado.chaves(d) <@ array['tenantId', 'leadId', 'leadNome', 'categoria', 'tipo', 'titulo', 'alvo', 'mudancas', 'linhas', 'dias', 'motivo', 'contratoId', 'tituloIds', 'porId', 'porNome', 'porAuthUid', 'origem', 'em']
    and privado.tem_chaves('registro', d, array['tenantId', 'leadId', 'leadNome', 'categoria', 'tipo', 'titulo', 'alvo', 'mudancas', 'linhas', 'dias', 'motivo', 'contratoId', 'tituloIds', 'porId', 'porNome', 'porAuthUid', 'origem', 'em'])
    and d->>'tenantId' = privado.academia_atual()
    and d->>'porAuthUid' = privado.uid()
    and d->>'em' = privado.agora()
    and privado.e_texto(d->'leadId')
    and d->>'categoria' in ('contrato', 'financeiro', 'responsaveis')
    and privado.e_texto(d->'tipo') and privado.tam(d->'tipo') <= 40
    and privado.e_texto(d->'titulo') and privado.tam(d->'titulo') <= 120
    and privado.e_lista(d->'mudancas') and privado.tam(d->'mudancas') <= 20
    and privado.e_lista(d->'linhas') and privado.tam(d->'linhas') <= 20
    and privado.e_lista(d->'tituloIds') and privado.tam(d->'tituloIds') <= 30
    and (privado.nulo(d->'motivo') or (privado.e_texto(d->'motivo') and privado.tam(d->'motivo') <= 500))
    and (privado.nulo(d->'dias') or privado.e_int(d->'dias'))
    and d->>'origem' = 'tela'
$f$;

-- Metas da academia ------------------------------------------------------------------
create function privado.regra_metas(op text, a jsonb, d jsonb, p_id text) returns boolean language sql stable set search_path = '' as $f$
  select op <> 'delete'
    and privado.pode(array['cfg.metas']) and privado.academia_ativa() and privado.tem_modulo('faltosos')
    and privado.chaves(d) <@ array['tenantId', 'mes', 'metas', 'atualizadoPorId', 'atualizadoEm']
    and privado.tem_chaves('metas', d, array['tenantId', 'mes', 'metas', 'atualizadoPorId', 'atualizadoEm'])
    and d->>'tenantId' = privado.academia_atual()
    and d->>'mes' = p_id
    and privado.casa(to_jsonb(p_id), '[0-9]{4}-(0[1-9]|1[0-2])')
    and privado.e_lista(d->'metas') and privado.tam(d->'metas') <= 30
    and d->>'atualizadoEm' = privado.agora()
$f$;

-- Regras de comissão ---------------------------------------------------------------------
create function privado.regra_de_comissao_ok(d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select d->>'tenantId' = privado.academia_atual()
    and d->>'tipo' in ('venda', 'meta', 'equipe')
    and privado.e_texto(d->'nome') and privado.tam(d->'nome') between 1 and 80
    and (privado.nulo(d->'fixoCentavos') or (privado.e_int(d->'fixoCentavos') and privado.n(d->'fixoCentavos') > 0))
    and (privado.nulo(d->'percentual') or (privado.e_num(d->'percentual') and privado.n(d->'percentual') > 0 and privado.n(d->'percentual') <= 100))
    and (not privado.nulo(d->'fixoCentavos') or not privado.nulo(d->'percentual'))
    and privado.e_lista(d->'tiposVenda') and privado.tam(d->'tiposVenda') <= 4
    and privado.e_lista(d->'contratos') and privado.tam(d->'contratos') <= 200
    and privado.e_lista(d->'pessoas') and privado.tam(d->'pessoas') <= 200
    and (d->>'tipo' = 'venda' or d->>'metaTipo' in ('faturamento', 'receita', 'alunos', 'vendas_contrato'))
    and (privado.nulo(d->'metaNivelId')
      or (d->>'tipo' in ('meta', 'equipe') and privado.e_texto(d->'metaNivelId') and privado.tam(d->'metaNivelId') between 1 and 40))
    and ((d->>'tipo' = 'equipe' and d->>'rateio' in ('proporcional', 'igual')
          and ((not privado.nulo(d->'fixoCentavos') and privado.nulo(d->'percentual'))
            or (privado.nulo(d->'fixoCentavos') and not privado.nulo(d->'percentual'))))
      or (d->>'tipo' <> 'equipe' and privado.nulo(d->'rateio')))
    and ((d->>'tipo' = 'meta' and not privado.nulo(d->'percentual') and d->>'percentualBase' in ('feito', 'excedente', 'alvo'))
      or (d->>'tipo' = 'equipe' and not privado.nulo(d->'percentual') and d->>'percentualBase' in ('alvoBase', 'alvo'))
      or ((d->>'tipo' = 'venda' or privado.nulo(d->'percentual')) and privado.nulo(d->'percentualBase')))
    and d->>'atualizadoEm' = privado.agora()
$f$;

create function privado.regra_comissao_regras(op text, a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.pode(array['cfg.metas']) and privado.academia_ativa() and privado.tem_modulo('faltosos')
    and (op = 'delete' or (
      privado.chaves(d) <@ array['tenantId', 'tipo', 'nome', 'fixoCentavos', 'percentual', 'tiposVenda', 'contratos', 'pessoas', 'metaTipo', 'metaPlanoId', 'metaNivelId', 'rateio', 'percentualBase', 'origemPlanoId', 'atualizadoPorId', 'atualizadoEm']
      and privado.tem_chaves('comissao_regras', d, array['tenantId', 'tipo', 'nome', 'fixoCentavos', 'percentual', 'tiposVenda', 'contratos', 'pessoas', 'metaTipo', 'metaPlanoId', 'metaNivelId', 'rateio', 'percentualBase', 'origemPlanoId', 'atualizadoPorId', 'atualizadoEm'])
      and privado.regra_de_comissao_ok(d)))
$f$;

-- Fechamento do mês das comissões -------------------------------------------------------
create function privado.regra_comissao_fechamentos(op text, a jsonb, d jsonb, p_id text) returns boolean language sql stable set search_path = '' as $f$
  select op <> 'delete'
    and privado.pode(array['cfg.metas']) and privado.academia_ativa() and privado.tem_modulo('faltosos')
    and privado.chaves(d) <@ array['tenantId', 'mes', 'status', 'regras', 'config', 'fechadoPorId', 'fechadoPorNome', 'fechadoEm', 'reaberturas']
    and privado.tem_chaves('comissao_fechamentos', d, array['tenantId', 'mes', 'status', 'regras', 'config', 'fechadoPorId', 'fechadoPorNome', 'fechadoEm', 'reaberturas'])
    and d->>'tenantId' = privado.academia_atual()
    and d->>'mes' = p_id
    and privado.casa(to_jsonb(p_id), '[0-9]{4}-(0[1-9]|1[0-2])')
    and privado.e_lista(d->'regras') and privado.e_mapa(d->'config') and privado.e_lista(d->'reaberturas')
    and ((d->>'status' = 'fechado' and d->>'fechadoEm' = privado.agora()
          and (a is null or (a->>'status' = 'reaberto' and privado.tam(d->'reaberturas') = privado.tam(a->'reaberturas'))))
      or (d->>'status' = 'reaberto' and a is not null and a->>'status' = 'fechado'
          and privado.tam(d->'reaberturas') = privado.tam(a->'reaberturas') + 1))
$f$;

create function privado.regra_comissao_fechamento_pessoas(op text, a jsonb, d jsonb, p_id text, p_mes text)
returns boolean language sql stable set search_path = '' as $f$
  select op <> 'delete'
    and privado.pode(array['cfg.metas']) and privado.academia_ativa() and privado.tem_modulo('faltosos')
    and privado.chaves(d) <@ array['tenantId', 'mes', 'userId', 'nome', 'authUid', 'status', 'vendas', 'metas', 'premios', 'descontos', 'porVenda', 'porMeta', 'porPremio', 'descontoTotal', 'total', 'fechadoEm']
    and privado.tem_chaves('comissao_fechamento_pessoas', d, array['tenantId', 'mes', 'userId', 'nome', 'authUid', 'status', 'vendas', 'metas', 'premios', 'descontos', 'porVenda', 'porMeta', 'porPremio', 'descontoTotal', 'total', 'fechadoEm'])
    and d->>'tenantId' = privado.academia_atual()
    and d->>'mes' = p_mes
    and d->>'userId' = p_id
    and privado.e_lista(d->'vendas') and privado.e_lista(d->'metas') and privado.e_lista(d->'premios')
    and privado.e_num(d->'porPremio') and privado.e_lista(d->'descontos') and privado.e_num(d->'total')
    and ((d->>'status' = 'fechado' and d->>'fechadoEm' = privado.agora()
          and m.doc->>'status' = 'fechado' and m.doc->>'fechadoEm' = privado.agora())
      or (d->>'status' = 'reaberto' and a is not null and m.doc->>'status' = 'reaberto'))
  from (select privado.depois_de('comissao_fechamentos', p_mes) as doc) m
$f$;

-- Configurações ------------------------------------------------------------------------
create function privado.pode_config(p_id text) returns boolean language sql stable set search_path = '' as $f$
  select privado.gestor()
    or (p_id = 'general' and privado.pode(array['cfg.contratos', 'cfg.crm', 'cfg.diaadia']))
    or (p_id = 'metas' and privado.pode(array['cfg.metas']))
    or (p_id = 'financeiro' and privado.pode(array['cfg.contratos']))
    or (p_id = 'carreira' and privado.pode(array['carreira.equipe']))
    or (p_id = 'faltosos' and privado.pode(array['cfg.diaadia', 'faltosos.importar']))
$f$;

create function privado.regra_configuracoes(op text, a jsonb, d jsonb, p_id text) returns boolean language sql stable set search_path = '' as $f$
  select privado.academia_ativa() and case when p_id <> 'comissoes' then privado.pode_config(p_id)
    else op <> 'delete'
      and privado.pode(array['cfg.metas']) and privado.tem_modulo('faltosos')
      and privado.chaves(d) <@ array['tenantId', 'quando', 'canceladaDepois', 'niveisMeta', 'migrado', 'atualizadoPorId', 'atualizadoEm']
      and d->>'tenantId' = privado.academia_atual()
      and coalesce(d->>'quando', 'venda') in ('venda', 'recebimento')
      and coalesce(d->>'canceladaDepois', 'descontar') in ('descontar', 'manter')
      and coalesce(d->>'niveisMeta', 'alto') in ('alto', 'soma')
      and (privado.nulo(d->'migrado') or privado.e_bool(d->'migrado'))
      and d->>'atualizadoEm' = privado.agora()
  end
$f$;

-- Dia batido da Meta -------------------------------------------------------------------
create function privado.regra_meta_dias_batidos(op text, a jsonb, d jsonb, p_id text) returns boolean language sql stable set search_path = '' as $f$
  select privado.academia_ativa() and privado.atende() and case op
    when 'create' then d->>'consultantAuthUid' = privado.uid()
      and p_id = (d->>'consultantId') || '_' || (d->>'date')
    when 'update' then a->>'consultantAuthUid' = privado.uid()
      and d->>'consultantAuthUid' = privado.uid()
      and privado.igual(d->'consultantId', a->'consultantId')
      and privado.igual(d->'date', a->'date')
    else false
  end
$f$;

-- Contratos -------------------------------------------------------------------------------
create function privado.regra_contratos(op text, a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.academia_ativa() and not privado.professor_de_fabrica() and case op
    when 'create' then privado.pode_padrao(array['contrato.editar'])
    when 'update' then privado.pode_padrao(array['contrato.editar', 'contrato.corrigir', 'contrato.trancar', 'contrato.cancelar'])
      and (privado.igual(d->'consultantAuthUid', a->'consultantAuthUid') or privado.pode(array['contrato.responsavel']))
    else false
  end
$f$;

-- Títulos (parcelas) ------------------------------------------------------------------------
create function privado.forma_ok(v jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select coalesce(v #>> '{}' in ('Pix', 'Dinheiro', 'Cartão de débito', 'Cartão de crédito', 'Boleto', 'Transferência'), false)
    and privado.e_texto(v)
$f$;

-- null, ou texto até o tamanho.
create function privado.texto_ate(v jsonb, n integer) returns boolean language sql immutable set search_path = '' as $f$
  select privado.nulo(v) or (privado.e_texto(v) and privado.tam(v) <= n)
$f$;

-- O restante do recebimento parcial nasce neste lote e aponta para o título.
create function privado.restante_novo(a jsonb, d jsonb, p_id text) returns boolean language sql stable set search_path = '' as $f$
  select privado.antes_de('titulos', d#>>'{recebimento,restanteId}') is null
    and r.doc->>'restanteDe' = p_id
    and r.doc->>'leadId' = a->>'leadId'
    and privado.igual(r.doc->'contratoId', a->'contratoId')
    and privado.n(r.doc->'valorCentavos') = privado.n(a->'valorCentavos') - privado.n(d#>'{recebimento,valorCentavos}')
  from (select privado.depois_de('titulos', d#>>'{recebimento,restanteId}') as doc) r
$f$;

create function privado.titulo_recebido(a jsonb, d jsonb, p_id text) returns boolean language sql stable set search_path = '' as $f$
  select a->>'status' = 'aberto' and d->>'status' = 'pago'
    and privado.mudou(a, d) <@ array['status', 'recebimento']
    and privado.e_mapa(r)
    and privado.chaves(r) <@ array['valorCentavos', 'forma', 'vezesCartao', 'data', 'porId', 'porNome', 'registradoEm', 'restanteId', 'bandeira', 'autorizacao', 'nsu', 'detalhe', 'obs', 'titularNome', 'titularCpf', 'multaCentavos', 'jurosCentavos', 'acrescimoDispensado', 'taxaCentavos']
    and array['valorCentavos', 'forma', 'vezesCartao', 'data', 'porId', 'porNome', 'registradoEm', 'restanteId', 'bandeira', 'autorizacao', 'nsu', 'detalhe', 'obs', 'titularNome', 'titularCpf', 'multaCentavos', 'jurosCentavos', 'acrescimoDispensado'] <@ privado.chaves(r)
    and privado.e_int(r->'valorCentavos') and privado.n(r->'valorCentavos') > 0
    and privado.n(r->'valorCentavos') <= privado.n(a->'valorCentavos')
    and privado.forma_ok(r->'forma')
    and (privado.nulo(r->'vezesCartao') or (privado.e_int(r->'vezesCartao') and privado.n(r->'vezesCartao') between 1 and 24))
    and (r->>'forma' <> 'Cartão de débito' or privado.n(r->'vezesCartao') = 1)
    and (privado.nulo(r->'bandeira')
      or (r->>'bandeira' in ('Visa', 'Mastercard', 'Elo', 'Hipercard', 'American Express', 'Outra')
        and r->>'forma' in ('Cartão de crédito', 'Cartão de débito')))
    and privado.texto_ate(r->'autorizacao', 40) and privado.texto_ate(r->'nsu', 40)
    and privado.texto_ate(r->'detalhe', 40) and privado.texto_ate(r->'obs', 300)
    and privado.texto_ate(r->'titularNome', 80)
    and (privado.nulo(r->'titularCpf')
      or (privado.casa(r->'titularCpf', '[0-9]{11}') and not privado.nulo(r->'titularNome')))
    and privado.casa(r->'data', '[0-9]{4}-[0-9]{2}-[0-9]{2}')
    and r->>'registradoEm' = privado.agora()
    and privado.e_int(r->'multaCentavos') and privado.n(r->'multaCentavos') >= 0
    and privado.e_int(r->'jurosCentavos') and privado.n(r->'jurosCentavos') >= 0
    and privado.n(r->'multaCentavos') * 100 <= privado.n(a->'valorCentavos') * 20
    and privado.n(r->'jurosCentavos') <= privado.n(a->'valorCentavos') * 3
    and (not r ? 'taxaCentavos'
      or (privado.e_int(r->'taxaCentavos') and privado.n(r->'taxaCentavos') >= 0
        and privado.n(r->'taxaCentavos') <= privado.n(r->'valorCentavos') + privado.n(r->'multaCentavos') + privado.n(r->'jurosCentavos')))
    and (privado.nulo(r->'acrescimoDispensado')
      or (privado.chaves(r->'acrescimoDispensado') <@ array['motivo', 'multaCentavos', 'jurosCentavos']
        and array['motivo', 'multaCentavos', 'jurosCentavos'] <@ privado.chaves(r->'acrescimoDispensado')
        and privado.e_texto(r#>'{acrescimoDispensado,motivo}') and privado.tam(r#>'{acrescimoDispensado,motivo}') between 1 and 200
        and privado.n(r->'multaCentavos') = 0 and privado.n(r->'jurosCentavos') = 0))
    and ((privado.n(r->'valorCentavos') = privado.n(a->'valorCentavos') and privado.nulo(r->'restanteId'))
      or (privado.n(r->'valorCentavos') < privado.n(a->'valorCentavos') and privado.e_texto(r->'restanteId')
        and privado.restante_novo(a, d, p_id)))
  from (select d->'recebimento' as r) x
$f$;

create function privado.titulo_estornado(a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select a->>'status' = 'pago' and d->>'status' = 'aberto'
    and privado.mudou(a, d) <@ array['status', 'recebimento', 'estornos', 'estornadoMeses']
    and privado.nulo(d->'recebimento')
    and privado.e_lista(coalesce(d->'estornadoMeses', '[]'))
    and privado.contem_todos(coalesce(d->'estornadoMeses', '[]'), coalesce(a->'estornadoMeses', '[]'))
    and privado.tam(coalesce(d->'estornadoMeses', '[]')) <= privado.tam(coalesce(a->'estornadoMeses', '[]')) + 1
    and privado.e_lista(d->'estornos')
    and privado.tam(d->'estornos') = privado.tam(coalesce(a->'estornos', '[]')) + 1
    and privado.chaves(u) <@ array['motivo', 'porId', 'porNome', 'em', 'recebimento']
    and array['motivo', 'porId', 'porNome', 'em', 'recebimento'] <@ privado.chaves(u)
    and privado.e_texto(u->'motivo') and privado.tam(u->'motivo') > 0
    and privado.e_texto(u->'em')
    and privado.igual(u->'recebimento', a->'recebimento')
  from (select d->'estornos'->-1 as u) x
$f$;

create function privado.cancelamento_ok(c jsonb, p_max integer default null) returns boolean language sql stable set search_path = '' as $f$
  select privado.chaves(c) <@ array['motivo', 'porId', 'porNome', 'em']
    and array['motivo', 'porId', 'porNome', 'em'] <@ privado.chaves(c)
    and privado.e_texto(c->'motivo') and privado.tam(c->'motivo') > 0
    and (p_max is null or privado.tam(c->'motivo') <= p_max)
    and c->>'em' = privado.agora()
$f$;

create function privado.titulo_cancelado(a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select a->>'status' = 'aberto' and d->>'status' = 'cancelado'
    and privado.mudou(a, d) <@ array['status', 'cancelamento']
    and privado.cancelamento_ok(d->'cancelamento')
$f$;

create function privado.contrato_cancelado_no_lote(a jsonb) returns boolean language sql stable set search_path = '' as $f$
  select x.antes is not null and (x.antes->>'status') is distinct from 'cancelado'
    and x.depois->>'status' = 'cancelado'
  from (select privado.antes_de('contratos', a->>'contratoId') as antes,
               privado.depois_de('contratos', a->>'contratoId') as depois) x
$f$;

create function privado.contrato_corrigido_no_lote(a jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.e_texto(a->'contratoId') and x.antes is not null and x.depois is not null
    and x.depois->>'updatedAt' = privado.agora()
    and not privado.igual(x.depois->'value', x.antes->'value')
  from (select privado.antes_de('contratos', a->>'contratoId') as antes,
               privado.depois_de('contratos', a->>'contratoId') as depois) x
$f$;

-- Uma lista que cresce de um item, guardando os de antes. O último é devolvido para conferir.
create function privado.lista_cresce_um(antes jsonb, depois jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select privado.e_lista(depois)
    and privado.tam(depois) = privado.tam(coalesce(antes, '[]')) + 1
    and privado.contem_todos(depois, coalesce(antes, '[]'))
$f$;

create function privado.valor_corrigido(a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select a->>'status' = 'aberto' and d->>'status' = 'aberto'
    and privado.mudou(a, d) <@ array['valorCentavos', 'correcoesValor']
    and privado.e_int(d->'valorCentavos') and privado.n(d->'valorCentavos') > 0
    and privado.lista_cresce_um(a->'correcoesValor', d->'correcoesValor')
    and privado.chaves(u) <@ array['de', 'para', 'porId', 'porNome', 'em']
    and array['de', 'para', 'porId', 'porNome', 'em'] <@ privado.chaves(u)
    and privado.igual(u->'de', a->'valorCentavos')
    and privado.igual(u->'para', d->'valorCentavos')
    and privado.e_texto(u->'em')
    and privado.contrato_corrigido_no_lote(a)
  from (select d->'correcoesValor'->-1 as u) x
$f$;

create function privado.vencimento_trocado(a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select a->>'status' = 'aberto' and d->>'status' = 'aberto'
    and privado.mudou(a, d) <@ array['vencimento', 'trocasVencimento']
    and privado.casa(d->'vencimento', '[0-9]{4}-[0-9]{2}-[0-9]{2}')
    and privado.lista_cresce_um(a->'trocasVencimento', d->'trocasVencimento')
    and privado.chaves(u) <@ array['de', 'para', 'motivo', 'porId', 'porNome', 'em']
    and array['de', 'para', 'motivo', 'porId', 'porNome', 'em'] <@ privado.chaves(u)
    and privado.igual(u->'de', a->'vencimento')
    and privado.igual(u->'para', d->'vencimento')
    and privado.e_texto(u->'motivo') and privado.tam(u->'motivo') between 1 and 200
    and privado.e_texto(u->'em')
  from (select d->'trocasVencimento'->-1 as u) x
$f$;

create function privado.titulo_renegociado(a jsonb, d jsonb, p_id text) returns boolean language sql stable set search_path = '' as $f$
  select a->>'status' = 'aberto' and privado.e_texto(a->'contratoId')
    and d->>'status' = 'cancelado'
    and privado.mudou(a, d) <@ array['status', 'cancelamento', 'renegociacaoId', 'renegociadoPara']
    and privado.cancelamento_ok(d->'cancelamento', 213)
    and privado.casa(d#>'{cancelamento,motivo}', 'Renegociada: .+')
    and privado.e_texto(d->'renegociacaoId') and privado.e_texto(d->'renegociadoPara')
    and privado.igual(p.doc->'renegociacaoId', d->'renegociacaoId')
    and privado.contem_todos(coalesce(p.doc->'renegociadoDe', '[]'), jsonb_build_array(p_id))
    and privado.igual(p.doc->'contratoId', a->'contratoId')
    and privado.igual(p.doc->'leadId', a->'leadId')
    and p.doc is not null
  from (select privado.depois_de('titulos', d->>'renegociadoPara') as doc) p
$f$;

create function privado.nova_da_renegociacao(d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.e_texto(d->'renegociacaoId')
    and privado.e_lista(d->'renegociadoDe') and privado.tam(d->'renegociadoDe') between 1 and 24
    and privado.e_texto(d->'contratoId')
    and x.alvo is not null
    and privado.igual(x.alvo->'renegociacaoId', d->'renegociacaoId')
    and x.alvo->>'status' = 'cancelado'
    and privado.igual(x.alvo->'contratoId', d->'contratoId')
    and privado.igual(x.alvo->'leadId', d->'leadId')
  from (select privado.depois_de('titulos', d->'renegociadoDe'->>0) as alvo) x
$f$;

create function privado.codigo_do_cartao(a jsonb, d jsonb, campo text) returns boolean language sql immutable set search_path = '' as $f$
  select privado.igual(d->'recebimento'->campo, a->'recebimento'->campo)
    or privado.nulo(d->'recebimento'->campo)
    or privado.casa(d->'recebimento'->campo, '[A-Z0-9]{1,40}')
$f$;

create function privado.cartao_completado(a jsonb, d jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select a->>'status' = 'pago' and d->>'status' = 'pago'
    and a#>>'{recebimento,forma}' in ('Cartão de crédito', 'Cartão de débito')
    and privado.mudou(a, d) <@ array['recebimento']
    and privado.mudou(a->'recebimento', d->'recebimento') <@ array['autorizacao', 'nsu']
    and privado.codigo_do_cartao(a, d, 'autorizacao')
    and privado.codigo_do_cartao(a, d, 'nsu')
$f$;

create function privado.cartao_so_preenche_vazio(a jsonb, d jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select (privado.nulo(a#>'{recebimento,autorizacao}') or privado.igual(d#>'{recebimento,autorizacao}', a#>'{recebimento,autorizacao}'))
    and (privado.nulo(a#>'{recebimento,nsu}') or privado.igual(d#>'{recebimento,nsu}', a#>'{recebimento,nsu}'))
$f$;

-- O dono novo das parcelas e dos comprovantes é o dono de hoje do lead.
create function privado.dono_do_lead_ok(dono jsonb, p_lead text) returns boolean language sql stable set search_path = '' as $f$
  select l.doc is not null and privado.igual(dono, l.doc->'consultantAuthUid')
  from (select privado.depois_de('leads', p_lead) as doc) l
$f$;

create function privado.regra_titulos(op text, a jsonb, d jsonb, p_id text) returns boolean language sql stable set search_path = '' as $f$
  select privado.academia_ativa() and privado.tem_modulo('faltosos') and privado.mexe_no_financeiro() and case op
    when 'create' then
      privado.chaves(d) <@ array['tenantId', 'leadId', 'contratoId', 'rotulo', 'ordem', 'valorCentavos', 'vencimento', 'status', 'donoAuthUid', 'criadoPorId', 'criadoPorNome', 'criadoEm', 'restanteDe', 'descricao', 'renegociacaoId', 'renegociadoDe', 'origem']
      and privado.tem_chaves('titulos', d, array['tenantId', 'leadId', 'contratoId', 'rotulo', 'ordem', 'valorCentavos', 'vencimento', 'status', 'criadoPorId', 'criadoPorNome', 'criadoEm'])
      and (not d ? 'donoAuthUid' or (privado.e_texto(d->'leadId') and privado.dono_do_lead_ok(d->'donoAuthUid', d->>'leadId')))
      and (not d ? 'restanteDe'
        or (privado.e_texto(d->'restanteDe') and d->>'rotulo' = 'Restante'
          and privado.depois_de('titulos', d->>'restanteDe')#>>'{recebimento,restanteId}' = p_id))
      and (not d ? 'descricao' or (privado.e_texto(d->'descricao') and privado.tam(d->'descricao') between 1 and 80))
      and (privado.e_texto(d->'contratoId') or (privado.nulo(d->'contratoId') and d ? 'descricao'))
      and (not (d ? 'renegociacaoId' or d ? 'renegociadoDe') or privado.nova_da_renegociacao(d))
      and ((d ? 'restanteDe' and privado.pode_padrao(array['fin.receber']))
        or (d ? 'renegociadoDe' and privado.pode_padrao(array['fin.renegociar']))
        or (not d ? 'restanteDe' and not d ? 'renegociadoDe'
          and privado.pode_padrao(array['fin.cobranca', 'contrato.editar', 'contrato.corrigir'])))
      and (not d ? 'origem' or d->>'origem' in ('nextfit', 'cobranca'))
      and d->>'tenantId' = privado.academia_atual()
      and d->>'status' = 'aberto'
      and privado.e_int(d->'valorCentavos') and privado.n(d->'valorCentavos') > 0
      and privado.e_int(d->'ordem')
      and privado.casa(d->'vencimento', '[0-9]{4}-[0-9]{2}-[0-9]{2}')
      and d->>'criadoEm' = privado.agora()
    when 'update' then
      (privado.titulo_recebido(a, d, p_id) and privado.pode_padrao(array['fin.receber']))
      or (privado.vencimento_trocado(a, d) and privado.pode_padrao(array['fin.vencimento']))
      or (privado.titulo_renegociado(a, d, p_id) and privado.pode_padrao(array['fin.renegociar']))
      or (privado.pode(array['fin.desfazer']) and privado.titulo_estornado(a, d))
      or (privado.cartao_completado(a, d)
        and (privado.pode(array['fin.desfazer']) or (privado.pode_padrao(array['fin.receber']) and privado.cartao_so_preenche_vazio(a, d))))
      or (privado.pode(array['fin.cancelar']) and privado.titulo_cancelado(a, d))
      or (privado.valor_corrigido(a, d) and privado.pode_padrao(array['contrato.corrigir']))
      or (privado.titulo_cancelado(a, d) and d#>>'{cancelamento,motivo}' = 'Contrato corrigido'
        and privado.contrato_corrigido_no_lote(a) and privado.pode_padrao(array['contrato.corrigir']))
      or (privado.titulo_cancelado(a, d) and d#>>'{cancelamento,motivo}' = 'Contrato cancelado'
        and privado.contrato_cancelado_no_lote(a) and privado.pode_padrao(array['contrato.cancelar']))
      or (privado.mudou(a, d) <@ array['donoAuthUid'] and privado.dono_do_lead_ok(d->'donoAuthUid', a->>'leadId')
        and privado.pode_padrao(array['lead.responsavel', 'cfg.manutencao']))
    else false
  end
$f$;

-- Comprovantes ------------------------------------------------------------------------------
create function privado.regra_comprovantes(op text, a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.academia_ativa() and privado.tem_modulo('faltosos') and privado.mexe_no_financeiro() and case op
    when 'create' then
      privado.chaves(d) <@ array['tenantId', 'leadId', 'contratoId', 'codigo', 'status', 'aluno', 'plano', 'itens', 'acrescimoDispensado', 'totalCentavos', 'forma', 'vezesCartao', 'bandeira', 'autorizacao', 'nsu', 'data', 'recebidoPorId', 'recebidoPorNome', 'tituloIds', 'criadoEm', 'cancelamento', 'donoAuthUid']
      and privado.tem_chaves('comprovantes', d, array['tenantId', 'leadId', 'contratoId', 'codigo', 'status', 'aluno', 'plano', 'itens', 'acrescimoDispensado', 'totalCentavos', 'forma', 'vezesCartao', 'bandeira', 'data', 'recebidoPorId', 'recebidoPorNome', 'tituloIds', 'criadoEm', 'cancelamento'])
      and d->>'tenantId' = privado.academia_atual()
      and d->>'status' = 'valido'
      and privado.nulo(d->'cancelamento')
      and d->>'criadoEm' = privado.agora()
      and privado.e_texto(d->'leadId')
      and (privado.nulo(d->'contratoId') or privado.e_texto(d->'contratoId'))
      and privado.casa(d->'codigo', 'REC-[0-9]{8}-[A-Z0-9]{4}')
      and privado.e_texto(d->'aluno') and privado.tam(d->'aluno') <= 120
      and privado.texto_ate(d->'plano', 120)
      and privado.e_lista(d->'itens') and privado.tam(d->'itens') between 1 and 24
      and privado.e_lista(d->'tituloIds') and privado.tam(d->'tituloIds') = privado.tam(d->'itens')
      and privado.e_int(d->'totalCentavos') and privado.n(d->'totalCentavos') > 0
      and privado.forma_ok(d->'forma')
      and privado.texto_ate(d->'autorizacao', 40) and privado.texto_ate(d->'nsu', 40)
      and privado.casa(d->'data', '[0-9]{4}-[0-9]{2}-[0-9]{2}')
      and (privado.nulo(d->'acrescimoDispensado')
        or (privado.chaves(d->'acrescimoDispensado') <@ array['motivo']
          and privado.e_texto(d#>'{acrescimoDispensado,motivo}')
          and privado.tam(d#>'{acrescimoDispensado,motivo}') between 1 and 200))
      -- O primeiro título termina o lote pago, do mesmo lead, contrato e quem recebeu.
      and (select t.doc is not null and t.doc->>'status' = 'pago'
            and t.doc->>'leadId' = d->>'leadId'
            and privado.igual(t.doc->'contratoId', d->'contratoId')
            and privado.igual(t.doc#>'{recebimento,porId}', d->'recebidoPorId')
            and (not d ? 'donoAuthUid' or privado.igual(d->'donoAuthUid', t.doc->'donoAuthUid'))
           from (select privado.depois_de('titulos', d->'tituloIds'->>0) as doc) t)
    when 'update' then
      (privado.pode(array['fin.desfazer'])
        and a->>'status' = 'valido' and d->>'status' = 'cancelado'
        and privado.mudou(a, d) <@ array['status', 'cancelamento']
        and privado.cancelamento_ok(d->'cancelamento', 200))
      or (select a->>'status' = 'valido' and d->>'status' = 'valido'
            and a->>'forma' in ('Cartão de crédito', 'Cartão de débito')
            and privado.mudou(a, d) <@ array['autorizacao', 'nsu']
            and t.doc->>'status' = 'pago'
            and privado.igual(t.doc#>'{recebimento,autorizacao}', d->'autorizacao')
            and privado.igual(t.doc#>'{recebimento,nsu}', d->'nsu')
          from (select privado.depois_de('titulos', a->'tituloIds'->>0) as doc) t)
      or (privado.mudou(a, d) <@ array['donoAuthUid'] and privado.dono_do_lead_ok(d->'donoAuthUid', a->>'leadId')
        and privado.pode_padrao(array['lead.responsavel', 'cfg.manutencao']))
    else false
  end
$f$;

-- Agendamentos de visita e aula experimental (stronix_aulas) --------------------------------
create function privado.regra_agendamentos(op text, a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.academia_ativa() and case op
    when 'create' then true
    when 'update' then privado.igual(d->'consultantAuthUid', a->'consultantAuthUid')
    else false
  end
$f$;

-- Vagas dos horários de aula experimental e visita -------------------------------------------
create function privado.vaga_exp_ok(d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.chaves(d) <@ array['tenantId', 'horarioId', 'dia', 'n', 'inicio', 'aulaId', 'porUid', 'em']
    and privado.tem_chaves('exp_vagas', d, array['tenantId', 'horarioId', 'dia', 'n', 'inicio', 'aulaId', 'porUid', 'em'])
    and d->>'tenantId' = privado.academia_atual()
    and privado.e_texto(d->'horarioId')
    and privado.e_texto(d->'dia')
    and privado.e_int(d->'n') and privado.n(d->'n') between 1 and 20
    and privado.e_instante(d->'inicio')
    and privado.e_texto(d->'aulaId')
    and d->>'porUid' = privado.uid()
    and d->>'em' = privado.agora()
    and x.aula is not null
    and privado.igual(x.aula->'scheduledFor', d->'inicio')
    and x.aula->>'status' = 'agendada'
  from (select privado.depois_de('agendamentos', d->>'aulaId') as aula) x
$f$;

create function privado.regra_exp_vagas(op text, a jsonb, d jsonb, p_id text) returns boolean language sql stable set search_path = '' as $f$
  select privado.academia_ativa() and case op
    when 'create' then p_id = (d->>'horarioId') || '_' || (d->>'dia') || '_' || (privado.n(d->'n'))::text
      and privado.vaga_exp_ok(d)
    when 'update' then privado.igual(d->'horarioId', a->'horarioId')
      and privado.igual(d->'dia', a->'dia')
      and privado.igual(d->'n', a->'n')
      and privado.vaga_exp_ok(d)
      -- a vaga de antes venceu: o registro dela saiu, foi cancelado ou mudou de instante
      and (select x.aula is null or x.aula->>'status' = 'cancelled' or not privado.igual(x.aula->'scheduledFor', a->'inicio')
           from (select privado.depois_de('agendamentos', a->>'aulaId') as aula) x)
    else false
  end
$f$;

-- Faltosos -----------------------------------------------------------------------------------
create function privado.professor_faltoso_ok(a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.da_aula()
    and not privado.nulo(a->'professorId')
    and a->>'professorId' = (privado.eu()).professor_id
    and privado.mudou(a, d) <@ array['tarefa', 'querCancelarEm', 'querCancelarPorNome', 'querCancelarAluno']
    and a#>>'{tarefa,status}' = 'pendente'
    and d#>>'{tarefa,status}' in ('feita', 'voltou')
    and (d#>>'{tarefa,status}' <> 'voltou' or (a#>>'{tarefa,tipo}') is distinct from 'risco')
    and privado.mudou(a->'tarefa', d->'tarefa') <@ array['status', 'feitaEm', 'feitaPor', 'feitaPorNome', 'canal', 'resultado']
    and d#>>'{tarefa,feitaEm}' = privado.agora()
    and d#>>'{tarefa,feitaPor}' = privado.uid()
    and (not privado.mudou(a, d) && array['querCancelarEm', 'querCancelarPorNome', 'querCancelarAluno']
      or (d->>'querCancelarEm' = privado.agora() and d#>>'{tarefa,resultado}' = 'quer_cancelar'))
$f$;

create function privado.regra_faltosos(op text, a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.academia_ativa() and privado.tem_modulo('faltosos') and case op
    when 'create' then privado.pode(array['faltosos.importar'])
    when 'update' then privado.pode(array['faltosos.importar']) or privado.professor_faltoso_ok(a, d)
    else false
  end
$f$;

-- Importação da Next Fit e presenças: só quem importa, sem apagar.
create function privado.regra_importacao(op text) returns boolean language sql stable set search_path = '' as $f$
  select op <> 'delete' and privado.academia_ativa() and privado.tem_modulo('faltosos') and privado.pode(array['faltosos.importar'])
$f$;

-- Freepass -----------------------------------------------------------------------------------
create function privado.regra_freepass(op text, a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.academia_ativa() and privado.tem_modulo('faltosos') and case op
    when 'create' then privado.pode_padrao(array['freepass.lancar']) and not privado.professor_de_fabrica()
    when 'update' then (privado.escreve_no_lead() or privado.mudou(a, d) <@ array['aulas', 'endsAt'])
      and privado.igual(d->'leadId', a->'leadId')
      and privado.igual(d->'createdByAuthUid', a->'createdByAuthUid')
    else false
  end
$f$;

-- Pesquisas de NPS -----------------------------------------------------------------------------
create function privado.regra_nps_pesquisas(op text, a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.pode(array['carreira.equipe']) and privado.academia_ativa() and privado.tem_modulo('faltosos') and case op
    when 'create' then d->>'situacao' = 'rascunho'
    when 'update' then a->>'situacao' = 'rascunho'
      or (d->>'situacao' = 'encerrada'
        and privado.igual(d->'perguntas', a->'perguntas')
        and privado.igual(d->'turmas', a->'turmas')
        and privado.igual(d->'inicio', a->'inicio')
        and privado.igual(d->'fim', a->'fim')
        and privado.igual(d->'ciclo', a->'ciclo'))
    when 'delete' then a->>'situacao' = 'rascunho'
  end
$f$;

-- Rotinas ---------------------------------------------------------------------------------------
-- O dia (AAAA-MM-DD) é o de agora em algum fuso entre UTC-12 e UTC+14.
create function privado.dia_da_rotina_ok(v jsonb) returns boolean language plpgsql stable set search_path = '' as $f$
declare t timestamptz;
begin
  if not privado.casa(v, '[0-9]{4}-[0-9]{2}-[0-9]{2}') then return false; end if;
  t := ((v #>> '{}')::date)::timestamp at time zone 'UTC';
  return now() > t - interval '14 hours' and now() < t + interval '36 hours';
exception when others then return false;
end $f$;

create function privado.regra_rotina_versoes(op text, a jsonb, d jsonb, p_id text) returns boolean language sql stable set search_path = '' as $f$
  select op <> 'delete' and privado.pode(array['rotinas.montar']) and privado.academia_ativa()
    and p_id = (d->>'modelId') || '_' || (d->>'date')
    and privado.dia_da_rotina_ok(d->'date')
$f$;

create function privado.regra_rotina_marcas(op text, a jsonb, d jsonb, p_id text) returns boolean language sql stable set search_path = '' as $f$
  select privado.academia_ativa() and case op
    when 'create' then d->>'consultantAuthUid' = privado.uid()
      and privado.antes_de('usuarios', d->>'consultantId')->>'authUid' = privado.uid()
      and p_id = (d->>'consultantId') || '_' || (d->>'date') || '_' || (d->>'taskId')
      and d->>'doneAt' = privado.agora()
      and d->>'note' = ''
      and privado.dia_da_rotina_ok(d->'date')
      and privado.chaves(d) <@ array['consultantId', 'consultantAuthUid', 'date', 'modelId', 'taskId', 'taskTitle', 'taskTime', 'doneAt', 'note']
      and privado.tem_chaves('rotina_marcas', d, array['consultantId', 'consultantAuthUid', 'date', 'modelId', 'taskId', 'taskTitle', 'taskTime', 'doneAt', 'note'])
      and privado.atende()
    when 'update' then a->>'consultantAuthUid' = privado.uid()
      and privado.mudou(a, d) <@ array['note']
      and privado.e_texto(d->'note') and privado.tam(d->'note') <= 140
    when 'delete' then a->>'consultantAuthUid' = privado.uid()
      and now() < privado.instante(a->'doneAt') + interval '24 hours'
  end
$f$;

-- ================================================================ a entrada
create or replace function privado.pode_gravar(p_tabela text, p_academia text, p_pai_id text, p_id text,
  p_antes jsonb, p_depois jsonb)
returns boolean language plpgsql stable set search_path = '' as $f$
declare
  op text := case when p_antes is null then 'create' when p_depois is null then 'delete' else 'update' end;
begin
  if p_antes is null and p_depois is null then return true; end if;  -- nada mudou
  if privado.uid() is null or not privado.na_academia() or p_academia is distinct from privado.academia_atual() then
    return false;
  end if;
  return coalesce(case p_tabela
    when 'leads' then privado.regra_leads(op, p_antes, p_depois)
    when 'interacoes' then privado.regra_interacoes(op, p_antes, p_depois)
    when 'usuarios' then privado.regra_usuarios(op, p_antes, p_depois, p_id)
    when 'origens' then privado.pode(array['cfg.crm']) and privado.academia_ativa()
    when 'etapas' then privado.pode(array['cfg.crm']) and privado.academia_ativa()
    when 'etiquetas' then privado.pode(array['cfg.crm']) and privado.academia_ativa()
    when 'motivos_perda' then privado.pode(array['cfg.crm']) and privado.academia_ativa()
    when 'dores' then privado.pode(array['cfg.crm']) and privado.academia_ativa()
    when 'funis' then privado.pode(array['cfg.crm']) and privado.academia_ativa()
    when 'modalidades' then privado.pode(array['cfg.contratos', 'cfg.diaadia']) and privado.academia_ativa()
    when 'unidades' then privado.pode(array['cfg.contratos', 'cfg.diaadia']) and privado.academia_ativa()
    when 'planos' then privado.pode(array['cfg.contratos']) and privado.academia_ativa()
    when 'rotina_modelos' then privado.pode(array['rotinas.montar']) and privado.academia_ativa()
    when 'professores' then privado.regra_professores(op, p_antes, p_depois)
    when 'equipe' then privado.regra_equipe(op, p_antes, p_depois)
    when 'agenda_grades' then privado.regra_agenda_grades(op, p_antes, p_depois)
    when 'agenda_fixos' then privado.regra_agenda_fixos(op, p_antes, p_depois)
    when 'agenda_aulas' then privado.regra_agenda_aulas(op, p_antes, p_depois)
    when 'registro' then privado.regra_registro(op, p_antes, p_depois)
    when 'metas' then privado.regra_metas(op, p_antes, p_depois, p_id)
    when 'comissao_regras' then privado.regra_comissao_regras(op, p_antes, p_depois)
    when 'comissao_fechamentos' then privado.regra_comissao_fechamentos(op, p_antes, p_depois, p_id)
    when 'comissao_fechamento_pessoas' then privado.regra_comissao_fechamento_pessoas(op, p_antes, p_depois, p_id, p_pai_id)
    when 'configuracoes' then privado.regra_configuracoes(op, p_antes, p_depois, p_id)
    when 'meta_dias_batidos' then privado.regra_meta_dias_batidos(op, p_antes, p_depois, p_id)
    when 'contratos' then privado.regra_contratos(op, p_antes, p_depois)
    when 'titulos' then privado.regra_titulos(op, p_antes, p_depois, p_id)
    when 'comprovantes' then privado.regra_comprovantes(op, p_antes, p_depois)
    when 'agendamentos' then privado.regra_agendamentos(op, p_antes, p_depois)
    when 'exp_vagas' then privado.regra_exp_vagas(op, p_antes, p_depois, p_id)
    when 'faltosos' then privado.regra_faltosos(op, p_antes, p_depois)
    when 'importacoes_nextfit' then privado.regra_importacao(op)
    when 'nextfit_alunos' then privado.regra_importacao(op)
    when 'presencas_mes' then privado.regra_importacao(op)
    when 'freepass' then privado.regra_freepass(op, p_antes, p_depois)
    when 'nps_pesquisas' then privado.regra_nps_pesquisas(op, p_antes, p_depois)
    when 'rotina_versoes' then privado.regra_rotina_versoes(op, p_antes, p_depois, p_id)
    when 'rotina_marcas' then privado.regra_rotina_marcas(op, p_antes, p_depois, p_id)
    -- academias (tenants), perfis, catraca_vinculos e o resto: só o servidor grava.
    else false
  end, false);
end $f$;

-- Tudo isso roda dentro do acoes.lote (que roda como dono). O navegador não chama direto.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as assinatura from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'privado' and (p.proname like 'regra\_%' or p.proname in ('agora', 'chaves', 'nulo', 'igual',
       'mudou', 'campos_tipados', 'tem_chaves', 'e_texto', 'e_num', 'n', 'e_int', 'e_lista', 'e_mapa', 'e_bool',
       'e_instante', 'instante', 'tam', 'casa', 'contem_todos', 'depois_de', 'chave_doc', 'antes_de',
       'professor_lead_ok', 'grade_so_exp', 'regra_de_comissao_ok', 'pode_config', 'forma_ok', 'texto_ate',
       'restante_novo', 'titulo_recebido', 'titulo_estornado', 'cancelamento_ok', 'titulo_cancelado',
       'contrato_cancelado_no_lote', 'contrato_corrigido_no_lote', 'lista_cresce_um', 'valor_corrigido',
       'vencimento_trocado', 'titulo_renegociado', 'nova_da_renegociacao', 'codigo_do_cartao', 'cartao_completado',
       'cartao_so_preenche_vazio', 'dono_do_lead_ok', 'vaga_exp_ok', 'professor_faltoso_ok', 'dia_da_rotina_ok',
       'pode_gravar'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.assinatura);
  end loop;
end $$;
