// Configurações → Administrativo → Comissões, só com o Stronix 2.0 (spec
// 2026-11-29-comissoes, seção 1; mockup tela 1). O gestor monta as regras: por
// venda, por meta batida e prêmio da equipe, agrupadas por tipo; a linha abre a
// gaveta da regra. O que se ajusta uma vez só (quando a venda conta, a cancelada
// depois do fechamento, quem bate mais de um nível) fica no fim, em "Como a
// comissão conta" (visual novo da Gestão, 27/12/2026). As regras que pegam a
// mesma venda somam, e a lista avisa com um exemplo. Na primeira vez que
// a seção abre, a "Comissão por venda" dos contratos vira regra
// (migrarComissaoDosContratos), uma vez só. A aba do mês (ComissoesMes, PR 2)
// mostra a conta da equipe; a aba e o mês moram no endereço (`aba` e `mes`).
// Com os níveis de meta (spec 2026-11-29-niveis-de-meta, seção 4), o linha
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
import { RadioGroup, RadioGroupOption } from '../../../components/gestao/radio-group.jsx';
import { Button } from '../../../components/gestao/button.jsx';
import { EmptyState } from '../../configuracoes/bits.jsx';
import { Bloco, LinhaQueAbre, Pilulas } from '../../configuracoes/pecas.jsx';
import { regraNoMes } from '../../../lib/comissoes/exemplo.js';
import { RegraGaveta } from './RegraGaveta.jsx';
import { ComissoesMes } from './ComissoesMes.jsx';

const NOTA = 'flex items-start gap-2 text-[14px] leading-snug';

