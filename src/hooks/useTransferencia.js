// A conta e a gravação da Transferir carteira, divididas entre a tela do
// Stronilead (views/settings/transferir) e a página da STRONIX Gestão
// (views/configuracoes/paginas/TransferirPagina.jsx).
import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, documentId, getDocs, query, where } from 'firebase/firestore';
import { appId, PRESENCAS_PATH } from '../lib/firebase.js';
import { leadsWhere } from '../lib/settingsLeads.js';
import { isSeller } from '../lib/acesso.js';
import { hasModule, MODULES } from '../lib/modules.js';
import { hojeEmBrasilia } from '../lib/faltosos/dias.js';
import { modalidadeDoAluno, substitutosPossiveis } from '../lib/equipe/desligamento.js';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { MODO, TIPO, TURNOS, palavraDoTipo, problemaDasFatias, resumoDaTransferencia, turnosDoAluno } from '../lib/carteira/transferencia.js';
import {
  ESCOPOS, ESCOPO_PADRAO, buscar, destinos, diasDosMeses, itensDoPedido, marcacaoDoModo, mesesDaJanela, pagina, paginas, situacaoDe,
} from '../lib/carteira/telaTransferencia.js';
import { desfazerTransferencia, transferenciasRecentes, transferirCarteira } from '../lib/carteira/transferenciaApi.js';

// Os dias de presença de cada aluno nos meses da janela do turno, por id.
async function lerPresencas(db, leadIds, hojeDia) {
  const meses = mesesDaJanela(hojeDia);
  const ids = leadIds.flatMap((id) => meses.map((m) => `${id}_${m}`));
  const porLead = new Map();
  for (let i = 0; i < ids.length; i += 30) {
    const snap = await getDocs(query(collection(db, 'artifacts', appId, 'public', 'data', PRESENCAS_PATH), where(documentId(), 'in', ids.slice(i, i + 30))));
    snap.docs.forEach((d) => {
      const leadId = d.id.slice(0, d.id.lastIndexOf('_'));
      if (!porLead.has(leadId)) porLead.set(leadId, []);
      porLead.get(leadId).push(d.data());
    });
  }
  return new Map(leadIds.map((id) => [id, turnosDoAluno(diasDosMeses(porLead.get(id)), hojeDia)]));
}

