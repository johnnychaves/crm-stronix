// A leitura do Registro geral na ficha: as linhas de stronix_registro mais o
// que veio de antes dele, lido da Linha do tempo (troca de consultor, eventos
// de contrato e do Financeiro). As de antes não têm o valor de antes, a não
// ser quando o próprio texto o traz ("de [A] para [B]", "de 10/12 para 15/12").
// Também os filtros da gaveta, puros.
import { getSafeDateOrNull } from './dates.js';
import { contractEventOf } from './timeline.js';
import { FINANCEIRO_TYPE } from './leads.js';
import { TIPOS_REGISTRO } from './registro.js';

export const CATEGORIAS_DA_GAVETA = Object.freeze([
  { id: 'contrato', nome: 'Contrato', dot: 'bg-brand-600' },
  { id: 'financeiro', nome: 'Financeiro', dot: 'bg-emerald-600' },
  { id: 'responsaveis', nome: 'Responsáveis', dot: 'bg-amber-500' },
  { id: 'acesso', nome: 'Acesso', dot: 'bg-teal-600' },
]);
export const CATEGORIA = Object.fromEntries(CATEGORIAS_DA_GAVETA.map((c) => [c.id, c]));

export const PERIODOS_REGISTRO = Object.freeze([
  { id: 'tudo', nome: 'Todo o período' },
  { id: '30', nome: 'Últimos 30 dias', dias: 30 },
  { id: '90', nome: 'Últimos 90 dias', dias: 90 },
  { id: 'ano', nome: 'Este ano' },
]);

// As linhas gravadas, como a gaveta as usa. A linha que acabou de ser gravada
// chega com `em` null (hora do servidor pendente) e vale como agora.
export function linhasDoRegistro(docs = [], agora = new Date()) {
  return docs.map((d) => ({
    ...d,
    em: getSafeDateOrNull(d.em) || agora,
    pessoa: d.porId || d.porNome || null,
    legado: false,
  }));
}

const DONO_RE = /^Responsável alterado de \[(.*)\] para \[(.*)\]\.?$/;
const KIND_TIPO = {
  matricula: 'contrato_lancado',
  renovacao: 'renovacao_lancada',
  correcao: 'contrato_corrigido',
  trancamento: 'contrato_trancado',
  reativacao: 'contrato_reativado',
  cancelamento: 'contrato_cancelado',
  ativacao: 'contrato_ativado',
};
const FIN = [
  [/^Recebimento desfeito/i, 'recebimento_desfeito'],
  [/^Vencimento .* trocado de/i, 'vencimento_trocado'],
  [/^Renegociação/i, 'parcelas_renegociadas'],
  [/^Cobrança lançada/i, 'cobranca_lancada'],
  [/recebid[oa]:/i, 'parcela_recebida'],
];
const VENC_RE = /trocado de (\d{2}\/\d{2}) para (\d{2}\/\d{2})/;

// Uma interação da Linha do tempo que o Registro geral mostra, ou null.
export function legadoDaInteracao(i) {
  const texto = String(i?.text || '').trim();
  const em = getSafeDateOrNull(i?.createdAt);
  if (!texto || !em) return null;
  const base = { id: `i-${i.id}`, em, porNome: i.consultantName || null, pessoa: i.actorId || i.consultantName || null, texto, legado: true, mudancas: [], linhas: [], motivo: null, dias: null };
  const dono = texto.match(DONO_RE);
  if (dono) {
    return { ...base, tipo: 'consultor_trocado', categoria: 'responsaveis', titulo: TIPOS_REGISTRO.consultor_trocado.titulo, mudancas: [{ rotulo: 'Consultor', antes: dono[1], depois: dono[2] }], texto: null };
  }
  if (i.type === FINANCEIRO_TYPE) {
    const tipo = (FIN.find(([re]) => re.test(texto)) || [])[1] || null;
    const venc = tipo === 'vencimento_trocado' ? texto.match(VENC_RE) : null;
    return {
      ...base,
      tipo,
      categoria: 'financeiro',
      titulo: tipo ? TIPOS_REGISTRO[tipo].titulo : 'Financeiro',
      mudancas: venc ? [{ rotulo: 'Vencimento', antes: venc[1], depois: venc[2] }] : [],
    };
  }
  const ev = contractEventOf(texto);
  if (ev && KIND_TIPO[ev.kind]) {
    const tipo = KIND_TIPO[ev.kind];
    return { ...base, tipo, categoria: 'contrato', titulo: TIPOS_REGISTRO[tipo].titulo, alvo: ev.planName || null };
  }
  return null;
}

