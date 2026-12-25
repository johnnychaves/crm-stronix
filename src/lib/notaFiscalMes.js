// As contas da aba Notas fiscais (Financeiro → Notas fiscais): o mês em nota,
// o que precisa de alguém, a lista por dia e os textos de cada linha. Pura: a
// aba só desenha. O mês de uma nota é o do dia em que ela sai (emitirEm), o
// mesmo dia em que o dinheiro entra.
import { STATUS_NOTA as S, ehServico, veioDaNextFit } from './notaFiscal/notas.js';
import { modoDaForma } from './notaFiscal/config.js';
import { ddmm, ddmmaaaa, doRecorte } from './financeiro/telaFinanceiro.js';
import { totalRecebidoCentavos } from './financeiro/titulos.js';
import { ehFit } from './financeiro/fit.js';

// A aba, a coluna da ficha e as leituras só existem na academia que já ligou a
// emissão alguma vez: quem desligou continua vendo o que saiu.
export const temNotaFiscal = (cfg) => Boolean(cfg && (cfg.ligada || cfg.desde));

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const pad = (n) => String(n).padStart(2, '0');

export const mesDoDia = (dia) => String(dia || '').slice(0, 7);
export const nomeDoMes = (mes) => MESES[Number(mes.slice(5, 7)) - 1] || '';
export const mesTexto = (mes) => `${nomeDoMes(mes).replace(/^./, (c) => c.toUpperCase())} de ${mes.slice(0, 4)}`;
export function somarMeses(mes, n) {
  const d = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1 + n, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}
export function janelaDoMes(mes) {
  const fim = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate();
  return { de: `${mes}-01`, ate: `${mes}-${pad(fim)}` };
}

// O grupo de cada situação: é o que a barra, os filtros e a lista usam.
export const GRUPO_DA_NOTA = Object.freeze({
  [S.AUTORIZADA]: 'emitidas',
  [S.PENDENTE]: 'saindo',
  [S.PROCESSANDO]: 'saindo',
  [S.CANCELANDO]: 'saindo',
  [S.AGUARDANDO]: 'voce',
  [S.ERRO]: 'voce',
  [S.AGENDADA]: 'agendadas',
  [S.CANCELADA]: 'canceladas',
  [S.DISPENSADA]: 'canceladas',
});
// A que espera o Emitir mas é de um repasse que ainda não chegou não pede nada
// hoje: conta com as agendadas (o servidor também recusa emitir antes do dia).
const esperaODia = (n, hoje) => n?.status === S.AGUARDANDO && Boolean(hoje) && n.emitirEm > hoje;
export const grupoDaNota = (n, hoje) => (esperaODia(n, hoje) ? 'agendadas' : GRUPO_DA_NOTA[n?.status] || null);

const soma = (lista) => lista.reduce((s, n) => s + (Number(n.valorCentavos) || 0), 0);

// O mês em números. O total é o que deve sair em nota no mês: a cancelada e a
// que não vai sair ficam de fora.
export function resumoDoMes(notas, hoje) {
  const por = { emitidas: [], saindo: [], voce: [], agendadas: [], canceladas: [] };
  for (const n of notas || []) {
    const g = grupoDaNota(n, hoje);
    if (g) por[g].push(n);
  }
  const r = Object.fromEntries(Object.entries(por).map(([k, l]) => [k, { qtd: l.length, centavos: soma(l) }]));
  return { ...r, totalCentavos: r.emitidas.centavos + r.saindo.centavos + r.voce.centavos + r.agendadas.centavos };
}

const ROTULO_SEM_NOTA = { produto: 'Produtos', avulsa: 'Avulsas', nextfit: 'Parcelas da Next Fit', fit: 'STRONIX Fit' };

// O recebido no mês que não leva nota pelo sistema, por motivo, do maior para
// o menor. `recebidos` é [{ motivo: 'forma' | 'produto' | 'avulsa' | 'nextfit' | 'fit', forma, valorCentavos }].
export function semNotaDoMes(recebidos) {
  const mapa = new Map();
  for (const r of recebidos || []) {
    const rotulo = r.motivo === 'forma' ? r.forma : ROTULO_SEM_NOTA[r.motivo];
    mapa.set(rotulo, (mapa.get(rotulo) || 0) + (Number(r.valorCentavos) || 0));
  }
  const partes = [...mapa].map(([rotulo, centavos]) => ({ rotulo, centavos })).filter((p) => p.centavos > 0).sort((a, b) => b.centavos - a.centavos);
  return { partes, centavos: partes.reduce((s, p) => s + p.centavos, 0) };
}

