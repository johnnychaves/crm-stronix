// A tela Financeiro (spec 2026-12-01-financeiro-contas-a-receber; mockup opção
// C): o cabeçalho dos painéis com a pílula Consultor e o Nova cobrança, a
// faixa de três números e as abas Cobrar, A receber e Caixa do dia, no
// endereço (sub). Os filtros moram no endereço (useScreenParams, tabela
// financeiro). Esta casca lê e repassa; as contas são as de
// telaFinanceiro.js e de cobranca.js.
//
// Leitura, toda presa ao portão de ociosidade (listenersActive): as vencidas
// (a fila), os abertos da janela da aba A receber (fora dela, a desta semana),
// os pagos de hoje (Entrou hoje e o cartão ao lado da fila), os pagos do dia
// escolhido no Caixa (só quando ele não é hoje), a soma do que está em aberto
// (só sem Consultor escolhido) e os leads dos títulos. Os contratos vêm do
// useGeneralConfig, que o App já assina; com o Consultor escolhido, as listas
// esperam por eles (contratosProntos), senão um título some por falta do
// contrato que diz o dono. Os hooks não têm a academia nas dependências: o App
// monta a tela com key pela academia, e o "Acessar como" remonta tudo.
import { useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs.jsx';
import { FilterBar } from '../dashboard/DashFilterBar.jsx';
import { ConsultoresControl } from '../relatorios/RelatoriosToolbar.jsx';
import { useScreenParams } from '../../hooks/useScreenParams.js';
import { useMinuteClock } from '../../hooks/useMinuteClock.js';
import { useLeadsPorId } from '../../hooks/useLeadsPorId.js';
import { useTitulosAbertosEntre, useTitulosPagosNoDia, useTitulosVencidos, useTotaisAReceber } from '../../hooks/useTitulosFinanceiro.js';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { screenParamsQuery } from '../../lib/screenParams.js';
import { isSeller } from '../../lib/acesso.js';
import { acoesDoFinanceiro } from '../../lib/financeiro/permissoes.js';
import { hojeEmBrasilia } from '../../lib/financeiro/titulos.js';
import { caixaDoDia, itensDaFila } from '../../lib/financeiro/cobranca.js';
import { PERIODO_PADRAO, doRecorte, janelaAReceber, numerosDaFaixa } from '../../lib/financeiro/telaFinanceiro.js';
import { FaixaFinanceiro } from './FaixaFinanceiro.jsx';
import { CobrarAba } from './CobrarAba.jsx';
import { AReceberAba } from './AReceberAba.jsx';
import { CaixaAba } from './CaixaAba.jsx';
import { AcoesFinanceiro } from './AcoesFinanceiro.jsx';
import { BOTAO_CHEIO } from './estilos.js';

const ABAS = ['cobrar', 'a-receber', 'caixa'];
const TAB_TRIGGER = 'h-10 flex-none rounded-t-lg px-3 text-[13.5px] font-medium text-muted-foreground hover:text-foreground data-[state=active]:font-semibold data-[state=active]:text-foreground after:rounded-full after:bg-brand-600 group-data-[orientation=horizontal]/tabs:after:bottom-[-1px]';
const PAINEL = 'outline-none';

export function FinanceiroView({ db, appUser, usersList, listenersActive = true, contratosProntos = true, aba = null, onAba }) {
  const relogio = useMinuteClock();
  const hoje = hojeEmBrasilia(relogio);
  const abaAtual = ABAS.includes(aba) ? aba : 'cobrar';
  const { contratos } = useGeneralConfig();
  const contratosById = useMemo(() => new Map((contratos || []).map((c) => [c.id, c])), [contratos]);
  const users = useMemo(() => (usersList || []).filter((u) => u?.id && isSeller(u)), [usersList]);
  const people = useMemo(() => users.map((u) => ({ id: u.id, name: u.name || 'Sem nome' })), [users]);
  const ctx = useMemo(() => ({ users, podeResp: true, respPadrao: [], hoje }), [users, hoje]);
  const [params, setParams] = useScreenParams('financeiro', ctx);
  const { resp, periodoAReceber, de, ate, diaCaixa } = params;
  const filtrado = resp.length > 0;
  // O recorte por consultor lê o dono no contrato: sem os contratos, a lista
  // fica em carregando (null) em vez de perder os títulos.
  const pronto = !filtrado || contratosProntos;

  // Fora da aba A receber, a janela é a desta semana: é ela que dá o "vence
  // esta semana" da fila vazia e o A receber com Consultor escolhido.
  const janela = janelaAReceber(abaAtual === 'a-receber' ? { periodo: periodoAReceber, de, ate } : {}, hoje);
  const outroDia = abaAtual === 'caixa' && diaCaixa !== hoje;
  const vencidasQ = useTitulosVencidos({ db, hoje, active: listenersActive });
  const periodoQ = useTitulosAbertosEntre({ db, de: janela.de, ate: janela.ate, active: listenersActive });
  const hojeQ = useTitulosPagosNoDia({ db, dia: hoje, active: listenersActive });
  const diaQ = useTitulosPagosNoDia({ db, dia: diaCaixa, active: listenersActive && outroDia });
  const [versao, setVersao] = useState(0);
  const totais = useTotaisAReceber({ db, active: listenersActive && !filtrado, versao });

  const vencidas = useMemo(() => (pronto ? doRecorte(vencidasQ.titulos, resp, contratosById) : null), [pronto, vencidasQ.titulos, resp, contratosById]);
  const doPeriodo = useMemo(() => (pronto ? doRecorte(periodoQ.titulos, resp, contratosById) : null), [pronto, periodoQ.titulos, resp, contratosById]);
  const pagosHoje = useMemo(() => (pronto ? doRecorte(hojeQ.titulos, resp, contratosById) : null), [pronto, hojeQ.titulos, resp, contratosById]);
  const pagosDia = useMemo(() => {
    if (!outroDia) return pagosHoje;
    return pronto ? doRecorte(diaQ.titulos, resp, contratosById) : null;
  }, [outroDia, pronto, diaQ.titulos, resp, contratosById, pagosHoje]);
  const fila = useMemo(() => (vencidas ? itensDaFila(vencidas, { hoje, contratosById }) : null), [vencidas, hoje, contratosById]);
  const caixaHoje = useMemo(() => (pagosHoje ? caixaDoDia(pagosHoje) : null), [pagosHoje]);
  const caixaDia = useMemo(() => (pagosDia ? caixaDoDia(pagosDia) : null), [pagosDia]);
  const semana = doPeriodo && abaAtual !== 'a-receber'
    ? { centavos: doPeriodo.reduce((s, t) => s + (Number(t.valorCentavos) || 0), 0), qtd: doPeriodo.length }
    : null;
  const leadsById = useLeadsPorId({
    db,
    enabled: listenersActive,
    ids: [...(vencidas || []), ...(doPeriodo || []), ...(pagosHoje || []), ...(outroDia ? pagosDia || [] : [])].map((t) => t.leadId),
  });
  const numeros = numerosDaFaixa({ totais, vencidas, periodo: doPeriodo, pagosHoje, filtrado, rotuloPeriodo: janela.rotulo });
  const erroLeitura = vencidasQ.erro || periodoQ.erro || hojeQ.erro || diaQ.erro;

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
  const fecharAcao = (gravou) => {
    setAcao(null);
    if (gravou) setVersao((v) => v + 1);
    const alvo = voltarFoco.current;
    setTimeout(() => {
      if (alvo?.isConnected) alvo.focus();
      else painelRef.current?.focus();
    }, 0);
  };

  const trocarAba = (id) => onAba?.(id === 'cobrar' ? null : id, screenParamsQuery('financeiro', params, ctx));
  const filaQtd = fila?.length || 0;

  return (
    <div className="-m-4 font-sans md:-m-8">
      <FilterBar title="Financeiro" subline="Quem deve, o que vence e o que entrou.">
        <ConsultoresControl resp={resp} people={people} onResp={(ids) => setParams({ resp: ids })} />
        {acoesDoFinanceiro(appUser).cobranca && (
          <button type="button" onClick={() => abrirAcao({ tipo: 'nova', leadId: null })} className={BOTAO_CHEIO}>
            <Plus size={15} aria-hidden="true" /> Nova cobrança
          </button>
        )}
      </FilterBar>

      <div className="flex flex-col gap-5 px-4 pb-10 md:px-8">
        <FaixaFinanceiro numeros={numeros} />
        {erroLeitura && (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
            Não deu para ler as parcelas. Recarregue a página.
          </p>
        )}
        <Tabs value={abaAtual} onValueChange={trocarAba} className="gap-5">
          <TabsList variant="line" className="w-full justify-start gap-1 rounded-none border-b border-border p-0 group-data-[orientation=horizontal]/tabs:h-10">
            <TabsTrigger value="cobrar" className={TAB_TRIGGER}>
              Cobrar
              {filaQtd > 0 && (
                <span className="ml-1.5 rounded-full bg-rose-500/12 px-1.5 text-[11.5px] font-bold text-rose-700 dark:text-rose-300">
                  {filaQtd}<span className="sr-only"> {filaQtd === 1 ? 'cliente em atraso' : 'clientes em atraso'}</span>
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="a-receber" className={TAB_TRIGGER}>A receber</TabsTrigger>
            <TabsTrigger value="caixa" className={TAB_TRIGGER}>Caixa do dia</TabsTrigger>
          </TabsList>
          {/* O painel leva tabIndex -1 (o Radix o põe no Tab) e recebe o foco
              quando o botão que abriu a janela sumiu (o item saiu da fila).
              A Cobrar fica montada quando escondida (forceMount com hidden),
              para o Agora escolhido e os pulados sobreviverem à troca de aba;
              ela não lê nada sozinha, só recebe a fila da casca. */}
          <TabsContent value="cobrar" forceMount hidden={abaAtual !== 'cobrar'} ref={abaAtual === 'cobrar' ? painelRef : undefined} tabIndex={-1} className={PAINEL}>
            <CobrarAba fila={fila} leadsById={leadsById} contratosById={contratosById} hoje={hoje} appUser={appUser} caixaHoje={caixaHoje} semana={semana} onAcao={abrirAcao} />
          </TabsContent>
          <TabsContent value="a-receber" ref={abaAtual === 'a-receber' ? painelRef : undefined} tabIndex={-1} className={PAINEL}>
            <AReceberAba
              titulos={doPeriodo}
              hoje={hoje}
              janela={janela}
              onPeriodo={(p) => setParams({ periodoAReceber: p, de: null, ate: null })}
              onIntervalo={(d, a) => setParams({ de: d, ate: a, periodoAReceber: PERIODO_PADRAO })}
              leadsById={leadsById}
              contratosById={contratosById}
              appUser={appUser}
              onAcao={abrirAcao}
            />
          </TabsContent>
          <TabsContent value="caixa" ref={abaAtual === 'caixa' ? painelRef : undefined} tabIndex={-1} className={PAINEL}>
            <CaixaAba caixa={caixaDia} dia={diaCaixa} hoje={hoje} onDia={(d) => setParams({ diaCaixa: d })} leadsById={leadsById} contratosById={contratosById} />
          </TabsContent>
        </Tabs>
      </div>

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
