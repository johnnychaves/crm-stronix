import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { lerConfig, PASTA_LOG_PADRAO } from '../src/config.js';
import { carregarEstado, salvarEstado, gravarAtomico, ESTADO_INICIAL } from '../src/estado.js';
import { juntarPassagens, lerFila, gravarFila } from '../src/fila.js';

let pasta;
beforeEach(() => { pasta = mkdtempSync(join(tmpdir(), 'estado-')); });
afterEach(() => { rmSync(pasta, { recursive: true, force: true }); });

const CHAVE = `ctk_${'ab'.repeat(24)}`;
const base = { endereco: 'https://stronilead.com.br', tenant: 'stronix-crm-app', chave: CHAVE, banco: 'C:\\Next\\banco.db3' };

describe('lerConfig', () => {
  it('aceita a configuração certa e põe a pasta do log padrão', () => {
    expect(lerConfig(JSON.stringify(base))).toEqual({ config: { ...base, pastaLog: PASTA_LOG_PADRAO } });
  });

  it('recusa cada campo errado com um texto que diz qual', () => {
    const erro = (extra) => lerConfig(JSON.stringify({ ...base, ...extra })).erro;
    expect(lerConfig('{').erro).toMatch(/config\.json/);
    expect(lerConfig(`\uFEFF${JSON.stringify(base)}`).config).toBeTruthy();
    expect(erro({ endereco: 'http://stronilead.com.br' })).toMatch(/endereco/);
    expect(erro({ tenant: 'A/B' })).toMatch(/tenant/);
    expect(erro({ chave: 'szk_123' })).toMatch(/chave/);
    expect(erro({ banco: '' })).toMatch(/banco/);
  });

  it('http só vale para o computador local, nos testes', () => {
    expect(lerConfig(JSON.stringify({ ...base, endereco: 'http://localhost:3000' })).config).toBeTruthy();
  });
});

describe('estado', () => {
  it('sem arquivo, começa do zero', () => {
    expect(carregarEstado(join(pasta, 'estado.json'))).toEqual(ESTADO_INICIAL);
  });

  it('grava sem deixar arquivo temporário e lê de volta', () => {
    const caminho = join(pasta, 'estado.json');
    salvarEstado(caminho, { ...ESTADO_INICIAL, posicoes: { 'Log_30112026.txt': 10 } });
    expect(carregarEstado(caminho).posicoes).toEqual({ 'Log_30112026.txt': 10 });
    expect(readdirSync(pasta)).toEqual(['estado.json']);
  });

  it('arquivo corrompido é guardado ao lado e o estado recomeça', () => {
    const caminho = join(pasta, 'estado.json');
    writeFileSync(caminho, '{ quebrado');
    expect(carregarEstado(caminho)).toEqual(ESTADO_INICIAL);
    expect(readdirSync(pasta).some((n) => n.startsWith('estado.json.corrompido-'))).toBe(true);
    expect(existsSync(caminho)).toBe(false);
  });
});

describe('gravarAtomico', () => {
  const erro = (code) => Object.assign(new Error(code), { code });

  it('tenta o rename de novo quando o antivírus segura o arquivo', () => {
    const caminho = join(pasta, 'x.json');
    let falhas = 2;
    const renomear = (de, para) => {
      if (falhas-- > 0) throw erro('EPERM');
      renameSync(de, para);
    };
    gravarAtomico(caminho, '{"a":1}', { renomear });
    expect(readFileSync(caminho, 'utf8')).toBe('{"a":1}');
    expect(readdirSync(pasta)).toEqual(['x.json']);
  });

  it('desiste depois de 5 tentativas, e outro erro sobe na hora', () => {
    let n = 0;
    expect(() => gravarAtomico(join(pasta, 'y.json'), '1', { renomear: () => { n += 1; throw erro('EBUSY'); } })).toThrow(/EBUSY/);
    expect(n).toBe(5);
    n = 0;
    expect(() => gravarAtomico(join(pasta, 'z.json'), '1', { renomear: () => { n += 1; throw erro('ENOENT'); } })).toThrow(/ENOENT/);
    expect(n).toBe(1);
  });
});

describe('fila', () => {
  it('junta pelo par cliente e dia, com a hora menor', () => {
    const fila = juntarPassagens(
      [{ idCliente: 1, dia: '2026-11-30', hora: '07:00' }],
      [{ idCliente: 1, dia: '2026-11-30', hora: '06:10' }, { idCliente: 1, dia: '2026-11-29', hora: '18:00' }, { idCliente: 2, dia: '2026-11-30', hora: '09:00' }],
    );
    expect(fila).toEqual([
      { idCliente: 1, dia: '2026-11-29', hora: '18:00' },
      { idCliente: 1, dia: '2026-11-30', hora: '06:10' },
      { idCliente: 2, dia: '2026-11-30', hora: '09:00' },
    ]);
  });

  it('grava uma linha por passagem e pula linha quebrada na leitura', () => {
    const caminho = join(pasta, 'fila.jsonl');
    gravarFila(caminho, [{ idCliente: 1, dia: '2026-11-30', hora: '07:00' }]);
    writeFileSync(caminho, '{ quebrada\n{"idCliente":2,"dia":"2026-11-30","hora":"08:00"}\n', { flag: 'a' });
    expect(lerFila(caminho)).toEqual([
      { idCliente: 1, dia: '2026-11-30', hora: '07:00' },
      { idCliente: 2, dia: '2026-11-30', hora: '08:00' },
    ]);
    expect(lerFila(join(pasta, 'nao-existe.jsonl'))).toEqual([]);
  });
});
