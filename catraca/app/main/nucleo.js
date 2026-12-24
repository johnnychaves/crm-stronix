// O STRONIX Catraca por dentro, sem Electron (o index.js liga isto às janelas).
//
// - Recepção: o mesmo agente do programa antigo lê o log do Controle de acesso
//   da Next Fit e manda as passagens (agora a cada 10 s). A tela mostra quem
//   passou hoje direto do que o agente leu, mesmo sem internet.
// - A lista de alunos (catraca-alunos) fica guardada, com a situação e os avisos
//   de cada um. A cada 10 minutos o programa pergunta ao Gestão só o que mudou
//   desde a última vez (mudancas.js); a lista inteira vem uma vez por dia ou pelo
//   botão Sincronizar. Sem internet, vale a última.
// - A liberação à mão: confere o PIN de quem libera, tenta abrir pelo leitor
//   facial, guarda no computador e sobe ao Gestão (catraca-liberacoes) quando
//   der. Cada uma tem id próprio, então reenviar nunca grava duas vezes.
// - Só impressão: pergunta ao Gestão quem chegou desde a última pergunta
//   (catraca-chegadas).
// - Ficha de treino: pede ao Gestão (catraca-ficha, que busca no Coach) e guarda;
//   sem internet, imprime a guardada. Cada treino impresso fica guardado e sobe ao
//   Gestão (catraca-treinos-impressos), que o marca como feito no Coach. Também
//   com id próprio: reenviar não conta duas vezes.
// Nunca grava CPF; os nomes ficam só na pasta de dados do programa.
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { gravarJson, lerJson, carregarEstado } from '../../src/estado.js';
import { lerFila } from '../../src/fila.js';
import { diaEHora, hojeEmBrasilia, somarDias } from '../../src/brasilia.js';
import { problemaDaLiberacao } from '../../../src/lib/catracaLiberacao.js';
import { lerFicha } from './ficha.js';
import { juntarAlunos, juntarChegadas, pedidoDosAlunos } from './mudancas.js';

export const ALUNOS_MS = 10 * 60_000;
export const CHEGADAS_MS = 20_000;
export const LIBERACOES_MS = 30_000;
export const LOTE_LIBERACOES = 100;
export const DIAS_DE_HISTORICO = 3;
export const LOTE_IMPRESSOES = 100;
// O Coach recusa impressão de mais de 60 dias; a que não subiu até lá sai da fila.
export const DIAS_DAS_IMPRESSOES = 59;
const MAX_ACONTECIMENTOS = 80;

const normalizar = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const horaDe = (data) => diaEHora(Math.floor(data.getTime() / 1000)).hora;

