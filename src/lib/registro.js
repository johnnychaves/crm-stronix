// Registro geral da ficha (Stronix 2.0). Cada mudança importante no cliente
// vira um documento em stronix_registro, criado no mesmo lote da mudança, com
// quem fez, quando e o antes e o depois. Ninguém edita nem apaga
// (firestore.rules, registroRules.test.js), e o documento fica mesmo quando o
// lead é excluído.
//
// Aqui mora a forma do documento, pura: o texto já sai pronto (datas e valores
// formatados), para o registro não mudar quando a regra de exibição mudar.
// Quem põe no lote é o registroWrites.js.
import { fmtBRL } from './format.js';
import { getSafeDateOrNull } from './dates.js';

export const CATEGORIAS_REGISTRO = Object.freeze(['contrato', 'financeiro', 'responsaveis']);
// O que só o servidor grava (a liberação à mão do STRONIX Catraca): fica fora da
// lista da regra do Firestore, que é a do navegador.
export const CATEGORIAS_DO_SERVIDOR = Object.freeze(['acesso']);

// As chaves do documento, todas sempre presentes (null quando não há). A regra
// do Firestore confere a mesma lista.
export const CHAVES_DO_REGISTRO = Object.freeze([
  'tenantId', 'leadId', 'leadNome', 'categoria', 'tipo', 'titulo', 'alvo',
  'mudancas', 'linhas', 'dias', 'motivo', 'contratoId', 'tituloIds',
  'porId', 'porNome', 'porAuthUid', 'origem', 'em',
]);

export const LIMITES_DO_REGISTRO = Object.freeze({
  titulo: 120, alvo: 200, texto: 200, motivo: 500, itens: 20, tituloIds: 30,
});

// Cada tipo com a categoria e o título da linha. O título é o que a gaveta
// mostra; mudar um título aqui não muda o que já foi gravado.
export const TIPOS_REGISTRO = Object.freeze({
  consultor_trocado: { categoria: 'responsaveis', titulo: 'Consultor responsável trocado' },
  consultor_migrado: { categoria: 'responsaveis', titulo: 'Consultor trocado pela Transferência de carteira' },
  contrato_lancado: { categoria: 'contrato', titulo: 'Contrato lançado' },
  renovacao_lancada: { categoria: 'contrato', titulo: 'Renovação lançada' },
  contrato_corrigido: { categoria: 'contrato', titulo: 'Contrato corrigido' },
  contrato_trancado: { categoria: 'contrato', titulo: 'Contrato trancado' },
  contrato_reativado: { categoria: 'contrato', titulo: 'Contrato reativado' },
  contrato_cancelado: { categoria: 'contrato', titulo: 'Contrato cancelado' },
  renovacao_cancelada: { categoria: 'contrato', titulo: 'Renovação cancelada' },
  contrato_ativado: { categoria: 'contrato', titulo: 'Contrato ativado antes da data' },
  trancamento_marcado: { categoria: 'contrato', titulo: 'Trancamento marcado' },
  trancamento_desmarcado: { categoria: 'contrato', titulo: 'Trancamento desmarcado' },
  trancamento_desfeito: { categoria: 'contrato', titulo: 'Trancamento desfeito' },
  volta_mudada: { categoria: 'contrato', titulo: 'Volta do trancamento mudada' },
  proximo_movido: { categoria: 'contrato', titulo: 'Próximo contrato movido pelo trancamento' },
  contrato_transferido: { categoria: 'contrato', titulo: 'Contrato transferido' },
  contrato_recebido: { categoria: 'contrato', titulo: 'Contrato recebido por transferência' },
  renovacao_automatica: { categoria: 'contrato', titulo: 'Renovação automática mudada' },
  aviso_previo: { categoria: 'contrato', titulo: 'Encerramento programado' },
  aviso_previo_desfeito: { categoria: 'contrato', titulo: 'Encerramento desfeito' },
  dias_dados: { categoria: 'contrato', titulo: 'Validade mudada' },
  parcela_recebida: { categoria: 'financeiro', titulo: 'Parcela recebida' },
  recebimento_desfeito: { categoria: 'financeiro', titulo: 'Recebimento desfeito' },
  pagamento_devolvido: { categoria: 'financeiro', titulo: 'Pagamento devolvido ao aluno' },
  parcela_cancelada: { categoria: 'financeiro', titulo: 'Parcela cancelada' },
  vencimento_trocado: { categoria: 'financeiro', titulo: 'Vencimento da parcela trocado' },
  parcelas_renegociadas: { categoria: 'financeiro', titulo: 'Parcelas renegociadas' },
  cobranca_lancada: { categoria: 'financeiro', titulo: 'Cobrança lançada' },
  parcelas_corrigidas: { categoria: 'financeiro', titulo: 'Parcelas refeitas pela correção do contrato' },
  parcelas_canceladas_contrato: { categoria: 'financeiro', titulo: 'Parcelas canceladas com o contrato' },
  parcelas_adiadas: { categoria: 'financeiro', titulo: 'Vencimentos mudados pelo trancamento' },
  cartao_completado: { categoria: 'financeiro', titulo: 'Autorização e NSU do cartão' },
  nota_cancelada: { categoria: 'financeiro', titulo: 'Cancelamento da nota fiscal' },
  nota_dispensada: { categoria: 'financeiro', titulo: 'Nota fiscal que não vai sair' },
  bloqueio_liberado: { categoria: 'financeiro', titulo: 'Bloqueio por inadimplência liberado' },
  bloqueio_voltou: { categoria: 'financeiro', titulo: 'Bloqueio por inadimplência de volta' },
  catraca_liberada: { categoria: 'acesso', titulo: 'Catraca liberada à mão' },
  comunidade_nome: { categoria: 'acesso', titulo: 'Nome e foto na Comunidade do app' },
});

