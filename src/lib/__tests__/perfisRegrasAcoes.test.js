// As ações do catálogo conferidas pelo firestore.rules (spec 2026-12-01, PR 4).
// Como os outros *Rules.test.js, lê o texto da regra, que o Johnny publica à
// mão no console.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CATALOGO_IDS } from '../acesso.js';

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');

function blocoDe(colecao) {
  const inicio = RULES.search(new RegExp(`match /artifacts/\\{appId\\}/public/data/${colecao}/\\{\\w+\\} \\{`));
  expect(inicio, colecao).toBeGreaterThan(-1);
  return RULES.slice(inicio, RULES.indexOf('\n    }\n', inicio));
}
const chamadas = (texto) => [...texto.matchAll(/pode(?:Padrao)?\(appId, \[([^\]]*)\]\)/g)]
  .flatMap((m) => m[1].split(',').map((s) => s.trim().replace(/'/g, '')).filter(Boolean));

describe('as regras conferem as permissões do perfil', () => {
  it('pode e podePadrao existem e leem o acesso do cadastro', () => {
    expect(RULES).toContain('function pode(appId, ps)');
    expect(RULES).toContain('function podePadrao(appId, ps)');
    expect(RULES).toContain("userDoc(appId).data.get('acesso', null)");
  });

  it('toda permissão citada nas regras existe no catálogo', () => {
    const citadas = chamadas(RULES);
    expect(citadas.length).toBeGreaterThan(0);
    expect(citadas.filter((p) => !CATALOGO_IDS.includes(p))).toEqual([]);
  });

  it.each([
    ['stronix_leads', ['lead.criar', 'indicacao.cadastrar', 'lead.responsavel', 'lead.excluir']],
    ['stronix_contratos', ['contrato.editar', 'contrato.corrigir', 'contrato.trancar', 'contrato.cancelar', 'contrato.responsavel']],
    ['stronix_titulos', ['fin.receber', 'fin.vencimento', 'fin.renegociar', 'fin.cobranca', 'fin.cancelar', 'fin.desfazer', 'contrato.corrigir', 'contrato.cancelar']],
    ['stronix_freepass', ['freepass.lancar']],
    ['stronix_rotina_modelos', ['rotinas.montar']],
    ['stronix_rotina_versoes', ['rotinas.montar']],
    // PR 4b: Configurações, Carreira e faltosos.
    ['stronix_planos', ['cfg.contratos']],
    ['stronix_modalities', ['cfg.contratos', 'cfg.diaadia']],
    ['stronix_units', ['cfg.contratos', 'cfg.diaadia']],
    ['stronix_funnels', ['cfg.crm']],
    ['stronix_statuses', ['cfg.crm']],
    ['stronix_tags', ['cfg.crm']],
    ['stronix_sources', ['cfg.crm']],
    ['stronix_loss_reasons', ['cfg.crm']],
    ['stronix_dores', ['cfg.crm']],
    ['stronix_metas', ['cfg.metas']],
    ['stronix_grades', ['agenda.grade']],
    ['stronix_agenda_fixos', ['agenda.fixo']],
    ['stronix_agenda_aulas', ['agenda.marcar', 'agenda.cancelarAula', 'agenda.excecao']],
    ['stronix_comissao_regras', ['cfg.metas']],
    ['stronix_comissao_fechamentos', ['cfg.metas']],
    ['stronix_nps_pesquisas', ['pesquisas.montar']],
    ['stronix_nps_respostas', ['pesquisas.montar']],
    ['stronix_nps_totais', ['carreira.equipe', 'pesquisas.montar']],
    ['stronix_clube_premios', ['clube.montar']],
    ['stronix_professores', ['carreira.equipe', 'cfg.equipe', 'pesquisas.montar']],
    ['stronix_equipe', ['cfg.equipe']],
    ['stronix_catraca_vinculos', ['cfg.conexoes']],
    ['stronix_faltosos', ['faltosos.importar']],
    ['stronix_importacoes_nextfit', ['faltosos.importar']],
    ['stronix_nextfit_alunos', ['faltosos.importar']],
    ['stronix_presencas', ['faltosos.importar']],
    ['stronix_users', ['cfg.diaadia', 'carreira.equipe', 'cfg.equipe']],
  ])('%s confere as permissões dele', (colecao, esperadas) => {
    const bloco = blocoDe(colecao);
    for (const p of esperadas) expect(chamadas(bloco), `${colecao}: ${p}`).toContain(p);
  });

  it('cada documento de configuração tem a permissão dele (podeConfig)', () => {
    const fn = RULES.slice(RULES.indexOf('function podeConfig(appId, id)'), RULES.indexOf('match /artifacts/{appId}/public/data/stronix_config/{id}'));
    for (const p of ['cfg.contratos', 'cfg.crm', 'cfg.diaadia', 'cfg.metas', 'carreira.equipe', 'faltosos.importar', 'clube.montar']) expect(chamadas(fn)).toContain(p);
    expect(blocoDe('stronix_config')).toContain("podeConfig(appId, id)");
  });

  it('excluir lead não aceita mais o dono sem a permissão', () => {
    const del = blocoDe('stronix_leads').split('\n').find((l) => l.includes('allow delete'));
    expect(del).not.toContain('ownsLead');
  });

  it('o estorno e o cancelamento de parcela pedem permissões separadas', () => {
    const bloco = blocoDe('stronix_titulos');
    expect(bloco).toContain("pode(appId, ['fin.desfazer']) && tituloEstornado()");
    expect(bloco).toContain("pode(appId, ['fin.cancelar']) && tituloCancelado()");
  });
});
