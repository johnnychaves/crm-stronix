// A configuração do Clube de recompensas (Johnny, 23/12/2026, proposta
// https://claude.ai/artifact/NtGJa3x7g4CacoyNtZnaWA). Um documento só,
// stronix_config/clube: a chave da Loja, como o aluno ganha pontos, o Pix da
// indicação e os prazos. O app do aluno só mostra o que está ligado aqui.
//
// Puro: a api/ lê. Só importa as contas de dia.
import { diasEntre, diaValido } from '../faltosos/dias.js';

export const CONFIG_CLUBE_ID = 'clube';

// Até quando o item Clube do menu leva o balão "Novo".
export const CLUBE_NOVO_ATE = '2027-01-31';

// Quanto vale um ponto para a academia, em centavos (10 pontos = R$ 1,00).
export const CENTAVOS_POR_PONTO = 10;

export const PONTOS_MAX = 100_000;
export const PIX_MAX_CENTAVOS = 100_000;
// Só o plano deste tamanho, ou maior, dá o Pix.
export const PIX_MESES = 12;
// Religar dentro deste prazo continua a contagem de antes; depois dele, o
// clube recomeça a contar do dia em que ligou.
export const RELIGAR_DIAS = 30;

// Os campos da chave: só o gestor grava (firestore.rules). O resto da
// configuração é de quem tem `clube.montar`.
export const CAMPOS_DA_CHAVE = Object.freeze(['ligada', 'desde', 'desligadaEm']);

export const GANHOS_PADRAO = Object.freeze({
  primeiraAula: Object.freeze({ ligada: true, pontos: 50 }),
  fechouPlano: Object.freeze({ ligada: true, pontos: 200 }),
  frequencia: Object.freeze({ ligada: true, pontos: 20, minimo: 12 }),
  emDia: Object.freeze({ ligada: false, pontos: 10 }),
});

export const PRAZOS_PADRAO = Object.freeze({ meses: 12, diasCodigo: 30, diasPix: 7 });
export const PRAZOS_LIMITES = Object.freeze({ meses: [1, 36], diasCodigo: [1, 90], diasPix: [0, 60] });
export const MINIMO_LIMITES = Object.freeze([1, 31]);

const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

// Os valores do Johnny (23/12/2026), por uma palavra do nome da modalidade
// ("Treinamento funcional" também é funcional). Modalidade sem nenhuma delas, ou
// com duas, nasce sem Pix, até alguém pôr o valor.
const PIX_PELO_NOME = Object.freeze({ musculacao: 5_000, funcional: 10_000, pilates: 15_000 });
export function pixPadrao(modalidade) {
  const palavras = semAcento(modalidade?.name ?? modalidade?.nome).split(/[^a-z]+/);
  const achadas = Object.keys(PIX_PELO_NOME).filter((nome) => palavras.includes(nome));
  const centavos = achadas.length === 1 ? PIX_PELO_NOME[achadas[0]] : 0;
  return { ligado: centavos > 0, centavos };
}

const inteiro = (v, min, max, padrao) => (Number.isInteger(v) && v >= min && v <= max ? v : padrao);

const ganho = (dados, padrao) => ({
  ligada: typeof dados?.ligada === 'boolean' ? dados.ligada : padrao.ligada,
  desde: diaValido(dados?.desde) ? dados.desde : null,
  desligadaEm: diaValido(dados?.desligadaEm) ? dados.desligadaEm : null,
  pontos: inteiro(dados?.pontos, 1, PONTOS_MAX, padrao.pontos),
});

// Só o `true` gravado liga: sem documento, ou com outro valor, é desligado. O
// `desde` faz parte da chave: sem ele não dá para dizer o que conta.
export const clubeLigado = (dados) => dados?.ligada === true && diaValido(dados?.desde);