// O que é do trancamento. O Stronilead (sem o Stronix 2.0) não tranca
// contrato: essas linhas não são gravadas nem mostradas ali (Johnny, 11/12/2026).
export const TIPOS_DO_TRANCAMENTO = Object.freeze([
  'contrato_trancado', 'contrato_reativado', 'trancamento_marcado', 'trancamento_desmarcado',
  'trancamento_desfeito', 'volta_mudada', 'parcelas_adiadas', 'proximo_movido',
]);
export const ehDoTrancamento = (tipo) => TIPOS_DO_TRANCAMENTO.includes(tipo);

const corta = (v, max) => {
  if (v == null) return null;
  const s = String(v).trim();
  if (!s) return null;
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};

// dd/mm/aaaa no fuso de Brasília. Aceita Date, Timestamp, número e texto
// AAAA-MM-DD (o vencimento das parcelas, que não tem hora).
export function dataTexto(v) {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const [a, m, d] = v.split('-');
    return `${d}/${m}/${a}`;
  }
  const dt = getSafeDateOrNull(v);
  if (!dt) return null;
  return dt.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' });
}

export const reaisTexto = (v) => (v == null || !Number.isFinite(Number(v)) ? null : fmtBRL(Number(v)));
export const centavosTexto = (c) => (c == null || !Number.isFinite(Number(c)) ? null : fmtBRL(Number(c) / 100));

const STATUS_TEXTO = { ativo: 'Ativo', trancado: 'Trancado', cancelado: 'Cancelado' };
const statusTexto = (s) => (s ? STATUS_TEXTO[s] || String(s) : null);