// Os recebidos do mês que não levam nota pelo sistema, com o motivo, a partir
// das parcelas pagas (cliente de teste já de fora). Só o que entrou desde o dia
// em que a emissão foi ligada, e nunca a parcela que tem nota.
export function recebidosSemNota(titulos, { config, notas }) {
  if (!config?.ligada || !config.desde) return [];
  const comNota = new Set((notas || []).flatMap((n) => n.tituloIds || []));
  const fora = [];
  for (const t of titulos || []) {
    const r = t?.recebimento;
    if (!r || !(String(r.data) >= config.desde) || comNota.has(t.id)) continue;
    // A mensalidade do Fit não gera comprovante aqui, então nunca tem nota.
    const motivo = ehFit(t) ? 'fit' : modoDaForma(config, r.forma) === 'nao' ? 'forma'
      : !ehServico(t) ? 'produto'
        : !t.contratoId && !config.avulsas ? 'avulsa'
          : veioDaNextFit(t) ? 'nextfit' : null;
    if (motivo) fora.push({ motivo, forma: r.forma, valorCentavos: totalRecebidoCentavos(r) });
  }
  return fora;
}

// A pílula Consultor nas notas: o vendedor do contrato, como nas parcelas. A
// nota da avulsa não guarda quem lançou, então vale o dono dela.
export function notasDoRecorte(notas, resp, contratosById, users) {
  if (notas == null || !resp?.length) return notas ?? null;
  const idPorUid = new Map((users || []).filter((u) => u.authUid).map((u) => [u.authUid, u.id]));
  const passam = new Set(doRecorte(notas.map((n) => ({ id: n.id, contratoId: n.contratoId, criadoPorId: idPorUid.get(n.donoAuthUid) ?? null })), resp, contratosById).map((n) => n.id));
  return notas.filter((n) => passam.has(n.id));
}

// As notas de uma parcela. Recebida, desfeita e recebida de novo, ela tem as
// notas de cada recebimento: vale a do comprovante mais novo.
const instante = (v) => (typeof v?.toMillis === 'function' ? v.toMillis() : Number(new Date(v ?? 0)) || 0);
export function notasDoTitulo(notas, tituloId) {
  const dele = (notas || []).filter((n) => n.tituloIds?.includes(tituloId));
  if (!dele.length) return [];
  const nova = dele.reduce((a, b) => (instante(b.criadoEm) > instante(a.criadoEm) ? b : a));
  return dele.filter((n) => n.comprovanteId === nova.comprovanteId).sort((a, b) => a.parte - b.parte);
}

// O que o Desfazer do recebimento faz com as notas dele.
export function avisoAoDesfazer(notas, hoje) {
  const saiu = (notas || []).filter((n) => [S.AUTORIZADA, S.PROCESSANDO].includes(n.status)).length;
  const falta = (notas || []).filter((n) => [S.AGUARDANDO, S.AGENDADA, S.PENDENTE, S.ERRO].includes(n.status)).length;
  const partes = [
    saiu ? (saiu === 1 ? 'a nota fiscal emitida é cancelada junto' : `as ${saiu} notas fiscais emitidas são canceladas junto`) : '',
    falta ? (falta === 1 ? 'a nota que ainda não saiu não sai mais' : `as ${falta} que ainda não saíram não saem mais`) : '',
  ].filter(Boolean);
  if (!partes.length) return '';
  const frase = partes.join(', e ');
  const deOutroMes = hoje && (notas || []).some((n) => n.status === S.AUTORIZADA && mesQueSaiu(n) < mesDoDia(hoje));
  return `${frase.charAt(0).toUpperCase()}${frase.slice(1)}.${deOutroMes ? ' Tem nota de um mês que já fechou: fale com o contador antes.' : ''}`;
}

// O contador da STRONIX pede o cancelamento dentro do mês em que a nota saiu
// (23/12/2026). É um aviso: a prefeitura aceita por mais tempo, e quem decide é
// a academia.
export const diaQueSaiu = (n) => {
  const ms = Date.parse(n?.emissor?.autorizadaEm ?? '');
  return Number.isFinite(ms) ? new Date(ms - 3 * 3600000).toISOString().slice(0, 10) : n?.emitirEm;
};
const mesQueSaiu = (n) => mesDoDia(diaQueSaiu(n));
export function avisoDoPrazo(nota, hoje) {
  const mes = mesQueSaiu(nota);
  if (!mes || !hoje) return '';
  if (mes < mesDoDia(hoje)) return `Esta nota saiu em ${nomeDoMes(mes)}, e esse mês já fechou no contador. Fale com ele antes de cancelar.`;
  return `Cancele até ${ddmm(janelaDoMes(mes).ate)}, o último dia do mês em que a nota saiu.`;
}