export function configDoClube(dados) {
  const g = dados?.ganhos || {};
  const p = dados?.prazos || {};
  const pix = {};
  for (const [id, v] of Object.entries(dados?.pix || {})) {
    pix[id] = {
      ligado: v?.ligado === true, centavos: inteiro(v?.centavos, 0, PIX_MAX_CENTAVOS, 0),
      desde: diaValido(v?.desde) ? v.desde : null, desligadaEm: diaValido(v?.desligadaEm) ? v.desligadaEm : null,
    };
  }
  return {
    ligada: clubeLigado(dados),
    desde: diaValido(dados?.desde) ? dados.desde : null,
    desligadaEm: diaValido(dados?.desligadaEm) ? dados.desligadaEm : null,
    ganhos: {
      primeiraAula: ganho(g.primeiraAula, GANHOS_PADRAO.primeiraAula),
      fechouPlano: ganho(g.fechouPlano, GANHOS_PADRAO.fechouPlano),
      frequencia: {
        ...ganho(g.frequencia, GANHOS_PADRAO.frequencia),
        minimo: inteiro(g.frequencia?.minimo, ...MINIMO_LIMITES, GANHOS_PADRAO.frequencia.minimo),
      },
      emDia: ganho(g.emDia, GANHOS_PADRAO.emDia),
    },
    pix,
    prazos: {
      meses: inteiro(p.meses, ...PRAZOS_LIMITES.meses, PRAZOS_PADRAO.meses),
      diasCodigo: inteiro(p.diasCodigo, ...PRAZOS_LIMITES.diasCodigo, PRAZOS_PADRAO.diasCodigo),
      diasPix: inteiro(p.diasPix, ...PRAZOS_LIMITES.diasPix, PRAZOS_PADRAO.diasPix),
    },
  };
}

// O Pix de uma modalidade: o gravado ou, sem ele, o padrão pelo nome.
export const pixDaModalidade = (config, modalidade) => config?.pix?.[modalidade?.id] ?? pixPadrao(modalidade);

// Cada regra guarda o dia em que ligou, e só vale o que aconteceu dele em
// diante: ligar um ganho hoje não paga o que é de antes. Sem o dia, ela está
// ligada desde que o clube começou.
export const regraValeNoDia = (regra, dia) => Boolean(dia) && (!regra?.desde || dia >= regra.desde);
// O primeiro dia que conta para uma regra: o do clube ou, se ligou depois, o dela.
export const contaDesde = (config, regra) => [config?.desde, regra?.desde].filter(Boolean).sort().at(-1) ?? null;

// Desligar e ligar no mesmo dia (toque sem querer) não recomeça a contagem.
const recomeca = (regra, hojeDia) => (regra?.desligadaEm === hojeDia ? {} : { desde: hojeDia });
// O que gravar ao ligar ou desligar um ganho.
export const ganhoAoLigar = (regra, ligada, hojeDia) => (ligada ? { ligada: true, ...recomeca(regra, hojeDia) } : { ligada: false, desligadaEm: hojeDia });
// O que gravar ao mexer no Pix de uma modalidade. O dia só muda quando ele
// passa de desligado para ligado: trocar o valor não recomeça a contagem.
export function pixAoMudar(antes, { ligado, centavos }, hojeDia) {
  const valia = antes.ligado && antes.centavos > 0;
  const vale = ligado && centavos > 0;
  return { ligado, centavos, ...(vale && !valia ? recomeca(antes, hojeDia) : {}), ...(valia && !vale ? { desligadaEm: hojeDia } : {}) };
}

// Os valores de Pix que o app mostra, do maior para o menor.
export const pixLigados = (config, modalidades) => (modalidades || [])
  .map((m) => ({ id: m.id, nome: String(m.name ?? m.nome ?? '').trim(), ...pixDaModalidade(config, m) }))
  .filter((m) => m.ligado && m.centavos > 0 && m.nome)
  .sort((a, b) => b.centavos - a.centavos || a.nome.localeCompare(b.nome, 'pt-BR'))
  .map(({ id, nome, centavos }) => ({ id, nome, centavos }));

// O dia em que a contagem começa ao ligar. Nada do que aconteceu antes dele
// vira ponto, e quem desligou por engano não perde o que estava correndo.
export function desdeAoLigar(dados, hojeDia) {
  const c = configDoClube(dados);
  if (!c.desde) return hojeDia;
  if (!c.desligadaEm) return c.desde;
  const parado = diasEntre(c.desligadaEm, hojeDia);
  return parado != null && parado <= RELIGAR_DIAS ? c.desde : hojeDia;
}