// Dias do calendário entre duas datas (fim novo menos fim antigo), em Brasília.
// Null quando falta uma das duas.
export function diasEntre(antes, depois) {
  const a = dataTexto(antes);
  const b = dataTexto(depois);
  if (!a || !b) return null;
  const utc = (t) => { const [d, m, y] = t.split('/').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((utc(b) - utc(a)) / 86400000);
}

export const diasTexto = (n) => (n == null ? null : `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)} ${Math.abs(n) === 1 ? 'dia' : 'dias'}`);

// Uma mudança só entra quando o texto de antes e o de depois diferem.
export function mudanca(rotulo, antes, depois) {
  const a = antes == null ? '—' : String(antes);
  const d = depois == null ? '—' : String(depois);
  if (a === d) return null;
  return { rotulo, antes: a, depois: d };
}

// O que um patch de contrato muda, lido contra o documento de antes. Só as
// chaves que vieram no patch.
const CAMPOS_DO_CONTRATO = [
  ['planName', 'Plano', (v) => v || null],
  ['startsAt', 'Início', dataTexto],
  ['endsAt', 'Fim do contrato', dataTexto],
  ['value', 'Valor', reaisTexto],
  ['status', 'Situação', statusTexto],
  ['voltaDia', 'Volta do trancamento', dataTexto],
  ['trancaMarcadaDia', 'Trancamento marcado para', dataTexto],
];

export function mudancasDoContrato(antes = {}, patch = {}, sufixo = '') {
  const out = [];
  for (const [chave, rotulo, fmt] of CAMPOS_DO_CONTRATO) {
    if (!patch || !(chave in patch)) continue;
    const m = mudanca(`${rotulo}${sufixo}`, fmt((antes || {})[chave]), fmt(patch[chave]));
    if (m) out.push(m);
  }
  return out;
}

// A linha do registro. `tipo` vem de TIPOS_REGISTRO; o resto é o que a mudança
// tem. Sem `porAuthUid` (pessoa sem login vinculado), devolve null: a regra
// recusaria o lote inteiro, e a mudança vale mais que o registro dela.
export function montarRegistro({
  tipo, leadId, leadNome = null, appUser, alvo = null, mudancas = [], linhas = [],
  dias = null, motivo = null, contratoId = null, tituloIds = [],
}) {
  const t = TIPOS_REGISTRO[tipo];
  if (!t) throw new Error(`Tipo de registro desconhecido: ${tipo}`);
  if (!leadId || !appUser?.authUid) return null;
  const L = LIMITES_DO_REGISTRO;
  const item = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, corta(v, L.texto) ?? '—']));
  return {
    leadId: String(leadId),
    leadNome: corta(leadNome, L.alvo),
    categoria: t.categoria,
    tipo,
    titulo: t.titulo,
    alvo: corta(alvo, L.alvo),
    mudancas: (mudancas || []).filter(Boolean).slice(0, L.itens).map(item),
    linhas: (linhas || []).filter((l) => l && l.valor != null && l.valor !== '').slice(0, L.itens).map(item),
    dias: Number.isInteger(dias) ? dias : null,
    motivo: corta(motivo, L.motivo),
    contratoId: contratoId ? String(contratoId) : null,
    tituloIds: (tituloIds || []).filter(Boolean).map(String).slice(0, L.tituloIds),
    porId: appUser.id ?? null,
    porNome: corta(appUser.name, L.alvo),
    porAuthUid: appUser.authUid,
    origem: 'tela',
  };
}

// O tipo do desfecho de contrato que passa pelo commitContractPatch.
export const ACOES_DE_CONTRATO = Object.freeze({
  corrigir: 'contrato_corrigido',
  trancar: 'contrato_trancado',
  reativar: 'contrato_reativado',
  cancelar: 'contrato_cancelado',
  cancelarRenovacao: 'renovacao_cancelada',
  ativar: 'contrato_ativado',
  marcarTrancamento: 'trancamento_marcado',
  desmarcarTrancamento: 'trancamento_desmarcado',
  desfazerTrancamento: 'trancamento_desfeito',
  mudarVolta: 'volta_mudada',
  darDias: 'dias_dados',
  moverProximo: 'proximo_movido',
});

// A linha de um desfecho de contrato: as mudanças do contrato e as do contrato
// ligado (o renovado que encurta, o anterior do Ativar agora), e quantos dias o
// fim andou.
export function registroDoContrato({
  acao, lead, appUser, contract, contractPatch, linkedContract = null, linkedContractPatch = null, motivo = null,
}) {
  const tipo = ACOES_DE_CONTRATO[acao];
  if (!tipo) return null;
  const mudancas = [
    ...mudancasDoContrato(contract, contractPatch),
    ...(linkedContractPatch ? mudancasDoContrato(linkedContract, linkedContractPatch, ' (contrato ligado)') : []),
  ];
  const dias = contractPatch && 'endsAt' in contractPatch ? diasEntre(contract?.endsAt, contractPatch.endsAt) : null;
  return montarRegistro({
    tipo,
    leadId: lead?.id,
    leadNome: lead?.name,
    appUser,
    alvo: contract?.planName || lead?.currentPlanName || null,
    mudancas,
    dias: dias || null,
    motivo,
    contratoId: contract?.id || null,
  });
}

