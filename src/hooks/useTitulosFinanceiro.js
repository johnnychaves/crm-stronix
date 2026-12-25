// A leitura da tela Financeiro (spec 2026-12-01-financeiro-contas-a-receber,
// "Leitura"). Três listas ao vivo (as vencidas, as em aberto de uma janela e
// as pagas num dia) e a soma do que está em aberto, pelo
// getAggregateFromServer. As vencidas e a janela usam o índice (status,
// vencimento), que já existe; o dia usa o índice automático de campo único.
// `active` é o portão de ociosidade do App: com ele fechado, nada é lido.
import { useEffect, useState } from 'react';
import { collection, count, getAggregateFromServer, getDocs, onSnapshot, query, sum, where } from 'firebase/firestore';
import { appId, TITULOS_PATH } from '../lib/firebase.js';
import { instantesDaJanela } from '../lib/financeiro/vendas.js';
import { useSemTitulosDeTeste } from './useSemTitulosDeTeste.js';
import { descontarAbertosDeTeste } from '../lib/clienteTeste.js';

const col = (db) => collection(db, 'artifacts', appId, 'public', 'data', TITULOS_PATH);

// Uma assinatura por consulta, descrita por [campo, operador, valor]. O estado
// guarda a chave da consulta, para a troca de janela não mostrar a lista de
// antes. Devolve { titulos, erro }: titulos é null enquanto carrega e na falha.
function useAoVivo(db, wheres, active, comTeste = false) {
  const chave = wheres ? JSON.stringify(wheres) : null;
  const [estado, setEstado] = useState({ chave: null, titulos: null, erro: false });
  useEffect(() => {
    if (!db || !chave || !active) return undefined;
    const q = query(col(db), ...JSON.parse(chave).map(([f, op, v]) => where(f, op, v)));
    return onSnapshot(
      q,
      // O id do documento vence um campo `id` que o dado traga.
      (snap) => setEstado({ chave, titulos: snap.docs.map((d) => ({ ...d.data(), id: d.id })), erro: false }),
      (e) => { console.error('financeiro: leitura dos títulos', e); setEstado({ chave, titulos: null, erro: true }); },
    );
  }, [db, chave, active]);
  // As parcelas do cliente de teste ficam fora da tela (clienteTeste.js), menos
  // com `comTeste`: o bloqueio por inadimplência vale para ele também.
  const lidos = estado.chave === chave ? estado.titulos : null;
  const semTeste = useSemTitulosDeTeste(lidos);
  const titulos = comTeste ? lidos : semTeste;
  return estado.chave === chave ? { titulos, erro: estado.erro } : { titulos: null, erro: false };
}

// `dono`: o uid de quem tem "Só os dele" no Financeiro (donoFiltro, em
// acesso.js); com ele, a consulta pede só as parcelas da pessoa, que é o que a
// regra deixa ler (perfis de acesso, PR 5). Sem ele, a academia inteira.
const comDono = (dono, wheres) => (wheres && dono ? [['donoAuthUid', '==', dono], ...wheres] : wheres);

export const useTitulosVencidos = ({ db, hoje, dono = null, active = true, comTeste = false }) =>
  useAoVivo(db, comDono(dono, hoje ? [['status', '==', 'aberto'], ['vencimento', '<', hoje]] : null), active, comTeste);

export const useTitulosAbertosEntre = ({ db, de, ate, dono = null, active = true }) =>
  useAoVivo(db, comDono(dono, de && ate ? [['status', '==', 'aberto'], ['vencimento', '>=', de], ['vencimento', '<=', ate]] : null), active);

// O título desfeito volta a aberto e perde o recebimento, então sai daqui sozinho.
export const useTitulosPagosNoDia = ({ db, dia, dono = null, active = true }) =>
  useAoVivo(db, comDono(dono, dia ? [['recebimento.data', '==', dia]] : null), active);

// As parcelas com link de pagamento criado desde `desde` (ISO, aba Links do
// STRONIX Pay). Sem dono, índice automático de um campo; com dono, o índice
// (donoAuthUid, pagamentoLink.criadoEm).
export const useTitulosComLink = ({ db, desde, dono = null, active = true }) =>
  useAoVivo(db, comDono(dono, desde ? [['pagamentoLink.criadoEm', '>=', desde]] : null), active);
// As pagas entre dois dias (os Relatórios, no máximo um ano). Com dono, usa o
// índice (donoAuthUid, recebimento.data).
export const useTitulosPagosEntre = ({ db, de, ate, dono = null, active = true }) =>
  useAoVivo(db, comDono(dono, de && ate ? [['recebimento.data', '>=', de], ['recebimento.data', '<=', ate]] : null), active);

