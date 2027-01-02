// Tudo o que a Comunidade lê e grava no Firestore, pelo servidor. É o arquivo que
// troca na migração para o Supabase. As contas moram em src/lib/comunidade/.
//
// O app abre a Comunidade muitas vezes por dia, e a conta passa por centenas de
// alunos. Por isso o resultado fica guardado em stronix_comunidade_estado, que não
// tem regra no firestore.rules (só o servidor lê e grava), em cinco documentos:
// - clientes: quem é cliente com contrato valendo, o nome que aparece e a versão
//   da foto (6 horas);
// - base-AAAA-MM: as semanas seguidas até o mês começar e o total dos meses (1 vez);
// - retrato-AAAA-MM: a soma do mês, o ranking, o mural e a semana dos times (15 minutos);
// - times-AAAA-MM-DD: o time de cada aluno e a semana normal de cada time (1 vez,
//   na segunda-feira que dá o nome ao documento);
// - metas: os dias por semana de cada aluno, que vêm do Coach (1 vez por dia).
// O conteúdo vai como texto (JSON) num campo só, para o Firestore não criar um
// índice para cada aluno.
import crypto from 'node:crypto';
import { adminDb, admin } from './_firebaseAdmin.js';
import { colecaoDaAcademia } from './_catracaBase.js';
import { nomeCurto } from './_coachAgendaRegras.js';
import { fotoDe } from './_coachAlunos.js';
import { CAMPOS_DO_CONTRATO } from './_coachMetaDados.js';
import { birthIsoOf } from '../src/lib/aniversario.js';
import { ehTeste } from '../src/lib/clienteTeste.js';
import { temContrato } from '../src/lib/clube/pontos.js';
import { CONFIG_COMUNIDADE_ID, configDaComunidade, somarMes } from '../src/lib/comunidade/config.js';
import { baseDoAluno, mesesDaBase, montarRetrato, motivoSemNome, segundaDe } from '../src/lib/comunidade/contas.js';
import { abrirSemana, contarSemana, SEMANAS_DO_TURNO } from '../src/lib/comunidade/times.js';
import { somarDias } from '../src/lib/faltosos/dias.js';

const COL = Object.freeze({
  CONFIG: 'stronix_config',
  ESTADO: 'stronix_comunidade_estado',
  LEADS: 'stronix_leads',
  PRESENCAS: 'stronix_presencas',
  REGISTRO: 'stronix_registro',
});
const MIN = 60 * 1000;
// A forma do que fica guardado. Mudou a forma, sobe o número: o que uma versão
// antiga guardou deixa de valer na hora.
const FORMA = 3;
export const VALIDADE = Object.freeze({ clientes: 6 * 60 * MIN, retrato: 15 * MIN });

const col = (t, nome) => colecaoDaAcademia(t, nome);
const doSnap = (snap) => (snap?.exists ? { id: snap.id, ...snap.data() } : null);

export const lerConfigDaComunidade = async (t) => configDaComunidade(doSnap(await col(t, COL.CONFIG).doc(CONFIG_COMUNIDADE_ID).get()));
export const lerLead = async (t, leadId) => doSnap(await col(t, COL.LEADS).doc(leadId).get());

async function lerGuardado(t, id) {
  const d = doSnap(await col(t, COL.ESTADO).doc(id).get());
  return d ? { em: d.em, dia: d.dia, forma: d.forma, dados: JSON.parse(d.dados) } : null;
}
async function guardar(t, id, { agora, dia, dados }) {
  await col(t, COL.ESTADO).doc(id).set({ em: agora.getTime(), dia, forma: FORMA, dados: JSON.stringify(dados) });
  return dados;
}
const novo = (g, { agora, dia, validade }) => g?.forma === FORMA && g.dia === dia && agora.getTime() - g.em < validade;

// Do dia para a hora de chegada: { '2027-01-14': '07:10' }.
const horasDe = (dias, mes) => Object.fromEntries(Object.entries(dias ?? {}).filter(([d]) => !mes || d.slice(0, 7) === mes).map(([d, i]) => [d, i?.hora ?? null]));

