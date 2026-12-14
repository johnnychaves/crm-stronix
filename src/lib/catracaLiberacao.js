// A liberação à mão da catraca pelo STRONIX Catraca (Johnny, 14/12/2026: toda a
// recepção libera). O app guarda cada liberação no computador e manda quando há
// internet; o servidor confere aqui o formato. Puro: o app e a api leem daqui.

export const MOTIVOS_DE_LIBERACAO = Object.freeze([
  'O leitor não reconheceu o rosto',
  'Aluno ainda sem rosto cadastrado',
  'Aula experimental ou visitante',
  'Entrega ou prestador de serviço',
  'Outro',
]);

// "Outro" pede a observação.
export const MOTIVO_QUE_PEDE_OBS = 'Outro';

export const LIMITES_DA_LIBERACAO = Object.freeze({ nome: 80, obs: 200, porNome: 60 });

const ID_RE = /^[A-Za-z0-9-]{8,64}$/;
const LEAD_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

const texto = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

// Confere uma liberação. Devolve o problema em texto, ou null quando está boa.
export function problemaDaLiberacao({ leadId, nome, motivo, obs, porNome }) {
  if (!leadId && !texto(nome, LIMITES_DA_LIBERACAO.nome)) return 'Escolha o aluno ou escreva o nome de quem vai passar.';
  if (!MOTIVOS_DE_LIBERACAO.includes(motivo)) return 'Escolha o motivo.';
  if (motivo === MOTIVO_QUE_PEDE_OBS && !texto(obs, LIMITES_DA_LIBERACAO.obs)) return 'Conte numa linha o motivo.';
  if (!texto(porNome, LIMITES_DA_LIBERACAO.porNome)) return 'Diga quem está liberando.';
  return null;
}

// A lista do pedido catraca-liberacoes, ou null se algo estiver fora do formato.
// `lerData` converte o ISO da hora em Date (recusa data no futuro); o servidor
// passa o dataIso de api/_catracaBase.js.
export function lerLiberacoes(lista, { maximo, lerData }) {
  if (!Array.isArray(lista) || lista.length < 1 || lista.length > maximo) return null;
  const vistos = new Set();
  const saida = [];
  for (const item of lista) {
    if (!item || typeof item !== 'object') return null;
    const { id } = item;
    const leadId = item.leadId ?? null;
    if (typeof id !== 'string' || !ID_RE.test(id) || vistos.has(id)) return null;
    if (leadId !== null && (typeof leadId !== 'string' || !LEAD_ID_RE.test(leadId))) return null;
    const em = lerData(item.em);
    if (!em) return null;
    const lib = {
      id,
      leadId,
      nome: leadId ? null : texto(item.nome, LIMITES_DA_LIBERACAO.nome),
      motivo: item.motivo,
      obs: texto(item.obs, LIMITES_DA_LIBERACAO.obs),
      porNome: texto(item.porNome, LIMITES_DA_LIBERACAO.porNome),
      abriu: item.abriu === true,
      em,
    };
    if (problemaDaLiberacao(lib)) return null;
    vistos.add(id);
    saida.push(lib);
  }
  return saida;
}