// As de antes entram só até a primeira linha gravada deste lead: depois dela,
// toda mudança que o Registro cobre já tem a linha própria, e a interação da
// mesma mudança repetiria o registro.
export function legadoDaLinhaDoTempo(interactions = [], gravadas = []) {
  const primeira = gravadas.reduce((min, r) => (r.em && (!min || r.em < min) ? r.em : min), null);
  return interactions
    .map(legadoDaInteracao)
    .filter((r) => r && (!primeira || r.em < primeira));
}

export function juntarRegistro(gravadas = [], legado = []) {
  return [...gravadas, ...legado].sort((a, b) => b.em - a.em);
}

const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR');

export function filtrarRegistro(lista = [], { cats = [], periodo = 'tudo', pessoa = '', busca = '' } = {}, agora = new Date()) {
  const p = PERIODOS_REGISTRO.find((x) => x.id === periodo);
  const q = semAcento(busca.trim());
  return lista.filter((e) => {
    if (cats.length && !cats.includes(e.categoria)) return false;
    if (pessoa && e.pessoa !== pessoa) return false;
    if (p?.dias && agora - e.em > p.dias * 864e5) return false;
    if (periodo === 'ano' && e.em.getFullYear() !== agora.getFullYear()) return false;
    if (q) {
      const txt = [e.titulo, e.alvo, e.motivo, e.texto, e.porNome,
        ...(e.mudancas || []).flatMap((m) => [m.rotulo, m.antes, m.depois]),
        ...(e.linhas || []).flatMap((l) => [l.rotulo, l.valor])].join(' ');
      if (!semAcento(txt).includes(q)) return false;
    }
    return true;
  });
}

// Quem aparece no registro, para o filtro "Quem fez", na ordem do nome.
export function pessoasDoRegistro(lista = []) {
  const m = new Map();
  for (const e of lista) if (e.pessoa && !m.has(e.pessoa)) m.set(e.pessoa, e.porNome || 'Sem nome');
  return [...m.entries()].map(([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const FUSO = 'America/Sao_Paulo';
const partes = (dt) => Object.fromEntries(new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  .formatToParts(dt).map((p) => [p.type, p.value]));
export const diaMes = (dt) => { const p = partes(dt); return `${p.day}/${p.month}`; };
export const horaMin = (dt) => { const p = partes(dt); return `${p.hour}:${p.minute}`; };
export const mesDe = (dt) => { const p = partes(dt); return `${MESES[Number(p.month) - 1]} de ${p.year}`; };

// A lista em grupos por mês, na ordem em que chega (mais novo primeiro).
export function porMes(lista = []) {
  const grupos = [];
  for (const e of lista) {
    const k = mesDe(e.em);
    const g = grupos[grupos.length - 1];
    if (g && g.k === k) g.itens.push(e); else grupos.push({ k, itens: [e] });
  }
  return grupos;
}

// A planilha do Exportar: uma linha por registro, com o que a gaveta mostra.
export const COLUNAS_DO_CSV = Object.freeze([
  { key: 'data', label: 'Data' },
  { key: 'hora', label: 'Hora' },
  { key: 'tipo', label: 'Tipo' },
  { key: 'titulo', label: 'O que aconteceu' },
  { key: 'alvo', label: 'Sobre' },
  { key: 'mudancas', label: 'Antes e depois' },
  { key: 'detalhes', label: 'Detalhes' },
  { key: 'motivo', label: 'Motivo' },
  { key: 'quem', label: 'Quem fez' },
  { key: 'fonte', label: 'Fonte' },
]);

export function linhasParaCsv(lista = []) {
  return lista.map((e) => {
    const p = partes(e.em);
    return {
      data: `${p.day}/${p.month}/${p.year}`,
      hora: `${p.hour}:${p.minute}`,
      tipo: CATEGORIA[e.categoria]?.nome || '',
      titulo: e.titulo,
      alvo: e.alvo || '',
      mudancas: (e.mudancas || []).map((m) => `${m.rotulo}: ${m.antes} → ${m.depois}`).join(' | '),
      detalhes: [...(e.linhas || []).map((l) => `${l.rotulo}: ${l.valor}`), e.texto].filter(Boolean).join(' | '),
      motivo: e.motivo || '',
      quem: e.porNome || '',
      fonte: e.legado ? 'Linha do tempo (sem o valor de antes)' : 'Registro geral',
    };
  });
}
