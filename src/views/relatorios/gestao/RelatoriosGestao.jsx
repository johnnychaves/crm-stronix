// Os Relatórios da STRONIX Gestão, no visual novo (desenho aprovado pelo Johnny
// em 27/12/2026: https://claude.ai/artifact/9bSWGpfQbwzXq5DBkM6LkF), em três
// degraus: o grupo, com um número por relatório; o relatório, com a resposta; e
// a lista de pessoas, com a planilha. Cada degrau tem endereço, então o voltar
// do navegador anda entre eles. As contas e as leituras são as do useRelatorios,
// o mesmo dos Relatórios do Stronilead (RelatoriosView.jsx); o que cada
// relatório diz mora em src/lib/relatoriosGestao.js.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigationType } from 'react-router';
import { cn } from '@/lib/utils';
import { AppLink } from '../../../components/nav/AppLink.jsx';
import { RETRATOS, useRelatorioAberto, useRelatorios, useSaidaDoRelatorio } from '../../../hooks/useRelatorios.js';
import { ACTIONS, can } from '../../../lib/acesso.js';
import { RELATORIOS_DA_GESTAO, nomeDoRecorte, nomesCurtos, pessoasDe, quandoDoPeriodo, tituloDaLista } from '../../../lib/relatoriosGestao.js';
import { relatoriosGroups, relatoriosLugar } from '../../../lib/relatoriosRail.js';
import { hrefFor } from '../../../lib/routes.js';
import { screenParamsQuery } from '../../../lib/screenParams.js';
import { BarraDosRelatorios } from './BarraDosRelatorios.jsx';
import { FOCO, TEXTO_LINK, assuntoDe } from './estilos.js';
import { GrupoDeRelatorios } from './GrupoDeRelatorios.jsx';
import { ListaDoRelatorio } from './ListaDoRelatorio.jsx';
import { Voltar } from './Partes.jsx';
import { Relatorio } from './Relatorio.jsx';
import { useLiberarBloqueio } from './useLiberarBloqueio.jsx';

const ENTRA = Object.freeze({ frente: 'slide-in-from-right-3', volta: 'slide-in-from-left-3', nada: '' });
// Cada degrau é um componente: trocar de degrau monta outro, e a entrada anima.
const Degrau = ({ entra, children }) => <div className={cn('animate-in duration-200 fade-in-0', ENTRA[entra])}>{children}</div>;
const DegrauDoGrupo = (props) => <Degrau {...props} />;
const DegrauDoRelatorio = (props) => <Degrau {...props} />;
const DegrauDaLista = (props) => <Degrau {...props} />;

// O relatório aberto e a lista dele dividem o resultado: ir de um para o outro
// não refaz a leitura.
function Aberto({ secao, naLista, entra, nomeDoGrupo, dados, aux, db, appUser, tenantName, tituloRef, divisao, onDivisao }) {
  const conf = RELATORIOS_DA_GESTAO[secao];
  const { failed, shown, veiled } = useRelatorioAberto(dados, secao);
  const saida = useSaidaDoRelatorio({ dados, secao, shown, veiled, appUser, tenantName });
  const regiaoRef = useRef(null);
  const { acoesDe, janela } = useLiberarBloqueio({ db, appUser, agora: aux.agora, regiaoRef });
  const { params, paramsCtx, people, profsDaBarra, planosDaBarra, leadFunnels } = dados;
  const { recorte } = params;
  const Passo = naLista ? DegrauDaLista : DegrauDoRelatorio;
  const report = shown?.report;
  // O recorte sem ninguém no período fica vazio, com o nome dele.
  const semNinguem = Boolean(recorte && report && !report.cut);
  const configurar = secao === 'bloqueados' && can(appUser, ACTIONS.CFG_CONTRATOS) ? hrefFor(dados.tenantSlug, 'settings', { sub: 'financeiro' }) : null;

  return (
    <>
      <Passo entra={entra}>
        <div className="mt-5">
          {naLista ? <Voltar to={dados.hrefOf(secao)}>{conf.nome}</Voltar> : <Voltar to={dados.hrefOf(dados.grupo)}>{nomeDoGrupo}</Voltar>}
        </div>
        {/* Uma região só, sempre no DOM: o leitor de tela anuncia o que entra nela. */}
        <div role="status">
          {failed ? <p className="py-16 text-center text-[15px] text-muted-foreground">Não deu para carregar o relatório. Confira a internet e abra a tela de novo.</p>
            : !shown ? <p className="py-16 text-center text-[15px] text-muted-foreground">Carregando os números.</p> : null}
        </div>
        {!failed && shown && (
          <div aria-busy={veiled} inert={veiled} className={cn('transition-opacity motion-reduce:transition-none', veiled && 'pointer-events-none opacity-35')}>
            {naLista ? (
              <ListaDoRelatorio
                conf={conf}
                titulo={semNinguem
                  ? nomeDoRecorte(conf, report, recorte, { people, profs: profsDaBarra, planos: planosDaBarra, funis: leadFunnels })
                  : tituloDaLista(conf, report.cutLabel)}
                quando={RETRATOS.includes(secao) ? '' : quandoDoPeriodo(shown.period, aux.ano)}
                linhas={semNinguem ? [] : pessoasDe(conf, report)}
                colunas={conf.colunas(aux, report)}
                aux={aux}
                saida={saida}
                listId={`${secao}${screenParamsQuery('relatorios', params, paramsCtx)}`}
                acoesDe={secao === 'bloqueados' ? acoesDe : null}
                tituloRef={tituloRef}
                regiaoRef={regiaoRef}
              />
            ) : (
              <Relatorio
                secao={secao} conf={conf} mostrado={shown} dados={dados} aux={aux} tituloRef={tituloRef} divisao={divisao} onDivisao={onDivisao}
                rodape={configurar && <AppLink to={configurar} className={cn('-ml-1 inline-flex h-9 items-center px-1 pointer-coarse:h-11', TEXTO_LINK, FOCO)}>{report.regra?.ligado ? 'Configurar o bloqueio' : 'Ligar o bloqueio'}</AppLink>}
              />
            )}
          </div>
        )}
      </Passo>
      {janela}
    </>
  );
}

