-- Regras de leitura (RLS) das tabelas das coleções que nasceram depois de 14/12/2026,
-- e as do NPS que o navegador lê. GERADO por scripts/gerar-regras-gestao.js a partir de
-- supabase/gestao/regras.js. Não edite à mão.
--
-- Quem lê cada tabela segue o allow read da coleção no firestore.rules. As que só o
-- servidor lê (feed_curtidas, feed_vistas, catraca_aparelhos, catraca_liberacoes,
-- pay_cartoes, comunidade_estado, notas_estado, mensagens_reguas_leads, clube_pontos,
-- clube_estado e mensagens_emails) ficam sem política, e o navegador não as lê.

create policy leitura on gestao.contrato_modelos for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')));

create policy leitura on gestao.contrato_modelo_versoes for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')));

create policy leitura on gestao.assinaturas for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and not (select privado.professor_de_fabrica()));

create policy leitura on gestao.notas for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and (select privado.mexe_no_financeiro()) and ((select privado.alcance_tudo('financeiro')) or dono_auth_uid = (select privado.uid())));

create policy leitura on gestao.mensagens_automacoes for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and (select privado.pode(array['mensagens.montar'])));

create policy leitura on gestao.mensagens_config for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and id = 'ajustes' and (select privado.tem_modulo('faltosos')) and (select privado.pode(array['mensagens.montar'])));

create policy leitura on gestao.mensagens_fila for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and (select privado.pode(array['mensagens.montar'])));

create policy leitura on gestao.mensagens_saidas for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and (select privado.pode(array['mensagens.montar'])));

create policy leitura on gestao.mensagens_reguas for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and (select privado.pode(array['mensagens.montar'])));

create policy leitura on gestao.mensagens_reguas_config for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and id = 'leads' and (select privado.tem_modulo('faltosos')) and (select privado.pode(array['mensagens.montar'])));

create policy leitura on gestao.feed_postagens for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and (select privado.pode(array['feed.postar'])));

create policy leitura on gestao.feed_comentarios for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and (select privado.pode(array['feed.postar'])));

create policy leitura on gestao.feed_config for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and id = 'pedidos' and (select privado.tem_modulo('faltosos')) and (select privado.pode(array['feed.postar'])));

create policy leitura on gestao.contas_pagar for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and (select privado.pode(array['pagar.ver'])));

create policy leitura on gestao.pagar_recorrentes for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and (select privado.pode(array['pagar.ver'])));

create policy leitura on gestao.fornecedores for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and (select privado.pode(array['pagar.ver'])));

create policy leitura on gestao.clube_premios for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and not (select privado.professor_de_fabrica()) and (select privado.pode_padrao(array['clube.entregar', 'clube.montar'])));

create policy leitura on gestao.clube_resgates for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and not (select privado.professor_de_fabrica()) and (select privado.pode_padrao(array['clube.entregar', 'clube.montar'])));

create policy leitura on gestao.clube_pix for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and not (select privado.professor_de_fabrica()) and (select privado.pode_padrao(array['clube.entregar', 'clube.montar'])));

create policy leitura on gestao.nps_respostas for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and (select privado.pode(array['pesquisas.montar'])));

create policy leitura on gestao.nps_totais for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and ((select privado.pode(array['carreira.equipe', 'pesquisas.montar']))
      or ((select privado.da_aula()) and professor_id = ((select privado.eu())).professor_id)));

comment on table gestao.nps_respostas is 'Respostas da pesquisa de NPS (id é pesquisa_lead). Lê quem cuida das pesquisas. Firestore: artifacts/{academia}/public/data/stronix_nps_respostas/{id}.';
comment on table gestao.nps_totais is 'Totais da pesquisa de NPS por professor (id é pesquisa_professor). Lê quem cuida das pesquisas ou da carreira, e o professor os dele. Firestore: artifacts/{academia}/public/data/stronix_nps_totais/{id}.';

grant select on gestao.contrato_modelos, gestao.contrato_modelo_versoes, gestao.assinaturas, gestao.notas, gestao.mensagens_automacoes, gestao.mensagens_config, gestao.mensagens_fila, gestao.mensagens_saidas, gestao.mensagens_reguas, gestao.mensagens_reguas_config, gestao.feed_postagens, gestao.feed_comentarios, gestao.feed_config, gestao.contas_pagar, gestao.pagar_recorrentes, gestao.fornecedores, gestao.clube_premios, gestao.clube_resgates, gestao.clube_pix, gestao.nps_respostas, gestao.nps_totais to authenticated;
