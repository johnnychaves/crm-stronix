// A fila das mensagens automáticas (parte 2): de hora em hora, a tarefa da
// Vercel (api/_mensagens.js) vê quais automações ligadas chegaram na hora,
// quem recebe hoje (quemRecebe, a mesma conta da prévia da tela) e monta um
// item da fila por aluno, automação, fato e canal, com o id fixo: rodar de
// novo, ou a Vercel chamar duas vezes, nunca manda duas vezes.
//
// Regras (Johnny, 16/12/2026): sai só dentro da janela e nos dias dos
// Ajustes; cada aluno recebe no máximo N automações por dia (serviço antes
// de relacionamento); quem pediu para sair não recebe mais relacionamento por
// aquele canal; cada canal é independente e um canal que não alcança o aluno
// não passa a mensagem para outro. O app (parte 4) entra na fila como os
// outros, e o STRONIX Coach busca os itens dele e manda o aviso no celular
// (api/_coachMensagens.js).
//
// Puro e sem pacote: a api/ lê este arquivo.
import { gatilhoDe } from './catalogo.js';
import { preencher } from './texto.js';
import { quemRecebe } from './publico.js';
import { normalizarAjustes } from './ajustes.js';
import { somarDias } from '../faltosos/dias.js';
import { emConversaDeCancelar } from '../coordenacao.js';

// Os canais da fila. O app sai pelo aviso no celular do STRONIX Coach (parte 4).
export const CANAIS_DA_FILA = Object.freeze(['app', 'zap', 'email']);

// agendada: na fila, ainda não saiu. no_whatsapp: entregue à fila do
// Stronizap, que manda um por vez. no_app: entregue ao STRONIX Coach, que
// manda o aviso e devolve o resultado. enviada, falhou e pulada (não vai
// sair, com o motivo) são o fim.
export const STATUS_DA_FILA = Object.freeze(['agendada', 'no_whatsapp', 'no_app', 'enviada', 'falhou', 'pulada']);
export const NOME_DO_STATUS = Object.freeze({
  agendada: 'Na fila',
  no_whatsapp: 'Saindo no WhatsApp',
  no_app: 'Saindo no app',
  enviada: 'Enviada',
  falhou: 'Não saiu',
  pulada: 'Não vai sair',
});

// O motivo de cada item que não saiu, em frase para a aba Enviadas.
export const MOTIVOS = Object.freeze({
  sem_contato: 'O cadastro não tem esse contato.',
  saiu: 'Pediu para não receber por esse canal.',
  cancelando: 'Disse que quer cancelar, e a coordenação está conversando.',
  limite_do_dia: 'Já recebeu o máximo de mensagens do dia.',
  falta: 'Faltou um dado do aluno no texto.',
  sem_dado: 'Faltou um dado no texto (horário da Grade, preço ou modalidade do lead).',
  sem_passe: 'A oferta de passe livre não saiu para este lead.',
  passou_o_dia: 'O dia acabou antes de sair.',
  fora_do_horario: 'Passou do horário antes de sair.',
  sem_stronizap: 'A academia não tem o Stronizap.',
  stronizap_desligado: 'O Stronizap da academia está desligado.',
  stronizap_fora: 'O Stronizap não respondeu. Tenta de novo na próxima hora.',
  limite_whatsapp: 'O WhatsApp já mandou 250 mensagens hoje.',
  sem_whatsapp: 'Esse número não tem WhatsApp.',
  nao_saiu: 'O WhatsApp não mandou a mensagem.',
  whatsapp_caiu: 'O WhatsApp da academia ficou desconectado.',
  canal_sumiu: 'O WhatsApp escolhido para as automações não existe mais no Stronizap.',
  email_desligado: 'O e-mail da academia ainda não está ligado.',
  email_limite: 'O e-mail já mandou o máximo do dia.',
  email_recusado: 'O e-mail não saiu.',
  sem_app: 'Não tem o app com a notificação ligada, ou o app ainda não foi liberado para ele.',
  app_limite: 'O celular já recebeu muitos avisos nesta hora.',
  app_falhou: 'O aviso não chegou ao celular.',
  app_sem_resposta: 'O app não confirmou se o aviso saiu.',
});
export const motivoTexto = (codigo) => MOTIVOS[codigo] || 'Não saiu.';

// O que vai no fim da mensagem de relacionamento pelo WhatsApp: a saída fácil
// da proposta. O e-mail leva o link "Não quero mais receber" (api/_mensagens.js).
export const RODAPE_ZAP = 'Para não receber mais mensagens como esta, responda SAIR.';
export const CONFIRMACAO_DO_SAIR = 'Pronto, você não vai mais receber mensagens como essa por aqui. As mensagens do seu contrato (parcelas e vencimento) continuam chegando.';

