-- Ensaio da Gestão no Supabase (etapa 4 da divisão,
-- https://claude.ai/artifact/1LgyLPWsJGMCXkFoqRwRih). Johnny, 14/12/2026: "Os
-- dois": a STRONIX de verdade aparece no endereço de ensaio só para olhar, e as
-- gravações se testam na academia de ensaio.
--
-- Até a noite da virada, a academia que o espelho copia do Firestore não aceita
-- gravação aqui: a cópia de hora em hora sobrescreveria, e os dois bancos
-- ficariam diferentes. O acoes.lote passa a recusar com 'so-leitura' qualquer
-- documento de uma academia de espelho.academias_da_gestao(). A academia de
-- ensaio (só no Supabase) e as coleções do topo, sem academia, continuam.
--
-- O lote de antes vira privado.lote_sem_trava, sem mudar nada nele; o
-- acoes.lote confere a trava e chama ele. Desfazer na virada:
--   drop function acoes.lote(jsonb);
--   alter function privado.lote_sem_trava(jsonb) set schema acoes;
--   alter function acoes.lote_sem_trava(jsonb) rename to lote;
--   grant execute on function acoes.lote(jsonb) to authenticated, service_role;

alter function acoes.lote(jsonb) rename to lote_sem_trava;
alter function acoes.lote_sem_trava(jsonb) set schema privado;
revoke all on function privado.lote_sem_trava(jsonb) from public, anon, authenticated, service_role;

create function acoes.lote(p_ops jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $f$
declare
  op jsonb;
  v_academia text;
  v_copiadas text[];
begin
  if jsonb_typeof(p_ops) = 'array' then
    v_copiadas := espelho.academias_da_gestao();
    for op in select value from jsonb_array_elements(p_ops) loop
      begin
        select a.academia into v_academia from privado.alvo(op->>'caminho') a;
      exception when others then
        v_academia := null;  -- caminho ruim: o lote de dentro dá o erro de sempre
      end;
      if v_academia = any(v_copiadas) then
        raise exception using errcode = 'P0001', message = 'so-leitura', detail = op->>'caminho';
      end if;
    end loop;
  end if;
  return privado.lote_sem_trava(p_ops);
end $f$;

comment on function acoes.lote(jsonb) is
  'Grava um lote de documentos. Até a virada, recusa (so-leitura) a academia que o espelho copia do Firestore.';

revoke all on function acoes.lote(jsonb) from public, anon;
grant execute on function acoes.lote(jsonb) to authenticated, service_role;
