// O processo principal do STRONIX Catraca: a janela, o ícone perto do relógio,
// a abertura com o Windows, os ciclos do núcleo e os pedidos da tela.
// Abre com o Windows e se atualiza na abertura (Johnny, 14/12/2026: o PC da
// recepção não fica ligado à noite).
import { app, BrowserWindow, ipcMain, Menu, nativeImage, powerMonitor, safeStorage, shell, Tray } from 'electron';
import electronUpdater from 'electron-updater';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { gravarJson, lerJson } from '../../src/estado.js';
import { criarApi } from '../../src/api.js';
import { criarAgente } from '../../src/agente.js';
import { comBanco, lerClientesDoBanco, lerFotosDoBanco } from '../../src/banco.js';
import { criarLog } from '../../src/log.js';
import { MOTIVOS_DE_LIBERACAO, MOTIVO_QUE_PEDE_OBS } from '../../../src/lib/catracaLiberacao.js';
import { configParaGravar, ipDoLeitorValido, lerConfigDoApp, MODOS, FORMATOS } from './config.js';
import { criarSegredos } from './segredos.js';
import { criarOperadores } from './operadores.js';
import { criarLeitor, FALHAS_DO_LEITOR } from './intelbras.js';
import { conferirGestor, ligarComputador } from './login.js';
import { criarNucleo, ALUNOS_MS, CHEGADAS_MS, LIBERACOES_MS } from './nucleo.js';
import { montarFichaHtml, TUDO, treinoQueConta } from './ficha.js';
import { opcoesDeImpressao } from './impressao.js';
import { criarAtualizacao, CONFERIR_MS, TIQUE_MS } from './atualizacao.js';

const CATRACA_MS = 10_000;
const CONFIG_ABERTA_MS = 15 * 60_000;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  iniciar();
}