export function useTransferencia({ db, usersList, appUser, leads, onLeadsChanged }) {
  const toast = useToast();
  const { professores = [], modalities = [], planos = [], contratos = [], contractThresholdDays = 30 } = useGeneralConfig();
  const gestao = hasModule(appUser?.tenantModules, MODULES.FALTOSOS);
  const hojeDia = hojeEmBrasilia();

  const [tipo, setTipo] = useState(TIPO.CONSULTOR);
  const [de, setDe] = useState('');
  const [escopos, setEscopos] = useState(ESCOPO_PADRAO[TIPO.CONSULTOR]);
  const [modo, setModo] = useState(MODO.TOTAL);
  const [turno, setTurno] = useState('noite');
  const [fatias, setFatias] = useState([{ pct: 60, para: '' }]);
  const [paraUnico, setParaUnico] = useState('');
  const [paraPorMod, setParaPorMod] = useState({});
  const [ajustes, setAjustes] = useState(() => new Map());
  const [busca, setBusca] = useState('');
  const [pag, setPag] = useState(1);
  const [carteira, setCarteira] = useState({ estado: 'vazio', leads: [] });
  const [turnos, setTurnos] = useState({ estado: 'vazio', porLead: new Map() });
  const [confirmar, setConfirmar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [recentes, setRecentes] = useState({ estado: 'lendo', lista: [] });
  const [desfazendo, setDesfazendo] = useState(null);
  const enviandoRef = useRef(false);

  const campo = tipo === TIPO.PROFESSOR ? 'professorId' : 'consultantId';

  // ---- Quem sai e quem recebe ----
  const sellers = useMemo(() => (usersList || []).filter((u) => isSeller(u) && u.ativo !== false), [usersList]);
  const contagem = useMemo(() => {
    const m = new Map();
    (leads || []).forEach((l) => { const id = l[campo]; if (id) m.set(id, (m.get(id) || 0) + 1); });
    return m;
  }, [leads, campo]);
  const deOpcoes = useMemo(() => {
    if (tipo === TIPO.PROFESSOR) {
      return professores.map((p) => ({ id: p.id, nome: p.ativo === false ? `${p.nome} (inativo)` : p.nome, nota: contagem.get(p.id) ? `${contagem.get(p.id)}` : null }));
    }
    // Consultores excluídos continuam como origem: a carteira deles precisa de destino.
    const ativos = new Set((usersList || []).map((u) => u.id));
    const orfaos = new Map();
    (leads || []).forEach((l) => {
      if (l.consultantId && !ativos.has(l.consultantId) && !orfaos.has(l.consultantId)) {
        orfaos.set(l.consultantId, { id: l.consultantId, nome: `${l.consultantName || 'Consultor'} (excluído)` });
      }
    });
    return [...sellers.map((u) => ({ id: u.id, nome: u.name, nota: contagem.get(u.id) ? `${contagem.get(u.id)}` : null })), ...orfaos.values()];
  }, [tipo, professores, sellers, usersList, leads, contagem]);
  const deNome = (tipo === TIPO.PROFESSOR ? professores.find((p) => p.id === de)?.nome : deOpcoes.find((o) => o.id === de)?.nome) || '';
  const deProfessor = tipo === TIPO.PROFESSOR ? professores.find((p) => p.id === de) || null : null;
  const recebe = useMemo(() => (tipo === TIPO.PROFESSOR
    ? professores.filter((p) => p.ativo !== false && p.id !== de).map((p) => ({ id: p.id, nome: p.nome, modalidadeIds: p.modalidadeIds || [] }))
    : sellers.filter((u) => u.id !== de).map((u) => ({ id: u.id, nome: u.name }))), [tipo, professores, sellers, de]);
  const nomeDe = (id) => recebe.find((r) => r.id === id)?.nome || '';

  // ---- A carteira de quem sai, lida na hora (a lista da tela é paginada) ----
  useEffect(() => {
    if (!de) return undefined;
    let vivo = true;
    leadsWhere(db, campo, '==', de)
      .then((lista) => { if (vivo) setCarteira({ estado: 'pronta', leads: lista }); })
      .catch((e) => { console.error('transferir-carteira', e?.code || e); if (vivo) setCarteira({ estado: 'erro', leads: [] }); });
    return () => { vivo = false; };
  }, [db, campo, de]);

  const contratoPorId = useMemo(() => new Map(contratos.map((c) => [c.id, c])), [contratos]);
  const multiMod = (deProfessor?.modalidadeIds || []).length > 1;
  const modalidadeDe = useMemo(() => (deProfessor && (deProfessor.modalidadeIds || []).length
    ? (a) => modalidadeDoAluno({ contrato: contratoPorId.get(a.currentContractId) ?? null, planos, modalidades: modalities, professor: deProfessor })
    : () => null), [deProfessor, contratoPorId, planos, modalities]);
  const modNome = useMemo(() => new Map(modalities.map((m) => [m.id, m.name])), [modalities]);

  const alunos = useMemo(() => {
    const ativos = ESCOPOS[tipo].filter((e) => escopos.includes(e.id));
    const agora = new Date();
    return carteira.leads
      .filter((l) => l[campo] === de && ativos.some((e) => e.match(l)))
      .map((l) => ({ ...l, nome: l.name || 'Sem nome', situacao: situacaoDe(l, { agora, hojeDia, limiarDias: contractThresholdDays, presencaOn: gestao }) }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [carteira.leads, tipo, escopos, campo, de, hojeDia, contractThresholdDays, gestao]);

  // ---- Turno: os dias de presença, lidos só quando o modo pede ----
  const chaveTurno = modo === MODO.TURNO && gestao ? alunos.map((a) => a.id).join(',') : '';
  useEffect(() => {
    if (!chaveTurno) return undefined;
    let vivo = true;
    // Lead não frequenta a academia: só cliente tem turno (decisão da proposta).
    const ids = alunos.filter((a) => a.situacao !== 'lead' && a.situacao !== 'perda').map((a) => a.id);
    lerPresencas(db, ids, hojeDia)
      .then((porLead) => { if (vivo) setTurnos({ estado: 'pronto', porLead, chave: chaveTurno }); })
      .catch((e) => { console.error('transferir-turno', e?.code || e); if (vivo) setTurnos({ estado: 'erro', porLead: new Map(), chave: chaveTurno }); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, chaveTurno, hojeDia]);
  const turnosProntos = turnos.estado === 'pronto' && turnos.chave === chaveTurno;
  const turnoDe = (a) => (turnosProntos ? turnos.porLead.get(a.id) ?? null : null);

  // ---- A marcação e quem vai para quem ----
  const problemaFatias = modo === MODO.PORCENTAGEM ? problemaDasFatias(fatias) : null;
  const { base, semDados } = useMemo(() => {
    if (modo === MODO.PORCENTAGEM && problemaFatias) return { base: new Map(), semDados: new Set() };
    if (modo === MODO.TURNO && !turnosProntos) return { base: new Map(), semDados: new Set() };
    return marcacaoDoModo({
      modo, alunos, turno, turnoDe, fatias,
      estratoDe: (a) => `${modalidadeDe(a) ?? ''}|${a.situacao}`,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo, alunos, turno, turnosProntos, fatias, problemaFatias, modalidadeDe]);
  const mapa = useMemo(() => destinos({
    tipo, modo, alunos, base, ajustes, fatias, paraUnico, paraPorModalidade: multiMod ? paraPorMod : null,
    modalidadeDe, professores,
  }), [tipo, modo, alunos, base, ajustes, fatias, paraUnico, paraPorMod, multiMod, modalidadeDe, professores]);
  const { itens, porPessoa } = itensDoPedido(mapa);
  const faltaQuem = [...mapa.values()].filter((d) => d.motivo === 'falta').length;
  const semModalidade = [...mapa.values()].filter((d) => d.motivo === 'modalidade').length;

  // As modalidades com aluno marcado pedem quem recebe, cada uma (decisão 6).
  const modsComAluno = useMemo(() => {
    if (!multiMod) return [];
    const ids = new Set(alunos.map(modalidadeDe).filter(Boolean));
    return substitutosPossiveis(deProfessor, professores).filter((s) => ids.has(s.modalidadeId));
  }, [multiMod, alunos, modalidadeDe, deProfessor, professores]);

  const limparMarcacao = () => { setAjustes(new Map()); setPag(1); setResultado(null); };
  const trocarTipo = (t) => { setTipo(t); setDe(''); setEscopos(ESCOPO_PADRAO[t]); setParaUnico(''); setParaPorMod({}); setFatias([{ pct: 60, para: '' }]); setModo(MODO.TOTAL); setCarteira({ estado: 'vazio', leads: [] }); limparMarcacao(); };
  const trocarDe = (id) => { setDe(id); setCarteira({ estado: id ? 'lendo' : 'vazio', leads: [] }); setParaUnico(''); setParaPorMod({}); setFatias((f) => f.map((x) => ({ ...x, para: x.para === id ? '' : x.para }))); limparMarcacao(); };
  const marcar = (id, v) => setAjustes((m) => new Map(m).set(id, v));
  const marcarTodos = (v) => setAjustes(new Map(alunos.map((a) => [a.id, v])));

  // ---- Recentes e Desfazer ----
  const lerRecentes = () => transferenciasRecentes().then((r) => setRecentes(r.erro ? { estado: 'erro', lista: [] } : { estado: 'pronto', lista: r.transferencias || [] }));
  useEffect(() => { lerRecentes(); }, []);

  const enviar = async () => {
    if (enviandoRef.current || !itens.length) return;
    enviandoRef.current = true;
    setEnviando(true);
    const r = await transferirCarteira({ tipo, de, itens });
    enviandoRef.current = false;
    setEnviando(false);
    setConfirmar(false);
    if (r.erro) { toast.error(r.erro); return; }
    setResultado({ ...r, tipo, deNome, nomes: new Map(alunos.map((a) => [a.id, a.nome])) });
    toast.success(`${palavraDoTipo(tipo, r.passados)} ${r.passados === 1 ? 'passou' : 'passaram'}.`);
    setCarteira((c) => ({ ...c, leads: c.leads.filter((l) => !itens.some((i) => i.leadId === l.id) || r.pulados?.some((p) => p.leadId === l.id)) }));
    setAjustes(new Map());
    onLeadsChanged?.();
    lerRecentes();
  };

  const desfazer = async (id) => {
    if (desfazendo) return;
    setDesfazendo(id);
    const r = await desfazerTransferencia(id);
    setDesfazendo(null);
    if (r.erro) { toast.error(r.erro); return; }
    toast.success(r.ficaram ? `${r.devolvidos} voltaram. ${r.ficaram} ficaram, porque já tinham mudado de novo.` : `${r.devolvidos} voltaram.`);
    if (resultado?.transferenciaId === id) setResultado(null);
    if (de) trocarDe(de);
    onLeadsChanged?.();
    lerRecentes();
  };

  const visiveis = buscar(alunos, busca);
  const total = paginas(visiveis.length);
  const pagAtual = Math.min(pag, total);
  const linhas = pagina(visiveis, pagAtual);
  const resumo = itens.length ? resumoDaTransferencia({ tipo, deNome, porPessoa: [...porPessoa].map(([id, n]) => [nomeDe(id), n]) }) : null;
  const falta = !de ? 'Escolha de quem sai a carteira.'
    : carteira.estado === 'lendo' ? 'Lendo a carteira…'
      : carteira.estado === 'erro' ? 'Não deu para ler a carteira. Escolha de novo.'
        : problemaFatias || (modo === MODO.TURNO && !turnosProntos ? (turnos.estado === 'erro' ? 'Não deu para ler os horários. Escolha o modo de novo.' : 'Lendo os horários da catraca…') : null)
          || (faltaQuem ? 'Escolha quem recebe.' : null)
          || (!itens.length ? 'Marque ao menos um.' : null);

  const turnoTexto = (a) => {
    if (a.situacao === 'lead' || a.situacao === 'perda') return 'lead não frequenta';
    const t = turnoDe(a);
    if (!t) return 'sem horário suficiente';
    return t.turnos.length ? t.turnos.map((id) => TURNOS.find((x) => x.id === id).nome).join(' e ') : 'sem um turno forte';
  };

  return {
    gestao, campo, tipo, de, deNome, deOpcoes, recebe, nomeDe, escopos, setEscopos, modo, setModo, turno, setTurno,
    fatias, setFatias, paraUnico, setParaUnico, paraPorMod, setParaPorMod, busca, setBusca, setPag, carteira,
    confirmar, setConfirmar, enviando, resultado, recentes, desfazendo, multiMod, modsComAluno, modNome,
    modalidadeDe, alunos, mapa, itens, semDados, faltaQuem, semModalidade, linhas, total, pagAtual, resumo, falta,
    turnoTexto, limparMarcacao, trocarTipo, trocarDe, marcar, marcarTodos, enviar, desfazer,
  };
}
