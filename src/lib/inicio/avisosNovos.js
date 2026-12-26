// As notificações novas do Início e do sino (spec 2026-11-29-inicio, seção 4),
// calculadas do que o app lê. Puro. Cada uma tem um id estável, que o "já li"
// do sino guarda (seenIds), e a data do aviso (`at`) para a ordem.
//   - Parcela vencida: título em aberto com o vencimento antes de hoje (dia de
//     Brasília). O gestor vê as de todos; o consultor, as dos contratos dele
//     (o consultantId do contrato, a regra da carteira do Início) e as avulsas
//     que ele criou (criadoPorId; spec 2026-12-01-financeiro-contas-a-receber).
//     O professor não vê, porque não lê títulos. Some quando a parcela é paga
//     ou cancelada.
//   - Parcela a vencer: a mesma regra, com o vencimento de hoje até daqui a
//     DIAS_A_VENCER dias (Johnny, 24/12/2026).
//   - Contas a pagar (spec 2026-12-03): a conta em aberto que vence hoje e a que
//     já passou do vencimento, só para quem vê as contas. São da academia
//     inteira: não têm dono.
//   - Meta batida: meta do mês que passou do alvo. O consultor recebe também a
//     parte dele batida, com um id próprio (`:parte`). Com níveis (spec
//     2026-11-29-niveis-de-meta, seção 3), um aviso por nível alcançado: o da
//     Meta mantém o id de sempre, e os outros ganham o id do nível.
//   - Aniversário hoje: cliente ativo cujo `birthMonthDay` é o dia de hoje. O
//     gestor vê os de todos; o consultor, os da carteira dele (o consultor do
//     contrato vigente mais recente); o professor, os da turma (o carteiraAt
//     sobre os leads com o professorId dele). Só no dia.
import { donoFiltro, isGestor, soDaAula } from '../acesso.js';
import { nomeDaMeta } from '../metas/metas.js';
import { NIVEL_META, trilhaDe } from '../metas/niveis.js';
import { vigentesMaisRecentesAt } from '../metas/medir.js';
import { carteiraAt } from '../professor/carteira.js';
import { birthIsoOf } from '../aniversario.js';
import { getSafeDateOrNull } from '../dates.js';
import { avisoDaCatraca } from '../catracaIntegration.js';
import { somarDias } from '../financeiro/telaFinanceiro.js';
import { atrasadasDe, estaAberta, ordenarContas, rotuloDaParcela } from '../contasPagar/contas.js';

export const idParcela = (tituloId) => `parcela:${tituloId}`;
// Id próprio: a parcela já lida como "a vencer" volta como aviso novo quando vence.
export const idAVencer = (tituloId) => `a-vencer:${tituloId}`;
export const idMeta = (mes, metaId, parte = false, nivelId = NIVEL_META) =>
  `meta:${mes}:${metaId}${nivelId && nivelId !== NIVEL_META ? `:${nivelId}` : ''}${parte ? ':parte' : ''}`;
// O título do aviso, no Início e no sino: "Supermeta batida: Faturamento".
export const tituloDaMetaBatida = (m) => {
  const nivel = m.nivelNome || 'Meta';
  return m.parte ? `Sua parte da ${nivel} foi batida: ${m.nome}` : `${nivel} batida: ${m.nome}`;
};
export const idAniversario = (leadId, ano) => `aniver:${leadId}:${ano}`;
export const idVendaTrocada = (contratoId) => `venda-trocada:${contratoId}`;

// A venda que o gestor registrou para outra pessoa (spec
// 2026-11-29-responsavel-pela-venda): o antigo responsável recebe, pelos
// contratos que o app já carrega, nos últimos `dias` dias.
export const JANELA_VENDA_TROCADA_DIAS = 30;
export function vendasTrocadas({ contratos, appUser, agora = new Date(), dias = JANELA_VENDA_TROCADA_DIAS }) {
  if (!appUser?.id) return [];
  const desde = agora.getTime() - dias * 86_400_000;
  return (contratos || [])
    .filter((c) => c?.id && c.responsavelTrocado?.deId === appUser.id)
    .map((c) => ({ c, at: getSafeDateOrNull(c.createdAt) }))
    .filter(({ at }) => at && at.getTime() >= desde)
    .sort((a, b) => b.at - a.at)
    .map(({ c, at }) => ({
      id: idVendaTrocada(c.id),
      contratoId: c.id,
      leadId: c.leadId,
      nome: c.leadName || 'Cliente',
      para: c.consultantName || 'outra pessoa',
      motivo: c.responsavelTrocado.motivo || '',
      at,
    }));
}

const diaSeguinte = (iso) => {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(y, m - 1, d + 1);
};

// Quem recebe todas as parcelas que a consulta trouxe, sem recortar pelo dono:
// o Gestor, e quem tem "Só os dele" no Financeiro (a consulta já trouxe só as
// dos leads da pessoa, a mesma regra da tela Financeiro).
export const parcelasSemRecorte = (appUser) => isGestor(appUser) || Boolean(donoFiltro(appUser, 'financeiro'));

