import { describe, it, expect } from 'vitest';
import { MOTIVOS_DE_LIBERACAO, lerLiberacoes, problemaDaLiberacao } from '../catracaLiberacao.js';

const lerData = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v) : null);
const ler = (lista) => lerLiberacoes(lista, { maximo: 100, lerData });
const item = (extra = {}) => ({ id: 'lib-00000001', leadId: 'lead1', motivo: MOTIVOS_DE_LIBERACAO[0], porNome: 'Ana', em: '2026-12-14T13:00:00Z', ...extra });

describe('problemaDaLiberacao', () => {
  it('pede aluno ou nome, motivo da lista, observação no Outro e quem liberou', () => {
    expect(problemaDaLiberacao(item())).toBeNull();
    expect(problemaDaLiberacao(item({ leadId: null, nome: '  ' }))).toMatch(/aluno ou escreva o nome/);
    expect(problemaDaLiberacao(item({ motivo: 'qualquer' }))).toMatch(/motivo/);
    expect(problemaDaLiberacao(item({ motivo: 'Outro' }))).toMatch(/Conte/);
    expect(problemaDaLiberacao(item({ motivo: 'Outro', obs: 'Chave do armário' }))).toBeNull();
    expect(problemaDaLiberacao(item({ porNome: '' }))).toMatch(/quem está liberando/);
  });
});

describe('lerLiberacoes', () => {
  it('devolve a liberação limpa, com a data e sem nome quando há aluno', () => {
    const [l] = ler([item({ nome: 'ignorado', obs: '  a   b ', abriu: true })]);
    expect(l).toEqual({ id: 'lib-00000001', leadId: 'lead1', nome: null, motivo: MOTIVOS_DE_LIBERACAO[0], obs: 'a b', porNome: 'Ana', abriu: true, em: new Date('2026-12-14T13:00:00Z') });
  });
  it('aceita quem não tem cadastro pelo nome', () => {
    expect(ler([item({ leadId: null, nome: 'Entregador' })])[0].nome).toBe('Entregador');
  });
  it('recusa lista vazia, grande demais, id repetido ou fora do formato e data ruim', () => {
    expect(ler([])).toBeNull();
    expect(lerLiberacoes([item()], { maximo: 0, lerData })).toBeNull();
    expect(ler([item(), item()])).toBeNull();
    expect(ler([item({ id: 'curto' })])).toBeNull();
    expect(ler([item({ id: 'a/b-00000000' })])).toBeNull();
    expect(ler([item({ em: 'ontem' })])).toBeNull();
    expect(ler([item({ leadId: 'a/b' })])).toBeNull();
  });
});