function iniciar() {
  const pasta = app.getPath('userData');
  mkdirSync(join(pasta, 'agente'), { recursive: true });
  const log = criarLog(join(pasta, 'catraca.log'), { eco: false });
  const caminhoConfig = join(pasta, 'config.json');
  const cifra = {
    cifrar: (t) => safeStorage.encryptString(t),
    decifrar: (b) => safeStorage.decryptString(b),
  };
  let segredos = null;
  const operadores = criarOperadores(join(pasta, 'operadores.json'));

  let config = lerConfigDoApp(lerJson(caminhoConfig, null));
  let nucleo = null;
  let timers = [];
  let janela = null;
  let tray = null;
  let configAbertaAte = 0;
  let saindo = false;
  let avisoPendente = null;
  let atualizacao = null;

  const configAberta = () => Date.now() < configAbertaAte;

  function avisarTela() {
    if (avisoPendente || !janela || janela.isDestroyed()) return;
    avisoPendente = setTimeout(() => {
      avisoPendente = null;
      if (nucleo && janela && !janela.isDestroyed()) janela.webContents.send('mudou', nucleo.retrato());
    }, 250);
  }

  // Roda `fn` a cada `ms`, sem sobrepor (espera a anterior acabar).
  function repetir(fn, ms, { agora = true } = {}) {
    let parado = false;
    let t = null;
    const rodar = async () => {
      try {
        await fn();
      } catch (e) {
        log(`falhou: ${e.code || e.message}`);
      }
      if (!parado) t = setTimeout(rodar, ms);
    };
    t = setTimeout(rodar, agora ? 0 : ms);
    return () => { parado = true; clearTimeout(t); };
  }

  function pararNucleo() {
    timers.forEach((parar) => parar());
    timers = [];
    nucleo = null;
  }

  function leitorDaConfig() {
    if (config.modo !== 'recepcao' || !config.leitor.ip) return null;
    return criarLeitor({ ...config.leitor, senha: segredos.ler().senhaLeitor ?? '' });
  }

  function ligarNucleo() {
    pararNucleo();
    const { chave } = segredos.ler();
    if (!config.ligado || !chave) return;
    const api = criarApi({ endereco: config.endereco, tenant: config.tenant, chave });
    const agente = config.modo === 'recepcao'
      ? criarAgente({
        config: { endereco: config.endereco, tenant: config.tenant, chave, banco: config.banco, pastaLog: config.pastaLog },
        pasta: join(pasta, 'agente'),
        api,
        lerClientes: (hoje) => comBanco(config.banco, (db) => lerClientesDoBanco(db, hoje)),
        lerFotos: () => comBanco(config.banco, lerFotosDoBanco),
        log,
        versao: `app ${app.getVersion()}`,
      })
      : null;
    nucleo = criarNucleo({ pasta, config, api, agente, operadores, leitor: leitorDaConfig(), log, aoMudar: avisarTela });
    timers.push(repetir(() => nucleo.sincronizarAlunos(), ALUNOS_MS));
    timers.push(repetir(() => nucleo.enviarLiberacoes(), LIBERACOES_MS));
    timers.push(repetir(() => nucleo.enviarImpressoes(), LIBERACOES_MS));
    if (agente) timers.push(repetir(() => nucleo.cicloDaCatraca(), CATRACA_MS));
    else timers.push(repetir(() => nucleo.buscarChegadas(), CHEGADAS_MS));
    log(`STRONIX Catraca ${app.getVersion()} começou (${config.modo})`);
  }

  function gravarConfig(nova) {
    gravarJson(caminhoConfig, configParaGravar(nova));
    config = lerConfigDoApp(lerJson(caminhoConfig, null));
  }

  function abrirJanela() {
    if (janela && !janela.isDestroyed()) {
      if (janela.isMinimized()) janela.restore();
      janela.show();
      janela.focus();
      return;
    }
    janela = new BrowserWindow({
      width: 1280,
      height: 820,
      minWidth: 1100,
      minHeight: 700,
      title: 'STRONIX Catraca',
      backgroundColor: '#f6f7fb',
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        preload: join(app.getAppPath(), 'dist-main', 'preload.cjs'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
      },
    });
    janela.removeMenu();
    janela.once('ready-to-show', () => janela.show());
    // F2 libera em qualquer lugar da janela, mesmo com o foco num campo.
    janela.webContents.on('before-input-event', (evento, entrada) => {
      if (entrada.type === 'keyDown' && entrada.key === 'F2') {
        evento.preventDefault();
        janela.webContents.send('atalho', 'liberar');
      }
    });
    // Nenhum link abre dentro do programa.
    janela.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    janela.webContents.on('will-navigate', (e) => e.preventDefault());
    janela.on('close', (e) => {
      if (saindo) return;
      e.preventDefault();
      janela.hide(); // fechar só esconde: a catraca continua sendo lida
    });
    if (process.env.CATRACA_TELA_URL) janela.loadURL(process.env.CATRACA_TELA_URL);
    else janela.loadFile(join(app.getAppPath(), 'dist-tela', 'index.html'));
  }

  function menuDoTray() {
    const a = atualizacao?.estado();
    return Menu.buildFromTemplate([
      { label: 'Abrir o STRONIX Catraca', click: abrirJanela },
      ...(a?.estado === 'pronta' ? [{ label: `Atualizar agora (versão ${a.versao})`, click: () => atualizacao.instalarAgora() }] : []),
      { type: 'separator' },
      { label: 'Fechar o programa', click: () => { saindo = true; app.quit(); } },
    ]);
  }

  function criarTray() {
    const icone = nativeImage.createFromPath(join(app.getAppPath(), 'dist-tela', 'icone.png')).resize({ width: 16, height: 16 });
    tray = new Tray(icone);
    tray.setToolTip('STRONIX Catraca');
    tray.setContextMenu(menuDoTray());
    tray.on('click', abrirJanela);
  }

  // Só no programa instalado: no `npm run dev` não há versão publicada.
  function ligarAtualizacao() {
    if (!app.isPackaged) return;
    atualizacao = criarAtualizacao({
      updater: electronUpdater.autoUpdater,
      ocioso: () => powerMonitor.getSystemIdleTime(),
      log,
      aoMudar: (estado) => {
        if (tray) tray.setContextMenu(menuDoTray());
        if (janela && !janela.isDestroyed()) janela.webContents.send('atualizacao', estado);
      },
      antesDeInstalar: () => { saindo = true; pararNucleo(); },
    });
    setTimeout(() => atualizacao.conferir(), 30_000); // deixa a catraca começar antes
    setInterval(() => atualizacao.conferir(), CONFERIR_MS);
    setInterval(() => atualizacao.tique(), TIQUE_MS);
  }

  // ---- impressão ----
  async function imprimirHtml(html, formato) {
    const folha = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: true } });
    try {
      await folha.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      return await new Promise((ok) => {
        folha.webContents.print(opcoesDeImpressao({ formato, impressora: config.impressora.nome }), (deuCerto, motivo) => ok(deuCerto
          ? { ok: true }
          : { erro: motivo === 'cancelled' ? 'Impressão cancelada.' : 'A impressora não respondeu. Confira se está ligada e com papel.' }));
      });
    } finally {
      folha.destroy();
    }
  }

  // ---- pedidos da tela ----
  const responder = (canal, fn) => ipcMain.handle(canal, async (_e, dados) => {
    try {
      return await fn(dados ?? {});
    } catch (e) {
      log(`${canal} falhou: ${e.code || e.message}`);
      return { erro: 'Algo deu errado aqui. Tente de novo.' };
    }
  });
  const precisaNucleo = (fn) => async (dados) => (nucleo ? fn(dados) : { erro: 'Este computador ainda não está ligado à academia.' });
  const precisaConfig = (fn) => async (dados) => (configAberta() ? fn(dados) : { erro: 'Entre com o login do gestor para mexer nas Configurações.', fechada: true });

  responder('inicio', async () => ({
    ligado: Boolean(nucleo),
    versao: app.getVersion(),
    atualizacao: atualizacao?.estado() ?? null,
    modos: MODOS,
    formatos: FORMATOS,
    tudo: TUDO,
    motivos: MOTIVOS_DE_LIBERACAO,
    motivoQuePedeObs: MOTIVO_QUE_PEDE_OBS,
    config: { ...config, leitor: { ...config.leitor } },
    configAberta: configAberta(),
  }));

  responder('ligar', async ({ email, senha, nome, modo }) => {
    if (nucleo) return { erro: 'Este computador já está ligado.' };
    if (!MODOS.includes(modo)) return { erro: 'Escolha para que serve este computador.' };
    const r = await ligarComputador({ endereco: config.endereco, email, senha, nome, modo });
    if (r.erro) return r;
    const { ligacao } = r;
    segredos.gravar({ chave: ligacao.chave });
    gravarConfig({ ...config, tenant: ligacao.tenant, academia: ligacao.academia, aparelhoId: ligacao.aparelhoId, nome: ligacao.nome, modo: ligacao.modo });
    configAbertaAte = Date.now() + CONFIG_ABERTA_MS; // quem acabou de ligar já pode configurar
    ligarNucleo();
    log(`computador ligado à academia (${config.modo})`);
    return { ok: true };
  });

  responder('retrato', precisaNucleo(async () => nucleo.retrato()));
  responder('buscar-alunos', precisaNucleo(async ({ texto }) => nucleo.buscarAlunos(texto)));
  responder('aluno', precisaNucleo(async ({ leadId }) => nucleo.aluno(leadId)));
  responder('operadores', async () => operadores.listar());
  responder('liberar', precisaNucleo(async (dados) => {
    if (config.modo !== 'recepcao') return { erro: 'Este computador é só de impressão.' };
    const r = await nucleo.liberar(dados);
    if (r.ok && r.avisoDoLeitor) r.textoDoLeitor = FALHAS_DO_LEITOR[r.avisoDoLeitor] ?? null;
    return r;
  }));
  responder('ficha', precisaNucleo(async ({ leadId }) => nucleo.buscarFicha(leadId)));
  responder('previa', precisaNucleo(async ({ ficha, formato, treino }) => ({
    html: montarFichaHtml({ ficha, academia: config.academia, formato: FORMATOS.includes(formato) ? formato : config.impressora.formato, treino }),
  })));
  // Um treino impresso conta como feito no Coach (decisão 070 do Coach); o programa inteiro não.
  responder('imprimir', precisaNucleo(async ({ leadId, treino, formato }) => {
    const r = await nucleo.buscarFicha(leadId);
    if (r.erro) return r;
    const f = FORMATOS.includes(formato) ? formato : config.impressora.formato;
    const impresso = await imprimirHtml(montarFichaHtml({ ficha: r.ficha, academia: config.academia, formato: f, treino }), f);
    if (!impresso.ok) return impresso;
    nucleo.contar(`Ficha de ${r.ficha.aluno} impressa.`);
    const conta = treinoQueConta(r.ficha, treino, f);
    if (conta) nucleo.registrarImpressao({ leadId, nome: r.ficha.aluno, ...conta });
    return { ok: true, contou: Boolean(conta) };
  }));
  responder('impressoras', async () => {
    const lista = janela && !janela.isDestroyed() ? await janela.webContents.getPrintersAsync() : [];
    return lista.map((p) => ({ nome: p.name, rotulo: p.displayName || p.name, padrao: Boolean(p.isDefault) }));
  });
  responder('sincronizar', precisaNucleo(async () => {
    await nucleo.sincronizarAlunos({ completa: true });
    await nucleo.enviarLiberacoes();
    await nucleo.enviarImpressoes();
    if (config.modo === 'recepcao') await nucleo.cicloDaCatraca();
    else await nucleo.buscarChegadas();
    return nucleo.retrato();
  }));
  responder('abrir-no-gestao', async ({ leadId }) => {
    if (!config.ligado || typeof leadId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(leadId)) return { erro: 'Ficha não encontrada.' };
    await shell.openExternal(new URL(`/${config.tenant}/ficha/${leadId}`, config.endereco).toString());
    return { ok: true };
  });

  responder('entrar-config', async ({ email, senha }) => {
    const r = await conferirGestor({ endereco: config.endereco, aparelhoId: config.aparelhoId, email, senha });
    if (r.erro) return r;
    configAbertaAte = Date.now() + CONFIG_ABERTA_MS;
    return { ok: true };
  });
  responder('atualizar-agora', async () => (atualizacao?.instalarAgora() ? { ok: true } : { erro: 'Ainda não há versão nova pronta.' }));
  responder('sair-config', async () => {
    configAbertaAte = 0;
    return { ok: true };
  });
  responder('salvar-config', precisaConfig(async ({ leitor, senhaLeitor, impressora, pastaLog, banco }) => {
    if (leitor?.ip && !ipDoLeitorValido(leitor.ip)) return { erro: 'O endereço do leitor precisa ser da rede da academia (como 192.168.0.40).' };
    gravarConfig({
      ...config,
      leitor: leitor ? { ...config.leitor, ...leitor, ip: leitor.ip || null } : config.leitor,
      impressora: impressora ? { ...config.impressora, ...impressora } : config.impressora,
      pastaLog: pastaLog ?? config.pastaLog,
      banco: banco ?? config.banco,
    });
    if (typeof senhaLeitor === 'string' && senhaLeitor) segredos.gravar({ senhaLeitor });
    ligarNucleo();
    return { ok: true, config };
  }));
  responder('salvar-operador', precisaConfig(async (dados) => operadores.salvar(dados)));
  responder('remover-operador', precisaConfig(async ({ id }) => { operadores.remover(id); return { ok: true }; }));
  responder('testar-leitor', precisaConfig(async ({ abrir }) => {
    const leitor = leitorDaConfig();
    if (!leitor) return { erro: FALHAS_DO_LEITOR.sem_leitor };
    const info = await leitor.info();
    if (!info.ok) return { erro: FALHAS_DO_LEITOR[info.erro] };
    if (!abrir) return { ok: true, modelo: info.modelo };
    const r = await leitor.abrir();
    return r.ok ? { ok: true, modelo: info.modelo, abriu: true } : { erro: FALHAS_DO_LEITOR[r.erro] };
  }));
  responder('desligar-computador', precisaConfig(async () => {
    pararNucleo();
    for (const nome of ['config.json', 'segredos.json', 'alunos.json']) rmSync(join(pasta, nome), { force: true });
    config = lerConfigDoApp(null);
    configAbertaAte = 0;
    log('computador desligado da academia');
    return { ok: true };
  }));

  app.on('second-instance', abrirJanela);
  app.on('window-all-closed', () => {}); // continua no ícone perto do relógio
  app.on('before-quit', () => { saindo = true; });

  app.whenReady().then(() => {
    segredos = criarSegredos(join(pasta, 'segredos.json'), cifra);
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: true });
    criarTray();
    ligarNucleo();
    abrirJanela();
    ligarAtualizacao();
  });
}
