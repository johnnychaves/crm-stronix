// O risco de abandono de cada cliente, pelo resumo da presença do lead
// (lead.presenca.dias, os últimos 49 dias). Puro: a conta diária
// (planoDiario.js) chama e grava o resultado em lead.risco.
// Spec: docs/superpowers/specs/2026-12-01-risco-de-abandono-design.md (seção 1).
//
// Dois sinais, cada um em Alto ou Médio, sempre com o motivo escrito:
// - frequência caindo: as vezes nas últimas 2 semanas (hoje e os 13 dias
//   antes) contra a média de 2 semanas nas 4 semanas anteriores, para quem
//   vinha ao menos `baseMinima` vezes a cada 2 semanas;
// - aluno novo sem ritmo: primeira matrícula (clienteSince) entre 14 e
//   `diasNovo` dias atrás, com poucas vezes nas últimas 2 semanas.
// Vale o nível mais alto; no empate, o aluno novo. Só entra quem tem contrato
// ativo ou a vencer e não é faltoso: o risco é de quem ainda vem.
import { situacaoDoContrato } from './urgente.js';
import { diaEmBrasilia, diaValido, diasEntre, somarDias } from './dias.js';

export const RISCO_PADRAO = Object.freeze({
  quedaAlto: 50, quedaMedio: 30, baseMinima: 4, diasNovo: 60, novoAlto: 0, novoMedio: 1, tarefaMedio: false,
});

// O STATUS.FALTANDO do planoImportacao.js, sem importar o plano: o
// configFaltosos.js importa este arquivo, e o plano importa o configFaltosos.js.
const FALTANDO = 'faltando';
const NIVEL = Object.freeze({ ALTO: 'alto', MEDIO: 'medio' });
const PESO = { [NIVEL.ALTO]: 2, [NIVEL.MEDIO]: 1 };
// Antes disso a matrícula não tem 2 semanas para medir.
const NOVO_MINIMO = 14;

// Inteiro dentro do limite (número em texto vale, como a janela do urgente),
// senão null.
function inteiro(raw, min, max) {
  const n = typeof raw === 'number' ? raw : (typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

// stronix_config/faltosos.risco por cima dos padrões, campo a campo. Campo
// fora do limite volta ao padrão; par com a ordem quebrada (médio igual ou
// acima do alto) volta inteiro ao padrão.
export function normalizarRisco(raw) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const p = RISCO_PADRAO;
  let quedaAlto = inteiro(d.quedaAlto, 10, 100) ?? p.quedaAlto;
  let quedaMedio = inteiro(d.quedaMedio, 10, 100) ?? p.quedaMedio;
  if (quedaMedio >= quedaAlto) ({ quedaAlto, quedaMedio } = p);
  let novoAlto = inteiro(d.novoAlto, 0, 10) ?? p.novoAlto;
  let novoMedio = inteiro(d.novoMedio, 0, 10) ?? p.novoMedio;
  if (novoAlto >= novoMedio) ({ novoAlto, novoMedio } = p);
  return {
    quedaAlto,
    quedaMedio,
    baseMinima: inteiro(d.baseMinima, 1, 20) ?? p.baseMinima,
    diasNovo: inteiro(d.diasNovo, NOVO_MINIMO, 180) ?? p.diasNovo,
    novoAlto,
    novoMedio,
    tarefaMedio: typeof d.tarefaMedio === 'boolean' ? d.tarefaMedio : p.tarefaMedio,
  };
}

const vezes = (n) => `${String(n).replace('.', ',')} ${n === 1 ? 'vez' : 'vezes'}`;

// Entrada: o lead (com presenca, clienteSince e o resumo do contrato), o estado
// dele em stronix_faltosos (ou null), hoje ('AAAA-MM-DD' de Brasília), o
// instante da conta, a configuração do risco (crua ou normalizada) e o primeiro
// dia do histórico da catraca (ou null). Devolve null ou
// { nivel, tipo, motivo, antes, agora, queda, semanas, desde: null }; o
// `desde` é preenchido pela conta diária.
export function riscoDe({ lead, estado = null, hojeDia, agora, config, inicioHistorico = null }) {
  if (!lead || !diaValido(hojeDia) || estado?.status === FALTANDO) return null;
  if (situacaoDoContrato(lead, agora) !== 'ativo') return null;
  const c = normalizarRisco(config);
  const dias = new Set((Array.isArray(lead.presenca?.dias) ? lead.presenca.dias : []).filter(diaValido));
  const contar = (de, ate) => [...dias].filter((d) => d >= de && d <= ate).length;
  // 6 semanas de 7 dias, da mais antiga à atual (a atual termina hoje).
  const semanas = [5, 4, 3, 2, 1, 0].map((k) => contar(somarDias(hojeDia, -7 * k - 6), somarDias(hojeDia, -7 * k)));
  const vezesAgora = semanas[4] + semanas[5];
  const antesTotal = semanas[0] + semanas[1] + semanas[2] + semanas[3];
  const nivelDe = (alto, medio) => (alto ? NIVEL.ALTO : medio ? NIVEL.MEDIO : null);
  const sinais = [];

  const desdeMatricula = diasEntre(diaEmBrasilia(lead.clienteSince), hojeDia);
  // Com o histórico da catraca mais curto que as 2 semanas, o "não veio" seria
  // falta de dado.
  const historicoCobre = !diaValido(inicioHistorico) || inicioHistorico <= somarDias(hojeDia, -(NOVO_MINIMO - 1));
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

  const antes = antesTotal / 2;
  if (antes >= c.baseMinima) {
    // Conta inteira (antes é a metade do total), arredondada para baixo.
    const queda = Math.floor(((antesTotal - 2 * vezesAgora) * 100) / antesTotal);
    const nivel = nivelDe(queda >= c.quedaAlto, queda >= c.quedaMedio);
    if (nivel) {
      sinais.push({
        nivel,
        tipo: 'queda',
        motivo: `Vinha ${vezes(antes)} a cada 2 semanas, ${vezesAgora === 0 ? 'não veio' : `veio ${vezesAgora}`} nas últimas 2.`,
        antes,
        agora: vezesAgora,
        queda,
      });
    }
  }

  // O sort é estável: no empate fica o primeiro, o aluno novo.
  const vence = sinais.sort((a, b) => PESO[b.nivel] - PESO[a.nivel])[0];
  return vence ? { ...vence, semanas, desde: null } : null;
}
