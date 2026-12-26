// A tela Financeiro (spec 2026-12-01-financeiro-contas-a-receber; mockup opção
// C). Desde o menu em grupo (Johnny, 25/12/2026), cada submenu da lateral é uma
// seção desta casca (menuFinanceiro.js), com o próprio título: Contas a receber
// (abas Cobrar e A vencer, com a faixa de três números e o Nova cobrança),
// Caixa do dia, Vendas, STRONIX Pay (Links e Recorrentes) e Notas fiscais. A
// aba e a seção saem do endereço (sub). Os filtros moram no endereço (useScreenParams, tabela
// financeiro). Esta casca lê e repassa; as contas são as de
// telaFinanceiro.js e de cobranca.js.
//
// Leitura, toda presa ao portão de ociosidade (listenersActive) e só do que a
// seção aberta mostra: as vencidas (a fila e os Recorrentes), os abertos da
// janela da aba A vencer (na Cobrar, a desta semana), os pagos de hoje (Entrou
// hoje, o cartão ao lado da fila e o Caixa), os pagos do dia escolhido no Caixa
// (só quando ele não é hoje), a soma do que está em aberto (só em Contas a
// receber e sem Consultor escolhido), as parcelas criadas no período (só na aba
// Vendas) e os leads dos títulos. Os contratos vêm do
// useGeneralConfig, que o App já assina; com o Consultor escolhido, as listas
// esperam por eles (contratosProntos), senão um título some por falta do
// contrato que diz o dono. Os hooks não têm a academia nas dependências: o App
// monta a tela com key pela academia, e o "Acessar como" remonta tudo.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs.jsx';
import { FilterBar } from '../dashboard/DashFilterBar.jsx';
import { ConsultoresControl } from '../relatorios/RelatoriosToolbar.jsx';
import { useScreenParams } from '../../hooks/useScreenParams.js';
import { useMinuteClock } from '../../hooks/useMinuteClock.js';
import { useLeadsPorId } from '../../hooks/useLeadsPorId.js';
import { useTitulosAbertosEntre, useTitulosComLink, useTitulosCriadosEntre, useTitulosDosContratos, useTitulosPagosNoDia, useTitulosVencidos, useTotaisAReceber } from '../../hooks/useTitulosFinanceiro.js';
import { useNotasDoMes, useNotasPendentes } from '../../hooks/useNotas.js';
import { useAcoesDaNota } from '../../hooks/useAcoesDaNota.js';
import { useTitulosPagosDoMes } from '../../hooks/useTitulosPagosDoMes.js';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { mesDoDia, notasDoRecorte, precisamDeVoce, recebidosSemNota, semNotaDoMes } from '../../lib/notaFiscalMes.js';
import { useZipDoContador } from '../../hooks/useZipDoContador.js';
import { normalizeContracts } from '../../lib/operacional/base.js';
import { leadsDeTeste } from '../../lib/clienteTeste.js';
import { PERIODO_DAS_VENDAS, janelaVendas, vendasDoPeriodo } from '../../lib/financeiro/vendas.js';
import { screenParamsQuery } from '../../lib/screenParams.js';
import { donoFiltro, isSeller } from '../../lib/acesso.js';
import { abaDoFinanceiro, ligadosDoFinanceiro, secaoDaAba } from '../../lib/financeiro/menuFinanceiro.js';
import { acoesDoFinanceiro, acoesDoPagar } from '../../lib/financeiro/permissoes.js';
import { hojeEmBrasilia } from '../../lib/financeiro/titulos.js';
import { saidasDoDia } from '../../lib/contasPagar/caixa.js';
import { agruparPorVencimento, caixaDoDia, itensDaFila } from '../../lib/financeiro/cobranca.js';
import { LIMITE_LISTA, PERIODO_PADRAO, assinaturaDasListas, cortarGrupos, doRecorte, janelaAReceber, numerosDaFaixa } from '../../lib/financeiro/telaFinanceiro.js';
import { FaixaFinanceiro } from './FaixaFinanceiro.jsx';
import { CobrarAba } from './CobrarAba.jsx';
import { AReceberAba } from './AReceberAba.jsx';
import { CaixaAba } from './CaixaAba.jsx';
import { VendasAba } from './VendasAba.jsx';
import { LinksAba } from './LinksAba.jsx';
import { RecorrentesAba } from './RecorrentesAba.jsx';
import { contratosDaAba, faltaCobrar, listaDosRecorrentes, mesesDoCartao, painelDosRecorrentes } from '../../lib/pay/recorrentesTela.js';
import { desdeDaAbaLinks, linksDaTela } from '../../lib/pay/link.js';
import { COLUNAS_DA_PLANILHA, leadsParaLer, linhasDoMes, mesDaConta, planilhaDoMes, quemPagou } from '../../lib/pay/conta.js';
import { downloadCsv, toCsv } from '../../lib/csvExport.js';
import { useContaDoPay, useDentroDoRepasse } from '../../hooks/useContaDoPay.js';
import { useDevolverPagamento } from '../../hooks/useDevolverPagamento.js';
import { PayResumoAba } from './PayResumoAba.jsx';
import { PayPagamentosAba } from './PayPagamentosAba.jsx';
import { PayRepassesAba } from './PayRepassesAba.jsx';
import { FitAba } from './FitAba.jsx';
import { useCategoriasDoPagar, useContasPagasNoDia } from '../../hooks/useContasPagar.js';
import { PagarAba } from './pagar/PagarAba.jsx';
import { BarraDoPagar } from './pagar/BarraDoPagar.jsx';
import { MarcaDoFit } from '../../components/financeiro/MarcaDoFit.jsx';
import { ControlesDaConta, MesDoPay } from './ControlesDaConta.jsx';
import { NotasAba } from './NotasAba.jsx';
import { AcoesFinanceiro } from './AcoesFinanceiro.jsx';
import { CancelarNotaModal } from '../../modals/CancelarNotaModal.jsx';
import { BOTAO_CHEIO } from './estilos.js';