const mesesEntre = (de, ate) => {
  const lista = [];
  for (let m = de.slice(0, 7); m <= ate.slice(0, 7); m = somarMes(m, 1)) lista.push(m);
  return lista;
};
// As presenças de uma pessoa de um dia até hoje, sempre lidas na hora.
export async function lerHorasDoAluno(t, leadId, { de, hoje }) {
  const docs = await Promise.all(mesesEntre(de, hoje).map(async (mes) => horasDe(doSnap(await col(t, COL.PRESENCAS).doc(`${leadId}_${mes}`).get())?.dias, mes)));
  return Object.fromEntries(docs.flatMap(Object.entries).filter(([d]) => d >= de && d <= hoje));
}

const lerIdsDeTeste = async (t) => new Set((await col(t, COL.LEADS).where('teste', '==', true).get()).docs.map((d) => d.id));

async function lerPresencas(t, mes, deTeste) {
  const snap = await col(t, COL.PRESENCAS).where('mes', '==', mes).get();
  return snap.docs.map((d) => d.data())
    .filter((p) => p.leadId && !deTeste.has(p.leadId))
    .map((p) => ({ leadId: p.leadId, dias: Object.keys(p.dias ?? {}), horas: horasDe(p.dias, mes) }));
}

// Só o que a conta usa. Nada de telefone nem CPF.
const CAMPOS_DO_LEAD = ['name', 'photoUrl', 'teste', 'isMinor', 'birthDate', 'comunidadeSemNome', 'comunidadeResponsavelOk', ...CAMPOS_DO_CONTRATO];
export const motivoDoLead = (lead, hoje) => motivoSemNome({ ...lead, nascimento: birthIsoOf(lead?.birthDate) }, hoje);

// O cliente de teste fica fora das contas e das listas, mas a equipe precisa testar a dupla
// com ele: ele tem o próprio nome e aparece só para quem é a dupla dele ou recebeu o convite.
export const nomeDoTeste = (lead, { agora, hoje }) => (
  ehTeste(lead) && lead.lifecycleBucket === 'cliente' && temContrato(lead, agora) && !motivoDoLead(lead, hoje) ? nomeCurto(lead.name) || null : null
);

// Muda quando a foto muda. É só isso que fica guardado: o endereço, não.
export const versaoDaFoto = (url) => crypto.createHash('sha256').update(url).digest('hex').slice(0, 8);

async function lerClientes(t, { agora, hoje }) {
  const g = await lerGuardado(t, 'clientes');
  if (novo(g, { agora, dia: hoje, validade: VALIDADE.clientes })) return g.dados;
  const snap = await col(t, COL.LEADS).where('lifecycleBucket', '==', 'cliente').select(...CAMPOS_DO_LEAD).get();
  const alunos = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .filter((l) => !ehTeste(l) && temContrato(l, agora))
    .map((l) => {
      const motivo = motivoDoLead(l, hoje);
      if (motivo) return { id: l.id, nome: null, motivo, inteiro: l.name ?? '' };
      const nome = nomeCurto(l.name) || null;
      const foto = nome && fotoDe(l);
      return { id: l.id, nome, ...(foto ? { foto: versaoDaFoto(foto) } : {}) };
    });
  return guardar(t, 'clientes', { agora, dia: hoje, dados: alunos });
}

export async function lerBase(t, mes, { agora, hoje }) {
  const g = await lerGuardado(t, `base-${mes}`);
  if (g) return g.dados;
  const deTeste = await lerIdsDeTeste(t);
  const meses = mesesDaBase(mes);
  const listas = await Promise.all(meses.map((m) => lerPresencas(t, m, deTeste)));
  const diasDe = new Map();
  for (const { leadId, dias } of listas.flat()) diasDe.set(leadId, [...(diasDe.get(leadId) ?? []), ...dias]);
  const alunos = {};
  for (const [id, dias] of diasDe) {
    const b = baseDoAluno(dias, mes);
    if (b.seguidas || b.cauda.length) alunos[id] = b;
  }
  const totais = meses.map((m, i) => ({ mes: m, total: listas[i].reduce((s, p) => s + p.dias.length, 0) })).filter((x) => x.total);
  return guardar(t, `base-${mes}`, { agora, dia: hoje, dados: { alunos, totais } });
}

