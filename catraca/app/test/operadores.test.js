import { mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { criarOperadores, ERROS_ATE_TRAVAR, TRAVA_MS } from '../main/operadores.js';

const novo = (agora = () => 0) => criarOperadores(join(mkdtempSync(join(tmpdir(), 'op-')), 'operadores.json'), { agora });

describe('quem libera à mão', () => {
  it('cadastra com PIN de 4 números e nunca guarda o PIN', () => {
    const caminho = join(mkdtempSync(join(tmpdir(), 'op-')), 'operadores.json');
    const op = criarOperadores(caminho);
    expect(op.salvar({ nome: 'Ana', pin: '12' }).erro).toBe('O PIN tem 4 números.');
    const { id } = op.salvar({ nome: '  Ana  Ribeiro ', pin: '4821' });
    expect(op.listar()).toEqual([{ id, nome: 'Ana Ribeiro' }]);
    expect(readFileSync(caminho, 'utf8')).not.toContain('4821');
    expect(op.salvar({ nome: 'ana ribeiro', pin: '1111' }).erro).toBe('Já tem alguém com esse nome.');
  });

  it('confere o PIN e trava depois de 5 erros', () => {
    let t = 1000;
    const op = novo(() => t);
    const { id } = op.salvar({ nome: 'Bruno', pin: '0007' });
    expect(op.conferir(id, '0007')).toEqual({ ok: true, nome: 'Bruno' });
    for (let i = 1; i < ERROS_ATE_TRAVAR; i += 1) expect(op.conferir(id, '1234').erro).toBe('PIN errado.');
    expect(op.conferir(id, '1234').erro).toMatch(/Espere 1 minuto/);
    expect(op.conferir(id, '0007').erro).toMatch(/Espere 1 minuto/);
    t += TRAVA_MS + 1;
    expect(op.conferir(id, '0007').ok).toBe(true);
  });

  it('troca o nome sem trocar o PIN, e remove', () => {
    const op = novo();
    const { id } = op.salvar({ nome: 'Carla', pin: '5555' });
    op.salvar({ id, nome: 'Carla Dias' });
    expect(op.conferir(id, '5555')).toEqual({ ok: true, nome: 'Carla Dias' });
    op.remover(id);
    expect(op.listar()).toEqual([]);
    expect(op.conferir(id, '5555').erro).toBe('Escolha quem está liberando.');
  });
});