const TAB_TRIGGER = 'h-10 flex-none rounded-t-lg px-3 text-[13.5px] font-medium text-muted-foreground hover:text-foreground data-[state=active]:font-semibold data-[state=active]:text-foreground after:rounded-full after:bg-brand-600 group-data-[orientation=horizontal]/tabs:after:bottom-[-1px]';
const TAB_LIST = 'w-full justify-start gap-1 overflow-x-auto overflow-y-hidden overscroll-x-contain rounded-none border-b border-border p-0 group-data-[orientation=horizontal]/tabs:h-10';
const PAINEL = 'outline-none';
// A seção de uma aba só não desenha a lista de abas: o painel deixa de ser
// tabpanel, porque não há aba que dê o nome dele.
const SEM_ABAS = { role: undefined, 'aria-labelledby': undefined };

export function FinanceiroView({ db, appUser, usersList, listenersActive = true, contratosProntos = true, aba = null, onAba }) {
  const relogio = useMinuteClock();
  const hoje = hojeEmBrasilia(relogio);
  // "Só os dele" no Financeiro: só as parcelas da pessoa (perfis de acesso, PR 5).
  const dono = donoFiltro(appUser, 'financeiro');
  const { contratos, financeiro } = useGeneralConfig();
  // A aba Notas fiscais (spec 2026-12-16-nota-fiscal-design) só existe com a
  // emissão ligada alguma vez; sem ela, o endereço cai na Cobrar e nada é lido.
  const cfgNota = financeiro?.notaFiscal ?? null;
  const ligados = ligadosDoFinanceiro(appUser, cfgNota);
  const { conta: veConta, fit: comFit, notas: comNotas } = ligados;
  const abaAtual = abaDoFinanceiro(aba, ligados);
  const secao = secaoDaAba(abaAtual, ligados);
  // As abas da conta do STRONIX Pay (Resumo, Pagamentos e Repasses), do gestor.
  const naConta = Boolean(secao.daConta?.includes(abaAtual));
  const noFit = abaAtual === 'fit';
  const noPagar = abaAtual === 'pagar';
  const noReceber = secao.id === 'receber';
  const contratosById = useMemo(() => new Map((contratos || []).map((c) => [c.id, c])), [contratos]);
  const users = useMemo(() => (usersList || []).filter((u) => u?.id && isSeller(u)), [usersList]);
  const people = useMemo(() => users.map((u) => ({ id: u.id, name: u.name || 'Sem nome' })), [users]);
  const periodoPadrao = abaAtual === 'vendas' ? PERIODO_DAS_VENDAS : PERIODO_PADRAO;
  const ctx = useMemo(() => ({ users, podeResp: true, respPadrao: [], hoje, periodoPadrao }), [users, hoje, periodoPadrao]);
  const [params, setParams] = useScreenParams('financeiro', ctx);
  const { resp, periodoAReceber, de, ate, diaCaixa, mesNotas, filtroNotas, filtroFit } = params;
  const podePagar = acoesDoPagar(appUser);
  const categoriasDoPagar = useCategoriasDoPagar({ db, active: listenersActive && noPagar });
  const filtrado = resp.length > 0;
  // O recorte por consultor lê o dono no contrato: sem os contratos, a lista
  // fica em carregando (null) em vez de perder os títulos.
  const pronto = !filtrado || contratosProntos;

  // Fora da aba A vencer, a janela é a desta semana: é ela que dá o "vence
  // esta semana" da fila vazia e o A receber com Consultor escolhido.
  const janela = janelaAReceber(abaAtual === 'a-receber' ? { periodo: periodoAReceber, de, ate } : {}, hoje);
  const outroDia = abaAtual === 'caixa' && diaCaixa !== hoje;
  const vencidasQ = useTitulosVencidos({ db, hoje, dono, active: listenersActive && noReceber });
  const periodoQ = useTitulosAbertosEntre({ db, de: janela.de, ate: janela.ate, dono, active: listenersActive && noReceber });
  const hojeQ = useTitulosPagosNoDia({ db, dia: hoje, dono, active: listenersActive && (noReceber || abaAtual === 'caixa') });
  const diaQ = useTitulosPagosNoDia({ db, dia: diaCaixa, dono, active: listenersActive && outroDia });
  // O que saiu no dia, só para quem vê o Contas a pagar.
  const pagasQ = useContasPagasNoDia({ db, dia: diaCaixa, active: listenersActive && abaAtual === 'caixa' && ligados.pagar });
  // A aba Vendas (spec 2026-12-02-financeiro-vendas): as parcelas criadas no
  // período, lidas só com a aba aberta, e os contratos que o App já assina,
  // normalizados como no Gerencial. Enquanto as parcelas carregam, os contratos
  // aparecem com o pagamento em traço.
  const naVendas = abaAtual === 'vendas';
  const janelaV = useMemo(() => janelaVendas({ periodo: periodoAReceber, de, ate }, hoje), [periodoAReceber, de, ate, hoje]);
  const criadosQ = useTitulosCriadosEntre({ db, de: janelaV.de, ate: janelaV.ate, dono, active: listenersActive && naVendas });
  const contratosNorm = useMemo(() => normalizeContracts(contratos || []), [contratos]);
  const { titulos: criados, erro: erroCriados } = criadosQ;
  // Uma cópia do dono só para a conta: o `dono` vai para os hooks, e o lint do
  // compilador o trata como algo que pode mudar depois.
  const donoDasVendas = donoFiltro(appUser, 'financeiro');
  // O projeto não tem o React Compiler: sem o memo, a conta refaria a coleção
  // de contratos a cada render (o relógio da tela anda por minuto).
  const vendas = useMemo(
    () => (naVendas && contratosProntos ? vendasDoPeriodo({ contratos: contratosNorm, titulos: erroCriados ? null : criados, janela: janelaV, resp, dono: donoDasVendas }) : null),
    [naVendas, contratosProntos, contratosNorm, criados, erroCriados, janelaV, resp, donoDasVendas],
  );
  // A aba Links (STRONIX Pay): as parcelas com link dos últimos 30 dias, lidas
  // só com a aba aberta e o Pay ligado.
  // O Resumo conta os que ninguém conferiu, que saem da mesma lista.
  const naLinks = abaAtual === 'links' || abaAtual === 'pay';
  const linksQ = useTitulosComLink({ db, desde: naLinks ? desdeDaAbaLinks(hoje) : null, dono, active: listenersActive && naLinks });
  // A aba Recorrentes: as parcelas dos contratos no cartão todo mês, pagas e em
  // aberto, lidas só com a aba aberta e só desses contratos.
  const nosRecorrentes = abaAtual === 'recorrentes';
  const doCartao = secao.id === 'pay' && contratosProntos ? contratosDaAba(contratos, { resp: naConta || noFit ? [] : resp, dono }) : null;
  const recorrentesQ = useTitulosDosContratos({ db, ids: nosRecorrentes && doCartao ? doCartao.map((c) => c.id) : null, dono, active: listenersActive && nosRecorrentes });
  // A conta da Stripe não passa pelo filtro de consultor: o dinheiro é da academia.
  const mesConta = mesDaConta(mesNotas, hoje);
  const contaQ = useContaDoPay({ mes: mesConta, ativo: listenersActive && naConta });
  const devolver = useDevolverPagamento({ cfgNota, atualizar: contaQ.atualizar });
  const dentroQ = useDentroDoRepasse();
  // As notas do mês (só com a aba aberta) e as que precisam de alguém em
  // qualquer mês, que também dão o número da aba. O recebido sem nota sai das
  // parcelas pagas do mês; mês que ainda não chegou não tem recebido.
  const nasNotas = abaAtual === 'notas';
  const notasQ = useNotasDoMes({ db, mes: mesNotas, dono, active: listenersActive && nasNotas });
  const pendentesQ = useNotasPendentes({ db, dono, active: listenersActive && nasNotas });
  const pagosNoMes = useTitulosPagosDoMes({ db, mes: mesNotas, dono, active: listenersActive && nasNotas && mesNotas <= mesDoDia(hoje) });
  const acoesDaNota = useAcoesDaNota();
  const zipDoContador = useZipDoContador();
  const [versao, setVersao] = useState(0);
  const erroLeitura = noReceber && (vencidasQ.erro || periodoQ.erro || hojeQ.erro);
  // A soma do servidor é relida também quando as listas ao vivo mudam (o que
  // outra aba ou pessoa grava), e não só quando esta aba grava. Espera as
  // listas chegarem, para a abertura não ler duas vezes.
  const assinatura = erroLeitura ? 'erro' : assinaturaDasListas(vencidasQ.titulos, periodoQ.titulos, hojeQ.titulos);
  // Os clientes de teste saem da soma (clienteTeste.js); por isso ela espera os contratos.
  const idsDeTeste = useMemo(() => [...leadsDeTeste(contratos)].sort().join(','), [contratos]);
  const totais = useTotaisAReceber({ db, dono, active: listenersActive && noReceber && !filtrado && assinatura !== null && contratosProntos, versao, assinatura: assinatura || '', leadsDeTeste: idsDeTeste });

  // Sem memo: a lista é curta e só existe com a aba Links aberta.
  const comLink = naLinks && linksQ.titulos && (naConta || pronto) ? doRecorte(linksQ.titulos, naConta ? [] : resp, contratosById) : null;
  // Os que pedem atenção dão o número da aba, com ela aberta ou não: saem do
  // contrato, que o App já assina.
  const titulosDoCartao = recorrentesQ.titulos;
  const recorrentes = doCartao && (!nosRecorrentes || titulosDoCartao) ? painelDosRecorrentes({ contratos: doCartao, titulos: titulosDoCartao || [], hoje }) : null;
  const painelRecorrentes = nosRecorrentes && recorrentes ? {
    ...recorrentes,
    meses: mesesDoCartao({ contratos: doCartao, titulos: titulosDoCartao, hoje }),
    lista: listaDosRecorrentes({ contratos: doCartao, titulos: titulosDoCartao, hoje }),
    faltaCentavos: faltaCobrar({ contratos: doCartao, titulos: titulosDoCartao }),
  } : null;
  const conferir = comLink ? linksDaTela(comLink, hoje).conferir.length : 0;
  const vencidas = useMemo(() => (pronto ? doRecorte(vencidasQ.titulos, resp, contratosById) : null), [pronto, vencidasQ.titulos, resp, contratosById]);
  const doPeriodo = useMemo(() => (pronto ? doRecorte(periodoQ.titulos, resp, contratosById) : null), [pronto, periodoQ.titulos, resp, contratosById]);
  const pagosHoje = useMemo(() => (pronto ? doRecorte(hojeQ.titulos, resp, contratosById) : null), [pronto, hojeQ.titulos, resp, contratosById]);
  const pagosDia = useMemo(() => {
    if (!outroDia) return pagosHoje;
    return pronto ? doRecorte(diaQ.titulos, resp, contratosById) : null;
  }, [outroDia, pronto, diaQ.titulos, resp, contratosById, pagosHoje]);
  const notas = useMemo(() => (pronto ? notasDoRecorte(notasQ.notas, resp, contratosById, users) : null), [pronto, notasQ.notas, resp, contratosById, users]);
  const pendentes = useMemo(() => (pronto ? precisamDeVoce(notasDoRecorte(pendentesQ.notas, resp, contratosById, users), hoje) : []), [pronto, pendentesQ.notas, resp, contratosById, users, hoje]);
  const semNota = useMemo(
    () => semNotaDoMes(notas && pronto ? recebidosSemNota(doRecorte(pagosNoMes, resp, contratosById), { config: cfgNota, notas }) : []),
    [notas, pronto, pagosNoMes, resp, contratosById, cfgNota],
  );
  const fila = useMemo(() => (vencidas ? itensDaFila(vencidas, { hoje, contratosById }) : null), [vencidas, hoje, contratosById]);
  const caixaHoje = useMemo(() => (pagosHoje ? caixaDoDia(pagosHoje) : null), [pagosHoje]);
  const caixaDia = useMemo(() => (pagosDia ? caixaDoDia(pagosDia) : null), [pagosDia]);
  const saidasDia = useMemo(() => (pagasQ.contas ? saidasDoDia(pagasQ.contas) : null), [pagasQ.contas]);
  // O saldo só existe com todos os recebimentos do dia à vista.
  const semSaldo = dono ? 'Você vê só os seus recebimentos, então o saldo do dia não aparece aqui.' : resp.length ? 'Tire o filtro de consultor para ver o saldo do dia.' : '';
  const semana = doPeriodo && abaAtual !== 'a-receber'
    ? { centavos: doPeriodo.reduce((s, t) => s + (Number(t.valorCentavos) || 0), 0), qtd: doPeriodo.length }
    : null;
  // A aba A receber mostra 50 parcelas por vez; o limite volta a 50 quando a
  // janela muda.
  const chaveJanela = `${janela.de}|${janela.ate}`;
  const [limiteAReceber, setLimiteAReceber] = useState({ chave: chaveJanela, n: LIMITE_LISTA });
  const limite = limiteAReceber.chave === chaveJanela ? limiteAReceber.n : LIMITE_LISTA;
  const aReceber = useMemo(
    () => (doPeriodo && abaAtual === 'a-receber' ? cortarGrupos(agruparPorVencimento(doPeriodo, hoje), limite) : null),
    [doPeriodo, abaAtual, hoje, limite],
  );
  // Os leads só do que está desenhado: as vencidas (a fila e o Depois, que a
  // Cobrar reordena com o Pular), as parcelas visíveis da A receber e os
  // recebimentos do Caixa.
  const leadsById = useLeadsPorId({
    db,
    enabled: listenersActive,
    ids: [
      ...((noReceber && vencidas) || []),
      ...(aReceber ? aReceber.grupos.flatMap((g) => g.titulos) : []),
      ...(abaAtual === 'caixa' ? pagosDia || [] : []),
      ...(vendas ? vendas.dias.flatMap((d) => d.vendas) : []),
      ...(abaAtual === 'links' ? comLink || [] : []),
      ...(naConta && contaQ.conta ? leadsParaLer([...contaQ.conta.pagamentos, ...contaQ.conta.movimentos, ...contaQ.conta.aCaminho, ...Object.values(dentroQ.repasses).flatMap((r) => r.itens || [])], contratosById) : []),
      ...(nasNotas ? [...(notas || []), ...pendentes] : []),
    ].map((t) => t.leadId),
  });
  const numeros = numerosDaFaixa({ totais, vencidas, periodo: doPeriodo, pagosHoje, filtrado, rotuloPeriodo: janela.rotulo });

  // A ação aberta. O `n` é a key do AcoesFinanceiro: cada abertura começa do zero.
  const [acao, setAcao] = useState(null);
  const contador = useRef(0);
  const voltarFoco = useRef(null);
  const painelRef = useRef(null);
  const abrirAcao = (a) => {
    voltarFoco.current = document.activeElement;
    contador.current += 1;
    setAcao({ ...a, n: contador.current });
  };
  // Depois de fechar, o foco volta a quem abriu. A linha pode sumir depois
  // (a lista ao vivo só muda quando a gravação chega), e aí o foco cai no body:
  // `vigiar` guarda quem abriu até isso se resolver, e o effect abaixo leva o
  // foco ao painel da aba. É effect comum, e não de layout, para rodar depois
  // do da Cobrar, que leva o foco ao Agora novo quando o item sai da fila.
  const vigiar = useRef(null);
  const fecharAcao = (gravou) => {
    setAcao(null);
    if (gravou) setVersao((v) => v + 1);
    const alvo = voltarFoco.current;
    vigiar.current = alvo;
    setTimeout(() => {
      if (alvo?.isConnected) alvo.focus();
      else painelRef.current?.focus();
    }, 0);
  };
  // As janelas do Contas a pagar. O "Lançar e pagar" troca uma pela outra, e o
  // foco volta a quem abriu a primeira.
  const [janelaPagar, setJanelaPagar] = useState(null);
  const abrirConta = (j) => {
    if (!janelaPagar) voltarFoco.current = document.activeElement;
    contador.current += 1;
    setJanelaPagar({ ...j, n: contador.current });
  };
  const fecharConta = () => {
    setJanelaPagar(null);
    fecharAcao(false);
  };
  useEffect(() => {
    const alvo = vigiar.current;
    if (!alvo) return;
    const ativo = document.activeElement;
    const perdido = !ativo || ativo === document.body;
    if (!alvo.isConnected) {
      vigiar.current = null;
      if (perdido) painelRef.current?.focus();
    } else if (!perdido && ativo !== alvo) {
      vigiar.current = null; // a pessoa já foi para outro lugar
    }
  });

  // O que é da nota vai ao servidor (useAcoesDaNota); aqui ficam o Ver
  // recebimento e o ZIP do contador, que é do mês inteiro, sem o filtro de consultor.
  const agirNaNota = (tipo, arg) => {
    if (tipo === 'cancelar') voltarFoco.current = document.activeElement;
    if (tipo === 'recebimento') abrirAcao({ tipo: 'ver', leadId: arg.leadId, contratoId: arg.contratoId ?? null, tituloId: arg.tituloIds?.[0] ?? null });
    else if (tipo === 'xmls') zipDoContador.baixar(arg, notasQ.notas);
    else acoesDaNota.agir(tipo, arg);
  };
  // Fecha a janela do cancelamento e devolve o foco, como nas outras ações.
  const fecharCancelar = () => { acoesDaNota.fecharCancelar(); fecharAcao(false); };

  // Ir de um submenu para outro é a mesma tela para a rolagem do App
  // (screenKey), então quem volta ao topo é a casca.
  const raizRef = useRef(null);
  const secaoAnterior = useRef(secao.id);
  useEffect(() => {
    if (secaoAnterior.current === secao.id) return;
    secaoAnterior.current = secao.id;
    raizRef.current?.scrollIntoView?.({ block: 'start' });
  }, [secao.id]);

  // O nome do aluno na conta da Stripe sai do contrato que o App já tem e, na
  // cobrança avulsa, do cadastro.
  const mapas = { leadsById, contratosById };
  const exportarConta = () => downloadCsv(`stronix-pay-${mesConta}.csv`, toCsv(planilhaDoMes(linhasDoMes(contaQ.conta), (l) => quemPagou(l, mapas)), COLUNAS_DA_PLANILHA));
  const nomeDoContrato = (c) => c.leadName || 'Cliente';

  const trocarAba = (id) => onAba?.(id === 'cobrar' ? null : id, screenParamsQuery('financeiro', params, ctx));
  const filaQtd = fila?.length || 0;

  return (
    <div ref={raizRef} className="-m-4 font-sans md:-m-8">
      <FilterBar className={noPagar ? 'max-md:static' : undefined} title={secao.label} subline={dono ? secao.textoMeu : (veConta && secao.textoDaConta) || (ligados.pagar && secao.textoComPagar) || secao.texto}>
        {!dono && !naConta && !noFit && !noPagar && <ConsultoresControl resp={resp} people={people} onResp={(ids) => setParams({ resp: ids })} />}
        {noPagar && (
          <BarraDoPagar
            params={params}
            hoje={hoje}
            onParams={setParams}
            categorias={categoriasDoPagar.categorias}
            onCadastros={podePagar.lancar || podePagar.categorias ? () => abrirConta({ tipo: 'cadastros' }) : null}
            onNova={podePagar.lancar ? () => abrirConta({ tipo: 'nova', vencimento: params.diaPagar || '' }) : null}
          />
        )}
        {noFit && <MesDoPay mes={mesConta} hoje={hoje} onMes={(m) => setParams({ mesNotas: m })} />}
        {naConta && (
          <ControlesDaConta
            mes={mesConta}
            hoje={hoje}
            onMes={(m) => setParams({ mesNotas: m })}
            conta={contaQ.conta}
            carregando={contaQ.carregando}
            onAtualizar={contaQ.atualizar}
            onExportar={exportarConta}
          />
        )}
        {noReceber && acoesDoFinanceiro(appUser).cobranca && (
          <button type="button" onClick={() => abrirAcao({ tipo: 'nova', leadId: null })} className={BOTAO_CHEIO}>
            <Plus size={15} aria-hidden="true" /> Nova cobrança
          </button>
        )}
      </FilterBar>

      <div className="flex flex-col gap-5 px-4 pb-10 md:px-8">
        {noReceber && <FaixaFinanceiro numeros={numeros} />}
        {erroLeitura && (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
            Não deu para ler as parcelas. Recarregue a página.
          </p>
        )}
        {naConta && contaQ.erro && (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">{contaQ.erro}</p>
        )}
        {naConta && contaQ.conta?.cortado && (
          <p className="rounded-xl bg-amber-50 px-4 py-3 text-[13px] text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">Este mês tem pagamentos demais para uma leitura só. Os mais antigos não entraram nas contas desta tela.</p>
        )}
        <Tabs value={abaAtual} onValueChange={trocarAba} className="gap-5">
          {noReceber && (
            <TabsList variant="line" className={TAB_LIST}>
              <TabsTrigger value="cobrar" className={TAB_TRIGGER}>
                Cobrar
                {filaQtd > 0 && (
                  <span className="ml-1.5 rounded-full bg-rose-500/12 px-1.5 text-[11.5px] font-bold text-rose-700 dark:text-rose-300">
                    {filaQtd}<span className="sr-only"> {filaQtd === 1 ? 'cliente em atraso' : 'clientes em atraso'}</span>
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="a-receber" className={TAB_TRIGGER}>A vencer</TabsTrigger>
            </TabsList>
          )}
          {secao.id === 'pay' && (
            <TabsList variant="line" className={TAB_LIST}>
              {veConta && <TabsTrigger value="pay" className={TAB_TRIGGER}>Resumo</TabsTrigger>}
              {veConta && <TabsTrigger value="pagamentos" className={TAB_TRIGGER}>Pagamentos</TabsTrigger>}
              <TabsTrigger value="links" className={TAB_TRIGGER}>Links</TabsTrigger>
              <TabsTrigger value="recorrentes" className={TAB_TRIGGER}>
                Recorrentes
                {recorrentes?.atencao.length > 0 && (
                  <span className="ml-1.5 rounded-full bg-amber-500/15 px-1.5 text-[11.5px] font-bold text-amber-800 dark:text-amber-300">
                    {recorrentes.atencao.length}<span className="sr-only"> {recorrentes.atencao.length === 1 ? 'aluno pede atenção' : 'alunos pedem atenção'}</span>
                  </span>
                )}
              </TabsTrigger>
              {comFit && <TabsTrigger value="fit" className={TAB_TRIGGER}><MarcaDoFit className="mr-0.5" />STRONIX Fit</TabsTrigger>}
              {veConta && <TabsTrigger value="repasses" className={TAB_TRIGGER}>Repasses</TabsTrigger>}
            </TabsList>
          )}
          {/* O painel leva tabIndex -1 (o Radix o põe no Tab) e recebe o foco
              quando o botão que abriu a janela sumiu (o item saiu da fila).
              A Cobrar fica montada quando escondida (forceMount com hidden),
              para o Agora escolhido e os pulados sobreviverem à troca de aba;
              ela não lê nada sozinha, só recebe a fila da casca. */}
          <TabsContent value="cobrar" forceMount hidden={abaAtual !== 'cobrar'} ref={abaAtual === 'cobrar' ? painelRef : undefined} tabIndex={-1} className={PAINEL}>
            <CobrarAba fila={fila} erro={vencidasQ.erro} erroCaixa={hojeQ.erro} leadsById={leadsById} contratosById={contratosById} hoje={hoje} appUser={appUser} caixaHoje={caixaHoje} semana={semana} onAcao={abrirAcao} />
          </TabsContent>
          <TabsContent value="a-receber" ref={abaAtual === 'a-receber' ? painelRef : undefined} tabIndex={-1} className={PAINEL}>
            <AReceberAba
              titulos={doPeriodo}
              grupos={aReceber?.grupos ?? null}
              ocultos={aReceber?.ocultos ?? 0}
              onMais={() => setLimiteAReceber({ chave: chaveJanela, n: limite + LIMITE_LISTA })}
              erro={periodoQ.erro}
              janela={janela}
              onPeriodo={(p) => setParams({ periodoAReceber: p, de: null, ate: null })}
              onIntervalo={(d, a) => setParams({ de: d, ate: a, periodoAReceber: periodoPadrao })}
              leadsById={leadsById}
              contratosById={contratosById}
              appUser={appUser}
              onAcao={abrirAcao}
            />
          </TabsContent>
          <TabsContent value="caixa" {...SEM_ABAS} ref={abaAtual === 'caixa' ? painelRef : undefined} tabIndex={-1} className={PAINEL}>
            <CaixaAba caixa={caixaDia} erro={outroDia ? diaQ.erro : hojeQ.erro} dia={diaCaixa} hoje={hoje} onDia={(d) => setParams({ diaCaixa: d })} leadsById={leadsById} contratosById={contratosById} saidas={ligados.pagar ? { resumo: saidasDia, erro: pagasQ.erro } : null} porque={semSaldo} />
          </TabsContent>
          <TabsContent value="vendas" {...SEM_ABAS} ref={abaAtual === 'vendas' ? painelRef : undefined} tabIndex={-1} className={PAINEL}>
            <VendasAba
              vendas={vendas}
              erro={criadosQ.erro}
              janela={janelaV}
              onPeriodo={(p) => setParams({ periodoAReceber: p, de: null, ate: null })}
              onIntervalo={(d, a) => setParams({ de: d, ate: a, periodoAReceber: periodoPadrao })}
              leadsById={leadsById}
            />
          </TabsContent>
          {veConta && (
            <TabsContent value="pay" ref={abaAtual === 'pay' ? painelRef : undefined} tabIndex={-1} className={PAINEL}>
              {(contaQ.conta || !contaQ.erro) && (
                <PayResumoAba conta={contaQ.conta} hoje={hoje} mapas={mapas} atencao={recorrentes?.atencao ?? null} conferir={conferir} podeLink={acoesDoFinanceiro(appUser).receber} nomeDoContrato={nomeDoContrato} onAcao={abrirAcao} onAba={trocarAba} />
              )}
            </TabsContent>
          )}
          {veConta && (
            <TabsContent value="pagamentos" ref={abaAtual === 'pagamentos' ? painelRef : undefined} tabIndex={-1} className={PAINEL}>
              {(contaQ.conta || !contaQ.erro) && <PayPagamentosAba conta={contaQ.conta} mapas={mapas} onDevolver={devolver} />}
            </TabsContent>
          )}
          {veConta && (
            <TabsContent value="repasses" ref={abaAtual === 'repasses' ? painelRef : undefined} tabIndex={-1} className={PAINEL}>
              {(contaQ.conta || !contaQ.erro) && <PayRepassesAba conta={contaQ.conta} hoje={hoje} mapas={mapas} repasses={dentroQ.repasses} onAbrirRepasse={dentroQ.abrir} />}
            </TabsContent>
          )}
          {ligados.pay && (
            <TabsContent value="links" ref={abaAtual === 'links' ? painelRef : undefined} tabIndex={-1} className={PAINEL}>
              <LinksAba titulos={comLink} erro={linksQ.erro} hoje={hoje} leadsById={leadsById} contratosById={contratosById} podeLink={acoesDoFinanceiro(appUser).receber} onAcao={abrirAcao} />
            </TabsContent>
          )}
          {ligados.pay && (
            <TabsContent value="recorrentes" ref={nosRecorrentes ? painelRef : undefined} tabIndex={-1} className={PAINEL}>
              <RecorrentesAba painel={painelRecorrentes} erro={recorrentesQ.erro} leadsById={leadsById} podeLink={acoesDoFinanceiro(appUser).receber} onAcao={abrirAcao} />
            </TabsContent>
          )}
          {comFit && (
            <TabsContent value="fit" {...(secao.id === 'fit' ? SEM_ABAS : {})} ref={noFit ? painelRef : undefined} tabIndex={-1} className={PAINEL}>
              <FitAba
                db={db}
                appUser={appUser}
                active={listenersActive}
                hoje={hoje}
                mes={mesConta}
                filtro={filtroFit}
                onFiltro={(f) => setParams({ filtroFit: f })}
                contratos={contratosProntos ? contratosNorm : null}
              />
            </TabsContent>
          )}
          {ligados.pagar && (
            <TabsContent value="pagar" {...SEM_ABAS} ref={noPagar ? painelRef : undefined} tabIndex={-1} className={PAINEL}>
              <PagarAba
                db={db}
                appUser={appUser}
                active={listenersActive}
                hoje={hoje}
                params={params}
                onParams={setParams}
                pode={podePagar}
                categorias={categoriasDoPagar}
                janela={janelaPagar}
                onJanela={abrirConta}
                onFechar={fecharConta}
              />
            </TabsContent>
          )}
          {comNotas && (
            <TabsContent value="notas" {...SEM_ABAS} ref={nasNotas ? painelRef : undefined} tabIndex={-1} className={PAINEL}>
              <NotasAba
                notas={notas}
                pendentes={pendentes}
                erro={notasQ.erro || pendentesQ.erro}
                semNota={semNota}
                mes={mesNotas}
                hoje={hoje}
                onMes={(m) => setParams({ mesNotas: m })}
                filtro={filtroNotas}
                onFiltro={(f) => setParams({ filtroNotas: f })}
                leadsById={leadsById}
                podeEmitir={acoesDoFinanceiro(appUser).receber}
                podeCancelar={acoesDoFinanceiro(appUser).desfazer}
                ocupadas={acoesDaNota.ocupadas}
                baixando={zipDoContador.baixando}
                onAcao={agirNaNota}
              />
            </TabsContent>
          )}
        </Tabs>
      </div>

      {acoesDaNota.cancelando && (
        <CancelarNotaModal
          lead={leadsById.get(acoesDaNota.cancelando.leadId) || { id: acoesDaNota.cancelando.leadId, name: acoesDaNota.cancelando.nome }}
          nota={acoesDaNota.cancelando}
          onConfirmar={async (motivo) => { await acoesDaNota.confirmarCancelar(motivo); fecharAcao(false); }}
          onClose={fecharCancelar}
        />
      )}
      {acao && (
        <AcoesFinanceiro
          key={acao.n}
          acao={acao}
          db={db}
          appUser={appUser}
          leadsById={leadsById}
          contratosById={contratosById}
          contratos={contratos}
          onFechar={fecharAcao}
        />
      )}
    </div>
  );
}
