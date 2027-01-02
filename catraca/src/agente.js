// O programa da catraca por dentro. Cada ciclo:
// 1. lê o que é novo nos logs (hoje e ontem; na primeira execução, todos);
// 2. junta as passagens na fila (uma por cliente e dia, a hora menor), gravada
//    antes do estado, para uma queda no meio só repetir envio;
// 3. manda os vínculos na primeira vez do dia ou quando a chave muda, e depois,
//    à parte, os nomes de quem ficou sem vínculo (se falhar, só os nomes voltam);
// 4. manda a fila em lotes de 500, só depois do primeiro envio de vínculos (sem
//    eles, o servidor descartaria tudo como sem vínculo);
// 5. a cada 5 minutos, o sinal de vida.
// Nunca guarda nem registra nome ou CPF em claro: o nome só sai para o servidor
// no catraca-rotulos, de quem tem contrato valendo e ficou sem vínculo.
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { diaDoLog, listarLogs, lerNovidades } from './leitor.js';
import { diaEHora, hojeEmBrasilia, somarDias } from './brasilia.js';
import { carregarEstado, salvarEstado } from './estado.js';
import { gravarFila, juntarPassagens, lerFila } from './fila.js';
import { hashDoCpf, hashDoNome } from './vinculo.js';
import { esperaDepois } from './api.js';
import { FOTOS_MS, LOTE_FOTOS, MAX_LOTES_POR_CICLO, ORCAMENTO_FOTOS_MS, esquecerFaciais, fotosParaEnviar } from './fotos.js';
import { VERSAO } from './versao.js';

export const LOTE_PASSAGENS = 500;
export const LOTE_ROTULOS = 500;
export const MAX_CLIENTES = 5000;
export const DIAS_PARA_TRAS = 400;
export const STATUS_MS = 5 * 60_000;
export const BLOCOS_PARA_FORMATO = 5;
const BANCO_DE_NOVO_MS = 60 * 60_000;

// Limpa o nome como o servidor: sem caracteres de direção (U+202A a U+202E e
// U+2066 a U+2069), controles viram espaço, espaços juntos, no máximo 100.
export const limparNome = (nome) => String(nome ?? '')
  .replace(/[\u202a-\u202e\u2066-\u2069]/g, '')
  // eslint-disable-next-line no-control-regex -- os controles são justamente o que sai
  .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, 100);

const marcaDaChave = (chave) => createHash('sha256').update(chave).digest('hex').slice(0, 16);

