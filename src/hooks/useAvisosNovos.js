// As notificações novas do Início e do sino (spec 2026-11-29-inicio, seções 4
// e 5), montadas uma vez no App e passadas aos dois. Só com o Stronix 2.0. O
// professor recebe só o aniversário: ele não lê títulos nem metas.
//   - A leitura nova: os títulos em aberto que já venceram ou vencem até daqui a
//     3 dias, uma consulta ao vivo presa ao portão de ociosidade (status ==
//     'aberto' e vencimento <= hoje + 3, com o índice composto do firestore.indexes.json). A
//     parcela paga ou cancelada sai da consulta e some do aviso.
//   - As contas a pagar em aberto, só para quem vê as contas e abre o Financeiro.
//   - As metas do mês e os títulos pagos (só com meta de receita) são as
//     leituras das Metas da academia.
//   - O nome do cliente da cobrança avulsa: os leads por id, em lotes
//     de 30, só das avulsas que a pessoa vê (useNomesDosLeads).
//   - O aniversário: os leads com o birthMonthDay de hoje, uma leitura por dia
//     na abertura (getDocs), presa ao portão, um where de um campo. Cliente
//     ativo, carteira e turma são conta do navegador (avisosNovos.js).
// Cada aviso leva o `href` de onde abre: a aba Financeiro da ficha, as Metas
// (o gestor) ou a Meta diária (o consultor).
import { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDocs, onSnapshot, query, where } from 'firebase/firestore';
import { appId, LEADS_PATH, TITULOS_PATH } from '../lib/firebase.js';
import { normalizeLeadDoc } from '../lib/leads.js';
import { ACTIONS, can, donoFiltro, isGestor, soDaAula } from '../lib/acesso.js';
import { hasModule, MODULES } from '../lib/modules.js';
import { hrefFor } from '../lib/routes.js';
import { hojeEmBrasilia } from '../lib/financeiro/titulos.js';
import { normalizeContracts } from '../lib/operacional/base.js';
import { medirMetas } from '../lib/metas/medir.js';
import { aniversarios, catracaSemSinal, contasParaPagar, limiteAVencer, metasBatidas, parcelasAVencer, parcelasVencidas, vendasTrocadas } from '../lib/inicio/avisosNovos.js';
import { planosDoProfessor } from '../lib/professor/carteira.js';
import { useMetasDoMes } from './useMetasDoMes.js';
import { useTitulosPagosDoMes } from './useTitulosPagosDoMes.js';
import { useTitulosDoFit } from './useTitulosDoFit.js';
import { useContasAbertas } from './useContasPagar.js';
import { leadsDeTeste, semTitulosDeTeste } from '../lib/clienteTeste.js';
import { useNiveisDaAcademia } from './useNiveisDaAcademia.js';
import { useNomesDosLeads } from './useNomesDosLeads.js';

const NADA = Object.freeze([]);

function useTitulosPertoDeVencer({ db, hoje, dono, active }) {
  // Com o portão fechado, fica o último lido da mesma academia, dia e dono:
  // senão as parcelas sumiam do sino e do Início durante a ociosidade.
  const base = `${appId}:${hoje}:${dono || ''}`;
  const chave = active ? base : null;
  const [lido, setLido] = useState({ chave: null, titulos: NADA });
  useEffect(() => {
    if (!db || !chave) return undefined;
    return onSnapshot(
      query(collection(db, 'artifacts', appId, 'public', 'data', TITULOS_PATH), ...(dono ? [where('donoAuthUid', '==', dono)] : []), where('status', '==', 'aberto'), where('vencimento', '<=', limiteAVencer(hoje))),
      (snap) => setLido({ chave, titulos: snap.docs.map((d) => ({ id: d.id, ...d.data() })) }),
      (e) => { console.error('useTitulosPertoDeVencer', e); setLido({ chave, titulos: NADA }); },
    );
  }, [db, chave, hoje, dono]);
  return lido.chave === base ? lido.titulos : NADA;
}

// Os aniversariantes do dia: uma leitura por dia, na abertura e com o portão
// aberto. A chave leva o dia, então a virada do dia lê de novo.
function useAniversariantesDoDia({ db, hoje, active }) {
  const chave = active ? `${appId}:${hoje}` : null;
  const [lido, setLido] = useState({ chave: null, leads: NADA });
  useEffect(() => {
    if (!db || !chave) return undefined;
    let vivo = true;
    getDocs(query(collection(db, 'artifacts', appId, 'public', 'data', LEADS_PATH), where('birthMonthDay', '==', hoje.slice(5))))
      .then((snap) => { if (vivo) setLido({ chave, leads: snap.docs.map(normalizeLeadDoc) }); })
      .catch((e) => { console.error('useAniversariantesDoDia', e); if (vivo) setLido({ chave, leads: NADA }); });
    return () => { vivo = false; };
  }, [db, chave, hoje]);
  // Lido uma vez no dia: o portão fechado não apaga o que já veio.
  return lido.chave === `${appId}:${hoje}` ? lido.leads : NADA;
}

