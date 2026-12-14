import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { criarAtualizacao, OCIOSO_S, podeInstalarSozinho } from '../main/atualizacao.js';

function falso() {
  const u = new EventEmitter();
  u.checkForUpdates = vi.fn(async () => {
    u.emit('checking-for-update');
  });
  u.quitAndInstall = vi.fn();
  return u;
}

function montar({ ociosoS = 0 } = {}) {
  const updater = falso();
  let parado = ociosoS;
  const mudancas = [];
  const antesDeInstalar = vi.fn();
  const a = criarAtualizacao({ updater, ocioso: () => parado, aoMudar: (e) => mudancas.push(e), antesDeInstalar });
  return { a, updater, mudancas, antesDeInstalar, parar: (s) => { parado = s; } };
}

describe('atualização sozinha do STRONIX Catraca', () => {
  it('liga o download e a troca ao fechar, sem versões de teste nem voltar versão', () => {
    const { updater } = montar();
    expect(updater.autoDownload).toBe(true);
    expect(updater.autoInstallOnAppQuit).toBe(true);
    expect(updater.allowPrerelease).toBe(false);
    expect(updater.allowDowngrade).toBe(false);
  });

  it('acompanha a versão nova da procura até ficar pronta', async () => {
    const { a, updater } = montar();
    await a.conferir();
    expect(a.estado().estado).toBe('procurando');
    updater.emit('update-available', { version: '1.0.7' });
    updater.emit('download-progress', { percent: 41.6 });
    expect(a.estado()).toEqual({ estado: 'baixando', versao: '1.0.7', pct: 42 });
    updater.emit('update-downloaded', { version: '1.0.7' });
    expect(a.estado()).toEqual({ estado: 'pronta', versao: '1.0.7', pct: 100 });
  });

  it('sem versão nova volta a parado; erro (sem internet) não derruba a versão pronta', async () => {
    const { a, updater } = montar();
    await a.conferir();
    updater.emit('update-not-available', {});
    expect(a.estado().estado).toBe('parado');
    updater.emit('error', new Error('net::ERR_INTERNET_DISCONNECTED'));
    expect(a.estado().estado).toBe('erro');
    updater.emit('update-downloaded', { version: '1.0.8' });
    updater.emit('error', new Error('outra'));
    expect(a.estado().estado).toBe('pronta');
  });

  it('não confere de novo enquanto baixa ou com a versão pronta', async () => {
    const { a, updater } = montar();
    updater.emit('update-available', { version: '1.0.9' });
    await a.conferir();
    updater.emit('update-downloaded', { version: '1.0.9' });
    await a.conferir();
    expect(updater.checkForUpdates).not.toHaveBeenCalled();
  });

  it('só instala sozinho com o computador parado há 5 minutos', () => {
    const { a, updater, antesDeInstalar, parar } = montar({ ociosoS: 30 });
    expect(a.tique()).toBe(false); // nada pronto
    updater.emit('update-downloaded', { version: '1.1.0' });
    expect(a.tique()).toBe(false); // alguém mexeu há 30 s
    expect(updater.quitAndInstall).not.toHaveBeenCalled();
    parar(OCIOSO_S);
    expect(a.tique()).toBe(true);
    expect(antesDeInstalar).toHaveBeenCalledOnce();
    expect(updater.quitAndInstall).toHaveBeenCalledWith(true, true);
    expect(a.tique()).toBe(false); // não chama a troca duas vezes
    expect(updater.quitAndInstall).toHaveBeenCalledOnce();
  });

  it('o Atualizar agora só vale com a versão pronta', () => {
    const { a, updater } = montar();
    expect(a.instalarAgora()).toBe(false);
    updater.emit('update-downloaded', { version: '1.1.1' });
    expect(a.instalarAgora()).toBe(true);
    expect(updater.quitAndInstall).toHaveBeenCalledOnce();
  });

  it('a regra do ocioso', () => {
    expect(podeInstalarSozinho({ estado: 'pronta', ociosoS: OCIOSO_S })).toBe(true);
    expect(podeInstalarSozinho({ estado: 'pronta', ociosoS: OCIOSO_S - 1 })).toBe(false);
    expect(podeInstalarSozinho({ estado: 'baixando', ociosoS: 9999 })).toBe(false);
    expect(podeInstalarSozinho({ estado: 'pronta', ociosoS: NaN })).toBe(false);
  });
});