// `nomesDosLeads` ({ leadId: nome }) dá o nome da avulsa, que não tem contrato;
// o título não guarda o nome (a regra não aceita), e sem ele fica 'Cliente'.
function parcelasDe({ titulos, contratos, appUser, nomesDosLeads = {} }, cabe, idDe) {
  if (!appUser?.id || soDaAula(appUser)) return [];
  const todas = parcelasSemRecorte(appUser);
  const porId = new Map((contratos || []).map((c) => [c.id, c]));
  return (titulos || [])
    .filter((t) => t?.status === 'aberto' && t.vencimento && cabe(t.vencimento))
    .flatMap((t) => {
      const c = porId.get(t.contratoId);
      const dono = t.contratoId ? c?.consultantId : t.criadoPorId;
      if (!todas && dono !== appUser.id) return [];
      return [{
        id: idDe(t.id),
        tituloId: t.id,
        leadId: t.leadId,
        contratoId: t.contratoId || null,
        nome: (t.contratoId ? c?.leadName : nomesDosLeads[t.leadId]) || 'Cliente',
        rotulo: t.contratoId ? t.rotulo : t.descricao || t.rotulo,
        valorCentavos: t.valorCentavos,
        vencimento: t.vencimento,
        at: diaSeguinte(t.vencimento),
      }];
    });
}
const porVencimento = (a, b) => a.vencimento.localeCompare(b.vencimento);

// As vencidas, da mais nova para a mais antiga.
export const parcelasVencidas = (dados) => parcelasDe(dados, (v) => v < dados.hoje, idParcela).sort((a, b) => porVencimento(b, a));

// As que vencem de hoje até daqui a DIAS_A_VENCER dias, a mais próxima primeiro.
export const DIAS_A_VENCER = 3;
export const limiteAVencer = (hoje) => somarDias(hoje, DIAS_A_VENCER);
export const parcelasAVencer = (dados) => {
  const ate = limiteAVencer(dados.hoje);
  return parcelasDe(dados, (v) => v >= dados.hoje && v <= ate, idAVencer).sort(porVencimento);
};

// As contas da academia que vencem hoje e as atrasadas, a mais antiga primeiro.
// Ids próprios, pela mesma razão das parcelas: lida hoje, a conta que ninguém
// pagou volta amanhã como atrasada.
export function contasParaPagar({ contas, hoje }) {
  const aviso = (id) => (c) => ({
    id: `${id}:${c.id}`,
    contaId: c.id,
    nome: c.descricao,
    rotulo: rotuloDaParcela(c),
    valorCentavos: c.valorCentavos,
    vencimento: c.vencimento,
  });
  return {
    contasAtrasadas: atrasadasDe(contas, hoje).map(aviso('pagar-atrasada')),
    contasDeHoje: ordenarContas((contas || []).filter((c) => estaAberta(c) && c.vencimento === hoje)).map(aviso('pagar-hoje')),
  };
}

// O dia do mês em que o acumulado passou do alvo, quando há acumulado por dia.
function diaQueBateu(feitoPorDia, alvo, mes) {
  const i = (feitoPorDia || []).findIndex((v) => v >= alvo);
  if (i < 0) return null;
  const [y, m] = mes.split('-').map(Number);
  return new Date(y, m - 1, i + 1);
}

// Os níveis batidos de uma medida (meta ou parte); sem a trilha, só a Meta.
const batidosDe = (x) => trilhaDe(x).filter((n) => n.batido);

export function metasBatidas({ medidas, mes, appUser, planos }) {
  if (!appUser?.id || soDaAula(appUser)) return [];
  const aviso = (m, n, parte, at) => ({
    id: idMeta(mes, m.id, parte, n.id), metaId: m.id, nome: nomeDaMeta(m, planos), nivelId: n.id, nivelNome: n.nome, parte, at,
  });
  const daAcademia = (medidas || []).flatMap((m) => batidosDe(m).map((n) => aviso(m, n, false, diaQueBateu(m.porDia, n.alvo, mes))));
  if (isGestor(appUser)) return daAcademia;
  const partes = (medidas || []).flatMap((m) => {
    const p = (m.pessoas || []).find((x) => x.userId === appUser.id);
    return p ? batidosDe(p).map((n) => aviso(m, n, true, null)) : [];
  });
  return [...daAcademia, ...partes];
}

// `leads` são os do dia (a consulta pelo birthMonthDay), `contratos` já
// normalizados, `hoje` o AAAA-MM-DD de Brasília. O professor precisa do
// cadastro dele (`professor`) e dos planos já passados pelo planosDoProfessor.
export function aniversarios({ leads, contratos, appUser, hoje, planos, professor = null }) {
  if (!appUser?.id) return [];
  const [y, m, d] = hoje.split('-').map(Number);
  const agora = new Date(y, m - 1, d, 12);
  const doDia = (leads || []).filter((l) => l?.id && l.birthMonthDay === hoje.slice(5));
  let alvo;
  if (soDaAula(appUser)) {
    if (!professor) return [];
    const daTurma = doDia.filter((l) => l.professorId === professor.id);
    alvo = carteiraAt({ leads: daTurma, contratos, planos, professor, data: agora })
      .filter((x) => x.estado === 'vigente').map((x) => x.lead);
  } else {
    const vigentes = new Map(vigentesMaisRecentesAt(contratos, agora).map((c) => [c.personKey, c]));
    const gestor = isGestor(appUser);
    alvo = doDia.filter((l) => {
      const c = vigentes.get(l.id);
      return Boolean(c) && (gestor || c.consultantId === appUser.id);
    });
  }
  return alvo.map((l) => {
    const nascido = birthIsoOf(l.birthDate);
    return {
      id: idAniversario(l.id, hoje.slice(0, 4)),
      leadId: l.id,
      nome: l.name || 'Cliente',
      idade: nascido ? y - Number(nascido.slice(0, 4)) : null,
      at: new Date(y, m - 1, d),
    };
  });
}

// O aviso de que o programa da catraca parou de mandar passagens, ou de que o log
// chegou num formato que ele não entende. Só o gestor recebe. O id leva o dia
// (src/lib/catracaIntegration.js), então o "já li" vale até a virada.
export function catracaSemSinal({ integracao, appUser, agora = new Date() }) {
  if (!isGestor(appUser)) return [];
  const aviso = avisoDaCatraca({ integracao, agora });
  return aviso ? [aviso] : [];
}
