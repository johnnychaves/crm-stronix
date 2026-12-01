// O programa da catraca por dentro. Cada ciclo:
// 1. lê o que é novo nos logs (hoje e ontem; na primeira execução, todos);
// 2. junta as passagens na fila (uma por cliente e dia, a hora menor), gravada
//    antes do estado, para uma queda no meio só repetir envio;
// 3. manda os vínculos na primeira vez do dia ou quando a chave muda, e os nomes
//    de quem ficou sem vínculo;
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
import { VERSAO } from './versao.js';

export const LOTE_PASSAGENS = 500;
export const LOTE_ROTULOS = 500;
export const MAX_CLIENTES = 5000;
export const DIAS_PARA_TRAS = 400;
export const STATUS_MS = 5 * 60_000;
const BANCO_DE_NOVO_MS = 60 * 60_000;

const marcaDaChave = (chave) => createHash('sha256').update(chave).digest('hex').slice(0, 16);

export function criarAgente({ config, pasta, api, lerClientes, agora = () => new Date(), log = () => {} }) {
  const caminhos = { estado: join(pasta, 'estado.json'), fila: join(pasta, 'fila.jsonl') };
  const espera = { ate: 0, tentativas: 0 };
  let statusEm = 0;
  let bancoFalhouEm = 0;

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
    const novo = structuredClone(estado);
    const resumo = { arquivos: 0, blocos: 0, entendidos: 0, naoEntendidas: 0, porDia: {} };
    const passagens = [];
    let maiorUtc = null;

    const arquivos = listarLogs(config.pastaLog).filter((a) => {
      if (de) return a.dia >= de && a.dia <= ate;
      return todos || novo.primeiraLeitura || a.dia >= ontem;
    });
    for (const a of arquivos) {
      const r = lerNovidades(a.caminho, normal ? novo.posicoes[a.nome] ?? 0 : 0, { completo: a.dia < hoje });
      if (normal) novo.posicoes[a.nome] = r.novaPosicao;
      resumo.arquivos += 1;
      resumo.blocos += r.blocos;
      resumo.entendidos += r.entendidos;
      resumo.naoEntendidas += r.naoEntendidas;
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
      // Logs de anteontem para trás não são mais lidos no ciclo normal (só no
      // reprocessar, que lê do começo), então as posições e os vistos saem.
      for (const nome of Object.keys(novo.posicoes)) {
        const dia = diaDoLog(nome);
        if (!dia || dia < somarDias(hoje, -2)) delete novo.posicoes[nome];
      }
      for (const dia of Object.keys(novo.vistos)) if (dia < ontem) delete novo.vistos[dia];
      novo.primeiraLeitura = false;
      if (novo.naoEntendidas.dia !== hoje) novo.naoEntendidas = { dia: hoje, n: 0 };
      novo.naoEntendidas.n += resumo.naoEntendidas;
      if (resumo.blocos > 0) novo.formatoMudou = resumo.entendidos === 0;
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

    const nomes = new Map(lote.map((c) => [c.idCliente, c.nome]));
    const rotulos = semVinculo.map((id) => ({ idCliente: id, nome: String(nomes.get(id) ?? '').trim() })).filter((x) => x.nome);
    for (let i = 0; i < rotulos.length; i += LOTE_ROTULOS) {
      const rr = await api('catraca-rotulos', { rotulos: rotulos.slice(i, i + LOTE_ROTULOS) });
      if (!rr.ok) {
        falhou(rr);
        return estado;
      }
    }
    return { ...estado, vinculosEm: hoje, chaveMarca: marca, vinculados };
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
      versao: VERSAO, ultimaPassagem: estado.ultimaPassagem, naoEntendidas: estado.naoEntendidas.n, formatoMudou: estado.formatoMudou,
    });
    if (!r.ok) {
      log(`sinal de vida recusado (${r.tipo}, ${r.status})`);
      return estado;
    }
    return { ...estado, usarFotoFacial: r.corpo.usarFotoFacial !== false };
  }

  async function ciclo() {
    let estado = carregarEstado(caminhos.estado);
    const lido = coletar(estado);
    const fila = juntarPassagens(lerFila(caminhos.fila), lido.passagens);
    gravarFila(caminhos.fila, fila);
    estado = lido.estado;
    salvarEstado(caminhos.estado, estado);

    estado = await sincronizarVinculos(estado);
    salvarEstado(caminhos.estado, estado);
    if (estado.vinculosEm) await enviarFila(fila);
    estado = await enviarStatus(estado);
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
    return {
      arquivos: lido.resumo.arquivos,
      blocos: lido.resumo.blocos,
      naoEntendidas: lido.resumo.naoEntendidas,
      formatoMudou: lido.resumo.blocos > 0 && lido.resumo.entendidos === 0,
      passagens: lido.passagens.length,
      porDia: lido.resumo.porDia,
      clientes,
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
    return { ...lido.resumo, passagens: lido.passagens.length, faltam: fila.length };
  }

  return { ciclo, simular, reprocessar };
}
