// A leitura das mensagens automáticas: as automações e os ajustes, ao vivo, e
// os dados da prévia "quem recebe hoje" (clientes, parcelas e contratos), só
// com o editor aberto. `active` é o portão de ociosidade do App.
import { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { appId, LEADS_PATH, MENSAGENS_AJUSTES_ID, MENSAGENS_AUTOMACOES_PATH, MENSAGENS_CONFIG_PATH, MENSAGENS_FILA_PATH, MENSAGENS_REGUAS_CONFIG_ID, MENSAGENS_REGUAS_CONFIG_PATH, MENSAGENS_REGUAS_PATH, MENSAGENS_SAIDAS_PATH } from '../lib/firebase.js';
import { normalizarAjustes } from '../lib/mensagens/ajustes.js';
import { normalizarConfig } from '../lib/mensagens/reguas.js';
import { pedirAoZap } from '../lib/mensagens/numeroZap.js';
import { clientsAllQuerySpec } from '../lib/leadQueries.js';
import { usePagedLeads } from './usePagedLeads.js';
import { useTitulosAbertosEntre, useTitulosPagosNoDia } from './useTitulosFinanceiro.js';
import { somarDias } from '../lib/faltosos/dias.js';

const base = (db) => [db, 'artifacts', appId, 'public', 'data'];

// { automacoes, ajustes, pronto, erro }. `ajustes.existe` diz se o documento
// já foi gravado (a primeira tela aparece enquanto não foi).
export function useMensagens({ db, active = true }) {
  const [automacoes, setAutomacoes] = useState({ lista: null, erro: false });
  const [ajustes, setAjustes] = useState({ doc: undefined, erro: false });

  useEffect(() => {
    if (!db || !active) return undefined;
    return onSnapshot(
      collection(...base(db), MENSAGENS_AUTOMACOES_PATH),
      (snap) => setAutomacoes({ lista: snap.docs.map((d) => ({ ...d.data(), id: d.id })), erro: false }),
      (e) => { console.error('mensagens: leitura das automações', e); setAutomacoes({ lista: null, erro: true }); },
    );
  }, [db, active]);

  useEffect(() => {
    if (!db || !active) return undefined;
    return onSnapshot(
      doc(...base(db), MENSAGENS_CONFIG_PATH, MENSAGENS_AJUSTES_ID),
      (snap) => setAjustes({ doc: snap.exists() ? snap.data() : null, erro: false }),
      (e) => { console.error('mensagens: leitura dos ajustes', e); setAjustes({ doc: undefined, erro: true }); },
    );
  }, [db, active]);

  return useMemo(() => ({
    automacoes: automacoes.lista || [],
    ajustes: { ...normalizarAjustes(ajustes.doc), existe: Boolean(ajustes.doc) },
    pronto: automacoes.lista !== null && ajustes.doc !== undefined,
    erro: automacoes.erro || ajustes.erro,
  }), [automacoes, ajustes]);
}

const CLIENTES_SPEC_KEY = 'mensagens-clientes';
// A janela das parcelas lidas para a prévia: o vencimento pode estar até 30
// dias antes ou depois de hoje (diasMax do gatilho).
const JANELA_DIAS = 30;

// Os dados da prévia, lidos só com `ativo` (o editor aberto). Devolve
// { leads, titulos, pronto, erro }.
export function useDadosDaPrevia({ db, hoje, ativo }) {
  const spec = useMemo(() => clientsAllQuerySpec(), []);
  const clientes = usePagedLeads({ db, path: LEADS_PATH, spec, specKey: CLIENTES_SPEC_KEY, enabled: ativo });
  const abertos = useTitulosAbertosEntre({ db, de: somarDias(hoje, -JANELA_DIAS), ate: somarDias(hoje, JANELA_DIAS), active: ativo });
  const pagos = useTitulosPagosNoDia({ db, dia: hoje, active: ativo });
  return useMemo(() => {
    const titulos = abertos.titulos && pagos.titulos ? [...abertos.titulos, ...pagos.titulos] : null;
    return {
      leads: clientes.items,
      titulos: titulos || [],
      pronto: ativo && clientes.ready && !clientes.error && titulos !== null,
      erro: Boolean(clientes.error) || abertos.erro || pagos.erro,
    };
  }, [ativo, clientes.items, clientes.ready, clientes.error, abertos, pagos]);
}

// A fila de um dia (aba Enviadas), ao vivo, só com a aba aberta. Devolve
// { itens, pronto, erro } com o dia junto, para não mostrar o dia anterior.
export function useFilaDoDia({ db, dia, ativo }) {
  const [estado, setEstado] = useState({ dia: null, itens: null, erro: false });
  useEffect(() => {
    if (!db || !ativo || !dia) return undefined;
    return onSnapshot(
      query(collection(...base(db), MENSAGENS_FILA_PATH), where('dia', '==', dia)),
      (snap) => setEstado({ dia, itens: snap.docs.map((d) => ({ ...d.data(), id: d.id })), erro: false }),
      (e) => { console.error('mensagens: leitura da fila', e); setEstado({ dia, itens: null, erro: true }); },
    );
  }, [db, dia, ativo]);
  const doDia = estado.dia === dia;
  return { itens: doDia ? estado.itens || [] : [], pronto: doDia && estado.itens !== null, erro: doDia && estado.erro };
}

// Quem pediu para não receber (SAIR no WhatsApp ou o link do e-mail), ao vivo,
// só com a aba aberta. Devolve { saidas, pronto, erro }.
export function useSaidas({ db, ativo }) {
  const [estado, setEstado] = useState({ lista: null, erro: false });
  useEffect(() => {
    if (!db || !ativo) return undefined;
    return onSnapshot(
      collection(...base(db), MENSAGENS_SAIDAS_PATH),
      (snap) => setEstado({ lista: snap.docs.map((d) => ({ ...d.data(), id: d.id })), erro: false }),
      (e) => { console.error('mensagens: leitura das saídas', e); setEstado({ lista: null, erro: true }); },
    );
  }, [db, ativo]);
  return { saidas: estado.lista || [], pronto: estado.lista !== null, erro: estado.erro };
}

// As réguas de follow-up dos leads e a configuração delas (preços e passes),
// ao vivo, só com a aba Leads aberta. Devolve { reguas, config, pronto, erro };
// `config.existe` diz se a academia já passou pela primeira vez.
export function useReguas({ db, ativo }) {
  const [reguas, setReguas] = useState({ lista: null, erro: false });
  const [config, setConfig] = useState({ doc: undefined, erro: false });

  useEffect(() => {
    if (!db || !ativo) return undefined;
    return onSnapshot(
      collection(...base(db), MENSAGENS_REGUAS_PATH),
      (snap) => setReguas({ lista: snap.docs.map((d) => ({ ...d.data(), id: d.id })), erro: false }),
      (e) => { console.error('mensagens: leitura das réguas', e); setReguas({ lista: null, erro: true }); },
    );
  }, [db, ativo]);

  useEffect(() => {
    if (!db || !ativo) return undefined;
    return onSnapshot(
      doc(...base(db), MENSAGENS_REGUAS_CONFIG_PATH, MENSAGENS_REGUAS_CONFIG_ID),
      (snap) => setConfig({ doc: snap.exists() ? snap.data() : null, erro: false }),
      (e) => { console.error('mensagens: leitura da configuração das réguas', e); setConfig({ doc: undefined, erro: true }); },
    );
  }, [db, ativo]);

  return useMemo(() => ({
    reguas: reguas.lista || [],
    config: { ...normalizarConfig(config.doc), existe: Boolean(config.doc) },
    pronto: reguas.lista !== null && config.doc !== undefined,
    erro: reguas.erro || config.erro,
  }), [reguas, config]);
}

// Os números de 30 dias de cada régua e a lista "Na régua agora". O estado de
// cada lead nas réguas só o servidor lê, então vem da ação
// mensagens-reguas-leads do api/zap.js, uma vez ao abrir e de novo quando
// `versao` muda. Enquanto relê, os dados de antes ficam na tela.
// { dados: { resultados, linhas, total, dias } | null, erro, carregando }.
export function useTelaDasReguas({ ativo, versao = 0 }) {
  const chave = ativo ? versao : null;
  const [lido, setLido] = useState({ chave: undefined, dados: null, erro: null });
  useEffect(() => {
    if (chave === null) return undefined;
    let vivo = true;
    pedirAoZap('mensagens-reguas-leads').then(
      (dados) => { if (vivo) setLido({ chave, dados, erro: null }); },
      (e) => {
        console.error('mensagens: leitura da tela das réguas', e?.code);
        if (vivo) setLido((x) => ({ chave, dados: x.dados, erro: e?.message || 'Não deu para ler as réguas agora.' }));
      },
    );
    return () => { vivo = false; };
  }, [chave]);
  return { dados: lido.dados, erro: lido.erro, carregando: chave !== null && lido.chave !== chave };
}