// A integração da catraca, ao vivo, só para o gestor. É o documento da academia
// (tenants/{id}), que o programa atualiza a cada 5 minutos pelo catraca-status.
function useCatracaIntegracao({ db, tenantId, active }) {
  // Com o portão fechado, fica o último lido da mesma academia.
  const chave = active && tenantId ? tenantId : null;
  const [lido, setLido] = useState({ chave: null, integracao: null });
  useEffect(() => {
    if (!db || !chave) return undefined;
    return onSnapshot(
      doc(db, 'tenants', chave),
      (snap) => setLido({ chave, integracao: snap.exists() ? snap.data()?.integrations?.catraca || null : null }),
      (e) => { console.error('useCatracaIntegracao', e); setLido({ chave, integracao: null }); },
    );
  }, [db, chave]);
  return tenantId && lido.chave === tenantId ? lido.integracao : null;
}

// O aviso de sem sinal depende da hora, e o documento só muda quando o programa
// fala. Sem este relógio, o programa mudo nunca acenderia o aviso.
// O relógio fica no App, então cada tique redesenha o App inteiro: anda de 10
// em 10 minutos (o aviso conta horas sem sinal) e para na ociosidade.
const TIQUE_DA_CATRACA_MS = 10 * 60000;
function useAgoraPorMinuto(ativo) {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    if (!ativo) return undefined;
    const id = setInterval(() => setAgora(new Date()), TIQUE_DA_CATRACA_MS);
    return () => clearInterval(id);
  }, [ativo]);
  return agora;
}

// O dia de Brasília, que vira à meia-noite sem esperar outro redesenho do App.
// O setState com o mesmo texto não redesenha nada.
function useHojeEmBrasilia(ativo) {
  const [hoje, setHoje] = useState(() => hojeEmBrasilia());
  useEffect(() => {
    if (!ativo) return undefined;
    const id = setInterval(() => setHoje(hojeEmBrasilia()), 60000);
    return () => clearInterval(id);
  }, [ativo]);
  return hoje;
}