export function RelatoriosGestao({
  db, appUser, usersList, funnels, sources, liveLeads, interactions, listenersActive = true, contratosEstado = 'pronto', section, tenantName = '',
}) {
  const financeiro = can(appUser, ACTIONS.TELA_FINANCEIRO);
  const { grupo, secao, secoes } = useMemo(() => relatoriosLugar(section, financeiro), [section, financeiro]);
  const dados = useRelatorios({
    db, appUser, usersList, funnels, sources, liveLeads, interactions, listenersActive, contratosEstado, secao, secoes,
  });
  const { now, params, people, profsDaBarra } = dados;
  const ano = now.getFullYear();
  const aux = useMemo(() => ({ agora: now, ano: now.getFullYear(), curto: nomesCurtos(profsDaBarra, people) }), [now, people, profsDaBarra]);
  const nomeDoGrupo = relatoriosGroups(true, financeiro).find((g) => g.id === grupo).label;

  // 0 é o grupo, 1 o relatório e 2 a lista. O sentido da entrada sai da troca.
  const grau = !secao ? 0 : params.lista || params.recorte ? 2 : 1;
  const [passo, setPasso] = useState({ grau, entra: 'nada' });
  if (passo.grau !== grau) setPasso({ grau, entra: grau > passo.grau ? 'frente' : 'volta' });
  // A divisão escolhida em cada relatório, para o voltar da lista achá-la aberta.
  const [divisoes, escolherDivisao] = useState({});

  // Cada degrau começa do alto. O link clicado saiu da tela, e o foco vai ao título.
  const raizRef = useRef(null);
  const tituloRef = useRef(null);
  const lugar = `${grupo}/${secao ?? ''}/${grau}`;
  const antes = useRef(lugar);
  // No voltar do navegador, quem devolve a rolagem é o useRouteScroll do App.
  const voltou = useNavigationType() === 'POP';
  useEffect(() => {
    if (antes.current === lugar) return;
    antes.current = lugar;
    if (!voltou) raizRef.current?.scrollIntoView({ block: 'start' });
    if (!document.activeElement || document.activeElement === document.body) tituloRef.current?.focus({ preventScroll: true });
  }, [lugar, voltou]);

  return (
    <div ref={raizRef} className="gestao -m-4 min-h-[calc(100%+2rem)] bg-background px-5 pt-5 pb-24 text-foreground md:-m-8 md:min-h-[calc(100%+4rem)] md:px-10 md:pt-7">
      <div data-assunto={assuntoDe(grupo, secao)} className="@container mx-auto max-w-[960px]">
        <BarraDosRelatorios dados={dados} grupo={grupo} secao={secao} comPeriodo={!secao || !RETRATOS.includes(secao)} ano={ano} />
        {secao ? (
          <Aberto
            secao={secao} naLista={grau === 2} entra={passo.entra} nomeDoGrupo={nomeDoGrupo} dados={dados} aux={aux}
            db={db} appUser={appUser} tenantName={tenantName} tituloRef={tituloRef}
            divisao={divisoes[secao]} onDivisao={(id) => escolherDivisao((d) => ({ ...d, [secao]: id }))}
          />
        ) : (
          <DegrauDoGrupo entra={passo.entra}>
            <h1 ref={tituloRef} tabIndex={-1} className="sr-only">{`Relatórios de ${nomeDoGrupo}`}</h1>
            <GrupoDeRelatorios dados={dados} secoes={secoes} ano={ano} />
          </DegrauDoGrupo>
        )}
      </div>
    </div>
  );
}