// As parcelas que um desfecho de contrato mexe no mesmo lote: o Corrigir
// (valor novo, canceladas, a "Diferença do contrato") e o Cancelar (as em
// aberto canceladas junto). `parcelas` são os títulos que a tela tinha, para
// dar rótulo, valor e vencimento às canceladas; sem eles, só a contagem.
export function registroDasParcelasDoContrato({
  tipo, lead, appUser, contratoId = null, alvo = null,
  corrigidas = [], canceladas = [], nova = null, parcelas = [],
}) {
  const porId = new Map((parcelas || []).filter(Boolean).map((t) => [t.id, t]));
  const nome = (t) => [t?.rotulo, t?.vencimento ? `vence ${dataTexto(t.vencimento)}` : null].filter(Boolean).join(', ') || 'Parcela';
  const mudancas = (corrigidas || []).map((t) => mudanca(`${nome(t)}`, centavosTexto(t.de), centavosTexto(t.para)));
  const linhas = [];
  for (const id of canceladas || []) {
    const t = porId.get(id);
    linhas.push({ rotulo: t ? `Cancelada: ${nome(t)}` : 'Cancelada', valor: t ? centavosTexto(t.valorCentavos) : '1 parcela' });
  }
  if (nova) {
    linhas.push({ rotulo: `Nova: ${nova.rotulo || 'Diferença do contrato'}`, valor: [centavosTexto(nova.valorCentavos), nova.vencimento ? `vence ${dataTexto(nova.vencimento)}` : null].filter(Boolean).join(', ') });
  }
  if (!mudancas.filter(Boolean).length && !linhas.length) return null;
  return montarRegistro({
    tipo, leadId: lead?.id, leadNome: lead?.name, appUser, alvo,
    mudancas, linhas, contratoId,
    tituloIds: [...(corrigidas || []).map((t) => t.id), ...(canceladas || [])],
  });
}

// As parcelas que o trancamento adiou ou devolveu no mesmo lote: o vencimento
// de antes e o novo de cada uma.
export function registroDasParcelasAdiadas({ lead, appUser, contratoId = null, alvo = null, adiadas = [], parcelas = [] }) {
  if (!(adiadas || []).length) return null;
  const porId = new Map((parcelas || []).filter(Boolean).map((t) => [t.id, t]));
  return montarRegistro({
    tipo: 'parcelas_adiadas', leadId: lead?.id, leadNome: lead?.name, appUser, alvo,
    mudancas: adiadas.map((t) => mudanca(`Vencimento: ${porId.get(t.id)?.rotulo || 'Parcela'}`, dataTexto(t.de), dataTexto(t.para))),
    contratoId,
    tituloIds: adiadas.map((t) => t.id),
  });
}

// A venda e a renovação (commitMatricula): o contrato novo, as parcelas que
// nasceram com ele, a troca de responsável pela venda e o fim do contrato
// renovado quando a renovação o encurta.
export function registroDaVenda({
  lead, appUser, contract = {}, contratoId, renovacao = false,
  previousContract = null, previousPatch = null, titulos = [],
}) {
  const inicio = dataTexto(contract.startsAt);
  const fim = dataTexto(contract.endsAt);
  const totalParcelas = (titulos || []).reduce((s, t) => s + (Number(t.valorCentavos) || 0), 0);
  const troca = contract.responsavelTrocado || null;
  const mudancas = [
    troca ? mudanca('Responsável pela venda', troca.deNome || '—', contract.consultantName || '—') : null,
    previousPatch && 'endsAt' in previousPatch ? mudanca('Fim do contrato renovado', dataTexto(previousContract?.endsAt), dataTexto(previousPatch.endsAt)) : null,
  ];
  return montarRegistro({
    tipo: renovacao ? 'renovacao_lancada' : 'contrato_lancado',
    leadId: lead?.id,
    leadNome: lead?.name,
    appUser,
    alvo: contract.planName || null,
    mudancas,
    linhas: [
      { rotulo: 'Valor', valor: reaisTexto(contract.value) },
      { rotulo: 'Vigência', valor: inicio && fim ? `${inicio} a ${fim}` : inicio },
      { rotulo: 'Responsável pela venda', valor: troca ? null : contract.consultantName || null },
      { rotulo: 'Parcelas', valor: titulos?.length ? `${titulos.length} ${titulos.length === 1 ? 'parcela' : 'parcelas'}, ${centavosTexto(totalParcelas)}` : null },
    ],
    motivo: troca?.motivo || null,
    contratoId,
  });
}