export function criarAgente({
  config, pasta, api, lerClientes, lerFotos = null, agora = () => new Date(), log = () => {}, versao = VERSAO,
}) {
  const caminhos = { estado: join(pasta, 'estado.json'), fila: join(pasta, 'fila.jsonl') };
  const espera = { ate: 0, tentativas: 0 };
  let statusEm = 0;
  let fotosEm = 0;
  let rodadaDeFotos = false; // aberta enquanto houver foto por enviar
  const fotosFalharam = new Set(); // as que falharam nesta rodada: só na próxima
  let bancoFalhouEm = 0;
  let rotulosAte = 0;
  const erroLido = new Set();

  // Lê os logs e devolve o estado novo, as passagens novas e o resumo.
  // - normal: hoje e ontem (todos na primeira leitura), a partir das posições,
  //   pulando quem já foi visto no dia com hora igual ou menor;
  // - { todos: true }: todos os logs do começo, sem olhar o visto (simular);
  // - { de, ate }: os logs do intervalo do começo, sem olhar o visto (reprocessar).
  // Só o modo normal muda posições, vistos e contadores.
  function coletar(estado, { de = null, ate = null, todos = false } = {}) {
    const hoje = hojeEmBrasilia(agora());
    const ontem = somarDias(hoje, -1);
    const limite = somarDias(hoje, -DIAS_PARA_TRAS);
    const normal = !de && !todos;
    // Dias em que o programa ficou parado são lidos na volta: o ciclo normal lê
    // desde o último dia fechado (lidoAte), sempre dentro dos 400 dias.
    const desde = estado.lidoAte && estado.lidoAte < ontem ? estado.lidoAte : ontem;
    const piso = desde < limite ? limite : desde;
    const novo = structuredClone(estado);
    const resumo = { arquivos: 0, blocos: 0, entendidos: 0, naoEntendidas: 0, porDia: {}, blocosPorDia: {} };
    const passagens = [];
    let maiorUtc = null;

    const arquivos = listarLogs(config.pastaLog).filter((a) => {
      if (de) return a.dia >= de && a.dia <= ate;
      return todos || novo.primeiraLeitura || a.dia >= piso;
    });
    for (const a of arquivos) {
      const r = lerNovidades(a.caminho, normal ? novo.posicoes[a.nome] ?? 0 : 0, { completo: a.dia < hoje });
      if (normal) novo.posicoes[a.nome] = r.novaPosicao;
      resumo.arquivos += 1;
      resumo.blocos += r.blocos;
      resumo.entendidos += r.entendidos;
      resumo.naoEntendidas += r.naoEntendidas;
      const db = resumo.blocosPorDia[a.dia] || { e: 0, n: 0 };
      db.e += r.entendidos;
      db.n += r.naoEntendidas;
      resumo.blocosPorDia[a.dia] = db;
      for (const p of r.passagens) {
        const { dia, hora } = diaEHora(p.utc);
        if (dia > hoje || dia < limite) continue;
        if (normal) {
          const visto = novo.vistos[dia]?.[p.idCliente];
          if (visto && visto <= hora) continue;
          novo.vistos[dia] = { ...(novo.vistos[dia] || {}), [p.idCliente]: hora };
        }
        passagens.push({ idCliente: p.idCliente, dia, hora });
        resumo.porDia[dia] = (resumo.porDia[dia] || 0) + 1;
        if (maiorUtc === null || p.utc > maiorUtc) maiorUtc = p.utc;
      }
    }

    if (normal) {
      // Tudo antes de hoje foi lido por inteiro: o próximo ciclo recomeça de
      // ontem, ou do último dia fechado se este ciclo for interrompido.
      novo.lidoAte = ontem;
      const corte = piso < ontem ? piso : ontem;
      for (const nome of Object.keys(novo.posicoes)) {
        const dia = diaDoLog(nome);
        if (!dia || dia < corte) delete novo.posicoes[nome];
      }
      for (const dia of Object.keys(novo.vistos)) if (dia < corte) delete novo.vistos[dia];
      novo.primeiraLeitura = false;
      if (novo.naoEntendidas.dia !== hoje) novo.naoEntendidas = { dia: hoje, n: 0 };
      novo.naoEntendidas.n += resumo.naoEntendidas;
      for (const [dia, c] of Object.entries(resumo.blocosPorDia)) {
        const antes = novo.diasBlocos[dia] || { e: 0, n: 0 };
        novo.diasBlocos[dia] = { e: antes.e + c.e, n: antes.n + c.n };
      }
      for (const dia of Object.keys(novo.diasBlocos)) if (dia < corte) delete novo.diasBlocos[dia];
      const ultimo = Object.keys(novo.diasBlocos).sort().at(-1);
      if (ultimo) {
        const { e, n } = novo.diasBlocos[ultimo];
        novo.formatoMudou = e + n >= BLOCOS_PARA_FORMATO && e === 0;
      }
      if (maiorUtc !== null) {
        const iso = new Date(maiorUtc * 1000).toISOString();
        if (!novo.ultimaPassagem || iso > novo.ultimaPassagem) novo.ultimaPassagem = iso;
      }
    }
    return { estado: novo, passagens: juntarPassagens([], passagens), resumo };
  }

  const emEspera = () => agora().getTime() < espera.ate;

  function falhou(r) {
    espera.ate = agora().getTime() + esperaDepois(r.tipo, espera.tentativas);
    espera.tentativas += 1;
    log(`pedido recusado (${r.tipo}, ${r.status}${r.erro ? `, ${r.erro}` : ''}); nova tentativa em ${Math.round((espera.ate - agora().getTime()) / 1000)} s`);
  }

  function deuCerto() {
    espera.ate = 0;
    espera.tentativas = 0;
  }

  async function sincronizarVinculos(estado) {
    const hoje = hojeEmBrasilia(agora());
    const marca = marcaDaChave(config.chave);
    if (estado.vinculosEm === hoje && estado.chaveMarca === marca) return estado;
    if (emEspera() || agora().getTime() - bancoFalhouEm < BANCO_DE_NOVO_MS) return estado;

    let clientes;
    try {
      clientes = lerClientes(hoje);
    } catch (e) {
      bancoFalhouEm = agora().getTime();
      log(`não deu para ler o banco da Next Fit (${e.code || e.message}); nova tentativa em 1 hora`);
      return estado;
    }
    const ordenados = [...clientes].sort((a, b) => Number(b.ativo) - Number(a.ativo) || a.idCliente - b.idCliente);
    if (ordenados.length > MAX_CLIENTES) log(`${ordenados.length} clientes no banco; só os ${MAX_CLIENTES} primeiros vão (os com contrato valendo primeiro)`);
    const lote = ordenados.slice(0, MAX_CLIENTES);
    // O servidor recusa lista vazia; banco sem cliente é cópia errada ou vazia.
    if (lote.length === 0) {
      bancoFalhouEm = agora().getTime();
      log('o banco da Next Fit não tem nenhum cliente; nova tentativa em 1 hora');
      return estado;
    }
    const r = await api('catraca-vinculos', {
      clientes: lote.map((c) => ({ idCliente: c.idCliente, cpf: hashDoCpf(config.chave, c.cpf), nome: hashDoNome(config.chave, c.nome), ativo: c.ativo })),
    });
    if (!r.ok) {
      falhou(r);
      return estado;
    }
    deuCerto();
    const { vinculados = [], semVinculo = [], conflitos = [] } = r.corpo;
    log(`vínculos: ${vinculados.length} ligados, ${semVinculo.length} sem vínculo, ${conflitos.length} em conflito`);
    // Os vínculos já valem: os nomes vão à parte e, se falharem, não os reenviam.
    // Com a chave nova, as fotos recomeçam do zero (o servidor pula as iguais
    // pelo endereço, então nada é baixado de novo à toa).
    const trocouChave = Boolean(estado.chaveMarca) && estado.chaveMarca !== marca;
    return {
      ...estado, vinculosEm: hoje, chaveMarca: marca, vinculados, semVinculo, rotulosEm: semVinculo.length ? null : hoje,
      fotos: trocouChave ? {} : estado.fotos,
    };
  }

  // Manda o nome de quem ficou sem vínculo, uma vez por dia de vínculos. A falha
  // fica para o ciclo seguinte (só os nomes), sem travar as passagens.
  async function enviarRotulos(estado) {
    const hoje = hojeEmBrasilia(agora());
    if (estado.vinculosEm !== hoje || estado.rotulosEm === hoje || agora().getTime() < rotulosAte) return estado;
    let clientes;
    try {
      clientes = lerClientes(hoje);
    } catch (e) {
      log(`não deu para ler o banco para os nomes (${e.code || e.message}); tento no próximo ciclo`);
      return estado;
    }
    const nomes = new Map(clientes.map((c) => [c.idCliente, limparNome(c.nome)]));
    const rotulos = estado.semVinculo.map((id) => ({ idCliente: id, nome: nomes.get(id) ?? '' })).filter((x) => x.nome);
    for (let i = 0; i < rotulos.length; i += LOTE_ROTULOS) {
      const rr = await api('catraca-rotulos', { rotulos: rotulos.slice(i, i + LOTE_ROTULOS) });
      if (rr.ok) continue;
      if (rr.tipo === 'pedido') {
        log(`rótulos recusados (campo ${rr.campo ?? '?'}); descartados`);
        break;
      }
      log(`rótulos recusados (${rr.tipo}, ${rr.status}); tento no próximo ciclo`);
      if (rr.tipo === 'limite' || rr.tipo === 'acesso') rotulosAte = agora().getTime() + esperaDepois(rr.tipo, 0);
      return estado;
    }
    return { ...estado, rotulosEm: hoje };
  }

  async function enviarFila(fila) {
    let resto = fila;
    while (resto.length && !emEspera()) {
      const lote = resto.slice(0, LOTE_PASSAGENS);
      const r = await api('catraca-presencas', { passagens: lote });
      if (r.ok) {
        deuCerto();
        const { gravadas = 0, jaExistiam = 0, voltaram = 0, semVinculo = 0 } = r.corpo;
        log(`passagens: ${gravadas} gravadas, ${jaExistiam} já existiam, ${voltaram} voltaram a treinar, ${semVinculo} sem vínculo`);
        const { ignoradas } = r.corpo;
        if (Array.isArray(ignoradas) && ignoradas.length) {
          const motivos = [...new Set(ignoradas.map((i) => String(i?.motivo ?? '?')))].join(', ');
          log(`${ignoradas.length} passagens ignoradas pelo servidor (motivos: ${motivos})`);
        }
      } else if (r.tipo === 'pedido') {
        log(`lote de ${lote.length} passagens recusado (campo ${r.campo ?? '?'}); descartado`);
      } else {
        falhou(r);
        break;
      }
      resto = resto.slice(lote.length);
      gravarFila(caminhos.fila, resto);
    }
    return resto;
  }

  async function enviarStatus(estado) {
    const agoraMs = agora().getTime();
    if (agoraMs - statusEm < STATUS_MS) return estado;
    statusEm = agoraMs;
    const r = await api('catraca-status', {
      versao, ultimaPassagem: estado.ultimaPassagem, naoEntendidas: estado.naoEntendidas.n, formatoMudou: estado.formatoMudou,
    });
    if (!r.ok) {
      log(`sinal de vida recusado (${r.tipo}, ${r.status})`);
      return estado;
    }
    const usarFotoFacial = r.corpo.usarFotoFacial !== false;
    if (usarFotoFacial === estado.usarFotoFacial) return estado;
    // A chave mudou: as faciais já enviadas voltam a ser avaliadas (desligada,
    // a de perfil passa na frente quando existir; ligada, as faciais voltam).
    fotosEm = 0;
    rodadaDeFotos = false;
    fotosFalharam.clear();
    return { ...estado, usarFotoFacial, fotos: esquecerFaciais(estado.fotos) };
  }

  // A cada 30 minutos abre uma rodada com as fotos de quem está ligado e mudou.
  // Cada ciclo manda no máximo 6 lotes de 10 (ou 60 s), sem pausa, para não
  // atrasar o sinal de vida nem as passagens; o resto segue no ciclo seguinte,
  // porque o que já foi enviado fica em estado.fotos. A espera de 30 minutos só
  // começa quando a rodada esvazia. O que falhou no download só volta na rodada
  // seguinte.
  async function enviarFotos(estado) {
    if (!lerFotos || !estado.vinculosEm || !estado.vinculados.length || emEspera()) return estado;
    const inicio = agora().getTime();
    if (!rodadaDeFotos) {
      if (inicio - fotosEm < FOTOS_MS) return estado;
      rodadaDeFotos = true;
      fotosFalharam.clear();
    }
    let fotos;
    try {
      fotos = lerFotos();
    } catch (e) {
      log(`não deu para ler as fotos no banco da Next Fit (${e.code || e.message})`);
      rodadaDeFotos = false;
      fotosEm = inicio;
      return estado;
    }
    const lista = fotosParaEnviar({ fotos, vinculados: estado.vinculados, enviadas: estado.fotos, usarFotoFacial: estado.usarFotoFacial })
      .filter((f) => !fotosFalharam.has(f.idCliente));
    const enviadas = { ...estado.fotos };
    let gravadas = 0;
    let parou = false;
    let i = 0;
    for (let lotes = 0; i < lista.length && lotes < MAX_LOTES_POR_CICLO && agora().getTime() - inicio < ORCAMENTO_FOTOS_MS; i += LOTE_FOTOS, lotes += 1) {
      const lote = lista.slice(i, i + LOTE_FOTOS);
      const r = await api('catraca-fotos', { fotos: lote });
      if (!r.ok) {
        if (r.tipo === 'pedido') {
          lote.forEach((f) => fotosFalharam.add(f.idCliente));
          continue;
        }
        falhou(r);
        parou = true;
        break;
      }
      const porId = new Map(lote.map((f) => [f.idCliente, f]));
      const respondidos = new Set();
      for (const res of r.corpo.resultados || []) {
        if (!porId.has(res.idCliente)) continue;
        respondidos.add(res.idCliente);
        if (res.resultado === 'falhou') { fotosFalharam.add(res.idCliente); continue; }
        const { url, origem } = porId.get(res.idCliente);
        enviadas[res.idCliente] = { url, origem };
        if (res.resultado === 'gravada') gravadas += 1;
      }
      // sem resposta sobre um item: fica para a próxima rodada, não para o ciclo seguinte
      lote.forEach((f) => { if (!respondidos.has(f.idCliente)) fotosFalharam.add(f.idCliente); });
    }
    if (i >= lista.length && !parou) {
      rodadaDeFotos = false;
      fotosEm = inicio;
    }
    if (lista.length) log(`fotos: ${lista.length} na fila, ${gravadas} gravadas neste ciclo`);
    return { ...estado, fotos: enviadas };
  }

  async function ciclo() {
    let estado = carregarEstado(caminhos.estado);
    let lido;
    try {
      lido = coletar(estado);
    } catch (e) {
      const tipo = e.code || e.name;
      if (!erroLido.has(tipo)) log(`não deu para ler os logs da catraca (${tipo}); sigo com o resto do ciclo`);
      erroLido.add(tipo);
      lido = { estado, passagens: [], resumo: { arquivos: 0, blocos: 0, entendidos: 0, naoEntendidas: 0, porDia: {} } };
    }
    const fila = juntarPassagens(lerFila(caminhos.fila), lido.passagens);
    gravarFila(caminhos.fila, fila);
    estado = lido.estado;
    salvarEstado(caminhos.estado, estado);

    // O sinal de vida vem primeiro: com uma fila grande (a carga histórica leva
    // minutos), a tela ficaria em "Aguardando o programa" até a fila acabar.
    estado = await enviarStatus(estado);
    salvarEstado(caminhos.estado, estado);
    estado = await sincronizarVinculos(estado);
    salvarEstado(caminhos.estado, estado);
    if (estado.vinculosEm) await enviarFila(fila);
    estado = await enviarRotulos(estado);
    salvarEstado(caminhos.estado, estado);
    estado = await enviarFotos(estado);
    salvarEstado(caminhos.estado, estado);
    return lido.resumo;
  }

  // Lê e conta, sem enviar e sem gravar nada. Para conferir na máquina da catraca.
  function simular() {
    const estado = carregarEstado(caminhos.estado);
    const lido = coletar(estado, { todos: estado.primeiraLeitura });
    let clientes;
    try {
      const lista = lerClientes(hojeEmBrasilia(agora()));
      clientes = { total: lista.length, ativos: lista.filter((c) => c.ativo).length, comCpf: lista.filter((c) => hashDoCpf(config.chave, c.cpf)).length };
    } catch (e) {
      clientes = { erro: e.code || e.message };
    }
    let fotos = null;
    if (lerFotos) {
      try {
        const lista = [...lerFotos().values()];
        fotos = { comPerfil: lista.filter((f) => f.perfil).length, soFacial: lista.filter((f) => !f.perfil && f.facial).length };
      } catch (e) {
        fotos = { erro: e.code || e.message };
      }
    }
    return {
      arquivos: lido.resumo.arquivos,
      blocos: lido.resumo.blocos,
      naoEntendidas: lido.resumo.naoEntendidas,
      formatoMudou: lido.resumo.blocos > 0 && lido.resumo.entendidos === 0,
      passagens: lido.passagens.length,
      porDia: lido.resumo.porDia,
      clientes,
      fotos,
      pedidos: Math.ceil(lido.passagens.length / LOTE_PASSAGENS),
    };
  }

  // Relê os logs do intervalo do começo e reenvia tudo (o servidor ignora o
  // que já tem). Não mexe nas posições nem no que já foi visto.
  async function reprocessar(de, ate) {
    let estado = carregarEstado(caminhos.estado);
    const lido = coletar(estado, { de, ate });
    let fila = juntarPassagens(lerFila(caminhos.fila), lido.passagens);
    gravarFila(caminhos.fila, fila);
    log(`reprocessar ${de} a ${ate}: ${lido.resumo.arquivos} logs, ${lido.passagens.length} passagens`);
    estado = await sincronizarVinculos(estado);
    salvarEstado(caminhos.estado, estado);
    if (estado.vinculosEm) fila = await enviarFila(fila);
    estado = await enviarRotulos(estado);
    salvarEstado(caminhos.estado, estado);
    return { ...lido.resumo, passagens: lido.passagens.length, faltam: fila.length };
  }

  return { ciclo, simular, reprocessar };
}