// A soma e a contagem de tudo o que está em aberto na academia. Relê a cada
// `versao` (a tela soma 1 a cada gravação), a cada `assinatura` nova (o texto
// que muda quando as listas ao vivo mudam, por gravação de outra aba ou pessoa)
// e a cada volta do portão. Devolve
// null enquanto a primeira resposta não chega, { erro: true } na falha e
// { centavos, qtd } no resto.
// `leadsDeTeste` (ids, em texto separado por vírgula) são os clientes de teste
// (clienteTeste.js): as parcelas deles são lidas à parte, pelo leadId (o mesmo
// caminho da aba Financeiro da ficha), e o que está em aberto sai da soma.
export function useTotaisAReceber({ db, dono = null, active = true, versao = 0, assinatura = '', leadsDeTeste = '' }) {
  const [estado, setEstado] = useState(null);
  useEffect(() => {
    if (!db || !active) return undefined;
    let vivo = true;
    const doDono = dono ? [where('donoAuthUid', '==', dono)] : [];
    const ids = leadsDeTeste ? leadsDeTeste.split(',') : [];
    const lotes = [];
    for (let i = 0; i < ids.length; i += 30) lotes.push(ids.slice(i, i + 30));
    Promise.all([
      getAggregateFromServer(query(col(db), ...doDono, where('status', '==', 'aberto')), { centavos: sum('valorCentavos'), qtd: count() }),
      ...lotes.map((lote) => getDocs(query(col(db), where('leadId', 'in', lote), ...doDono))),
    ])
      .then(([soma, ...snaps]) => {
        if (!vivo) return;
        const deTeste = snaps.flatMap((snap) => snap.docs.map((d) => d.data()));
        setEstado(descontarAbertosDeTeste(soma.data(), deTeste));
      })
      .catch((e) => { console.error('financeiro: soma do que está em aberto', e); if (vivo) setEstado({ erro: true }); });
    return () => { vivo = false; };
  }, [db, dono, active, versao, assinatura, leadsDeTeste]);
  return estado;
}

// As parcelas criadas entre dois dias de Brasília (aba Vendas, spec
// 2026-12-02-financeiro-vendas): as avulsas do período e as parcelas das vendas,
// para o pagamento. Fica fora do useAoVivo porque o JSON da chave viraria a
// data em texto. Sem dono, a consulta é por um campo só (índice automático);
// com dono, usa o índice (donoAuthUid, criadoEm).
export function useTitulosCriadosEntre({ db, de, ate, dono = null, active = true }) {
  const chave = de && ate ? `${de}|${ate}|${dono || ''}` : null;
  const [estado, setEstado] = useState({ chave: null, titulos: null, erro: false });
  useEffect(() => {
    if (!db || !chave || !active) return undefined;
    const [d, a, uid] = chave.split('|');
    const { inicio, fim } = instantesDaJanela({ de: d, ate: a });
    const q = query(col(db), ...(uid ? [where('donoAuthUid', '==', uid)] : []), where('criadoEm', '>=', inicio), where('criadoEm', '<', fim));
    return onSnapshot(
      q,
      (snap) => setEstado({ chave, titulos: snap.docs.map((d2) => ({ ...d2.data(), id: d2.id })), erro: false }),
      (e) => { console.error('financeiro: parcelas criadas no período', e); setEstado({ chave, titulos: null, erro: true }); },
    );
  }, [db, chave, active]);
  const titulos = useSemTitulosDeTeste(estado.chave === chave ? estado.titulos : null);
  return estado.chave === chave ? { titulos, erro: estado.erro } : { titulos: null, erro: false };
}

// As parcelas de uma lista de contratos (a aba Recorrentes), em grupos de 30,
// que é o que o `in` aceita. Só igualdades: sem índice composto, também com
// "Só os dele". `ids` é a lista de contratos; a mudança dela refaz a leitura.
const POR_GRUPO = 30;
export function useTitulosDosContratos({ db, ids, dono = null, active = true }) {
  const chave = active && ids ? JSON.stringify([dono, [...new Set(ids)].sort()]) : null;
  const [estado, setEstado] = useState({ chave: null, grupos: {}, erro: false });
  useEffect(() => {
    if (!db || !chave) return undefined;
    const [donoDaVez, lista] = JSON.parse(chave);
    const saidas = [];
    for (let i = 0; i < lista.length; i += POR_GRUPO) {
      const q = query(col(db), ...(donoDaVez ? [where('donoAuthUid', '==', donoDaVez)] : []), where('contratoId', 'in', lista.slice(i, i + POR_GRUPO)));
      saidas.push(onSnapshot(
        q,
        (snap) => setEstado((e) => ({
          chave, erro: e.chave === chave && e.erro,
          grupos: { ...(e.chave === chave ? e.grupos : {}), [i]: snap.docs.map((d) => ({ ...d.data(), id: d.id })) },
        })),
        (e) => { console.error('financeiro: parcelas dos contratos', e); setEstado({ chave, grupos: {}, erro: true }); },
      ));
    }
    return () => saidas.forEach((sair) => sair());
  }, [db, chave]);
  const total = chave ? Math.ceil(JSON.parse(chave)[1].length / POR_GRUPO) : 0;
  const certa = estado.chave === chave;
  const pronto = chave && (total === 0 || (certa && !estado.erro && Object.keys(estado.grupos).length === total));
  return { titulos: pronto ? (total ? Object.values(estado.grupos).flat() : []) : null, erro: Boolean(chave) && certa && estado.erro };
}
