// Configurações → Administrativo → Comissões, só com o Stronix 2.0 (spec
// 2026-11-29-comissoes, seção 1; mockup tela 1). O gestor monta as regras: por
// venda, por meta batida e prêmio da equipe, agrupadas por tipo. O que se ajusta
// uma vez só (quando a venda conta, a cancelada depois do fechamento, quem bate
// mais de um nível) fica numa faixa de resumo com o botão Alterar, que abre as
// três escolhas (layout de 30/11/2026, opção B). As regras que pegam a mesma
// venda somam, e a lista avisa com um exemplo. Na primeira vez que
// a seção abre, a "Comissão por venda" dos contratos vira regra
// (migrarComissaoDosContratos), uma vez só. A aba do mês (ComissoesMes, PR 2)
// mostra a conta da equipe; a aba e o mês moram no endereço (`aba` e `mes`).
// Com os níveis de meta (spec 2026-11-29-niveis-de-meta, seção 4), o cartão
// "Quem bate mais de um nível da mesma meta" grava o niveisMeta, e a regra por
// meta batida mostra o nível. O prêmio da equipe (spec
// 2026-11-29-premio-da-equipe) é o terceiro tipo de regra, e a gaveta simula a
// divisão com o que cada um fez no mês de agora.
import { donoFiltro } from '../../../lib/acesso.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Info, Plus } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { monthKeyOf, monthText } from '../../../lib/operacional/month.js';
import { vendedoresDaDivisao } from '../../../lib/metas/metas.js';
import { medirMetas } from '../../../lib/metas/medir.js';
import { normalizeContracts } from '../../../lib/operacional/base.js';
import { useGeneralConfig } from '../../../contexts/GeneralConfigContext.jsx';
import { useTitulosPagosDoMes } from '../../../hooks/useTitulosPagosDoMes.js';
import {
  CANCELADA, NIVEIS_META, QUANDO, TIPOS_REGRA, avisoDaRegraDeMeta, exemploDosNiveis, filtrosDaRegraTexto, quandoAntesTexto, quandoDesde, sobreposicoes,
  valorDaRegraTexto,
} from '../../../lib/comissoes/regras.js';
import { gravarConfigComissoes, migrarComissaoDosContratos } from '../../../lib/comissoes/comissoesWrites.js';
import { useComissoes } from '../../../hooks/useComissoes.js';
import { useScreenParams } from '../../../hooks/useScreenParams.js';
import { useMetasDoMes } from '../../../hooks/useMetasDoMes.js';
import { useNiveisDaAcademia } from '../../../hooks/useNiveisDaAcademia.js';
import { useMinuteClock } from '../../../hooks/useMinuteClock.js';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { SettingsSectionHeader } from '../../../components/ui/SettingsCard.jsx';
import { RadioGroup, RadioGroupOption } from '../../../components/ui/radio-group.jsx';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../../components/ui/dialog.jsx';
import { EmptyState, SettingsBtn } from '../settingsBits.jsx';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../../components/ui/tabs.jsx';
import { regraNoMes } from '../../../lib/comissoes/exemplo.js';
import { RegraGaveta } from './RegraGaveta.jsx';
import { ComissoesMes } from './ComissoesMes.jsx';

const CARTAO = 'rounded-2xl border border-border bg-card shadow-card';
const HINT = 'mt-2 text-[12.5px] leading-snug text-muted-foreground';
const TAB_TRIGGER = 'h-10 flex-none rounded-t-lg px-3 text-[13.5px] font-medium text-muted-foreground hover:text-foreground data-[state=active]:font-semibold data-[state=active]:text-foreground after:rounded-full after:bg-brand-600 group-data-[orientation=horizontal]/tabs:after:bottom-[-1px]';
const AVISO = 'flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2.5 text-[12.5px] text-amber-900 dark:bg-amber-500/10 dark:text-amber-200';

