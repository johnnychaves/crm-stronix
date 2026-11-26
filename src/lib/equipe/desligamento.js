// Para onde vão os alunos do professor que sai (spec
// 2026-11-26-cadastro-da-equipe, "Desligar"). Puro: a api/ (desligar) lê, como
// já lê o carteira.js pelo _npsPublico. O equipeImports.test.js trava os imports.
import { planModalityIds } from '../planos.js';
import { planosDoProfessor } from '../professor/carteira.js';

const ativo = (p) => !!p && p.ativo !== false;

// Cada modalidade do professor e quem pode ficar com os alunos dela: os
// professores ativos que dão a modalidade, fora quem sai.
export function substitutosPossiveis(professor, professores) {
  return (professor?.modalidadeIds || []).map((modalidadeId) => ({
    modalidadeId,
    opcoes: (professores || []).filter((p) => p?.id !== professor.id && ativo(p) && (p.modalidadeIds || []).includes(modalidadeId)),
  }));
}

export function problemaDosSubstitutos({ professor, substitutos, professores }) {
  if (!(professor?.modalidadeIds || []).length) {
    return 'Este professor não tem modalidade no cadastro. Escolha as modalidades na ficha antes de desligar.';
  }
  const escolhas = substitutos && typeof substitutos === 'object' ? substitutos : {};
  for (const { modalidadeId, opcoes } of substitutosPossiveis(professor, professores)) {
    const escolhido = escolhas[modalidadeId];
    if (!escolhido) return 'Escolha quem fica com os alunos de cada modalidade.';
    if (!opcoes.some((p) => p.id === escolhido)) return 'O professor escolhido não está ativo ou não dá essa modalidade.';
  }
  return null;
}

// A modalidade do aluno é a do plano do contrato atual, pela regra do perfil
// do professor (o plano de musculação com outra modalidade, como o Flow e o
// Move, conta como a outra). Sem contrato de nenhuma das modalidades, vale a
// primeira do professor.
export function modalidadeDoAluno({ contrato, planos, modalidades, professor }) {
  const mods = professor?.modalidadeIds || [];
  if (mods.length <= 1) return mods[0] ?? null;
  const plano = planosDoProfessor(planos, modalidades).find((p) => p.id === contrato?.planId);
  const ids = planModalityIds(plano);
  return mods.find((id) => ids.includes(id)) ?? mods[0];
}

export const substitutoDe = (ctx) => ctx.substitutos?.[modalidadeDoAluno(ctx)] ?? null;