// Uma escolha da academia: a pergunta, as duas opções e o que a escolhida faz.
function Pergunta({ nome, value, onChange, opcoes, disabled, children }) {
  return (
    <div className="border-b border-border py-4 last:border-b-0">
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5">
        <h3 className="text-[16px]">{nome}</h3>
        <RadioGroup value={value} onValueChange={onChange} disabled={disabled} aria-label={nome} className="inline-flex max-w-full flex-wrap gap-0 rounded-[20px] bg-muted p-[3px]">
          {opcoes.map(([id, texto]) => (
            <RadioGroupOption
              key={id}
              value={id}
              className={cn(
                'h-8 rounded-full px-3.5 text-[14px] font-medium transition-colors motion-reduce:transition-none pointer-coarse:h-11',
                value === id ? 'bg-background text-foreground shadow-sm dark:bg-foreground/15' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {texto}
            </RadioGroupOption>
          ))}
        </RadioGroup>
      </div>
      <div className="mt-2 max-w-[62ch] space-y-1.5 text-[14px] leading-snug text-muted-foreground">{children}</div>
    </div>
  );
}

// A cancelada depois do fechamento só importa enquanto houver venda que siga a
// regra "Na venda": a de agora ou uma de antes da troca.
const temNaVenda = (config) => config?.quando !== QUANDO.RECEBIMENTO || (config.quandoAntes || []).some((p) => p.quando === QUANDO.VENDA);

// As três escolhas da configuração. Cada uma grava na hora, e o exemplo dos
// níveis muda com a escolha.
function ComoConta({ config, niveis, onCampo }) {
  const naVenda = config?.quando !== QUANDO.RECEBIMENTO;
  const desde = quandoDesde(config);
  const modo = config?.niveisMeta ?? NIVEIS_META.ALTO;
  const antes = quandoAntesTexto(config);
  return (
    <Bloco nome="Como a comissão conta" ajuda="Vale para toda a academia e para todas as regras.">
      <Pergunta
        nome="Quando a venda conta"
        value={config?.quando ?? QUANDO.VENDA}
        onChange={(v) => onCampo('quando', v)}
        disabled={!config}
        opcoes={[[QUANDO.VENDA, 'Na venda'], [QUANDO.RECEBIMENTO, 'No recebimento']]}
      >
        <p>
          {naVenda
            ? 'A comissão nasce no mês da venda, pela data da venda. Cancelada antes do fechamento, sai sozinha.'
            : 'A comissão nasce a cada parcela recebida, proporcional ao que entrou. O que não foi recebido não paga, e o cancelamento não gera desconto. O recebimento desfeito depois do fechamento vira desconto no mês em que foi desfeito.'}
        </p>
        {desde
          ? <p>{`${naVenda ? 'Na venda' : 'No recebimento'} desde ${desde}. As vendas de antes terminam pela regra do dia em que foram feitas.`}</p>
          : <p>A troca vale para as vendas de hoje em diante. As de antes terminam pela regra do dia em que foram feitas.</p>}
        {antes.map((t) => <p key={t} className="text-foreground">{t}</p>)}
      </Pergunta>
      {temNaVenda(config) && (
        <Pergunta
          nome="Cancelada depois do fechamento"
          value={config?.canceladaDepois ?? CANCELADA.DESCONTAR}
          onChange={(v) => onCampo('canceladaDepois', v)}
          disabled={!config}
          opcoes={[[CANCELADA.DESCONTAR, 'Descontar no mês seguinte'], [CANCELADA.MANTER, 'Manter']]}
        >
          <p>
            {config?.canceladaDepois === CANCELADA.MANTER
              ? 'A comissão do mês fechado fica como está.'
              : 'A comissão que a venda tinha gerado sai do mês seguinte.'}
          </p>
        </Pergunta>
      )}
      <Pergunta
        nome="Quem bate mais de um nível da mesma meta"
        value={modo}
        onChange={(v) => onCampo('niveisMeta', v)}
        disabled={!config}
        opcoes={[[NIVEIS_META.ALTO, 'Recebe só o nível mais alto'], [NIVEIS_META.SOMA, 'Soma os níveis']]}
      >
        <p>{exemploDosNiveis(modo, niveis)}</p>
        <p>Duas regras do mesmo nível sempre somam.</p>
      </Pergunta>
    </Bloco>
  );
}

// O que a regra filtra, numa linha só: a lista já diz o tipo no título do grupo.
function resumoDaRegra(regra, ctx) {
  return [regra.origemPlanoId ? 'Veio do contrato' : null, ...filtrosDaRegraTexto(regra, ctx)].filter(Boolean).join(' · ');
}

function LinhaDaRegra({ regra, planos, usersList, niveis, aviso, onEditar }) {
  return (
    <LinhaQueAbre
      nome={regra.nome}
      sub={resumoDaRegra(regra, { planos, usersList, niveis })}
      valor={<span className="font-semibold text-foreground">{valorDaRegraTexto(regra, { niveis })}</span>}
      onClick={onEditar}
    >
      {aviso && <span className="mt-1 block text-[14px] leading-snug text-atencao-texto">{aviso}</span>}
    </LinhaQueAbre>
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
  const nova = (
    <Button size="lg" onClick={() => setGaveta({ regra: null })} disabled={regras == null}>
      <Plus data-icon="inline-start" aria-hidden="true" />Nova regra
    </Button>
  );

  return (
    <>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <Pilulas
          rotulo="O que mostrar"
          grande
          itens={[{ id: 'regras', nome: 'Regras' }, { id: 'mes', nome: 'Comissões do mês' }]}
          valor={aba}
          mudar={(v) => setFiltros({ abaComissoes: v === 'mes' ? 'mes' : null })}
        />
        {aba === 'regras' && nova}
      </div>

      {aba === 'mes' ? (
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
      ) : (
        <>
          {erroMigracao && (
            <p className={cn(NOTA, 'mt-6 text-atencao-texto')} role="status">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              Não deu para trazer a comissão por venda dos contratos. Recarregue a página para tentar de novo.
            </p>
          )}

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
                <Bloco key={tipo} nome={titulo} ajuda={apoio}>
                  {tipo === TIPOS_REGRA.VENDA && pares.length > 0 && (
                    <div className={cn(NOTA, 'mt-2.5 mb-1 rounded-2xl bg-muted px-4 py-3')}>
                      <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <div className="flex min-w-0 flex-col gap-1">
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
                </Bloco>
              );
            })
          )}

          {!erro && <ComoConta config={config} niveis={niveis} onCampo={gravarCampo} />}
        </>
      )}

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
    </>
  );
}