export function criarNucleo({ pasta, config, api, agente = null, operadores, leitor = null, agora = () => new Date(), log = () => {}, aoMudar = () => {} }) {
  mkdirSync(join(pasta, 'fichas'), { recursive: true });
  const caminhos = {
    alunos: join(pasta, 'alunos.json'),
    liberacoes: join(pasta, 'liberacoes.json'),
    impressoes: join(pasta, 'impressoes.json'),
    estadoAgente: join(pasta, 'agente', 'estado.json'),
    filaAgente: join(pasta, 'agente', 'fila.jsonl'),
    ficha: (leadId) => join(pasta, 'fichas', `${leadId.replace(/[^A-Za-z0-9_-]/g, '')}.json`),
  };
  let alunos = lerJson(caminhos.alunos, null);
  let indice = indexar(alunos);
  let chegadas = { dia: null, geradoEm: null, lista: [] };
  let sincronizando = Promise.resolve();
  const conexao = { online: null, ultimaSinc: null, falhaDesde: null, motivo: null };
  const catraca = { leitura: null, erro: null };
  const acontecimentos = [];
  let enviandoLiberacoes = false;
  let enviandoImpressoes = false;

  function contar(texto) {
    acontecimentos.unshift({ em: agora().toISOString(), texto });
    acontecimentos.length = Math.min(acontecimentos.length, MAX_ACONTECIMENTOS);
  }

  function indexar(a) {
    const porLead = new Map();
    const porCliente = new Map();
    for (const al of a?.alunos || []) {
      porLead.set(al.leadId, al);
      for (const id of al.idsCliente || []) porCliente.set(id, al);
    }
    return { porLead, porCliente };
  }

  function deuCerto() {
    if (conexao.online === false) contar('A internet voltou.');
    conexao.online = true;
    conexao.ultimaSinc = agora().toISOString();
    conexao.falhaDesde = null;
    conexao.motivo = null;
  }
  function falhou(r) {
    if (r.tipo === 'rede' || r.tipo === 'servidor') {
      if (conexao.online !== false) contar('Sem internet. A catraca segue pela Next Fit, e o que acontecer aqui fica guardado.');
      conexao.online = false;
      conexao.falhaDesde ??= agora().toISOString();
      conexao.motivo = 'rede';
    } else if (r.tipo === 'acesso') {
      conexao.online = false;
      conexao.falhaDesde ??= agora().toISOString();
      conexao.motivo = r.erro === 'so_impressao' ? 'so_impressao' : 'acesso';
    }
  }

  // ---- alunos ----
  // Uma de cada vez: a resposta do botão e a do relógio não se atropelam.
  function sincronizarAlunos({ completa = false } = {}) {
    const vez = sincronizando.then(() => baixarAlunos(completa));
    sincronizando = vez.catch(() => {});
    return vez;
  }

  async function baixarAlunos(completa) {
    const r = await api('catraca-alunos', completa ? {} : pedidoDosAlunos(alunos, agora()));
    if (!r.ok) {
      falhou(r);
      log(`lista de alunos recusada (${r.tipo}, ${r.status})`);
      return false;
    }
    deuCerto();
    const { geradoEm, hoje, versao = null, avisos } = r.corpo;
    const recebidos = Array.isArray(r.corpo.alunos) ? r.corpo.alunos : [];
    const novo = { geradoEm, hoje, versao, avisos, alunos: r.corpo.parcial ? juntarAlunos(alunos?.alunos || [], r.corpo) : recebidos };
    const antes = alunos?.alunos?.length ?? null;
    alunos = novo;
    indice = indexar(alunos);
    gravarJson(caminhos.alunos, alunos);
    if (antes === null) contar(`Lista de alunos recebida: ${novo.alunos.length} alunos.`);
    aoMudar();
    return true;
  }

  function buscarAlunos(texto, limite = 20) {
    const q = normalizar(texto);
    const lista = alunos?.alunos || [];
    if (!q) return [];
    const palavras = q.split(' ');
    return lista.filter((a) => {
      const n = normalizar(a.nome);
      return palavras.every((p) => n.includes(p));
    }).slice(0, limite);
  }

  const aluno = (leadId) => indice.porLead.get(leadId) ?? null;

  // ---- catraca (recepção) ----
  async function cicloDaCatraca() {
    if (!agente) return;
    try {
      const resumo = await agente.ciclo();
      catraca.leitura = agora().toISOString();
      catraca.erro = resumo && resumo.arquivos === 0 ? 'sem_logs' : null;
    } catch (e) {
      catraca.erro = 'falhou';
      log(`ciclo da catraca falhou: ${e.code || e.message}`);
    }
    aoMudar();
  }

  // ---- liberações ----
  function lerLiberacoesGuardadas() {
    const lista = lerJson(caminhos.liberacoes, []);
    return Array.isArray(lista) ? lista : [];
  }
  function gravarLiberacoes(lista) {
    const corte = somarDias(hojeEmBrasilia(agora()), -DIAS_DE_HISTORICO);
    gravarJson(caminhos.liberacoes, lista.filter((l) => !l.enviada || l.dia >= corte));
  }

  // { ok, abriu, avisoDoLeitor } ou { erro }.
  async function liberar({ leadId = null, nome = '', motivo, obs = '', operadorId, pin }) {
    const al = leadId ? aluno(leadId) : null;
    if (leadId && !al) return { erro: 'Esse aluno não está na lista guardada. Atualize a lista e tente de novo.' };
    const quem = operadores.conferir(operadorId, pin);
    if (quem.erro) return { erro: quem.erro };
    const problema = problemaDaLiberacao({ leadId, nome, motivo, obs, porNome: quem.nome });
    if (problema) return { erro: problema };
    let abriu = false;
    let avisoDoLeitor = null;
    if (leitor) {
      const r = await leitor.abrir();
      abriu = r.ok;
      avisoDoLeitor = r.ok ? null : r.erro;
    } else {
      avisoDoLeitor = 'sem_leitor';
    }
    const em = agora();
    const lib = {
      id: randomUUID(), leadId, nome: al ? al.nome : String(nome).replace(/\s+/g, ' ').trim().slice(0, 80),
      motivo, obs: String(obs).replace(/\s+/g, ' ').trim().slice(0, 200), porNome: quem.nome, abriu,
      em: em.toISOString(), dia: hojeEmBrasilia(em), hora: horaDe(em), enviada: false,
    };
    gravarLiberacoes([...lerLiberacoesGuardadas(), lib]);
    contar(`${quem.nome} liberou ${lib.nome} à mão${abriu ? '' : ' (a catraca não abriu por aqui)'}.`);
    aoMudar();
    enviarLiberacoes().catch(() => {});
    return { ok: true, abriu, avisoDoLeitor };
  }

  async function enviarLiberacoes() {
    if (enviandoLiberacoes) return;
    enviandoLiberacoes = true;
    try {
      for (;;) {
        const lista = lerLiberacoesGuardadas();
        const pendentes = lista.filter((l) => !l.enviada).slice(0, LOTE_LIBERACOES);
        if (!pendentes.length) return;
        const r = await api('catraca-liberacoes', {
          liberacoes: pendentes.map(({ id, leadId, nome, motivo, obs, porNome, abriu, em }) => ({ id, leadId, nome: leadId ? null : nome, motivo, obs, porNome, abriu, em })),
        });
        if (!r.ok) {
          if (r.tipo === 'pedido') {
            // fora do formato: nunca vai passar; marca para não travar a fila
            const ids = new Set(pendentes.map((l) => l.id));
            gravarLiberacoes(lerLiberacoesGuardadas().map((l) => (ids.has(l.id) ? { ...l, enviada: true, recusada: true } : l)));
            log(`liberações recusadas pelo servidor (${r.campo || r.erro})`);
            continue;
          }
          falhou(r);
          return;
        }
        deuCerto();
        const ids = new Set(pendentes.map((l) => l.id));
        gravarLiberacoes(lerLiberacoesGuardadas().map((l) => (ids.has(l.id) ? { ...l, enviada: true } : l)));
        aoMudar();
      }
    } finally {
      enviandoLiberacoes = false;
    }
  }

  // ---- treinos impressos ----
  function lerImpressoesGuardadas() {
    const lista = lerJson(caminhos.impressoes, []);
    return Array.isArray(lista) ? lista : [];
  }
  function gravarImpressoes(lista) {
    const hoje = hojeEmBrasilia(agora());
    const corteEnviadas = somarDias(hoje, -DIAS_DE_HISTORICO);
    const cortePendentes = somarDias(hoje, -DIAS_DAS_IMPRESSOES);
    gravarJson(caminhos.impressoes, lista.filter((i) => (i.enviada ? i.data >= corteEnviadas : i.data >= cortePendentes)));
  }

  // Guarda o treino impresso (o que o treinoQueConta da ficha devolveu) e tenta subir.
  function registrarImpressao({ leadId, nome, programaId, semana, dia }) {
    const em = agora();
    gravarImpressoes([...lerImpressoesGuardadas(), {
      id: randomUUID(), leadId, nome: String(nome ?? '').slice(0, 100), programaId, semana, dia,
      em: em.toISOString(), data: hojeEmBrasilia(em), enviada: false,
    }]);
    aoMudar();
    enviarImpressoes().catch(() => {});
  }

  const MARCADO = { gravado: true, ja_existia: true };

  async function enviarImpressoes() {
    if (enviandoImpressoes) return;
    enviandoImpressoes = true;
    try {
      for (;;) {
        const pendentes = lerImpressoesGuardadas().filter((i) => !i.enviada).slice(0, LOTE_IMPRESSOES);
        if (!pendentes.length) return;
        const r = await api('catraca-treinos-impressos', {
          itens: pendentes.map(({ id, leadId, programaId, semana, dia, em }) => ({ id, leadId, programaId, semana, dia, em })),
        });
        if (!r.ok) {
          if (r.tipo === 'pedido') {
            const ids = new Set(pendentes.map((i) => i.id));
            gravarImpressoes(lerImpressoesGuardadas().map((i) => (ids.has(i.id) ? { ...i, enviada: true, resultado: 'recusada' } : i)));
            log(`treinos impressos recusados pelo servidor (${r.campo || r.erro})`);
            continue;
          }
          // O Coach fora do ar não é falta de internet: só espera a próxima volta.
          if (r.erro !== 'coach_fora') falhou(r);
          return;
        }
        deuCerto();
        const resultados = new Map((Array.isArray(r.corpo.resultados) ? r.corpo.resultados : []).map((x) => [x?.id, x?.resultado]));
        const porId = new Map(pendentes.map((i) => [i.id, i]));
        for (const [id, resultado] of resultados) {
          if (resultado === 'gravado' && porId.has(id)) contar(`Treino de ${porId.get(id).nome || 'aluno'} marcado como feito no STRONIX Coach.`);
        }
        // O item que o Coach não respondeu (id fora do formato) também sai, para não travar a fila.
        gravarImpressoes(lerImpressoesGuardadas().map((i) => (porId.has(i.id)
          ? { ...i, enviada: true, resultado: resultados.get(i.id) ?? 'sem_resposta', contou: Boolean(MARCADO[resultados.get(i.id)]) }
          : i)));
        aoMudar();
      }
    } finally {
      enviandoImpressoes = false;
    }
  }

  // ---- chegadas (só impressão) ----
  async function buscarChegadas() {
    const r = await api('catraca-chegadas', chegadas.geradoEm ? { desde: chegadas.geradoEm } : {});
    if (!r.ok) {
      falhou(r);
      return false;
    }
    deuCerto();
    const recebidas = Array.isArray(r.corpo.chegadas) ? r.corpo.chegadas : [];
    const junta = r.corpo.parcial === true && chegadas.dia === r.corpo.hoje;
    chegadas = { dia: r.corpo.hoje, geradoEm: r.corpo.geradoEm ?? null, lista: junta ? juntarChegadas(chegadas.lista, recebidas) : recebidas };
    aoMudar();
    return true;
  }

  // ---- ficha ----
  // { ficha, guardadaEm, daInternet } ou { erro }.
  async function buscarFicha(leadId) {
    const guardada = lerJson(caminhos.ficha(leadId), null);
    const r = await api('catraca-ficha', { leadId });
    if (r.ok) {
      deuCerto();
      const ficha = lerFicha(r.corpo.ficha);
      if (!ficha) return { erro: 'Esse aluno ainda não tem treino ativo no STRONIX Coach.' };
      const guardar = { ficha, guardadaEm: agora().toISOString() };
      gravarJson(caminhos.ficha(leadId), guardar);
      return { ...guardar, daInternet: true };
    }
    if (r.tipo !== 'pedido') falhou(r);
    const ficha = lerFicha(guardada?.ficha);
    if (ficha) return { ficha, guardadaEm: guardada.guardadaEm, daInternet: false };
    if (r.erro === 'coach_desligado') return { erro: 'O STRONIX Coach não está ligado nesta academia.' };
    if (r.status === 404) return { erro: 'Esse aluno ainda não tem treino ativo no STRONIX Coach.' };
    return { erro: r.tipo === 'rede' ? 'Sem internet e sem ficha guardada deste aluno.' : 'O Coach não respondeu agora. Tente de novo.' };
  }

  // ---- a tela ----
  function passagensDeHoje() {
    const hoje = hojeEmBrasilia(agora());
    const itens = [];
    if (config.modo === 'recepcao') {
      const estado = carregarEstado(caminhos.estadoAgente);
      const guardadas = new Set(lerFila(caminhos.filaAgente).filter((p) => p.dia === hoje).map((p) => p.idCliente));
      for (const [id, hora] of Object.entries(estado.vistos?.[hoje] || {})) {
        const idCliente = Number(id);
        const al = indice.porCliente.get(idCliente) ?? null;
        itens.push({
          chave: `c${id}`, hora, meio: 'rosto', leadId: al?.leadId ?? null, nome: al?.nome ?? null, foto: al?.foto ?? null,
          avisos: al?.avisos ?? [], guardada: guardadas.has(idCliente), semCadastro: !al,
        });
      }
    } else if (chegadas.dia === hoje) {
      for (const c of chegadas.lista) {
        const al = aluno(c.leadId);
        itens.push({ chave: `l${c.leadId}`, hora: c.hora, meio: 'rosto', leadId: c.leadId, nome: c.nome, foto: c.foto, avisos: al?.avisos ?? [], guardada: false, semCadastro: false });
      }
    }
    for (const l of lerLiberacoesGuardadas().filter((x) => x.dia === hoje)) {
      const al = l.leadId ? aluno(l.leadId) : null;
      itens.push({
        chave: `m${l.id}`, hora: l.hora, meio: 'mao', leadId: l.leadId, nome: l.nome, foto: al?.foto ?? null, avisos: al?.avisos ?? [],
        guardada: !l.enviada, semCadastro: !l.leadId, motivo: l.motivo, porNome: l.porNome, abriu: l.abriu,
      });
    }
    return itens.sort((a, b) => (b.hora || '').localeCompare(a.hora || ''));
  }

  function retrato() {
    const passagens = passagensDeHoje();
    const liberacoesPendentes = lerLiberacoesGuardadas().filter((l) => !l.enviada).length;
    const filaPendente = config.modo === 'recepcao' ? lerFila(caminhos.filaAgente).length : 0;
    return {
      config: {
        modo: config.modo, nome: config.nome, academia: config.academia, endereco: config.endereco, tenant: config.tenant,
        leitor: Boolean(config.leitor?.ip), impressora: config.impressora,
      },
      conexao: { ...conexao },
      catraca: { ...catraca },
      alunos: { total: alunos?.alunos?.length ?? 0, geradoEm: alunos?.geradoEm ?? null, comAviso: (alunos?.alunos || []).filter((a) => a.avisos?.length).length },
      passagens,
      contadores: {
        entradas: passagens.filter((p) => p.meio === 'rosto').length,
        comAviso: passagens.filter((p) => p.avisos.length).length,
        aMao: passagens.filter((p) => p.meio === 'mao').length,
        semCadastro: passagens.filter((p) => p.semCadastro).length,
      },
      pendentes: { passagens: filaPendente, liberacoes: liberacoesPendentes, impressoes: lerImpressoesGuardadas().filter((i) => !i.enviada).length },
      acontecimentos: acontecimentos.slice(0, 40),
    };
  }

  return { sincronizarAlunos, buscarAlunos, aluno, cicloDaCatraca, liberar, enviarLiberacoes, registrarImpressao, enviarImpressoes, buscarChegadas, buscarFicha, retrato, contar };
}