// As presenças de cada aluno de agora, juntas de um mês para o outro.
function juntarHoras(alunos, listas) {
  const de = new Map(alunos.map((a) => [a.id, {}]));
  for (const { leadId, horas } of listas.flat()) if (de.has(leadId)) Object.assign(de.get(leadId), horas);
  return [...de].map(([id, horas]) => ({ id, horas }));
}

export async function lerAberturaDaSemana(t, { agora, hoje }) {
  const seg = segundaDe(hoje);
  const g = await lerGuardado(t, `times-${seg}`);
  if (g?.forma === FORMA) return g.dados;
  const [alunos, deTeste] = await Promise.all([lerClientes(t, { agora, hoje }), lerIdsDeTeste(t)]);
  const meses = mesesEntre(somarDias(seg, -7 * SEMANAS_DO_TURNO), somarDias(seg, -1));
  const listas = await Promise.all(meses.map((m) => lerPresencas(t, m, deTeste)));
  const dados = abrirSemana({ pessoas: juntarHoras(alunos, listas), seg });
  return guardar(t, `times-${seg}`, { agora, dia: hoje, dados });
}

export async function lerRetrato(t, mes, { agora, hoje, base, abertura }) {
  const g = await lerGuardado(t, `retrato-${mes}`);
  if (novo(g, { agora, dia: hoje, validade: VALIDADE.retrato })) return g.dados;
  const [alunos, deTeste, metas] = await Promise.all([lerClientes(t, { agora, hoje }), lerIdsDeTeste(t), lerGuardado(t, 'metas')]);
  const presencas = await lerPresencas(t, mes, deTeste);
  // A semana pode ter começado no mês passado.
  const antes = segundaDe(hoje) < `${mes}-01` ? await lerPresencas(t, somarMes(mes, -1), deTeste) : [];
  const { timeDe } = abertura ?? await lerAberturaDaSemana(t, { agora, hoje });
  const semana = contarSemana({ pessoas: juntarHoras(alunos, [presencas, antes]), timeDe, hoje });
  return guardar(t, `retrato-${mes}`, {
    agora, dia: hoje, dados: { ...montarRetrato({ mes, hoje, alunos, presencas, bases: base.alunos, metas: metas?.dados ?? {} }), semana },
  });
}

// Quem está sem o nome, para a página da Loja.
export const lerSemNome = async (t, momento) => (await lerClientes(t, momento)).filter((a) => a.motivo).map(({ id, inteiro, motivo }) => ({ id, nome: inteiro, motivo }));

export async function lerMetas(t, hoje) {
  const m = await lerGuardado(t, 'metas');
  return { deHoje: m?.dia === hoje, dados: m?.dados ?? {} };
}
export const guardarMetas = (t, metas, { agora, hoje }) => guardar(t, 'metas', { agora, dia: hoje, dados: metas });

// Tira ou devolve o nome e a foto, com a linha do Registro geral no mesmo lote. O que
// estava guardado sai junto, para valer na próxima abertura do app.
export async function mudarNome(t, leadId, { patch, linha, mes }) {
  const lote = adminDb.batch();
  lote.update(col(t, COL.LEADS).doc(leadId), patch);
  if (linha) lote.set(col(t, COL.REGISTRO).doc(), { ...linha, tenantId: t, em: admin.firestore.FieldValue.serverTimestamp() });
  lote.delete(col(t, COL.ESTADO).doc('clientes'));
  lote.delete(col(t, COL.ESTADO).doc(`retrato-${mes}`));
  await lote.commit();
}
