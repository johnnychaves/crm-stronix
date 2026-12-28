import { useEffect, useMemo, useRef, useState } from 'react';
import { useRegistroDaFicha } from './useRegistroDaFicha.js';
import {
  CATEGORIAS_DA_GAVETA, COLUNAS_DO_CSV, filtrarRegistro, juntarRegistro, legadoDaLinhaDoTempo, linhasDoRegistro,
  linhasParaCsv, pessoasDoRegistro,
} from '../lib/registroLeitura.js';
import { ehDoTrancamento } from '../lib/registro.js';
import { downloadCsv, toCsv } from '../lib/csvExport.js';
import { dismissIntro } from '../lib/rotinasWrites.js';
import { REGISTRO_TUTORIAL_ID, marcarTutorialVistoNaSessao, passosDoRegistro, registroTutorialVisto } from '../lib/registroTutorial.js';

// O Registro geral por trás da tela: a leitura, os filtros, a planilha e o tutorial.
// Usado pela RegistroGaveta (Stronilead) e pela RegistroDaFicha (Gestão).

// O resumo da linha fechada: a primeira mudança, ou a primeira linha, ou o alvo.
export function resumoDe(e) {
  const m = e.mudancas?.[0];
  if (m) return { antes: m.antes, depois: m.depois, extra: e.mudancas.length > 1 ? `+${e.mudancas.length - 1}` : null };
  const l = e.linhas?.[0];
  if (l) return { texto: `${l.rotulo}: ${l.valor}` };
  return e.alvo ? { texto: e.alvo } : null;
}

function useFiltros() {
  const [cats, setCats] = useState([]);
  const [periodo, setPeriodo] = useState('tudo');
  const [pessoa, setPessoa] = useState('');
  const [busca, setBusca] = useState('');
  const ativos = (cats.length ? 1 : 0) + (periodo !== 'tudo' ? 1 : 0) + (pessoa ? 1 : 0) + (busca ? 1 : 0);
  const limpar = () => { setCats([]); setPeriodo('tudo'); setPessoa(''); setBusca(''); };
  return { cats, setCats, periodo, mudarPeriodo: setPeriodo, pessoa, setPessoa, busca, setBusca, ativos, limpar };
}

// `gestao`: a academia tem o Stronix 2.0. Sem ele (o Stronilead) não há
// Financeiro nem trancamento: a categoria some do filtro e as linhas de
// trancamento, gravadas antes ou lidas da Linha do tempo, não aparecem.
// O tutorial em balões (registroTutorial.js) abre sozinho na primeira vez,
// depois que a lista chegou e a gaveta terminou de entrar; o "Como usar" o
// mostra de novo. `appUser` diz se a pessoa já viu e grava a marca.
export function useRegistroGeral({ open, onOpenChange, db, lead, interactions, podeExportar, gestao, appUser }) {
  const { linhas, erro } = useRegistroDaFicha({ db, leadId: lead?.id, active: open });
  const f = useFiltros();
  const [aberto, setAberto] = useState(null);
  // O foco abre no título (a busca não pega o foco sozinha). O id do título é
  // do Radix, que liga a gaveta ao nome dela: não o troque.
  const tituloRef = useRef(null);
  const todas = useMemo(() => {
    if (!linhas) return null;
    const gravadas = linhasDoRegistro(linhas);
    const tudo = juntarRegistro(gravadas, legadoDaLinhaDoTempo(interactions || [], gravadas));
    return gestao ? tudo : tudo.filter((r) => !ehDoTrancamento(r.tipo) && r.categoria !== 'financeiro');
  }, [linhas, interactions, gestao]);
  const categorias = useMemo(() => (gestao ? CATEGORIAS_DA_GAVETA : CATEGORIAS_DA_GAVETA.filter((c) => c.id !== 'financeiro')), [gestao]);
  const { cats, periodo, pessoa, busca } = f;
  const lista = useMemo(() => (todas ? filtrarRegistro(todas, { cats, periodo, pessoa, busca }) : []), [todas, cats, periodo, pessoa, busca]);
  const pessoas = useMemo(() => pessoasDoRegistro(todas || []), [todas]);

  const [passo, setPasso] = useState(null);
  const [jaViu, setJaViu] = useState(() => registroTutorialVisto(appUser));
  const prontaParaTutorial = open && Boolean(todas) && !erro;
  useEffect(() => {
    if (!prontaParaTutorial || jaViu) return undefined;
    // Espera a gaveta terminar de deslizar (500 ms): antes disso as caixas
    // ainda andam e a luz acenderia fora do lugar.
    const t = window.setTimeout(() => setPasso((p) => (p == null ? 0 : p)), 600);
    return () => window.clearTimeout(t);
  }, [prontaParaTutorial, jaViu]);
  const passos = useMemo(() => passosDoRegistro({
    gestao, temRegistro: Boolean(todas?.length), temLinha: lista.length > 0, podeExportar,
  }), [gestao, todas, lista.length, podeExportar]);
  const fecharTutorial = () => {
    setPasso(null);
    tituloRef.current?.focus();
    if (jaViu) return;
    setJaViu(true);
    marcarTutorialVistoNaSessao(appUser);
    if (db && appUser?.id) dismissIntro({ db, userId: appUser.id, introId: REGISTRO_TUTORIAL_ID }).catch(() => {});
  };
  const mudarAberta = (aberta) => {
    if (!aberta) setPasso(null);
    onOpenChange?.(aberta);
  };

  const exportar = () => {
    const hoje = new Date().toISOString().slice(0, 10);
    downloadCsv(`registro-geral-${hoje}.csv`, toCsv(linhasParaCsv(lista), COLUNAS_DO_CSV));
  };

  const descricao = !todas ? (erro ? 'Não deu para ler o registro.' : 'Lendo o registro…')
    : `${lead?.name || 'Cliente'} · ${f.ativos ? `${lista.length} de ${todas.length}` : todas.length} ${todas.length === 1 ? 'registro' : 'registros'}`;

  return {
    f, categorias, pessoas, todas, lista, erro, aberto, abrir: (id) => setAberto(aberto === id ? null : id), descricao, exportar,
    tituloRef, passos, passo, setPasso, fecharTutorial, mudarAberta,
    // O Esc fecha só o passeio enquanto ele está aberto.
    seguraEsc: (e) => { if (passo != null && passos[passo]) e.preventDefault(); },
  };
}