// O pedido de cancelamento que a prefeitura recusou: a nota segue valendo.
export const cancelamentoRecusado = (n) => (n?.status === S.AUTORIZADA && n.cancelamento?.erro ? String(n.cancelamento.erro) : '');

// O que abre a nota: o PDF e o XML do emissor.
export const pdfDaNota = (n) => n?.emissor?.pdfUrl || n?.emissor?.url || null;
export const xmlDaNota = (n) => n?.emissor?.xmlUrl || null;

// A planilha "Notas para o contador": as emitidas e as canceladas do mês, com
// os links do PDF e do XML. O CPF vai só com o final, como na nota gravada.
export const COLUNAS_DO_CONTADOR = Object.freeze([
  { key: 'numero', label: 'Número' },
  { key: 'dia', label: 'Data' },
  { key: 'tomador', label: 'Tomador' },
  { key: 'cpfFinal', label: 'Final do CPF' },
  { key: 'servico', label: 'Serviço' },
  { key: 'forma', label: 'Forma de pagamento' },
  { key: 'valor', label: 'Valor' },
  { key: 'situacao', label: 'Situação' },
  { key: 'codigo', label: 'Código de verificação' },
  { key: 'pdf', label: 'PDF' },
  { key: 'xml', label: 'XML' },
]);
export function linhasDoContador(notas) {
  return (notas || []).filter((n) => [S.AUTORIZADA, S.CANCELANDO, S.CANCELADA].includes(n.status))
    .sort((a, b) => (Number(a.emissor?.numero) || 0) - (Number(b.emissor?.numero) || 0) || String(a.emitirEm).localeCompare(String(b.emitirEm)))
    .map((n) => ({
      numero: n.emissor?.numero ?? '',
      dia: ddmmaaaa(n.emitirEm),
      tomador: n.tomador?.nome || n.nome || '',
      cpfFinal: n.tomador?.cpfFinal || '',
      servico: n.descricao || '',
      forma: n.forma || '',
      valor: (n.valorCentavos / 100).toFixed(2).replace('.', ','),
      situacao: n.status === S.AUTORIZADA ? 'Emitida' : n.status === S.CANCELADA ? 'Cancelada' : 'Cancelando',
      codigo: n.emissor?.codigoVerificacao || '',
      pdf: pdfDaNota(n) || '',
      xml: xmlDaNota(n) || '',
    }));
}

// As que precisam de alguém: primeiro a que não saiu, depois a que espera o
// Emitir, da mais antiga para a mais nova.
export function precisamDeVoce(notas, hoje) {
  const peso = (n) => (n.status === S.ERRO ? 0 : 1);
  return (notas || []).filter((n) => grupoDaNota(n, hoje) === 'voce')
    .sort((a, b) => peso(a) - peso(b) || String(a.emitirEm).localeCompare(String(b.emitirEm)) || String(a.id).localeCompare(String(b.id)));
}

// O que resolve cada erro. `cadastro` leva à ficha; o resto tenta de novo.
export const pedeCadastro = (nota) => nota?.erro?.tipo === 'cadastro';

// Até onde a aba anda: 24 meses para trás e 11 para a frente (as agendadas do
// cartão em 12x). O screenParams.js usa os mesmos limites.
export const MESES_ATRAS = 24;
export const MESES_A_FRENTE = 11;

export const FILTROS_DAS_NOTAS = Object.freeze([
  { id: 'todas', label: 'Até hoje' },
  { id: 'emitidas', label: 'Emitidas' },
  { id: 'agendadas', label: 'Agendadas' },
  { id: 'canceladas', label: 'Canceladas' },
]);

function rotuloDoDia(dia, hoje) {
  if (dia === hoje) return `Hoje, ${ddmm(dia)}`;
  const [y, m, d] = dia.split('-').map(Number);
  return `${ddmm(dia)}, ${DIAS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}`;
}

