// O risco de abandono de cada cliente, pelo resumo da presença do lead
// (lead.presenca.dias, os últimos 49 dias). Puro: a conta diária
// (planoDiario.js) chama e grava o resultado em lead.risco.
// Spec: docs/superpowers/specs/2026-12-01-risco-de-abandono-design.md (seção 1).
//
// As 6 semanas terminam ontem: a conta roda de manhã, e o dia de hoje, ainda
// vazio, não conta. Dois sinais, sempre com o motivo escrito:
// - frequência caindo (Johnny, 22/12/2026: "quando cai para 2x por semana por
//   pelo menos 2 semanas"), sempre Alto: vinha `vinhaSemana` vezes ou mais em
//   pelo menos 3 das 4 semanas anteriores e veio `caiuSemana` vezes ou menos
//   em cada uma das 2 últimas. Quem sempre veio 2 fica de fora. Não é medida
//   quando alguma parte das 6 semanas cai num trancamento do contrato (as
//   semanas trancadas contariam como zero vezes);
// - aluno novo sem ritmo: primeira matrícula (clienteSince) entre 14 e
//   `diasNovo` dias atrás, com poucas vezes nas últimas 2 semanas, em Alto ou
//   Médio.
// Vale o nível mais alto; no empate, o aluno novo. Só entra quem tem contrato
// ativo ou a vencer e não é faltoso: o risco é de quem ainda vem.
import { situacaoDoContrato } from './urgente.js';
import { dataCurta, diaEmBrasilia, diaValido, diasEntre, somarDias } from './dias.js';
import { closedPausesOf } from '../contracts.js';

export const RISCO_PADRAO = Object.freeze({
  vinhaSemana: 3, caiuSemana: 2, diasNovo: 60, novoAlto: 0, novoMedio: 1, tarefaMedio: false,
});

// O STATUS.FALTANDO do planoImportacao.js, sem importar o plano: o
// configFaltosos.js importa este arquivo, e o plano importa o configFaltosos.js.
const FALTANDO = 'faltando';
const NIVEL = Object.freeze({ ALTO: 'alto', MEDIO: 'medio' });
const PESO = { [NIVEL.ALTO]: 2, [NIVEL.MEDIO]: 1 };
// Antes disso a matrícula não tem 2 semanas para medir.
const NOVO_MINIMO = 14;
// Das 4 semanas de antes, em quantas a pessoa precisa ter vindo o de sempre: uma
// semana fraca não tira ninguém da conta.
const SEMANAS_DE_COSTUME = 3;