// A troca do consultor responsável. `via` diz se foi na ficha ou no Migrar
// leads; `parcelas` é quantas parcelas acompanharam o dono.
export function registroDoConsultor({ lead, appUser, deNome, paraNome, via = 'ficha', parcelas = 0 }) {
  return montarRegistro({
    tipo: via === 'migrar' ? 'consultor_migrado' : 'consultor_trocado',
    leadId: lead?.id,
    leadNome: lead?.name,
    appUser,
    mudancas: [mudanca('Consultor', deNome || 'Sem responsável', paraNome || 'Sem responsável')],
    linhas: [{ rotulo: 'Parcelas que mudaram de dono', valor: parcelas > 0 ? String(parcelas) : null }],
  });
}

// O nome de uma parcela na linha: o rótulo e, na avulsa, a descrição.
export const nomeDaParcela = (t = {}) => (t.contratoId ? t.rotulo : [t.rotulo, t.descricao].filter(Boolean).join(' · ')) || 'Parcela';

// Uma ação numa parcela (receber, desfazer, cancelar, trocar o vencimento,
// renegociar, lançar). O lead vem da tela; sem ele, o da parcela.
export function registroDaParcela({
  tipo, lead = null, appUser, titulo = {}, alvo = null, mudancas = [], linhas = [], motivo = null, tituloIds = [],
}) {
  return montarRegistro({
    tipo,
    leadId: lead?.id || titulo.leadId,
    leadNome: lead?.name || null,
    appUser,
    alvo: alvo || nomeDaParcela(titulo),
    mudancas,
    linhas,
    motivo,
    contratoId: titulo.contratoId || null,
    tituloIds: tituloIds.length ? tituloIds : [titulo.id],
  });
}

const formaTexto = (forma, vezes) => (forma ? (vezes > 1 ? `${forma} em ${vezes}x` : forma) : null);

// O Receber: um ou vários títulos de uma vez. `itens` traz, de cada título, o
// rótulo, o pago, o acréscimo e o que ficou de restante.
export function registroDoRecebimento({
  lead, appUser, itens = [], forma, vezesCartao = null, data, vencimentoRestante = null, dispensa = null, comprovante = null,
  bandeira = null, autorizacao = null, nsu = null,
}) {
  if (!itens.length) return null;
  const pago = itens.reduce((s, i) => s + (i.pagoCentavos || 0), 0);
  const acrescimo = itens.reduce((s, i) => s + (i.acrescimoCentavos || 0), 0);
  const restante = itens.reduce((s, i) => s + (i.restanteCentavos || 0), 0);
  return registroDaParcela({
    tipo: 'parcela_recebida',
    lead,
    appUser,
    titulo: itens[0].titulo,
    alvo: itens.map((i) => nomeDaParcela(i.titulo)).join(', '),
    linhas: [
      { rotulo: 'Valor', valor: centavosTexto(pago) },
      { rotulo: 'Multa e juros', valor: acrescimo > 0 ? centavosTexto(acrescimo) : null },
      { rotulo: 'Forma', valor: formaTexto(forma, vezesCartao) },
      { rotulo: 'Bandeira', valor: bandeira || null },
      { rotulo: 'Autorização', valor: autorizacao || null },
      { rotulo: 'NSU', valor: nsu || null },
      { rotulo: 'Data do pagamento', valor: dataTexto(data) },
      { rotulo: 'Restante', valor: restante > 0 ? [centavosTexto(restante), vencimentoRestante ? `vence ${dataTexto(vencimentoRestante)}` : null].filter(Boolean).join(', ') : null },
      { rotulo: 'Comprovante', valor: comprovante || null },
    ],
    motivo: dispensa ? `Multa e juros dispensados: ${dispensa}` : null,
    tituloIds: itens.map((i) => i.titulo.id),
  });
}
