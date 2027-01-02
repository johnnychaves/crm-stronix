// Contas a pagar (spec 2026-12-03): os três números, o calendário do
// mês e a lista ao lado. Sem dia escolhido, a lista é o que pede atenção agora,
// de qualquer mês. O filtro de categoria vale para o calendário e para a lista;
// os números do alto são sempre da academia inteira.
import { useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { useContasAbertas, useContasDoMes, useContasPagasNoMes, useFornecedores, useRecorrentes } from '../../../hooks/useContasPagar.js';
import { cn } from '../../../lib/utils.js';
import { donoFiltro } from '../../../lib/acesso.js';
import { brl, plural } from '../../../lib/financeiro/telaFinanceiro.js';
import {
  DIAS_A_FRENTE, FILTROS_DE_SITUACAO, atrasadasDe, diaPorExtenso, diasComContas, filtrarContas,
  mesPorExtenso, nomeDoMes, numerosDasContas, ordenarContas, proximasDe, proximasDoGrupo, somaDasContas,
} from '../../../lib/contasPagar/contas.js';
import { Button } from '../../../components/gestao/button.jsx';
import { TITULO } from '../aparencia.js';
import { Alerta, Aviso, Numeros } from '../pecas.jsx';
import { CalendarioDasContas } from './CalendarioDasContas.jsx';
import { LinhaDaConta } from './LinhaDaConta.jsx';
import { ContaJanela } from './ContaJanela.jsx';
import { MesEmResumo } from './MesEmResumo.jsx';
import { CadastrosGaveta } from './CadastrosGaveta.jsx';
import { AnexarModal, TirarAnexoModal } from './Anexos.jsx';
import { CancelarContaModal, ConfirmarValorModal, DesfazerPagamentoModal, PagarContaModal } from './JanelasDaConta.jsx';

const contas = (n) => plural(n, 'conta', 'contas');
// A linha de baixo de cada número: vazia enquanto a leitura não chega.
const quantas = (numero, nenhuma = 'Nenhuma conta') => (numero ? (numero.n ? contas(numero.n) : nenhuma) : '');
const comMaiuscula = (s) => s.replace(/^./, (c) => c.toUpperCase());

function Grupo({ titulo, nota, tom, children }) {
  return (
    <section aria-label={titulo}>
      <div className="flex items-baseline justify-between gap-3 border-b border-border pb-2">
        <h3 className={cn(TITULO, tom === 'ruim' && 'text-grave-texto')}>{titulo}</h3>
        {nota && <span className="flex-none text-[14px] text-muted-foreground tabular-nums">{nota}</span>}
      </div>
      {children}
    </section>
  );
}

// Uma janela por vez. A chave da montagem é o número da abertura.
function Janela({ janela, abertas, fornecedores, recorrentes, categorias, hoje, db, appUser, pode, onJanela, onPagas, onFechar }) {
  const comum = { db, appUser, onClose: onFechar };
  const daConta = { hoje, fornecedores: fornecedores.fornecedores, categorias: categorias.categorias };
  if (janela.tipo === 'nova' || janela.tipo === 'editar') {
    return <ContaJanela {...comum} {...daConta} conta={janela.conta || null} vencimento={janela.vencimento} repete={janela.repete} podePagar={pode.pagar} onPagar={(lancadas) => onJanela({ tipo: 'pagar', contas: lancadas })} />;
  }
  if (janela.tipo === 'modelo') {
    return <ContaJanela {...comum} {...daConta} modelo={janela.modelo} onClose={() => onJanela({ tipo: 'cadastros', aba: 'mensal' })} />;
  }
  if (janela.tipo === 'cadastros') {
    return (
      <CadastrosGaveta
        {...comum}
        hoje={hoje}
        pode={pode}
        aba={janela.aba}
        recorrentes={recorrentes}
        fornecedores={fornecedores}
        categorias={categorias}
        onEditarModelo={(modelo) => onJanela({ tipo: 'modelo', modelo })}
        onNovaMensal={() => onJanela({ tipo: 'nova', repete: 'mensal' })}
      />
    );
  }
  if (janela.tipo === 'confirmar') return <ConfirmarValorModal {...comum} conta={janela.conta} />;
  if (janela.tipo === 'pagar') return <PagarContaModal {...comum} contas={janela.contas} hoje={hoje} onPagas={onPagas} />;
  if (janela.tipo === 'cancelar') return <CancelarContaModal {...comum} conta={janela.conta} proximas={proximasDoGrupo(abertas || [], janela.conta)} />;
  if (janela.tipo === 'desfazer') return <DesfazerPagamentoModal {...comum} conta={janela.conta} />;
  if (janela.tipo === 'anexar') return <AnexarModal {...comum} conta={janela.conta} />;
  if (janela.tipo === 'tirar-anexo') return <TirarAnexoModal {...comum} conta={janela.conta} anexo={janela.anexo} />;
  return null;
}

export function PagarAba({ db, appUser, active, hoje, params, onParams, pode, categorias, janela, onJanela, onFechar }) {
  const { mesNotas: mes, diaPagar: dia, catPagar: cat, sitPagar: sit } = params;
  const mesQ = useContasDoMes({ db, mes, active });
  const abertasQ = useContasAbertas({ db, active });
  const pagasQ = useContasPagasNoMes({ db, mes, active });
  // Os cadastros só são lidos com a gaveta que usa eles aberta.
  const cadastros = active && ['nova', 'editar', 'modelo', 'cadastros'].includes(janela?.tipo);
  const fornecedores = useFornecedores({ db, active: cadastros });
  const recorrentes = useRecorrentes({ db, active: cadastros });
  const erro = mesQ.erro || abertasQ.erro || pagasQ.erro;

  const doMes = useMemo(() => (mesQ.contas ? ordenarContas(filtrarContas(mesQ.contas, { cat, sit, hoje })) : null), [mesQ.contas, cat, sit, hoje]);
  const dias = useMemo(() => diasComContas(doMes || [], hoje), [doMes, hoje]);
  const numeros = numerosDasContas({ abertas: abertasQ.contas, pagas: pagasQ.contas, hoje });
  const valor = (n) => (n ? brl(n.centavos) : '—');

  // As marcadas ficam ao trocar de dia; a que saiu das em aberto sai sozinha.
  const [ids, setIds] = useState(() => new Set());
  const marcadas = (abertasQ.contas || []).filter((c) => ids.has(c.id));
  const marcar = (id, on) => setIds((antes) => {
    const novo = new Set(antes);
    if (on) novo.add(id); else novo.delete(id);
    return novo;
  });

  // Pagar uma conta não desmarca as outras.
  const desmarcar = (pagas) => setIds((antes) => new Set([...antes].filter((id) => !pagas.some((c) => c.id === id))));

  // No celular a lista fica embaixo do calendário: escolher o dia leva até ela.
  const painelRef = useRef(null);
  const escolherDia = (d) => {
    onParams({ diaPagar: d });
    if (d && window.matchMedia?.('(max-width: 1023px)').matches) painelRef.current?.scrollIntoView({ block: 'start' });
  };
  // O botão some junto com o dia, e o foco volta para o dia no calendário.
  const fecharDia = () => {
    document.querySelector(`[data-dia="${dia}"]`)?.focus();
    onParams({ diaPagar: null });
  };

  const lista = (itens, comData) => (
    <ul>
      {itens.map((c) => <LinhaDaConta key={c.id} conta={c} hoje={hoje} categorias={categorias.categorias} comData={comData} pode={pode} marcada={ids.has(c.id)} onMarcar={marcar} onAcao={onJanela} />)}
    </ul>
  );
  const vazio = (texto) => <p className="py-3 text-[14px] text-muted-foreground">{texto}</p>;

  let painel;
  if (dia) {
    const doDia = dias.get(dia);
    painel = (
      <Grupo titulo={comMaiuscula(diaPorExtenso(dia))} nota={doDia ? brl(doDia.centavos) : null}>
        {doDia ? lista(doDia.contas) : vazio(doMes ? 'Nenhuma conta neste dia.' : 'Carregando as contas…')}
        <div className="mt-3 flex flex-wrap gap-2">
          {pode.lancar && <Button size="lg" variant="secondary" onClick={() => onJanela({ tipo: 'nova', vencimento: dia })}><Plus data-icon="inline-start" aria-hidden="true" />Nova conta neste dia</Button>}
          <Button size="lg" variant="ghost" onClick={fecharDia}>Fechar o dia</Button>
        </div>
      </Grupo>
    );
  } else if (sit) {
    const nome = FILTROS_DE_SITUACAO.find((f) => f.id === sit)?.nome;
    painel = (
      <Grupo titulo={`${nome} em ${nomeDoMes(mes)}`} nota={doMes?.length ? contas(doMes.length) : null}>
        {!doMes ? vazio('Carregando as contas…') : doMes.length ? lista(doMes, true) : vazio(`Nenhuma conta com esse filtro em ${mesPorExtenso(mes)}.`)}
      </Grupo>
    );
  } else {
    const abertas = abertasQ.contas && filtrarContas(abertasQ.contas, { cat, hoje });
    const atrasadas = abertas ? ordenarContas(atrasadasDe(abertas, hoje)) : [];
    const proximas = abertas ? ordenarContas(proximasDe(abertas, hoje)) : [];
    painel = (
      <>
        {atrasadas.length > 0 && <Grupo titulo="Atrasadas" tom="ruim" nota={brl(somaDasContas(atrasadas))}>{lista(atrasadas, true)}</Grupo>}
        <Grupo titulo={`Próximos ${DIAS_A_FRENTE} dias`} nota={proximas.length ? brl(somaDasContas(proximas)) : null}>
          {!abertas ? vazio('Carregando as contas…') : proximas.length ? lista(proximas, true) : vazio('Nada vence até lá.')}
        </Grupo>
      </>
    );
  }

  // A academia que ainda não lançou nada vê por onde começar.
  const semNada = abertasQ.contas?.length === 0 && mesQ.contas?.length === 0 && pagasQ.contas?.length === 0 && mes === hoje.slice(0, 7);

  // O resumo pede todos os recebimentos do mês: quem vê só os seus não o tem, e o
  // mês que não começou não tem o que resumir.
  const comResumo = !donoFiltro(appUser, 'financeiro') && mes <= hoje.slice(0, 7);

  return (
    <div className="flex flex-col gap-7">
      <Numeros
        numeros={[
          { key: 'proximas', label: `A pagar nos próximos ${DIAS_A_FRENTE} dias`, valor: valor(numeros.proximas), sub: quantas(numeros.proximas), tom: numeros.proximas?.n ? 'aberto' : 'cinza', icone: 'aberto' },
          { key: 'atrasadas', label: 'Atrasado', valor: valor(numeros.atrasadas), tom: numeros.atrasadas?.n ? 'ruim' : 'cinza', icone: 'ruim', sub: quantas(numeros.atrasadas, 'Nenhuma conta atrasada') },
          { key: 'pagas', label: `Pago em ${nomeDoMes(mes)}`, valor: valor(numeros.pagas), sub: quantas(numeros.pagas), tom: numeros.pagas?.n ? 'bom' : 'cinza', icone: 'bom' },
        ]}
      />
      {erro && <Alerta>Não deu para ler as contas a pagar. Recarregue a página.</Alerta>}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 @4xl:grid-cols-[minmax(0,1fr)_360px] @4xl:grid-rows-[auto_1fr]">
        <div>
          {mesQ.erro ? <Aviso erro>Sem as contas deste mês.</Aviso> : (
            <CalendarioDasContas mes={mes} porDia={dias} hoje={hoje} escolhido={dia} onEscolher={escolherDia} />
          )}
        </div>
        <div ref={painelRef} className="flex scroll-mt-4 flex-col gap-7 @4xl:col-start-2 @4xl:row-span-2 @4xl:row-start-1">
          {marcadas.length > 0 && pode.pagar && (
            <div className="sticky top-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-[20px] border bg-background px-4 py-3 shadow-lg dark:bg-card">
              <span role="status" className="text-[14px]">{plural(marcadas.length, 'conta marcada', 'contas marcadas')} · <b className="font-semibold tabular-nums">{brl(somaDasContas(marcadas))}</b></span>
              <span className="ml-auto flex gap-1">
                <Button variant="ghost" onClick={() => setIds(new Set())}>Desmarcar</Button>
                <Button onClick={() => onJanela({ tipo: 'pagar', contas: ordenarContas(marcadas) })}>Pagar</Button>
              </span>
            </div>
          )}
          <div className="flex flex-col gap-7">
            {semNada && !dia && !sit ? (
              <div className="flex flex-col items-start gap-3 rounded-[22px] bg-muted p-5">
                <h3 className={TITULO}>Nenhuma conta lançada</h3>
                <p className="text-[14px] leading-5 text-muted-foreground">Comece pelas contas deste mês, como aluguel e luz. Elas aparecem no dia em que vencem.</p>
                {pode.lancar && <Button size="lg" variant="outline" onClick={() => onJanela({ tipo: 'nova' })}>Lançar a primeira</Button>}
              </div>
            ) : painel}
          </div>
        </div>
        {/* No celular vem depois da lista; no computador, embaixo do calendário. */}
        {comResumo && <div className="@4xl:col-start-1 @4xl:row-start-2"><MesEmResumo db={db} mes={mes} pagas={pagasQ.contas} active={active} /></div>}
      </div>
      {janela && (
        <Janela key={janela.n} janela={janela} abertas={abertasQ.contas} fornecedores={fornecedores} recorrentes={recorrentes} categorias={categorias} hoje={hoje} db={db} appUser={appUser} pode={pode} onJanela={onJanela} onPagas={desmarcar} onFechar={onFechar} />
      )}
    </div>
  );
}