// O dia, a hora e o dia da semana de Brasília (UTC-3, sem horário de verão
// desde 2019), sem Intl: a conta é a mesma no servidor e no teste.
export function agoraEmBrasilia(agora) {
  const d = new Date(agora.getTime() - 3 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return {
    dia: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    hhmm: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
    semana: d.getUTCDay(),
  };
}

// Dentro da janela e num dia marcado dos Ajustes.
export function naJanela(ajustesLidos, agora) {
  const a = normalizarAjustes(ajustesLidos);
  const b = agoraEmBrasilia(agora);
  return a.dias.includes(b.semana) && b.hhmm >= a.horaInicio && b.hhmm < a.horaFim;
}

// O instante em que a janela do dia fecha: a fila do WhatsApp não manda depois.
export const fimDaJanela = (ajustesLidos, dia) => `${dia}T${normalizarAjustes(ajustesLidos).horaFim}:00-03:00`;

// A automação de data sai a partir da hora marcada; a do fato, a qualquer hora da janela.
export function chegouAHora(automacao, hhmm) {
  if (automacao?.quando?.referencia === 'fato') return true;
  const hora = /^\d{2}:\d{2}$/.test(automacao?.quando?.hora ?? '') ? automacao.quando.hora : '09:00';
  return hhmm >= hora;
}

// O id do item: a chave da linha (automação, fato e dia) e o canal. A barra
// viraria caminho no Firestore.
export const idDaFila = (chave, canal) => `${chave}:${canal}`.replace(/\//g, '_').slice(0, 700);

// Quem pediu para sair, por canal: { [leadId]: { zap, email } } com o instante.
const saiuDe = (saidas, leadId, canal) => Boolean(saidas?.[leadId]?.[canal]);

// O texto do canal preenchido, com o rodapé do SAIR no relacionamento pelo WhatsApp.
export function textoDoCanal(automacao, canal, valores) {
  const corpo = preencher(automacao?.textos?.[canal] ?? '', valores);
  if (corpo.faltam.length || !corpo.texto) return { texto: corpo.texto, assunto: null, faltam: corpo.faltam.length ? corpo.faltam : ['texto'] };
  const texto = canal === 'zap' && automacao.tipo === 'relacionamento' ? `${corpo.texto}\n\n${RODAPE_ZAP}` : corpo.texto;
  if (canal !== 'email') return { texto, assunto: null, faltam: [] };
  const assunto = preencher(automacao?.textos?.assunto ?? '', valores);
  return { texto, assunto: assunto.texto || null, faltam: assunto.faltam };
}

const ordemDoTipo = (a) => (gatilhoDe(a.gatilho)?.tipo === 'servico' || a.tipo === 'servico' ? 0 : 1);
const horaDe = (a) => (a.quando?.referencia === 'fato' ? '00:00' : a.quando?.hora || '09:00');

// Monta os itens novos da fila desta hora. Entra:
// - automacoes: as ligadas, com id;
// - dados: { leads, titulos, contratos, academia }, como a prévia;
// - agora (Date) e ajustes;
// - saidas: { [leadId]: { zap, email } };
// - existentes: os itens de ontem e de hoje já na fila ({ id, leadId,
//   automacaoId, status, dia }); o limite do dia conta só os de hoje.
// Devolve os itens novos, cada um com o id e o status (agendada ou pulada).
// Fora da janela, nada. O fato que aconteceu ontem depois da janela entra hoje.
export function planejarHora({ automacoes, dados, agora, ajustes, saidas = {}, existentes = [] }) {
  if (!naJanela(ajustes, agora)) return [];
  const { dia: hoje, hhmm } = agoraEmBrasilia(agora);
  const ontem = somarDias(hoje, -1);
  const max = normalizarAjustes(ajustes).maxPorAluno;
  const ja = new Set(existentes.map((e) => e.id));
  // As automações de cada aluno hoje, contando as que já saíram ou vão sair.
  const doDia = new Map();
  const contar = (leadId, automacaoId) => {
    if (!doDia.has(leadId)) doDia.set(leadId, new Set());
    doDia.get(leadId).add(automacaoId);
  };
  for (const e of existentes) if (e.status !== 'pulada' && e.dia === hoje) contar(e.leadId, e.automacaoId);

  // Uma conversa por vez: quem disse que quer cancelar não recebe relacionamento.
  const cancelando = new Set((dados.leads || []).filter((l) => l?.pedidoCancelar && emConversaDeCancelar(l, { agora, hojeDia: hoje })).map((l) => l.id));

  const novos = [];
  const lista = (automacoes || [])
    .filter((a) => a?.id && a.ligada === true && chegouAHora(a, hhmm))
    .sort((a, b) => ordemDoTipo(a) - ordemDoTipo(b) || horaDe(a).localeCompare(horaDe(b)) || a.id.localeCompare(b.id));
  for (const a of lista) {
    const dias = a.quando?.referencia === 'fato' ? [ontem, hoje] : [hoje];
    const linhas = dias.flatMap((d) => quemRecebe(a, dados, d, agora).linhas);
    const canais = CANAIS_DA_FILA.filter((c) => (a.canais || []).includes(c));
    for (const linha of linhas) {
      for (const canal of canais) {
        const id = idDaFila(linha.chave, canal);
        if (ja.has(id)) continue;
        ja.add(id);
        const base = {
          id, automacaoId: a.id, automacaoNome: String(a.nome || '').slice(0, 80), gatilho: a.gatilho,
          tipo: a.tipo === 'relacionamento' ? 'relacionamento' : 'servico', canal, leadId: linha.leadId,
          nome: linha.nome.slice(0, 120), viaResponsavel: linha.viaResponsavel === true, dia: hoje,
        };
        const pular = (motivo, detalhe = null) => novos.push({ ...base, status: 'pulada', motivo, detalhe, texto: null, assunto: null });
        if (base.tipo === 'relacionamento' && saiuDe(saidas, linha.leadId, canal)) { pular('saiu'); continue; }
        if (base.tipo === 'relacionamento' && cancelando.has(linha.leadId)) { pular('cancelando'); continue; }
        if (!linha[canal]) { pular('sem_contato'); continue; }
        const t = textoDoCanal(a, canal, linha.valores);
        if (t.faltam.length) { pular('falta', t.faltam.join(', ')); continue; }
        const doAluno = doDia.get(linha.leadId);
        if (doAluno && !doAluno.has(a.id) && doAluno.size >= max) { pular('limite_do_dia'); continue; }
        contar(linha.leadId, a.id);
        novos.push({ ...base, status: 'agendada', motivo: null, detalhe: null, texto: t.texto, assunto: t.assunto });
      }
    }
  }
  return novos;
}

// --- O app (parte 4) -----------------------------------------------------------

// O que o Coach devolve de cada aviso, e o que vira no item da fila.
export const RESULTADOS_DO_APP = Object.freeze(['enviada', 'sem_app', 'limite', 'falhou']);
export function resultadoDoApp(resultado, agoraIso) {
  if (resultado === 'enviada') return { status: 'enviada', motivo: null, enviadaEm: agoraIso };
  if (resultado === 'sem_app') return { status: 'pulada', motivo: 'sem_app' };
  if (resultado === 'limite') return { status: 'falhou', motivo: 'app_limite' };
  if (resultado === 'falhou') return { status: 'falhou', motivo: 'app_falhou' };
  return null;
}

// O item que o Coach pode levar agora: do app, na fila, de hoje e com texto.
export const prontoParaOApp = (item, hoje) => item?.canal === 'app' && item.status === 'agendada' && item.dia === hoje && typeof item.texto === 'string' && item.texto.length > 0;

// O que vai ao Coach de cada item: só o id, o aluno e o texto já preenchido.
export const itemParaOApp = (item) => ({ id: item.id, leadId: item.leadId, texto: item.texto });

// Entregue ao Coach num dia que já passou sem resposta: não fica "saindo" para sempre.
export const appSemResposta = (item, hoje) => item?.status === 'no_app' && typeof item.dia === 'string' && item.dia < hoje;

// Os itens que ainda esperam e cujo dia passou viram "pulada" (passou_o_dia).
export const venceuODia = (item, hoje) => item?.status === 'agendada' && typeof item.dia === 'string' && item.dia < hoje;

// A situação que o Stronizap devolve, no item da fila.
export function situacaoDoStronizap(s) {
  if (!s || !s.status) return null;
  if (s.status === 'SAIU') return { status: 'enviada', motivo: null, enviadaEm: s.saiuEm || null };
  if (s.status === 'EXPIROU') return { status: 'falhou', motivo: s.erro === 'sem_canal' ? 'whatsapp_caiu' : 'fora_do_horario' };
  if (s.status === 'FALHOU') {
    const motivo = s.erro === 'sem_whatsapp' || s.erro === 'canal_sumiu' ? s.erro : 'nao_saiu';
    return { status: 'falhou', motivo };
  }
  return null;
}

// A recusa de um item no agendar-textos do Stronizap.
export function recusaDoStronizap(erro) {
  if (erro === 'repetido') return { status: 'no_whatsapp', motivo: null };
  if (erro === 'limite_do_dia') return { status: 'pulada', motivo: 'limite_whatsapp' };
  if (erro === 'telefone_invalido') return { status: 'pulada', motivo: 'sem_contato' };
  return { status: 'pulada', motivo: 'fora_do_horario' };
}

// A recusa do pedido inteiro (status HTTP e código), no item da fila. null:
// fica na fila e tenta de novo na próxima hora.
export function recusaDaPonte(status, codigo) {
  if (codigo === 'sem_conta') return { status: 'pulada', motivo: 'sem_stronizap' };
  if (codigo === 'conta_desligada') return { status: 'pulada', motivo: 'stronizap_desligado' };
  if (status === 400 || status === 422) return { status: 'falhou', motivo: 'nao_saiu' };
  return null;
}