// Inteiro dentro do limite (número em texto vale, como a janela do urgente),
// senão null.
function inteiro(raw, min, max) {
  const n = typeof raw === 'number' ? raw : (typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

// stronix_config/faltosos.risco por cima dos padrões, campo a campo. Campo
// fora do limite volta ao padrão; par com a ordem quebrada (o que caiu
// igual ou acima do que vinha, o médio igual ou acima do alto) volta inteiro ao padrão.
export function normalizarRisco(raw) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const p = RISCO_PADRAO;
  let vinhaSemana = inteiro(d.vinhaSemana, 1, 7) ?? p.vinhaSemana;
  let caiuSemana = inteiro(d.caiuSemana, 0, 6) ?? p.caiuSemana;
  if (caiuSemana >= vinhaSemana) ({ vinhaSemana, caiuSemana } = p);
  let novoAlto = inteiro(d.novoAlto, 0, 10) ?? p.novoAlto;
  let novoMedio = inteiro(d.novoMedio, 0, 10) ?? p.novoMedio;
  if (novoAlto >= novoMedio) ({ novoAlto, novoMedio } = p);
  return {
    vinhaSemana,
    caiuSemana,
    diasNovo: inteiro(d.diasNovo, NOVO_MINIMO, 180) ?? p.diasNovo,
    novoAlto,
    novoMedio,
    tarefaMedio: typeof d.tarefaMedio === 'boolean' ? d.tarefaMedio : p.tarefaMedio,
  };
}

// Algum trancamento dos contratos cai entre `de` e `ate` (dias)? A pausa vai
// do dia em que trancou até a véspera da reativação; a ainda aberta, até hoje.
// O lead não guarda as datas do trancamento: elas vêm dos documentos do
// contrato (o atual e o em uso).
function trancouEntre(contratos, de, ate) {
  return (contratos || []).some((c) => {
    const pausas = [
      ...closedPausesOf(c).map((p) => ({ inicio: diaEmBrasilia(p.pausedAt), fim: somarDias(diaEmBrasilia(p.resumedAt), -1) })),
      ...(c?.pausedAt ? [{ inicio: diaEmBrasilia(c.pausedAt), fim: ate }] : []),
    ];
    return pausas.some((p) => diaValido(p.inicio) && diaValido(p.fim) && p.inicio <= ate && p.fim >= de && p.inicio <= p.fim);
  });
}

const vezes = (n) => `${n} ${n === 1 ? 'vez' : 'vezes'}`;

// Entrada: o lead (com presenca, clienteSince e o resumo do contrato), o estado
// dele em stronix_faltosos (ou null), hoje ('AAAA-MM-DD' de Brasília), o
// instante da conta, a configuração do risco (crua ou normalizada), o primeiro
// dia do histórico da catraca (ou null) e os documentos do contrato atual e do
// em uso (para os trancamentos; sem eles, a queda é medida sem conferir).
// Devolve null ou
// { nivel, tipo, motivo, antes, agora, queda, semanas, desde: null }; o
// `desde` é preenchido pela conta diária.
export function riscoDe({ lead, estado = null, hojeDia, agora, config, inicioHistorico = null, contratos = null }) {
  if (!lead || !diaValido(hojeDia) || estado?.status === FALTANDO) return null;
  if (situacaoDoContrato(lead, agora) !== 'ativo') return null;
  const c = normalizarRisco(config);
  const dias = new Set((Array.isArray(lead.presenca?.dias) ? lead.presenca.dias : []).filter(diaValido));
  const contar = (de, ate) => [...dias].filter((d) => d >= de && d <= ate).length;
  const ontem = somarDias(hojeDia, -1);
  // 6 semanas de 7 dias, da mais antiga à atual (a atual termina ontem).
  const semanas = [5, 4, 3, 2, 1, 0].map((k) => contar(somarDias(ontem, -7 * k - 6), somarDias(ontem, -7 * k)));
  const vezesAgora = semanas[4] + semanas[5];
  const antesTotal = semanas[0] + semanas[1] + semanas[2] + semanas[3];
  const nivelDe = (alto, medio) => (alto ? NIVEL.ALTO : medio ? NIVEL.MEDIO : null);
  const sinais = [];

  const desdeMatricula = diasEntre(diaEmBrasilia(lead.clienteSince), hojeDia);
  // Com o histórico da catraca mais curto que as 2 semanas, o "não veio" seria
  // falta de dado.
  const historicoCobre = !diaValido(inicioHistorico) || inicioHistorico <= somarDias(ontem, -(NOVO_MINIMO - 1));
  if (historicoCobre && desdeMatricula !== null && desdeMatricula >= NOVO_MINIMO && desdeMatricula <= c.diasNovo) {
    const nivel = nivelDe(vezesAgora <= c.novoAlto, vezesAgora <= c.novoMedio);
    if (nivel) {
      sinais.push({
        nivel,
        tipo: 'novo',
        motivo: `Matriculou há ${desdeMatricula} dias e ${vezesAgora === 0 ? 'não veio' : `veio ${vezes(vezesAgora)}`} nas últimas 2 semanas.`,
        antes: null,
        agora: vezesAgora,
        queda: null,
      });
    }
  }

  // As semanas em que veio o de sempre: a fraca não entra no "vinha" do motivo.
  const boas = semanas.slice(0, 4).filter((n) => n >= c.vinhaSemana);
  const deCostume = boas.length >= SEMANAS_DE_COSTUME;
  const caiu = semanas[4] <= c.caiuSemana && semanas[5] <= c.caiuSemana;
  if (deCostume && caiu && !trancouEntre(contratos, somarDias(ontem, -41), ontem)) {
    sinais.push({
      nivel: NIVEL.ALTO,
      tipo: 'queda',
      motivo: `Vinha ${vezes(Math.round(boas.reduce((t, n) => t + n, 0) / boas.length))} por semana, ${vezesAgora === 0 ? 'não veio' : `veio só ${vezesAgora}`} nas últimas 2 semanas.`,
      // Vezes a cada 2 semanas, antes e agora.
      antes: antesTotal / 2,
      agora: vezesAgora,
      // Conta inteira (antes é a metade do total), arredondada para baixo. Com
      // uma semana fraca no meio, o total de antes pode empatar com o de agora:
      // nunca fica negativa.
      queda: Math.max(0, Math.floor(((antesTotal - 2 * vezesAgora) * 100) / antesTotal)),
    });
  }

  // O sort é estável: no empate fica o primeiro, o aluno novo.
  const vence = sinais.sort((a, b) => PESO[b.nivel] - PESO[a.nivel])[0];
  return vence ? { ...vence, semanas, desde: null } : null;
}

// O motivo como a tela mostra. O do aluno novo ("Matriculou há N dias…") só é
// regravado quando o risco muda, então os dias saem do clienteSince até hoje.
export function motivoNaTela(risco, clienteSince, hojeDia) {
  const motivo = risco?.motivo || '';
  if (risco?.tipo !== 'novo') return motivo;
  const n = diasEntre(diaEmBrasilia(clienteSince), hojeDia);
  return n === null || n < 0 ? motivo : motivo.replace(/^Matriculou há \d+ dias/, `Matriculou há ${n} dias`);
}

// Quando a conta da manhã mediu o risco: "Medido hoje de manhã" ou "Medido em 28/11".
export function medidoTexto(calculadoEm, hojeDia) {
  if (!diaValido(calculadoEm)) return '';
  return calculadoEm === hojeDia ? 'Medido hoje de manhã' : `Medido em ${dataCurta(calculadoEm, hojeDia)}`;
}

// "Risco alto · −67%" ou "Risco médio · aluno novo".
export const riscoTexto = (risco) => {
  const nivel = risco.nivel === 'alto' ? 'Risco alto' : 'Risco médio';
  return risco.tipo === 'novo' ? `${nivel} · aluno novo` : `${nivel} · −${risco.queda}%`;
};