// A lista por dia. O que já saiu vem do dia mais novo para o mais antigo; só
// nas agendadas a ordem é a do calendário (a próxima primeiro). As que
// precisam de alguém ficam no bloco de cima, e não se repetem aqui.
export function notasPorDia(notas, { filtro = 'todas', hoje }) {
  const lista = (notas || []).filter((n) => {
    const g = grupoDaNota(n, hoje);
    if (!g || g === 'voce') return false;
    if (filtro === 'todas') return g !== 'agendadas';
    return g === filtro;
  });
  const dias = new Map();
  for (const n of lista) {
    if (!dias.has(n.emitirEm)) dias.set(n.emitirEm, []);
    dias.get(n.emitirEm).push(n);
  }
  const ordem = [...dias.keys()].sort();
  if (filtro !== 'agendadas') ordem.reverse();
  return ordem.map((dia) => ({
    dia,
    rotulo: rotuloDoDia(dia, hoje),
    centavos: soma(dias.get(dia).filter((n) => grupoDaNota(n) !== 'canceladas')),
    notas: dias.get(dia),
  }));
}

// "Clube+ Flow, repasse 4 de 10" e o responsável, quando a nota é dele.
export function detalheDaNota(n) {
  const oque = [n.plano, n.partes > 1 ? `repasse ${n.parte} de ${n.partes}` : n.parcela].filter(Boolean).join(', ');
  return n.tomador?.papel === 'responsavel' ? `${oque} · nota para ${n.tomador.nome}` : oque;
}

const numeroTexto = (n) => (n.emissor?.numero ? `Nº ${Number(n.emissor.numero).toLocaleString('pt-BR')}` : 'Emitida');

// O selo da situação: { texto, tom }.
export function seloDaNota(n, hoje) {
  if (esperaODia(n, hoje)) return { texto: `Emitir em ${ddmm(n.emitirEm)}`, tom: 'depois' };
  switch (n?.status) {
    case S.AUTORIZADA: return { texto: numeroTexto(n), tom: 'ok' };
    case S.PENDENTE:
    case S.PROCESSANDO: return { texto: 'Saindo', tom: 'indo' };
    case S.CANCELANDO: return { texto: 'Cancelando', tom: 'indo' };
    case S.AGENDADA: return { texto: `Sai em ${ddmm(n.emitirEm)}`, tom: 'depois' };
    case S.AGUARDANDO: return { texto: 'Espera você', tom: 'voce' };
    case S.ERRO: return { texto: 'Não saiu', tom: 'voce' };
    case S.CANCELADA: return { texto: `${numeroTexto(n)} cancelada`, tom: 'fora' };
    default: return { texto: 'Não vai sair', tom: 'fora' };
  }
}

// A situação de cada quadrinho da janela Recebimento: uma palavra curta, que
// cabe no quadrinho, e o estado que dá a cor e o ícone.
export function estadoDaNota(n, hoje) {
  if (esperaODia(n, hoje)) return { id: 'agendada', nome: 'Você emite' };
  switch (n?.status) {
    case S.AUTORIZADA: return { id: 'emitida', nome: 'Emitida' };
    case S.PENDENTE:
    case S.PROCESSANDO: return { id: 'saindo', nome: 'Saindo' };
    case S.CANCELANDO: return { id: 'saindo', nome: 'Cancelando' };
    case S.AGENDADA: return { id: 'agendada', nome: 'Agendada' };
    case S.AGUARDANDO: return { id: 'voce', nome: 'Emitir' };
    case S.ERRO: return { id: 'voce', nome: 'Não saiu' };
    case S.CANCELADA: return { id: 'cancelada', nome: 'Cancelada' };
    default: return { id: 'fora', nome: 'Não vai sair' };
  }
}

