// As regras da aba Frequência da ficha: a presença do mês, o plano do aluno em
// cada modalidade, o Pôr e o Tirar do horário fixo, a reposição e o Cancelar da
// aula. As duas fichas (a do Stronilead e a da Gestão) usam as mesmas; só o
// desenho muda.
//
// As gravações são as da Agenda (lib/agenda/) e as contas da presença são as de
// lib/faltosos/fichaPresencas.js. O plano do aluno e as aulas só existem com
// contrato com regra de agenda (`agendaOn`), e as três leituras da Agenda rodam
// só com a aba aberta e param com a pausa por inatividade.
import { useMemo, useRef, useState } from 'react';
import { ACTIONS, can } from '../lib/acesso.js';
import { canAccess } from '../lib/routes.js';
import {
  celulasDoMes, costumaVir, equipePorDia, estadoDaAba, horarioQueCostuma, juntarDias, mesAntes, presencasEm30, ultimaPresenca,
} from '../lib/faltosos/fichaPresencas.js';
import { ddmm, diaEmBrasilia, diaValido, diasEntre, hojeEmBrasilia, maiorDia, mesDoDia } from '../lib/faltosos/dias.js';
import { aulasDaSemana, fixosVigentes, segundaDe } from '../lib/agenda/semana.js';
import {
  avisoDePrazo, contratoDoDia, contratosDaAgenda, fixosDoAluno, foraDaAgenda, PERMITE_POR_FIXO, proximoDiaDoHorario, situacaoParaFixo, usoNaSemana, vagasDeFixo,
} from '../lib/agenda/aluno.js';
import { FILA_FALHOU, filaAberta, quemSobe } from '../lib/agenda/fila.js';
import { saldoDeReposicao } from '../lib/agenda/reposicao.js';
import { aulasDoMes, faltasEm30 } from '../lib/agenda/frequencia.js';
import { CONTRACT_STATUS } from '../lib/contracts.js';
import { cancelarReserva, porFixo, tirarFixo } from '../lib/agenda/agendaWrites.js';
import { aulasDoAluno, aulasGravadasDaSemana, aulasGravadasDoHorario } from '../lib/agenda/aulasGravadas.js';
import { erroConhecido, fraseDoErro } from '../lib/agenda/errosDaAgenda.js';
import { useGrades } from './useGrades.js';
import { useFixos } from './useFixos.js';
import { useAulasDoAluno } from './useAulasDoAluno.js';
import { useFrozenWhileIdle, useMinuteClock } from './useMinuteClock.js';
import { capital, DIA_NOME, emLista, horaTexto, lista, maior, quando, quemOcupou } from '../lib/frequenciaNaFicha.js';

