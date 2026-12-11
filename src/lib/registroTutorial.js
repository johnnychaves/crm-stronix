// O tutorial em balões do Registro geral (pedido do Johnny em 11/12/2026:
// "igual como é feito no STRONIX Coach"). Abre sozinho na primeira vez que a
// pessoa abre a gaveta, e o "Como usar" mostra de novo.
//
// A marca de "já viu" mora no mesmo mapa das outras apresentações
// (introsDismissed, no cadastro da própria pessoa), gravada pelo dismissIntro
// (src/lib/rotinasWrites.js). O appUser é montado no login e não acompanha o
// cadastro, e a gaveta remonta a cada ficha: por isso a marca também fica na
// memória da sessão.
import { INTROS_DISMISSED_FIELD } from './rotinasIntro.js';

export const REGISTRO_TUTORIAL_ID = 'registro-geral';

const vistosNaSessao = new Set();

export const registroTutorialVisto = (user) =>
  user?.[INTROS_DISMISSED_FIELD]?.[REGISTRO_TUTORIAL_ID] === true || vistosNaSessao.has(user?.id || '');

export const marcarTutorialVistoNaSessao = (user) => { vistosNaSessao.add(user?.id || ''); };

// Os passos, cada um com o que acende (`alvos`, o data-tutorial na gaveta).
// `gestao`: a academia tem o Stronix 2.0 (lá o registro também tem as
// parcelas). `temRegistro`: o cliente tem algum registro (sem nenhum, a busca
// e os filtros não aparecem). `temLinha`: a lista mostra ao menos uma linha.
// `podeExportar`: a pessoa vê o Exportar.
export function passosDoRegistro({ gestao = false, temRegistro = true, temLinha = true, podeExportar = false } = {}) {
  const oQue = gestao ? 'contrato, nas parcelas e no consultor' : 'contrato e no consultor';
  return [
    {
      id: 'inicio',
      titulo: 'Registro geral',
      texto: `Aqui fica tudo o que mudou no ${oQue} deste cliente: quem fez, quando, e como estava antes.`,
    },
    temRegistro && {
      id: 'busca',
      titulo: 'Busque o que procura',
      texto: 'Digite um plano, um valor ou um motivo, e a lista mostra só o que bate.',
      alvos: ['registro-busca'],
    },
    temRegistro && {
      id: 'filtros',
      titulo: 'Filtre a lista',
      texto: 'Escolha o tipo de mudança, o período e quem fez.',
      alvos: ['registro-filtros'],
    },
    temRegistro && temLinha && {
      id: 'linha',
      titulo: 'Uma linha por mudança',
      texto: 'Cada linha diz o que mudou, com o antes e o depois. Clique nela para ver quem fez, a hora e o motivo.',
      alvos: ['registro-linha'],
    },
    {
      id: 'cadeado',
      titulo: 'Ninguém edita nem apaga',
      texto: 'Nem o gestor. O registro fica guardado mesmo se o cliente for excluído.',
      alvos: ['registro-cadeado'],
    },
    temRegistro && temLinha && podeExportar && {
      id: 'exportar',
      titulo: 'Leve para a planilha',
      texto: 'O Exportar baixa a lista com os filtros que estiverem ligados.',
      alvos: ['registro-exportar'],
    },
  ].filter(Boolean);
}
