// As Configurações da STRONIX Gestão no visual novo (desenho aprovado pelo
// Johnny em 27/12/2026: https://claude.ai/artifact/FGC2xzEaBJdbUNAw2Y66yG).
// `/configuracoes` é a entrada: cinco grupos, um por vez, e a busca. Cada linha
// abre uma página, com o próprio endereço. O Stronilead tem a tela dele
// (views/settings/SettingsView.jsx); os grupos e quem abre o quê moram em
// lib/settingsRail.js, e o que as duas dividem em hooks/useConfiguracoes.js.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Badge } from '../../components/gestao/badge.jsx';
import { Button } from '../../components/gestao/button.jsx';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { CascaDasConfiguracoes } from '../../components/layout/cascaDaGestao.js';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useConfiguracoes } from '../../hooks/useConfiguracoes.js';
import { useLigacoes } from '../../hooks/useIntegracao.js';
import { useScreenParams } from '../../hooks/useScreenParams.js';
import { ESTADO_COACH, coachEstado } from '../../lib/coachIntegration.js';
import { leadFunnelsOf } from '../../lib/crm/scope.js';
import { isNewFeatureOn } from '../../lib/newFeature.js';
import { payDaAcademia } from '../../lib/pay/link.js';
import { hrefFor } from '../../lib/routes.js';
import { buscarConfiguracao, grupoDaSecao, itemDaSecao, secoesDoItem } from '../../lib/settingsRail.js';
import { railCounts, valoresDasPaginas } from '../../lib/settingsSetup.js';
import { ZAP_STATE, zapIntegrationState } from '../../lib/zapIntegration.js';
import { SETTINGS_ITEM_ICONS } from '../settings/settingsRailIcons.js';
import { FOCO, TITULO } from './estilos.js';
import { Aviso, Pilulas } from './pecas.jsx';
import { ConteudoDaPagina, LE_A_BASE } from './ConteudoDaPagina.jsx';

// Página que abre sem estar em nenhum grupo.
const FORA_DOS_GRUPOS = { billing: { id: 'billing', label: 'Plano e faturas', frase: 'A assinatura da academia' } };

// O ícone da página na cor do grupo dela (data-assunto de quem envolve).
function IconeDaPagina({ id, className }) {
  const Icone = SETTINGS_ITEM_ICONS[id];
  return Icone ? (
    <span aria-hidden="true" className={cn('grid size-11 shrink-0 place-items-center rounded-[14px] bg-tinta-forte text-assunto-texto', className)}>
      <Icone className="size-[22px]" strokeWidth={1.9} />
    </span>
  ) : null;
}

function Entradas({ linhas, hrefOf, valores, comGrupo = false }) {
  return (
    <ul className="mt-4 animate-in duration-200 fade-in-0">
      {linhas.map(({ item, grupo }) => {
        const valor = valores[item.id];
        const texto = valor && (valor.pede ? <Aviso>{valor.texto}</Aviso> : valor.texto);
        return (
          <li key={item.id} data-assunto={grupo.assunto} className="border-b border-border last:border-b-0">
            <AppLink
              id={`ir-${item.id}`}
              to={hrefOf(item)}
              state={{ daEntrada: true }}
              className={cn('-mx-4 flex min-h-[74px] w-[calc(100%+2rem)] items-center gap-4 rounded-2xl px-4 py-3 text-left transition-colors hover:bg-tinta motion-reduce:transition-none', FOCO)}
            >
              <IconeDaPagina id={item.id} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="text-[17px] font-semibold tracking-[-.01em]">{item.label}</span>
                  {isNewFeatureOn(item.novoAte) && <Badge className="bg-tinta-forte text-assunto-texto">Novo</Badge>}
                </span>
                <span className="block text-[14px] leading-snug text-muted-foreground">{comGrupo && `${grupo.label}. `}{item.frase}</span>
                {texto && <span className="mt-1 block text-[14px] text-muted-foreground sm:hidden">{texto}</span>}
              </span>
              {texto && <span className="shrink-0 text-right text-[15px] text-muted-foreground max-sm:hidden">{texto}</span>}
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </AppLink>
          </li>
        );
      })}
    </ul>
  );
}