export function useFrequenciaDaFicha({
  estado, risco = null, presencas, hojeDia, mes = null, onMes, clienteSince = null, ultimoDia = null, interacoes = [], usuarios = [],
  agendaOn = false, db, appUser, lead, contratos = [], planos = [], modalities = [], listenersActive = true, bloqueado = null,
}) {
  const leadId = lead?.id;
  const agora = useFrozenWhileIdle(useMinuteClock(), listenersActive);
  const agoraT = agora.getTime();
  const hoje = hojeEmBrasilia(agora);
  const lendo = listenersActive && agendaOn;
  const { grades, erro: erroGrades } = useGrades({ db, active: lendo });
  const { fixos, erro: erroFixos } = useFixos({ db, active: lendo });
  const { aulas: docs, erro: erroAulas } = useAulasDoAluno({ db, leadId, active: lendo });

  const [escolhido, setEscolhido] = useState(null); // o dia com o balão aberto
  const [msg, setMsg] = useState(null);
  const [gravando, setGravando] = useState(false);
  const [porEm, setPorEm] = useState(null); // a modalidade com o quadro de vagas aberto
  const [selecionadas, setSelecionadas] = useState([]); // `${gradeId}|${horarioId}`, na ordem do clique
  const [entrada, setEntrada] = useState(null); // o efeito da próxima troca: 'quadro', 'calendario', 'frente' ou 'tras'
  const [professorEsc, setProfessorEsc] = useState(null);
  const [desdeLotada, setDesdeLotada] = useState({}); // a data seguinte depois do AULA_LOTADA
  const [tirando, setTirando] = useState(null);
  const [cancelando, setCancelando] = useState(null);
  const raiz = useRef(null);
  const tituloRef = useRef(null);

  // ----- Presença -----
  const dias = useMemo(() => juntarDias(presencas.docs), [presencas.docs]);
  const equipe = useMemo(() => equipePorDia(interacoes, usuarios), [interacoes, usuarios]);
  const hojeMes = hojeDia.slice(0, 7);
  // Com agenda, o calendário vai até o mês que vem, por causa das aulas marcadas.
  const ultimoMes = agendaOn ? mesAntes(hojeMes, -1) : hojeMes;
  const visto = mes && mes !== hojeMes && mes <= ultimoMes ? mes : hojeMes;
  const cartao = estadoDaAba({ estado, risco, dias, hojeDia, clienteSince });
  const ult = maiorDia(ultimaPresenca(dias, estado), ultimoDia);
  const ha = ult ? diasEntre(ult, hojeDia) : null;
  const em30 = presencasEm30(dias, hojeDia);
  const costuma = costumaVir(dias, hojeDia);
  const horario = horarioQueCostuma(dias, hojeDia);
  // A seta para trás vale enquanto há mês mais velho com presença já lido (a
  // ficha lê três meses além do mostrado) ou presença conhecida (o estado do
  // faltoso e o resumo do lead) mais velha que a janela lida, que a seta
  // alcança um mês por clique. O atalho leva direto à mais nova dessas.
  const lidos = new Set(presencas.meses || []);
  const fora = [estado?.ultimaPresenca, ultimoDia].filter((d) => diaValido(d) && mesDoDia(d) < visto && !lidos.has(mesDoDia(d)));
  const alvo = maiorDia(...fora);
  // Com agenda, a aula gravada de um mês mais velho também deixa voltar.
  const temAntes = (presencas.comDoc || []).some((m) => m < visto) || fora.length > 0
    || (agendaOn && lista(docs).some((d) => diaValido(d?.dia) && mesDoDia(d.dia) < visto));
  const { titulo } = celulasDoMes(visto, dias, { hojeDia });
  const nada = !presencas.carregando && !presencas.erro && dias.size === 0;

  const irPara = (m) => {
    setEscolhido(null);
    setEntrada(m > visto ? 'frente' : 'tras');
    onMes?.(m === hojeMes ? null : m);
  };
  const irParaAlvo = () => {
    irPara(mesDoDia(alvo));
    setTimeout(() => tituloRef.current?.focus(), 0);
  };

  // ----- Agenda -----
  const agendaPronta = agendaOn && grades !== null && fixos !== null && docs !== null;
  const agendaErro = agendaOn && Boolean(erroGrades || erroFixos || erroAulas);
  const podeFixo = can(appUser, ACTIONS.AGENDA_FIXO);
  const podeMarcar = can(appUser, ACTIONS.AGENDA_MARCAR);
  const podeContratos = can(appUser, ACTIONS.CFG_CONTRATOS) && canAccess('settings', appUser);
  const nomeMod = (id) => modalities.find((m) => m.id === id)?.name || 'Sem modalidade';
  // A ficha só abre com os contratos da academia carregados, então o foraDe vale aqui.
  const foraDe = foraDaAgenda({ contratos, planos });
  const { porDia: aulasPorDia, porChave } = agendaPronta && !agendaErro
    ? aulasDoMes({ leadId, grades, fixos, docs, mes: visto, agora, foraDe })
    : { porDia: new Map(), porChave: new Map() };

  const gradeDe = (id) => lista(grades).find((g) => g.id === id) ?? null;
  const focar = (sel) => setTimeout(() => raiz.current?.querySelector(sel)?.focus(), 0);

  async function gravar(fn, ok, onErr) {
    if (gravando) return;
    setGravando(true);
    setMsg(null);
    try {
      await fn();
      ok();
    } catch (err) {
      if (!erroConhecido(err)) console.error(err);
      const texto = onErr?.(err);
      setMsg({ texto: texto || fraseDoErro(err), erro: true });
    } finally {
      setGravando(false);
    }
  }

  // A regra de cada modalidade vem do primeiro contrato que a tem (o que vale
  // hoje, depois o trancado, o agendado e os que acabaram). O fixo de uma
  // modalidade que saiu do contrato também aparece, para poder ser tirado.
  const doContrato = agendaPronta ? contratosDaAgenda({ contratos, planos, leadId, agora }) : [];
  const regras = new Map();
  doContrato.forEach(({ contrato, situacao, regras: r }) => Object.entries(r).forEach(([id, regra]) => { if (!regras.has(id)) regras.set(id, { regra, contrato, situacao }); }));
  const semRegra = doContrato
    .filter((x) => Object.keys(x.regras).length === 0 && (PERMITE_POR_FIXO.has(x.situacao) || x.situacao === CONTRACT_STATUS.TRANCADO))
    .map((x) => x.contrato);
  const meusFixos = agendaPronta ? fixosDoAluno({ fixos, grades, leadId }) : {};
  const mods = [...regras.keys(), ...Object.keys(meusFixos).filter((id) => !regras.has(id))];
  const segunda = segundaDe(hoje);
  const daSemana = agendaPronta ? aulasDaSemana({ grades, fixos, docs, segunda, agora, foraDe }) : [];
  const trancadoHoje = (mod) => foraDe(leadId, mod, hoje) === 'trancado';
  // O fixo sem contrato no início não segura a vaga de fixo (decisão 8 do PR 3), como na gaveta.
  const semContratoNo = (g, h, desde) => fixosVigentes(lista(fixos).find((f) => f.gradeId === g.id && f.horarioId === h.id))
    .filter((a) => foraDe(a.leadId, g.modalidadeId, desde) === 'sem-contrato').map((a) => a.leadId);
  const foraDaAula = (aula) => Object.fromEntries(aula.reservas.filter((r) => r?.status === 'marcada' && r.fora).map((r) => [r.leadId, r.fora]));

  // O `desde` do Pôr: a próxima aula do horário a partir de hoje ou, com o
  // contrato agendado, a partir do início dele.
  const desdeDe = (mod, h, instante) => {
    const r = regras.get(mod);
    const aPartirDe = r?.situacao === CONTRACT_STATUS.AGENDADO ? diaEmBrasilia(r.contrato.startsAt) : null;
    return proximoDiaDoHorario({ horario: h, hoje: hojeEmBrasilia(instante), agora: instante, aPartirDe });
  };

  const fecharEscolha = () => { setPorEm(null); setSelecionadas([]); setProfessorEsc(null); setDesdeLotada({}); };
  const abrirEscolha = (mod) => {
    setMsg(null);
    fecharEscolha();
    setEscolhido(null);
    setEntrada('quadro');
    setPorEm(mod);
    focar('[data-foco="quadro"]');
  };
  const voltarAoCalendario = (mod) => {
    fecharEscolha();
    setEntrada('calendario');
    focar(`[data-por="${mod}"]`);
  };

  // As aulas da modalidade na semana, com a situação de cada uma para o fixo.
  function opcoesDe(mod) {
    if (!agendaPronta) return [];
    return lista(grades)
      .filter((g) => g.ativo !== false && g.modalidadeId === mod)
      .flatMap((g) => lista(g.horarios).filter(Boolean).map((h) => {
        const key = `${g.id}|${h.id}`;
        const desde = maior(desdeLotada[key], desdeDe(mod, h, agora));
        const sit = situacaoParaFixo({ aluno: { leadId }, grade: g, horario: h, fixos, grades, contratos, planos, desde, modalities, foraDe });
        const vagas = vagasDeFixo({ horario: h, fixosDoc: lista(fixos).find((f) => f.gradeId === g.id && f.horarioId === h.id), semContrato: semContratoNo(g, h, desde) });
        return { key, g, h, desde, sit, vagas };
      }));
  }

  // Põe os horários escolhidos, um por vez (cada um é uma transação, como na
  // Agenda). O `desde` e a situação são refeitos no clique: a tela pode ter
  // ficado aberta até a aula de um horário começar. Se um falha, os que já
  // entraram saem da escolha e o resto fica escolhido para tentar de novo.
  function por(mod, escolhidas) {
    if (!escolhidas.length || gravando) return;
    const instante = new Date();
    const itens = [];
    for (const o of escolhidas) {
      const desde = maior(desdeLotada[o.key], desdeDe(mod, o.h, instante));
      if (desde !== o.desde) {
        const sit = situacaoParaFixo({ aluno: { leadId }, grade: o.g, horario: o.h, fixos, grades, contratos, planos, desde, modalities, foraDe });
        if (!sit.pode) {
          setMsg({ texto: escolhidas.length > 1 ? `${capital(horaTexto(o.h))}: ${sit.texto.charAt(0).toLowerCase()}${sit.texto.slice(1)}.` : `${sit.texto}.`, erro: true });
          return;
        }
      }
      itens.push({ o, desde });
    }
    const postos = [];
    const comInicio = (x) => `${horaTexto(x.o.h)}, a partir de ${ddmm(x.desde)}`;
    gravar(async () => {
      for (const x of itens) {
        const aulasGravadas = await aulasGravadasDoHorario({ db, gradeId: x.o.g.id, horarioId: x.o.h.id, desde: x.desde });
        await porFixo({ db, appUser, grade: x.o.g, horario: x.o.h, aluno: { leadId, nome: lead.name ?? null }, desde: x.desde, aulasGravadas, modalidadeNome: nomeMod(mod), semContrato: semContratoNo(x.o.g, x.o.h, x.desde) });
        postos.push(x);
      }
    }, () => {
      fecharEscolha();
      setEntrada('calendario');
      setMsg({ texto: postos.length === 1 ? `Horário fixo posto: ${comInicio(postos[0])}.` : `Horários fixos postos: ${emLista(postos.map(comInicio))}.` });
      focar(`[data-por="${mod}"]`);
    }, (err) => {
      const falhou = itens[postos.length];
      if (err?.code === 'AULA_LOTADA' && falhou) setDesdeLotada((m) => ({ ...m, [falhou.o.key]: err.proximoDia }));
      if (itens.length === 1) return null;
      const feitas = new Set(postos.map((x) => x.o.key));
      setSelecionadas((ks) => ks.filter((k) => !feitas.has(k)));
      const antes = postos.length ? `${postos.length === 1 ? 'Horário fixo posto' : 'Horários fixos postos'}: ${emLista(postos.map(comInicio))}. ` : '';
      return `${antes}Não deu para pôr ${horaTexto(falhou.o.h)}. ${fraseDoErro(err)}`;
    });
  }

  function tirar(f) {
    const grade = gradeDe(f.gradeId);
    const horario = lista(grade?.horarios).find((h) => h?.id === f.horarioId);
    if (!grade || !horario) return;
    gravar(
      () => tirarFixo({ db, appUser, grade, horario, leadId, modalidadeNome: nomeMod(f.modalidadeId) }),
      () => {
        setTirando(null);
        setMsg({ texto: `Horário fixo retirado: ${DIA_NOME(f.diaSemana).toLowerCase()} às ${f.inicio}.` });
        focar(`[data-fixos="${f.modalidadeId}"]`);
      },
    );
  }

  function cancelar(chave) {
    const aula = porChave.get(chave);
    if (!aula || gravando) return;
    // O prazo é conferido no instante do clique; o relógio do minuto só exibe.
    const instante = new Date();
    const { noPrazo } = avisoDePrazo({ aula, agora: instante, acao: 'cancelar' });
    let subiu = null;
    let filaFalhou = false;
    gravar(
      async () => {
        // Com fila, quem sobe sai da mesma conta da gaveta, sobre as aulas da
        // semana da aula (lidas agora, porque a aba só tem as do aluno).
        let promover = [];
        if (aula.fila.length > 0 && filaAberta({ aula, agora: instante })) {
          const daSemanaDaAula = aulasDaSemana({ grades, fixos, docs: await aulasGravadasDaSemana({ db, segunda: segundaDe(aula.dia) }), segunda: segundaDe(aula.dia), agora: instante, foraDe });
          ({ promover, falhou: filaFalhou } = await quemSobe({
            aula, contratos, planos, aulas: daSemanaDaAula, modalities, sai: leadId,
            lerSaldo: async (id) => saldoDeReposicao({ leadId: id, modalidadeId: aula.modalidadeId, dia: aula.dia, contratos, planos, docs: await aulasDoAluno({ db, leadId: id }), grades, fixos }),
          }));
        }
        subiu = (await cancelarReserva({ db, appUser, aula, grade: gradeDe(aula.gradeId), leadId, noPrazo, agora: instante, promover, fora: foraDaAula(aula) }))?.subiu ?? null;
      },
      () => {
        setCancelando(null);
        setEscolhido(null);
        const daFila = subiu ? ` ${String(subiu.nome || 'Um aluno').trim().split(/\s+/)[0]} saiu da fila e entrou na aula.`
          : filaFalhou ? ` ${FILA_FALHOU}` : '';
        setMsg({ texto: `Aula de ${quando(aula.dia, aula.inicio)} cancelada.${daFila}` });
      },
    );
  }

  const avisoDoCancelar = cancelando && porChave.get(cancelando)
    ? avisoDePrazo({ aula: porChave.get(cancelando), agora: agoraT, acao: 'cancelar' })
    : null;
  const controleDoCancelar = podeMarcar ? {
    pode: (chave) => porChave.has(chave),
    aberto: cancelando,
    abrir: (chave) => { setMsg(null); setCancelando(chave); },
    fechar: () => setCancelando(null),
    confirmar: cancelar,
    aviso: avisoDoCancelar && !avisoDoCancelar.noPrazo ? avisoDoCancelar.texto : null,
    gravando,
  } : null;

  const faltas = agendaPronta ? faltasEm30({ docs, leadId, hojeDia }) : null;
  const ocupado = gravando || undefined;
  const opcoes = porEm ? opcoesDe(porEm) : [];
  // Na ordem da semana, para a lateral ler como a semana do aluno.
  const escolhidas = selecionadas.map((k) => opcoes.find((o) => o.key === k && o.sit.pode)).filter(Boolean)
    .sort((a, b) => Number(a.h.diaSemana) - Number(b.h.diaSemana) || String(a.h.inicio).localeCompare(String(b.h.inicio)));
  // Quantos horários fixos faltam para o contrato: é quanto dá para escolher de
  // uma vez. A aula que passaria do limite já não é escolhível (situacaoParaFixo).
  const faltaDe = (mod) => {
    const r = regras.get(mod);
    const n = Number(r?.regra.aulasSemana) - lista(meusFixos[mod]).filter((f) => f.ativa).length;
    return Number.isFinite(n) ? n : 0;
  };
  const limiteDaEscolha = porEm ? Math.max(1, faltaDe(porEm)) : 1;
  function escolher(o) {
    if (!o.sit.pode) {
      setMsg({ texto: `${DIA_NOME(o.h.diaSemana)} ${o.h.inicio}: ${o.sit.motivo === 'sem-vaga' ? 'sem vaga de fixo' : o.sit.texto.charAt(0).toLowerCase() + o.sit.texto.slice(1)}.`, erro: true });
      return;
    }
    const atuais = escolhidas.map((x) => x.key);
    setMsg(null);
    if (atuais.includes(o.key)) { setSelecionadas(atuais.filter((k) => k !== o.key)); return; }
    if (atuais.length < limiteDaEscolha) { setSelecionadas([...atuais, o.key]); return; }
    // Com um só, o clique troca; com vários, pede para tirar um antes.
    if (limiteDaEscolha === 1) { setSelecionadas([o.key]); return; }
    setMsg({ texto: `Já escolheu ${limiteDaEscolha} horários, o que falta para o contrato. Tire um para escolher outro.`, erro: true });
  }
  const tirarDaEscolha = (mod, key) => {
    setSelecionadas((ks) => ks.filter((k) => k !== key));
    focar(`[data-escolhidos="${mod}"]`);
  };

  // Tudo o que o quadro de uma modalidade mostra.
  const planoDe = (mod) => {
    const r = regras.get(mod);
    const serveParaFixo = podeFixo && PERMITE_POR_FIXO.has(r?.situacao);
    // Com parcela vencida além da folga, a academia pode barrar (bloqueioInadimplencia.js).
    const podePor = serveParaFixo && !bloqueado;
    const aberto = podePor && porEm === mod;
    return {
      mod,
      nome: nomeMod(mod),
      r,
      // A regra é a do contrato que vale hoje na modalidade, como no marcar.
      limite: contratoDoDia({ contratos, planos, leadId, modalidadeId: mod, dia: hoje })?.regra.aulasSemana,
      uso: usoNaSemana({ aulas: daSemana, leadId, modalidadeId: mod }),
      trancado: trancadoHoje(mod),
      meus: lista(meusFixos[mod]),
      falta: faltaDe(mod),
      podePor,
      bloqueado: serveParaFixo ? bloqueado : null,
      aberto,
      escolhidas: aberto ? escolhidas : [],
      limiteDaEscolha: aberto ? limiteDaEscolha : 1,
      saldo: saldoDeReposicao({ leadId, modalidadeId: mod, dia: hoje, contratos, planos, docs, grades, fixos }),
      explicarPerdido: (c) => quemOcupou({ c, leadId, modalidadeId: mod, grades, fixos, docs, foraDe }),
    };
  };
  const planosDoAluno = agendaPronta && !agendaErro ? mods.map(planoDe) : [];
  const gradesDoQuadro = porEm ? lista(grades).filter((g) => g.ativo !== false && g.modalidadeId === porEm) : [];

  return {
    raiz, tituloRef, msg, setMsg, gravando, ocupado, entrada, hoje,
    // o calendário
    dias, equipe, visto, hojeMes, ultimoMes, titulo, temAntes, alvo, nada, irPara, irParaAlvo, aulasPorDia, escolhido, setEscolhido, controleDoCancelar, nomeMod,
    // os números da lateral
    cartao, ult, ha, em30, costuma, horario, faltas,
    // o plano do aluno
    agendaPronta, agendaErro, podeFixo, podeContratos, planosDoAluno, semRegra, gradeDe, tirando, setTirando, tirar, focar,
    // o quadro do Pôr horário fixo
    porEm, gradesDoQuadro, opcoes, escolhidas, limiteDaEscolha, professorEsc, setProfessorEsc, escolher, abrirEscolha, voltarAoCalendario, tirarDaEscolha, por,
  };
}
