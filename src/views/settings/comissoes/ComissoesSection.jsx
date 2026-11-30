// Configurações → Administrativo → Comissões, só com o Stronix 2.0 (spec
// 2026-11-29-comissoes, seção 1; mockup tela 1). O gestor escolhe quando a
// venda conta e monta as regras: por venda e por meta batida. As regras que
// pegam a mesma venda somam, e a tela avisa com um exemplo. Na primeira vez que
// a seção abre, a "Comissão por venda" dos contratos vira regra
// (migrarComissaoDosContratos), uma vez só. A aba do mês (ComissoesMes, PR 2)
// mostra a conta da equipe; a aba e o mês moram no endereço (`aba` e `mes`).
// Com os níveis de meta (spec 2026-11-29-niveis-de-meta, seção 4), o cartão
// "Quem bate mais de um nível da mesma meta" grava o niveisMeta, e a regra por
// meta batida mostra o nível. O prêmio da equipe (spec
// 2026-11-29-premio-da-equipe) é o terceiro tipo de regra, e a gaveta simula a
// divisão com o que cada um fez no mês de agora.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, FileText, Gift, Plus, Receipt, Repeat, RotateCcw, Target, TrendingUp, UserPlus } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { monthKeyOf, monthText } from '../../../lib/operacional/month.js';
import { vendedoresDaDivisao } from '../../../lib/metas/metas.js';
import { medirMetas } from '../../../lib/metas/medir.js';
import { normalizeContracts } from '../../../lib/operacional/base.js';
import { useGeneralConfig } from '../../../contexts/GeneralConfigContext.jsx';
import { useTitulosPagosDoMes } from '../../../hooks/useTitulosPagosDoMes.js';
import {
  CANCELADA, NIVEIS_META, QUANDO, TIPOS_REGRA, avisoDaRegraDeMeta, exemploDosNiveis, filtrosDaRegraTexto, sobreposicoes,
  subtituloDaRegra, valorDaRegraTexto,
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
import { EmptyState, SettingsBtn } from '../settingsBits.jsx';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../../components/ui/tabs.jsx';
import { regraNoMes } from '../../../lib/comissoes/exemplo.js';
import { RegraGaveta } from './RegraGaveta.jsx';
import { ComissoesMes } from './ComissoesMes.jsx';

const CARTAO = 'rounded-2xl border border-border bg-card shadow-card';
const HINT = 'mt-2 text-[12.5px] leading-snug text-muted-foreground';
const TAB_TRIGGER = 'h-10 flex-none rounded-t-lg px-3 text-[13.5px] font-medium text-muted-foreground hover:text-foreground data-[state=active]:font-semibold data-[state=active]:text-foreground after:rounded-full after:bg-brand-600 group-data-[orientation=horizontal]/tabs:after:bottom-[-1px]';
const AVISO = 'flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2.5 text-[12.5px] text-amber-900 dark:bg-amber-500/10 dark:text-amber-200';

// O ícone de traço da linha, pelo tipo da regra.
function IconeDaRegra({ regra }) {
  const p = { size: 19, strokeWidth: 1.7, 'aria-hidden': true };
  if (regra.tipo === TIPOS_REGRA.EQUIPE) return <Gift {...p} />;
  if (regra.tipo === TIPOS_REGRA.META) return <Target {...p} />;
  if (regra.origemPlanoId) return <FileText {...p} />;
  switch (regra.tiposVenda.length === 1 ? regra.tiposVenda[0] : null) {
    case 'nova': return <UserPlus {...p} />;
    case 'renovacao': return <Repeat {...p} />;
    case 'retorno': return <RotateCcw {...p} />;
    case 'upgrade': return <TrendingUp {...p} />;
    default: return <Receipt {...p} />;
  }
}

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

function QuandoConta({ config, onCampo }) {
  const naVenda = config?.quando !== QUANDO.RECEBIMENTO;
  return (
    <section className={cn(CARTAO, 'p-5')}>
      <h3 className="mb-3 font-display text-[16px] font-bold text-foreground">Quando a venda conta</h3>
      <Segmento
        rotulo="Quando a venda conta"
        value={config?.quando ?? QUANDO.VENDA}
        onChange={(v) => onCampo('quando', v)}
        disabled={!config}
        opcoes={[[QUANDO.VENDA, 'Na venda'], [QUANDO.RECEBIMENTO, 'No recebimento']]}
      />
      {naVenda ? (
        <>
          <p className={HINT}>A comissão nasce no mês da venda, pela data da venda. Cancelada antes do fechamento, sai sozinha.</p>
          <p className="mb-1.5 mt-4 text-[12.5px] font-semibold text-slate-700 dark:text-slate-300">Cancelada depois do fechamento</p>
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
        </>
      ) : (
        <p className={HINT}>A comissão nasce a cada parcela recebida, proporcional ao que entrou. O que não foi recebido não paga, e o cancelamento não gera desconto.</p>
      )}
    </section>
  );
}

function NiveisDaMesmaMeta({ config, niveis, onCampo }) {
  const modo = config?.niveisMeta ?? NIVEIS_META.ALTO;
  return (
    <section className={cn(CARTAO, 'p-5')}>
      <h3 className="mb-3 font-display text-[16px] font-bold text-foreground">Quem bate mais de um nível da mesma meta</h3>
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
  );
}

function LinhaDaRegra({ regra, planos, usersList, niveis, aviso, onEditar }) {
  return (
    <li className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3.5 border-t border-border py-3 first:border-t-0 sm:grid-cols-[40px_minmax(0,1fr)_auto_auto]">
      <span className="grid size-10 place-items-center rounded-xl border border-border bg-muted text-muted-foreground">
        <IconeDaRegra regra={regra} />
      </span>
      <div className="min-w-0">
        <b className="block truncate text-[14px] font-semibold text-foreground">{regra.nome}</b>
        <small className="text-[12.5px] text-muted-foreground">{subtituloDaRegra(regra)}</small>
        <div className="mt-1.5 flex flex-wrap gap-1">
          {filtrosDaRegraTexto(regra, { planos, usersList, niveis }).map((t) => (
            <span key={t} className="inline-flex h-[22px] items-center rounded-[7px] bg-muted px-2 text-[12px] text-slate-700 dark:text-slate-300">{t}</span>
          ))}
        </div>
        {aviso && <p className="mt-1.5 text-[12.5px] text-amber-800 dark:text-amber-300">{aviso}</p>}
      </div>
      <div className="num whitespace-nowrap text-right font-display text-[17px] font-bold text-foreground">{valorDaRegraTexto(regra, { niveis })}</div>
      <SettingsBtn onClick={onEditar} aria-label={`Editar ${regra.nome}`}>Editar</SettingsBtn>
    </li>
  );
}

export function ComissoesSection({ db, appUser, planos, usersList, listenersActive = true, academy = '' }) {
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
  // As metas do mês: para o aviso das regras por meta e para o "Como fica" da gaveta.
  const { metas } = useMetasDoMes({ db, mes, active: listenersActive && (temMeta || gaveta != null) });
  const { niveis } = useNiveisDaAcademia({ db, active: listenersActive });
  const vendedores = useMemo(() => vendedoresDaDivisao(usersList), [usersList]);
  const pares = useMemo(() => sobreposicoes(regras || [], planos), [regras, planos]);
  // A simulação do prêmio da equipe: o que cada um fez na meta no mês de agora,
  // medido na hora, com os títulos pagos só com a gaveta aberta.
  const { contratos } = useGeneralConfig();
  const normalizados = useMemo(() => normalizeContracts(contratos), [contratos]);
  const titulos = useTitulosPagosDoMes({ db, mes, active: listenersActive && gaveta != null });
  const simular = useCallback(
    (tipo, planoId) => medirMetas({ metas: [{ id: 'simulacao', tipo, planoId, alvo: 1, divisao: [] }], mes, agora, contratos: normalizados, titulos: titulos || [] })[0],
    [mes, agora, normalizados, titulos]
  );
  const nomes = useMemo(() => Object.fromEntries((usersList || []).map((u) => [u.id, u.name])), [usersList]);
  // O "Como fica" da gaveta: as metas do mês medidas e a conta da regra sozinha
  // no mês aberto (null enquanto as leituras chegam).
  const medidas = useMemo(
    () => (gaveta && metas != null && titulos != null ? medirMetas({ metas, mes, agora, contratos: normalizados, titulos, niveis }) : null),
    [gaveta, metas, titulos, mes, agora, normalizados, niveis]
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

          <QuandoConta config={config} onCampo={gravarCampo} />
          <NiveisDaMesmaMeta config={config} niveis={niveis} onCampo={gravarCampo} />

          <section className={cn(CARTAO, 'px-5 pb-4 pt-5')}>
            <h3 className="mb-2 flex items-center justify-between font-display text-[16px] font-bold text-foreground">
              Regras
              {regras && <span className="font-sans text-[13px] font-medium text-muted-foreground">{total === 1 ? '1 regra' : `${total} regras`}</span>}
            </h3>
            {erro ? (
              <EmptyState>Não deu para ler as comissões. Recarregue a página.</EmptyState>
            ) : regras == null ? (
              <EmptyState>Carregando as regras…</EmptyState>
            ) : total === 0 ? (
              <EmptyState>Nenhuma regra ainda. Crie a primeira em “Nova regra”.</EmptyState>
            ) : (
              <ul>
                {regras.map((r) => (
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
            )}
            {pares.length > 0 && (
              <div className={cn(AVISO, 'mt-3')}>
                <AlertTriangle size={16} strokeWidth={1.8} className="mt-px flex-none" aria-hidden="true" />
                <div className="flex flex-col gap-1">
                  {pares.slice(0, 3).map((p) => <span key={p.ids.join(':')}>{p.texto}</span>)}
                  {pares.length > 3 && <span>E mais {pares.length - 3} pares de regras que pegam a mesma venda.</span>}
                </div>
              </div>
            )}
          </section>
        </TabsContent>

        <TabsContent value="mes">
          <ComissoesMes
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