// O título e a frase de uma nota. O título é o da nota sozinha; no cartão
// parcelado a janela diz "Nota 3 de 12" e usa só a frase.
export function textoDaNota(n, hoje) {
  const recusa = cancelamentoRecusado(n);
  const motivo = n?.cancelamento?.motivo ? `Motivo: ${String(n.cancelamento.motivo).trim().replace(/\.+$/, '')}.` : '';
  switch (n?.status) {
    case S.AUTORIZADA: return {
      titulo: 'Nota fiscal emitida',
      linha: recusa
        ? `A prefeitura não aceitou cancelar, e a nota segue valendo: ${recusa}`
        : `${n.emissor?.numero ? `${numeroTexto(n)}, emitida` : 'Emitida'} em ${ddmmaaaa(diaQueSaiu(n))}.`,
    };
    case S.AGUARDANDO: return esperaODia(n, hoje)
      ? { titulo: 'Nota fiscal marcada', linha: `Você emite em ${ddmmaaaa(n.emitirEm)}, o dia em que a maquininha repassa o dinheiro.` }
      : { titulo: 'Nota fiscal esperando você', linha: `Em ${String(n.forma || '').toLowerCase()}, a nota só sai quando você emite.` };
    case S.ERRO: return { titulo: 'A nota fiscal não saiu', linha: n.erro?.mensagem || 'Tente de novo.' };
    case S.AGENDADA: return { titulo: 'Nota fiscal agendada', linha: `Sai sozinha em ${ddmmaaaa(n.emitirEm)}.` };
    case S.CANCELANDO: return { titulo: 'Cancelando a nota fiscal', linha: 'O pedido já foi. A resposta da prefeitura aparece aqui.' };
    case S.CANCELADA: return { titulo: 'Nota fiscal cancelada', linha: [n.emissor?.numero ? `${numeroTexto(n)}.` : '', motivo].filter(Boolean).join(' ') };
    case S.DISPENSADA: return { titulo: 'Este recebimento ficou sem nota', linha: motivo || 'Esta nota não vai sair.' };
    default: return { titulo: 'A nota fiscal está saindo', linha: 'A prefeitura costuma responder em menos de um minuto.' };
  }
}

// O recebimento no cartão, para a janela Recebimento: as notas em ordem, o
// título e a frase de cima dos quadrinhos.
export function resumoDoCartao(notas, hoje) {
  const lista = [...(notas || [])].sort((a, b) => a.parte - b.parte);
  const total = lista[0]?.partes || lista.length;
  const de = (...ids) => lista.filter((n) => ids.includes(estadoDaNota(n, hoje).id));
  const emitidas = de('emitida').length;
  const agendadas = de('agendada');
  const voce = de('voce').length;
  const fora = de('cancelada', 'fora').length;
  const aMao = agendadas.length > 0 && agendadas[0].status === S.AGUARDANDO;
  const proxima = agendadas.length ? `A próxima ${aMao ? 'espera você' : 'sai'} em ${ddmmaaaa(agendadas[0].emitirEm)}.` : '';
  const precisa = voce ? (voce === 1 ? '1 nota precisa de você.' : `${voce} notas precisam de você.`) : '';

  if (lista.length && agendadas.length === lista.length) {
    return { lista, total, titulo: `${total} notas ${aMao ? 'para você emitir' : 'agendadas'}`, frase: 'Uma por mês, no dia em que a maquininha repassa o dinheiro.' };
  }
  if (lista.length && fora === lista.length) return { lista, total, titulo: 'Sem nota fiscal', frase: `As ${total} notas foram canceladas ou não vão sair.` };
  if (fora && !agendadas.length && !voce && !de('saindo').length) {
    return { lista, total, titulo: 'As notas pararam', frase: `${emitidas === 1 ? '1 nota emitida' : `${emitidas} notas emitidas`}. As outras foram canceladas ou não vão sair.` };
  }
  if (emitidas === total) return { lista, total, titulo: `As ${total} notas saíram`, frase: `A última, em ${ddmmaaaa(diaQueSaiu(lista[lista.length - 1]))}.` };
  return { lista, total, titulo: `${emitidas} de ${total} notas emitidas`, frase: [precisa, proxima].filter(Boolean).join(' ') };
}

// O quadrinho que abre escolhido: a que precisa de alguém, a que está saindo,
// a próxima agendada e, sem nenhuma, a última.
export function notaEmDestaque(lista, hoje) {
  for (const id of ['voce', 'saindo', 'agendada']) {
    const n = (lista || []).find((x) => estadoDaNota(x, hoje).id === id);
    if (n) return n;
  }
  return lista?.[lista.length - 1] ?? null;
}

const MES_CURTO = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const mesCurto = (dia) => MES_CURTO[Number(String(dia).slice(5, 7)) - 1] || '';

// Os motivos do cancelamento. O texto vai ao emissor e ao Registro geral.
export const MOTIVOS_DA_NOTA = Object.freeze([
  { id: 'dados', label: 'Dados errados' },
  { id: 'desistencia', label: 'Aluno desistiu' },
  { id: 'duplicada', label: 'Nota repetida' },
  { id: 'outro', label: 'Outro' },
]);
export function motivoDaNota(escolha, obs) {
  const m = MOTIVOS_DA_NOTA.find((x) => x.id === escolha);
  const extra = String(obs || '').trim();
  if (!m) return '';
  if (m.id === 'outro') return extra;
  return extra ? `${m.label}: ${extra}` : m.label;
}
