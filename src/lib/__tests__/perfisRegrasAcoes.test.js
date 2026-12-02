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
  ])('%s confere as permissões dele', (colecao, esperadas) => {
    const bloco = blocoDe(colecao);
    for (const p of esperadas) expect(chamadas(bloco), `${colecao}: ${p}`).toContain(p);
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
