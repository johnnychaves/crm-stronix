// A atualização sozinha do STRONIX Catraca (Johnny, 14/12/2026: "ele terá
// atualizações conforme eu for atualizando? Porém sem precisar ficar
// reinstalando?"). As versões novas ficam nos releases do repositório público
// johnnychaves/stronix-catraca-versoes, que o workflow do instalador publica a
// cada merge na main; o código continua no repositório privado.
//
// O programa confere ao abrir e a cada 4 horas e baixa em silêncio. A versão
// baixada entra: quando ninguém mexe no computador há 5 minutos (instala sem
// janela e o programa abre de novo sozinho), quando o programa fecha, ou pelo
// "Atualizar agora". O que estava para subir fica guardado em disco e sobe
// depois da troca.
//
// Puro: recebe o `autoUpdater` do electron-updater (ou um falso, nos testes).

export const CONFERIR_MS = 4 * 60 * 60_000;
export const OCIOSO_S = 5 * 60;
export const TIQUE_MS = 60_000;

export const ESTADOS = ['parado', 'procurando', 'baixando', 'pronta', 'erro'];

// Só instala sozinho com a versão pronta e o computador parado.
export function podeInstalarSozinho({ estado, ociosoS }) {
  return estado === 'pronta' && Number.isFinite(ociosoS) && ociosoS >= OCIOSO_S;
}

export function criarAtualizacao({ updater, ocioso, log = () => {}, aoMudar = () => {}, antesDeInstalar = () => {} }) {
  let atual = { estado: 'parado', versao: null, pct: null };
  let instalando = false;

  const mudar = (novo) => {
    atual = { ...atual, ...novo };
    aoMudar({ ...atual });
  };

  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.allowPrerelease = false;
  updater.allowDowngrade = false;
  updater.logger = null;

  updater.on('checking-for-update', () => {
    if (atual.estado !== 'pronta') mudar({ estado: 'procurando' });
  });
  updater.on('update-not-available', () => {
    if (atual.estado !== 'pronta') mudar({ estado: 'parado', pct: null });
  });
  updater.on('update-available', (info) => {
    log(`versão nova encontrada: ${info?.version ?? '?'}`);
    mudar({ estado: 'baixando', versao: info?.version ?? null, pct: 0 });
  });
  updater.on('download-progress', (p) => {
    const pct = Math.max(0, Math.min(100, Math.round(Number(p?.percent) || 0)));
    if (atual.estado === 'baixando' && pct !== atual.pct) mudar({ pct });
  });
  updater.on('update-downloaded', (info) => {
    log(`versão ${info?.version ?? '?'} baixada, entra quando o computador ficar parado`);
    mudar({ estado: 'pronta', versao: info?.version ?? atual.versao, pct: 100 });
  });
  updater.on('error', (e) => {
    // Sem internet ou sem versão publicada: tenta de novo na próxima conferência.
    log(`atualização falhou: ${e?.code || e?.message || 'erro'}`);
    if (atual.estado !== 'pronta') mudar({ estado: 'erro', pct: null });
  });

  async function conferir() {
    if (atual.estado === 'pronta' || atual.estado === 'baixando' || instalando) return;
    try {
      await updater.checkForUpdates();
    } catch {
      // O evento 'error' já registrou.
    }
  }

  function instalarAgora() {
    if (atual.estado !== 'pronta' || instalando) return false;
    instalando = true;
    log(`instalando a versão ${atual.versao}`);
    antesDeInstalar();
    updater.quitAndInstall(true, true); // sem janela do instalador, e abre de novo
    return true;
  }

  function tique() {
    if (podeInstalarSozinho({ estado: atual.estado, ociosoS: ocioso() })) return instalarAgora();
    return false;
  }

  return { estado: () => ({ ...atual }), conferir, instalarAgora, tique };
}