export function useAvisosNovos({ db, appUser, contratos, planos, professores, modalities, tenantId, listenersActive = true }) {
  const modulo = Boolean(appUser?.id) && !appUser.superAdminOnly && hasModule(appUser.tenantModules, MODULES.FALTOSOS);
  const ligado = modulo && !soDaAula(appUser);
  const ativo = ligado && listenersActive;
  // O dia de Brasília, como o vencimento dos títulos. Muda na virada do dia,
  // e a consulta é refeita com ele.
  const hoje = useHojeEmBrasilia(modulo && listenersActive);
  const mes = hoje.slice(0, 7);

  const donoFin = donoFiltro(appUser, 'financeiro');
  // O App monta este hook fora do Provider: as parcelas do cliente de teste
  // (clienteTeste.js) saem aqui, pelos contratos recebidos.
  const testes = useMemo(() => leadsDeTeste(contratos), [contratos]);
  const titulosLidos = useTitulosPertoDeVencer({ db, hoje, dono: donoFin, active: ativo });
  const titulos = useMemo(() => semTitulosDeTeste(titulosLidos, testes), [titulosLidos, testes]);
  const { metas: todasAsMetas } = useMetasDoMes({ db, mes, active: ativo });
  // Com "Só os dele" no Financeiro, a pessoa só lê as parcelas dos próprios
  // leads, e a meta de Receita (da academia e pela venda) sairia errada: ela
  // fica de fora dos avisos.
  const metas = useMemo(() => (todasAsMetas && donoFin ? todasAsMetas.filter((m) => m.tipo !== 'receita') : todasAsMetas), [todasAsMetas, donoFin]);
  const { niveis } = useNiveisDaAcademia({ db, active: ativo });
  const precisaPagos = (metas || []).some((m) => m.tipo === 'receita');
  const pagosLidos = useTitulosPagosDoMes({ db, mes, active: ativo && precisaPagos });
  const pagos = useMemo(() => semTitulosDeTeste(pagosLidos, testes), [pagosLidos, testes]);
  // As mensalidades do STRONIX Fit somam na meta de Faturamento da academia. Com
  // "Só os dele" a leitura não existe, e o aviso pode chegar um pouco depois.
  const precisaFit = !donoFin && (metas || []).some((m) => m.tipo === 'faturamento');
  const fitLido = useTitulosDoFit({ db, desde: `${mes}-01`, active: ativo && precisaFit });
  const fit = useMemo(() => semTitulosDeTeste(fitLido, testes), [fitLido, testes]);
  const normalizados = useMemo(() => (modulo ? normalizeContracts(contratos) : NADA), [modulo, contratos]);
  const doDia = useAniversariantesDoDia({ db, hoje, active: modulo && listenersActive });
  const ehGestor = isGestor(appUser);
  const integracaoCatraca = useCatracaIntegracao({ db, tenantId, active: ligado && ehGestor && listenersActive });
  const agoraCatraca = useAgoraPorMinuto(ligado && ehGestor && listenersActive);
  const catraca = useMemo(() => (ligado && ehGestor
    ? catracaSemSinal({ integracao: integracaoCatraca, appUser, agora: agoraCatraca })
      .map((a) => ({ ...a, href: hrefFor(tenantId, 'settings', { sub: 'catraca' }) }))
    : NADA), [ligado, ehGestor, integracaoCatraca, appUser, agoraCatraca, tenantId]);

  // As contas a pagar moram no Financeiro: sem abrir a tela, não há aviso.
  const vePagar = modulo && can(appUser, ACTIONS.PAGAR_VER) && can(appUser, ACTIONS.TELA_FINANCEIRO);
  const { contas: contasAbertas } = useContasAbertas({ db, active: vePagar && listenersActive });
  const { contasAtrasadas, contasDeHoje } = useMemo(() => {
    const base = hrefFor(tenantId, 'financeiro', { sub: 'pagar' });
    const comLink = (c) => ({ ...c, href: `${base}?mes=${c.vencimento.slice(0, 7)}&vence=${c.vencimento}` });
    const lidas = contasParaPagar({ contas: vePagar ? contasAbertas : NADA, hoje });
    return { contasAtrasadas: lidas.contasAtrasadas.map(comLink), contasDeHoje: lidas.contasDeHoje.map(comLink) };
  }, [vePagar, contasAbertas, hoje, tenantId]);

  // As avulsas que esta pessoa vê: o nome vem do lead, lido por id.
  const idsDasAvulsas = useMemo(() => {
    if (!ligado) return NADA;
    const avulsas = new Set(titulos.filter((t) => !t.contratoId).map((t) => t.id));
    const dados = { titulos, contratos, appUser, hoje };
    return [...parcelasVencidas(dados), ...parcelasAVencer(dados)]
      .filter((p) => avulsas.has(p.tituloId)).map((p) => p.leadId);
  }, [ligado, titulos, contratos, appUser, hoje]);
  const nomesDosLeads = useNomesDosLeads({ db, ids: idsDasAvulsas, active: ativo });

  const { parcelas, aVencer } = useMemo(() => {
    if (!ligado) return { parcelas: NADA, aVencer: NADA };
    const dados = { titulos, contratos, appUser, hoje, nomesDosLeads };
    const comLink = (p) => ({ ...p, href: hrefFor(tenantId, 'ficha', { leadId: p.leadId, sub: 'financeiro' }) });
    return { parcelas: parcelasVencidas(dados).map(comLink), aVencer: parcelasAVencer(dados).map(comLink) };
  }, [ligado, titulos, contratos, appUser, hoje, tenantId, nomesDosLeads]);

  const metasOk = useMemo(() => {
    if (!ligado || !metas?.length || (precisaPagos && pagos == null) || (precisaFit && fit == null)) return NADA;
    const medidas = medirMetas({ metas, mes, agora: diaDe(hoje), contratos: normalizados, titulos: pagos || [], fit, niveis });
    const gestor = isGestor(appUser);
    const destino = gestor ? hrefFor(tenantId, 'settings', { sub: 'metas' }) : hrefFor(tenantId, 'dailyGoal');
    return metasBatidas({ medidas, mes, appUser, planos })
      .map((m) => ({ ...m, href: gestor && destino ? `${destino}?meta=${encodeURIComponent(m.metaId)}` : destino }));
  }, [ligado, metas, precisaPagos, pagos, precisaFit, fit, mes, hoje, normalizados, niveis, appUser, tenantId, planos]);

  const professor = useMemo(
    () => (soDaAula(appUser) ? (professores || []).find((p) => p.id === appUser?.professorId) || null : null),
    [appUser, professores]
  );
  const planosProf = useMemo(() => planosDoProfessor(planos, modalities), [planos, modalities]);
  const aniversariantes = useMemo(() => (modulo && doDia.length
    ? aniversarios({ leads: doDia, contratos: normalizados, appUser, hoje, planos: planosProf, professor })
      .map((a) => ({ ...a, href: hrefFor(tenantId, 'ficha', { leadId: a.leadId }) }))
    : NADA), [modulo, doDia, normalizados, appUser, hoje, planosProf, professor, tenantId]);

  // A venda registrada para outra pessoa: dos contratos que o app já carrega.
  const trocadas = useMemo(() => (ligado
    ? vendasTrocadas({ contratos, appUser, agora: diaDe(hoje) })
      .map((v) => ({ ...v, href: hrefFor(tenantId, 'ficha', { leadId: v.leadId, sub: 'contratos' }) }))
    : NADA), [ligado, contratos, appUser, hoje, tenantId]);

  return { hoje, aVencer, parcelas, contasAtrasadas, contasDeHoje, metasBatidas: metasOk, aniversarios: aniversariantes, vendasTrocadas: trocadas, catraca };
}

// O fim do dia de hoje: a medida das metas conta o mês até agora, e a meta
// batida não depende da hora.
function diaDe(hoje) {
  const [y, m, d] = hoje.split('-').map(Number);
  return new Date(y, m - 1, d, 23, 59, 59);
}
