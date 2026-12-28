// As listas do cadastro que o lead guarda pelo NOME (origem, objetivo, etiqueta,
// motivo de perda, modalidade e unidade). Como o lead não guarda o id, trocar o
// nome na lista precisa trocar também nos leads. Quem grava é o
// useItensDoCadastro; as telas do Stronilead e da Gestão leem daqui.
import { DORES_PATH, LOSS_REASONS_PATH, MODALITIES_PATH, SOURCES_PATH, TAGS_PATH, UNITS_PATH } from './firebase.js';

const igual = (campo) => ({ leadField: campo, leadOp: '==', usa: (l, nome) => l[campo] === nome, troca: (_l, _de, para) => ({ [campo]: para }) });

export const ITENS_DO_CADASTRO = {
  tags: {
    path: TAGS_PATH, singular: 'etiqueta', genero: 'f',
    leadField: 'tags', leadOp: 'array-contains',
    usa: (l, nome) => Array.isArray(l.tags) && l.tags.includes(nome),
    troca: (l, de, para) => ({ tags: (l.tags || []).map((t) => (t === de ? para : t)) }),
  },
  sources: { path: SOURCES_PATH, singular: 'origem', genero: 'f', ...igual('source') },
  loss: { path: LOSS_REASONS_PATH, singular: 'motivo', genero: 'm', ...igual('lossReason') },
  dores: { path: DORES_PATH, singular: 'dor', genero: 'f', ...igual('dor') },
  // A mesma lista, com o nome que a Gestão dá a ela.
  objetivo: { path: DORES_PATH, singular: 'objetivo', genero: 'm', ...igual('dor') },
  // As duas têm ordem própria, a de quem foi criada. O lead só guarda a da aula
  // ou visita marcada: plano e professor apontam para o id e não entram na conta.
  modalidade: { path: MODALITIES_PATH, singular: 'modalidade', genero: 'f', ordenada: true, aoExcluir: 'Nenhum lead tem aula marcada nela, mas confira antes os planos e os professores que a usam. Não dá para desfazer.', ...igual('appointmentModality') },
  unidade: { path: UNITS_PATH, singular: 'unidade', genero: 'f', ordenada: true, aoExcluir: 'Nenhum lead tem visita marcada nela. Não dá para desfazer.', ...igual('appointmentUnit') },
};

export const oItem = (cfg) => `${cfg.genero === 'f' ? 'a' : 'o'} ${cfg.singular}`;
const feito = (cfg, verbo) => `${cfg.singular[0].toUpperCase()}${cfg.singular.slice(1)} ${verbo}${cfg.genero === 'f' ? 'a' : 'o'}.`;
export const textoDoFeito = { criado: (c) => feito(c, 'criad'), mudado: (c) => feito(c, 'atualizad'), excluido: (c) => feito(c, 'excluíd') };

export const quantosUsam = (cfg, nome, leads) => (leads || []).filter((l) => cfg.usa(l, nome)).length;

// O problema do nome, ou '' quando ele serve.
export function problemaDoNome(cfg, itens, nome, id = null) {
  const limpo = String(nome || '').trim();
  if (!limpo) return `Informe o nome d${oItem(cfg)}.`;
  const outro = (itens || []).find((r) => r.id !== id && (r.name || '').trim().toLowerCase() === limpo.toLowerCase());
  return outro ? `"${outro.name}" já existe.` : '';
}