function Segmento({ rotulo, value, onChange, opcoes, disabled }) {
  return (
    <RadioGroup value={value} onValueChange={onChange} disabled={disabled} aria-label={rotulo} className="inline-flex flex-wrap gap-[3px] rounded-[11px] bg-muted p-[3px]">
      {opcoes.map(([id, texto]) => (
        <RadioGroupOption
          key={id}
          value={id}
          className={cn('h-8 rounded-lg px-3 text-[13px] font-semibold', value === id ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground')}
        >
          {texto}
        </RadioGroupOption>
      ))}
    </RadioGroup>
  );
}

// Um resumo da faixa: o rótulo apagado e o valor em negrito.
function Resumo({ rotulo, children }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-[12.5px] text-foreground">
      {rotulo && <span className="text-muted-foreground">{rotulo}</span>}
      {rotulo && ' '}
      <b className="font-semibold">{children}</b>
    </span>
  );
}

// A cancelada depois do fechamento só importa enquanto houver venda que siga a
// regra "Na venda": a de agora ou uma de antes da troca.
const temNaVenda = (config) => config?.quando !== QUANDO.RECEBIMENTO || (config.quandoAntes || []).some((p) => p.quando === QUANDO.VENDA);

// A faixa "Como a comissão conta": o que está valendo, numa linha, e o botão que
// abre as três escolhas. O resumo de vários níveis só aparece com mais de um
// nível na academia, porque com a Meta sozinha a escolha não muda nada.
function ComoContaFaixa({ config, niveis, onAlterar }) {
  const naVenda = config?.quando !== QUANDO.RECEBIMENTO;
  const desde = quandoDesde(config);
  const modo = config?.niveisMeta ?? NIVEIS_META.ALTO;
  return (
    <section aria-label="Como a comissão conta" className={cn(CARTAO, 'flex flex-wrap items-center gap-2.5 px-5 py-3.5')}>
      <h3 className="mr-1 font-display text-[14.5px] font-bold text-foreground">Como a comissão conta</h3>
      <Resumo>{`${naVenda ? 'Na venda' : 'No recebimento'}${desde ? ` desde ${desde}` : ''}`}</Resumo>
      {temNaVenda(config) && (
        <Resumo rotulo="Cancelada depois:">{config?.canceladaDepois === CANCELADA.MANTER ? 'mantém' : 'desconta no mês seguinte'}</Resumo>
      )}
      {(niveis || []).length > 1 && <Resumo rotulo="Vários níveis:">{modo === NIVEIS_META.SOMA ? 'soma os níveis' : 'só o mais alto'}</Resumo>}
      <span className="flex-1" />
      <SettingsBtn size={32} onClick={onAlterar} disabled={!config}>Alterar</SettingsBtn>
    </section>
  );
}

// As três escolhas da configuração, num diálogo. Cada uma grava na hora, como
// antes, e o exemplo dos níveis muda com a escolha.
function ComoContaDialog({ config, niveis, onCampo, onClose }) {
  const naVenda = config?.quando !== QUANDO.RECEBIMENTO;
  const modo = config?.niveisMeta ?? NIVEIS_META.ALTO;
  const antes = quandoAntesTexto(config);
  return (
    <Dialog open onOpenChange={(aberto) => { if (!aberto) onClose(); }}>
      <DialogContent
        overlayClassName="z-[130]"
        className="z-[130] flex max-h-[calc(100dvh-2rem)] flex-col gap-0 rounded-[22px] border-border bg-popover p-0 text-popover-foreground sm:max-w-[580px]"
      >
        <div className="px-6 pb-2 pr-12 pt-6">
          <DialogTitle className="font-display text-[22px] font-bold leading-tight">Como a comissão conta</DialogTitle>
          <DialogDescription className="mt-1.5 text-[13.5px] text-muted-foreground">Vale para toda a academia e para todas as regras. Cada escolha é salva na hora.</DialogDescription>
        </div>
        <div className="flex min-h-0 flex-col overflow-y-auto px-6 pb-5">
          <section className="border-b border-border py-4">
            <h3 className="mb-3 font-display text-[15px] font-bold text-foreground">Quando a venda conta</h3>
            <Segmento
              rotulo="Quando a venda conta"
              value={config?.quando ?? QUANDO.VENDA}
              onChange={(v) => onCampo('quando', v)}
              disabled={!config}
              opcoes={[[QUANDO.VENDA, 'Na venda'], [QUANDO.RECEBIMENTO, 'No recebimento']]}
            />
            <p className={HINT}>
              {naVenda
                ? 'A comissão nasce no mês da venda, pela data da venda. Cancelada antes do fechamento, sai sozinha.'
                : 'A comissão nasce a cada parcela recebida, proporcional ao que entrou. O que não foi recebido não paga, e o cancelamento não gera desconto. O recebimento desfeito depois do fechamento vira desconto no mês em que foi desfeito.'}
            </p>
            <p className={HINT}>A troca vale para as vendas de hoje em diante. As de antes terminam pela regra do dia em que foram feitas.</p>
            {antes.length > 0 && (
              <ul className="mt-3 space-y-1 rounded-xl bg-muted px-3.5 py-3 text-[12.5px] leading-snug text-slate-700 dark:text-slate-300">
                {antes.map((t) => <li key={t}>{t}</li>)}
              </ul>
            )}
          </section>
          {temNaVenda(config) && (
            <section className="border-b border-border py-4">
              <h3 className="mb-3 font-display text-[15px] font-bold text-foreground">Cancelada depois do fechamento</h3>
              <Segmento
                rotulo="Cancelada depois do fechamento"
                value={config?.canceladaDepois ?? CANCELADA.DESCONTAR}
                onChange={(v) => onCampo('canceladaDepois', v)}
                disabled={!config}
                opcoes={[[CANCELADA.DESCONTAR, 'Descontar no mês seguinte'], [CANCELADA.MANTER, 'Manter']]}
              />
              <p className={HINT}>
                {config?.canceladaDepois === CANCELADA.MANTER
                  ? 'A comissão do mês fechado fica como está.'
                  : 'A comissão que a venda tinha gerado sai do mês seguinte.'}
              </p>
            </section>
          )}
          <section className="py-4">
            <h3 className="mb-3 font-display text-[15px] font-bold text-foreground">Quem bate mais de um nível da mesma meta</h3>
            <Segmento
              rotulo="Quem bate mais de um nível da mesma meta"
              value={modo}
              onChange={(v) => onCampo('niveisMeta', v)}
              disabled={!config}
              opcoes={[[NIVEIS_META.ALTO, 'Recebe só o nível mais alto'], [NIVEIS_META.SOMA, 'Soma os níveis']]}
            />
            <p className="mt-3 rounded-xl bg-muted px-3.5 py-3 text-[12.5px] leading-snug text-slate-700 dark:text-slate-300">{exemploDosNiveis(modo, niveis)}</p>
            <p className={HINT}>Duas regras do mesmo nível sempre somam.</p>
          </section>
        </div>
        <div className="flex justify-end border-t border-border px-6 py-3.5">
          <SettingsBtn onClick={onClose}>Fechar</SettingsBtn>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// O que a regra filtra, numa linha só: a lista já diz o tipo no título do grupo.
function resumoDaRegra(regra, ctx) {
  return [regra.origemPlanoId ? 'Veio do contrato' : null, ...filtrosDaRegraTexto(regra, ctx)].filter(Boolean).join(' · ');
}

function LinhaDaRegra({ regra, planos, usersList, niveis, aviso, onEditar }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-1 border-t border-border py-3 first:border-t-0 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
      <div className="min-w-0">
        <b className="block truncate text-[14px] font-semibold text-foreground">{regra.nome}</b>
        <small className="block text-[12.5px] text-muted-foreground">{resumoDaRegra(regra, { planos, usersList, niveis })}</small>
        {aviso && <p className="mt-1.5 text-[12.5px] text-amber-800 dark:text-amber-300">{aviso}</p>}
      </div>
      <div className="num whitespace-nowrap text-right font-display text-[16px] font-bold text-foreground">{valorDaRegraTexto(regra, { niveis })}</div>
      <SettingsBtn onClick={onEditar} aria-label={`Editar ${regra.nome}`}>Editar</SettingsBtn>
    </li>
  );
}

// Os grupos da lista, na ordem em que a conta olha as regras.
const GRUPOS = [
  [TIPOS_REGRA.VENDA, 'Por venda', 'Pagam por contrato vendido'],
  [TIPOS_REGRA.META, 'Por meta batida', 'Pagam a quem bate a própria parte'],
  [TIPOS_REGRA.EQUIPE, 'Prêmio da equipe', 'Um valor dividido quando a academia bate o nível'],
];

export function ComissoesSection({ db, appUser, planos, usersList, listenersActive = true, academy = '', contratosEstado = 'pronto' }) {
  const toast = useToast();
  const { config, regras, erro } = useComissoes({ db, active: listenersActive });
  const agora = useMinuteClock();
  const mes = monthKeyOf(agora);
  const [filtros, setFiltros] = useScreenParams('settings', useMemo(() => ({ currentKey: mes }), [mes]));
  const aba = filtros.abaComissoes === 'mes' ? 'mes' : 'regras';
  // O mês da aba vai até o mês atual: o mês que ainda não começou não tem conta.
  const mesDaAba = filtros.mesMetas && filtros.mesMetas <= mes ? filtros.mesMetas : mes;
  const temMeta = (regras || []).some((r) => r.tipo === TIPOS_REGRA.META || r.tipo === TIPOS_REGRA.EQUIPE);
  // null fechado; { regra: null } é regra nova.
  const [gaveta, setGaveta] = useState(null);
  const [comoConta, setComoConta] = useState(false);
  // As metas do mês: para o aviso das regras por meta e para o "Como fica" da gaveta.
  const { metas } = useMetasDoMes({ db, mes, active: listenersActive && (temMeta || gaveta != null) });
  const { niveis } = useNiveisDaAcademia({ db, active: listenersActive });
  const vendedores = useMemo(() => vendedoresDaDivisao(usersList), [usersList]);
  const pares = useMemo(() => sobreposicoes(regras || [], planos), [regras, planos]);
  // A simulação do prêmio da equipe: o que cada um fez na meta no mês de agora,
  // medido na hora, com os títulos pagos só com a gaveta aberta.
  const { contratos } = useGeneralConfig();
  const normalizados = useMemo(() => normalizeContracts(contratos), [contratos]);
  const titulos = useTitulosPagosDoMes({ db, mes, dono: donoFiltro(appUser, 'financeiro'), active: listenersActive && gaveta != null });
  // Aqui a lista é a de todas as pagas do mês, que já traz as do STRONIX Fit.
  const simular = useCallback(
    (tipo, planoId) => medirMetas({ metas: [{ id: 'simulacao', tipo, planoId, alvo: 1, divisao: [] }], mes, agora, contratos: normalizados, titulos: titulos || [], fit: titulos })[0],
    [mes, agora, normalizados, titulos]
  );
  const nomes = useMemo(() => Object.fromEntries((usersList || []).map((u) => [u.id, u.name])), [usersList]);
  // O "Como fica" da gaveta: as metas do mês medidas e a conta da regra sozinha
  // no mês aberto (null enquanto as leituras chegam).
  const medidas = useMemo(
    () => (gaveta && contratosEstado === 'pronto' && metas != null && titulos != null ? medirMetas({ metas, mes, agora, contratos: normalizados, titulos, fit: titulos, niveis }) : null),
    [gaveta, contratosEstado, metas, titulos, mes, agora, normalizados, niveis]
  );
  const noMes = useCallback(
    (regra) => (medidas && config ? regraNoMes({ regra, config, contratos: normalizados, titulos, medidas, mes, agora, planos, nomes }) : null),
    [medidas, config, normalizados, titulos, mes, agora, planos, nomes]
  );
  const [erroMigracao, setErroMigracao] = useState(false);

  // A migração roda uma vez por montagem, quando a configuração chega sem a
  // marca. A transação lê a marca de novo, então outra aba não duplica.
  const migrou = useRef(false);
  useEffect(() => {
    if (!db || !config || config.migrado || migrou.current) return;
    migrou.current = true;
    migrarComissaoDosContratos({ db, appUser })
      .then((n) => { if (n > 0) toast.success(n === 1 ? 'A comissão por venda de 1 contrato virou regra.' : `A comissão por venda de ${n} contratos virou regra.`); })
      .catch((e) => { console.error(e); setErroMigracao(true); });
  }, [db, config, appUser, toast]);

  const gravarCampo = (campo, valor) => {
    gravarConfigComissoes({ db, campo, valor, appUser }).catch((e) => {
      console.error(e);
      toast.error('Não foi possível salvar. Tente de novo.');
    });
  };

  const mesTexto = monthText(mes, { capitalized: false });
  const total = regras?.length ?? 0;

  return (
    <div className="flex flex-col gap-4">
      <SettingsSectionHeader
        title="Comissões"
        hint="As regras da academia. Cada venda e cada meta batida passa por elas, e o que se aplica soma."
      >
        {aba === 'regras' && (
          <SettingsBtn kind="primary" size={36} icon={<Plus size={13} />} onClick={() => setGaveta({ regra: null })} disabled={regras == null}>
            Nova regra
          </SettingsBtn>
        )}
      </SettingsSectionHeader>

      <Tabs value={aba} onValueChange={(v) => setFiltros({ abaComissoes: v === 'mes' ? 'mes' : null })} className="gap-4">
        <TabsList variant="line" className="w-full justify-start gap-1 rounded-none border-b border-border p-0 group-data-[orientation=horizontal]/tabs:h-10">
          <TabsTrigger value="regras" className={TAB_TRIGGER}>Regras</TabsTrigger>
          <TabsTrigger value="mes" className={TAB_TRIGGER}>Comissões do mês</TabsTrigger>
        </TabsList>

        <TabsContent value="regras" className="flex flex-col gap-4">
          {erroMigracao && (
            <p className={AVISO} role="status">
              <AlertTriangle size={16} strokeWidth={1.8} className="mt-px flex-none" aria-hidden="true" />
              Não deu para trazer a comissão por venda dos contratos. Recarregue a página para tentar de novo.
            </p>
          )}

          <ComoContaFaixa config={config} niveis={niveis} onAlterar={() => setComoConta(true)} />

          <section aria-label="Regras" className={cn(CARTAO, 'px-5 pb-3 pt-1')}>
            {erro ? (
              <EmptyState>Não deu para ler as comissões. Recarregue a página.</EmptyState>
            ) : regras == null ? (
              <EmptyState>Carregando as regras…</EmptyState>
            ) : total === 0 ? (
              <EmptyState>Nenhuma regra ainda. Crie a primeira em “Nova regra”.</EmptyState>
            ) : (
              GRUPOS.map(([tipo, titulo, apoio]) => {
                const doTipo = regras.filter((r) => r.tipo === tipo);
                if (doTipo.length === 0) return null;
                return (
                  <div key={tipo}>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 pb-1 pt-4">
                      <h3 className="font-display text-[15px] font-bold text-foreground">
                        {titulo}
                        <span className="ml-2 font-sans text-[13px] font-medium text-muted-foreground">{doTipo.length}</span>
                      </h3>
                      <p className="text-[12.5px] text-muted-foreground">{apoio}</p>
                    </div>
                    {tipo === TIPOS_REGRA.VENDA && pares.length > 0 && (
                      <div className="mb-1 mt-1.5 flex items-start gap-2 rounded-xl bg-muted px-3 py-2.5 text-[12.5px] text-slate-700 dark:text-slate-300">
                        <Info size={16} strokeWidth={1.8} className="mt-px flex-none" aria-hidden="true" />
                        <div className="flex flex-col gap-1">
                          {pares.slice(0, 3).map((p) => <span key={p.ids.join(':')}>{p.texto}</span>)}
                          {pares.length > 3 && <span>E mais {pares.length - 3} pares de regras que pegam a mesma venda.</span>}
                        </div>
                      </div>
                    )}
                    <ul>
                      {doTipo.map((r) => (
                        <LinhaDaRegra
                          key={r.id}
                          regra={r}
                          planos={planos}
                          usersList={usersList}
                          niveis={niveis}
                          aviso={avisoDaRegraDeMeta(r, metas, mesTexto, planos, niveis)}
                          onEditar={() => setGaveta({ regra: r })}
                        />
                      ))}
                    </ul>
                  </div>
                );
              })
            )}
          </section>
        </TabsContent>

        <TabsContent value="mes">
          <ComissoesMes
            contratosEstado={contratosEstado}
            db={db}
            appUser={appUser}
            academy={academy}
            config={config}
            regras={regras}
            usersList={usersList}
            mes={mesDaAba}
            atual={mes}
            onMes={(k) => setFiltros({ mesMetas: k })}
            agora={agora}
            listenersActive={listenersActive}
          />
        </TabsContent>
      </Tabs>

      {comoConta && <ComoContaDialog config={config} niveis={niveis} onCampo={gravarCampo} onClose={() => setComoConta(false)} />}
      {gaveta && (
        <RegraGaveta
          db={db}
          regra={gaveta.regra}
          planos={planos}
          vendedores={vendedores}
          niveis={niveis}
          appUser={appUser}
          simular={simular}
          nomes={nomes}
          config={config}
          medidas={medidas}
          noMes={noMes}
          mesTexto={mesTexto}
          onClose={() => setGaveta(null)}
        />
      )}
    </div>
  );
}