function Entrada({ groups, grupo, mudarGrupo, busca, setBusca, hrefOf, valores, pede }) {
  const achados = useMemo(() => buscarConfiguracao(groups, busca), [groups, busca]);
  const buscando = busca.trim() !== '';
  const campo = useRef(null);
  return (
    <div className="mx-auto max-w-[780px]">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <h1 className={cn(TITULO, 'text-[clamp(28px,3vw,38px)]')}>Configurações</h1>
        <label className="flex h-10 w-full items-center gap-2.5 rounded-full bg-muted px-4 focus-within:anel-foco sm:w-[290px] pointer-coarse:h-11">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            ref={campo}
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') setBusca(''); }}
            aria-label="Buscar uma configuração"
            placeholder="Buscar uma configuração"
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted-foreground sm:text-[15px]"
          />
          {busca && (
            <button type="button" aria-label="Limpar a busca" onClick={() => { setBusca(''); campo.current?.focus(); }} className={cn('relative -mr-1 grid size-6 place-items-center rounded-full after:absolute after:-inset-2.5', FOCO)}>
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </label>
      </div>

      <p role="status" className={buscando ? 'mt-7 text-[15px] text-muted-foreground' : 'sr-only'}>
        {!buscando ? '' : achados.length
          ? `${achados.length} ${achados.length === 1 ? 'resultado' : 'resultados'}`
          : 'Nada com esse nome. Tente outra palavra, como multa ou etiqueta.'}
      </p>
      {buscando ? (
        <Entradas linhas={achados} hrefOf={hrefOf} valores={valores} comGrupo />
      ) : (
        <>
          {groups.length > 1 && (
            <div className="mt-6">
              <Pilulas grande rotulo="Grupos das configurações" itens={groups.map((g) => ({ id: g.id, nome: g.label, pede: pede(g), assunto: g.assunto }))} valor={grupo?.id} mudar={mudarGrupo} />
            </div>
          )}
          {grupo && <Entradas key={grupo.id} linhas={grupo.items.map((item) => ({ item, grupo }))} hrefOf={hrefOf} valores={valores} />}
        </>
      )}
    </div>
  );
}

// O título, a volta e o lugar das ações. Na sub-tela (uma pessoa, uma trilha, um
// modelo) quem traz tudo isso é ela.
function Pagina({ item, grupo, voltar, secao, abas, mudarAba, tituloRef, subTela, children }) {
  const [lugar, setLugar] = useState(null);
  const casca = useMemo(() => (subTela ? null : { lugar, assunto: grupo?.assunto }), [subTela, lugar, grupo?.assunto]);
  return (
    <div data-assunto={grupo?.assunto ?? 'neutro'} className={cn('mx-auto', subTela ? 'max-w-[1080px]' : 'max-w-[780px] animate-in duration-200 fade-in-0 slide-in-from-right-3')}>
      {!subTela && (
        <>
          <Button asChild variant="ghost" size="lg" className="-ml-3 text-muted-foreground">
            <AppLink to={voltar.href} onNavigate={voltar.onNavigate}>
              <ChevronLeft data-icon="inline-start" aria-hidden="true" />{grupo?.label ?? 'Configurações'}
            </AppLink>
          </Button>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <div className="flex min-w-0 items-center gap-3.5">
              <IconeDaPagina id={item.id} className="size-13 rounded-2xl max-sm:hidden" />
              <div className="min-w-0">
              <h1 ref={tituloRef} tabIndex={-1} className={cn(TITULO, 'text-[clamp(26px,2.4vw,32px)]')}>{item.label}</h1>
              <p className="mt-1 text-[15px] text-muted-foreground">{item.frase}</p>
              </div>
            </div>
            <div ref={setLugar} className="flex shrink-0 flex-wrap items-center gap-2 empty:hidden" />
          </div>
          {abas && (
            <div className="mt-6">
              <Pilulas rotulo={item.label} itens={abas.map(([id, nome]) => ({ id, nome }))} valor={secao} mudar={mudarAba} />
            </div>
          )}
        </>
      )}
      <CascaDasConfiguracoes.Provider value={casca}>
        <div className={cn(!subTela && 'mt-6')}>{children}</div>
      </CascaDasConfiguracoes.Provider>
    </div>
  );
}

export function ConfiguracoesGestao(props) {
  const { section, semSub, appUser, usersList, funnels, modalities, planos, pessoaId, trilhaId, modeloContratoId } = props;
  const cfg = useConfiguracoes({ ...props, lerBase: useCallback((secao) => !semSub && LE_A_BASE.has(secao), [semSub]) });
  const { secao, groups, setup, tenantSlug, hrefOf } = cfg;
  // Lidas agora, e não do login: quem liga o Coach e volta para a lista tem de
  // ver "Ligado" sem recarregar.
  const ligacoes = useLigacoes({
    db: props.db, tenantId: appUser?.tenantId,
    ativa: semSub && props.listenersActive !== false && groups.some((g) => g.id === 'conexoes'),
  });
  const { renewalCheckpoints } = useGeneralConfig();

  const [{ grupoDasConfiguracoes: grupoPedido, perfilEscolhido }, setParams] = useScreenParams('settings', useMemo(() => ({ grupos: groups.map((g) => g.id) }), [groups]));
  const grupoAberto = groups.find((g) => g.id === grupoPedido) ?? groups[0];
  const [busca, setBusca] = useState('');

  const item = itemDaSecao(groups, secao) ?? FORA_DOS_GRUPOS[secao] ?? { id: secao, label: 'Configurações' };
  const grupo = grupoDaSecao(groups, secao);

  // O número de cada grupo é quanto dele pede ação.
  const counts = railCounts(setup, true);
  const pede = (g) => g.items.reduce((n, it) => n + secoesDoItem(it).reduce((m, id) => m + (counts[id] || 0), 0), 0);
  const valores = useMemo(() => {
    const ligado = (sim) => ({ texto: sim ? 'Ligado' : 'Desligado', pede: false });
    return {
      ...valoresDasPaginas(setup, {
        pessoas: (usersList || []).length,
        funis: leadFunnelsOf(funnels).length,
        modalidades: (modalities || []).length,
        planos: (planos || []).filter((p) => p.active !== false).length,
      }),
      ...(renewalCheckpoints?.length ? { renovacao: { texto: `Até ${Math.max(...renewalCheckpoints)} dias antes`, pede: false } } : null),
      ...(ligacoes ? {
        zap: ligado(zapIntegrationState(ligacoes.zap) === ZAP_STATE.CONECTADO),
        coach: ligado(coachEstado(ligacoes.coach) === ESTADO_COACH.LIGADO),
        pay: ligado(payDaAcademia(ligacoes.pay, appUser?.tenantModules)?.ligado),
      } : null),
    };
  }, [setup, usersList, funnels, modalities, planos, renewalCheckpoints, ligacoes, appUser?.tenantModules]);

  // Voltar: quem veio da entrada volta uma parada (o grupo e a busca continuam
  // lá); quem chegou por link vai para o grupo da página.
  const navigate = useNavigate();
  const location = useLocation();
  const entrada = hrefFor(tenantSlug, 'settings') || location.pathname;
  const voltar = {
    href: grupo && grupo.id !== groups[0]?.id ? `${entrada}?grupo=${grupo.id}` : entrada,
    onNavigate: (e) => { if (location.state?.daEntrada) { e.preventDefault(); navigate(-1); } },
  };

  // Ao abrir uma página, ela começa do topo e o foco vai ao título; ao voltar, o
  // foco vai à linha de onde se saiu. A primeira abertura não rouba o foco.
  const sub = pessoaId || trilhaId || modeloContratoId || (secao === 'perfis' && perfilEscolhido) || '';
  const subTela = Boolean(sub);
  const raiz = useRef(null);
  const titulo = useRef(null);
  const onde = semSub ? null : `${item.id}/${sub}`;
  const antes = useRef(onde);
  useLayoutEffect(() => {
    if (antes.current === onde) return;
    const saiu = antes.current;
    antes.current = onde;
    if (onde) {
      const area = raiz.current?.closest('.custom-scrollbar');
      if (area) area.scrollTop = 0;
      // A sub-tela traz o próprio título. Se ela já pôs o foco num campo (o nome
      // do que é novo), ele fica.
      if (raiz.current?.contains(document.activeElement)) return;
      const alvo = titulo.current ?? raiz.current?.querySelector('h1');
      if (alvo) { alvo.tabIndex = -1; alvo.focus({ preventScroll: true }); }
    } else document.getElementById(`ir-${saiu.split('/')[0]}`)?.focus();
  }, [onde]);

  // Janela, gaveta e lista das seções abrem no body, fora desta raiz: a classe
  // no body leva o visual da Gestão a elas enquanto a tela está aberta.
  useEffect(() => {
    document.body.classList.add('gestao');
    return () => document.body.classList.remove('gestao');
  }, []);

  return (
    <div ref={raiz} className="gestao min-h-full bg-background pb-10">
      {semSub ? (
        <Entrada
          groups={groups} grupo={grupoAberto} mudarGrupo={(id) => setParams({ grupoDasConfiguracoes: id })}
          busca={busca} setBusca={setBusca} hrefOf={hrefOf} valores={valores} pede={pede}
        />
      ) : (
        <Pagina
          key={item.id} item={item} grupo={grupo} voltar={voltar} secao={secao} subTela={subTela}
          abas={item.abas} mudarAba={(id) => props.onSection(id)} tituloRef={titulo}
        >
          <ConteudoDaPagina {...props} {...cfg} section={section} />
        </Pagina>
      )}
    </div>
  );
}
