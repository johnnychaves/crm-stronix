// "Suas metas do mês", na lateral da Meta diária do consultor (spec
// 2026-11-29-comissao-no-contrato-e-metas, "O acompanhamento"): só a parte da
// pessoa em cada meta da academia em que ela está na divisão, com o anel e o
// percentual. Só com o Stronix 2.0 e só na Meta da própria pessoa (quem monta
// decide); sem meta para ela, o cartão não aparece. A medida é a mesma da tela
// Metas da academia (medirMetas). Com níveis (spec 2026-11-29-niveis-de-meta),
// a parte da pessoa diz o nível batido e o que falta para o próximo.
import { donoFiltro } from '../../lib/acesso.js';
import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import { monthKeyOf, monthText } from '../../lib/operacional/month.js';
import { normalizeContracts } from '../../lib/operacional/base.js';
import { nomeDaMeta, valorTexto } from '../../lib/metas/metas.js';
import { medirMetas, metasDaPessoa, nivelTexto } from '../../lib/metas/medir.js';
import { niveisDaMeta, pessoasDosNiveis } from '../../lib/metas/niveis.js';
import { useNiveisDaAcademia } from '../../hooks/useNiveisDaAcademia.js';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useMetasDoMes } from '../../hooks/useMetasDoMes.js';
import { useTitulosPagosDoMes } from '../../hooks/useTitulosPagosDoMes.js';
import { Anel } from '../../views/settings/metas/metasGraficos.jsx';
import { corDoAnel, pctTexto } from '../../views/settings/metas/metasVisual.js';

export function SuasMetasCard({ db, appUser, enabled = true, now }) {
  const mes = monthKeyOf(now || new Date());
  const { metas } = useMetasDoMes({ db, mes, active: enabled });
  const { contratos, planos } = useGeneralConfig();
  const { niveis } = useNiveisDaAcademia({ db, active: enabled });
  // Com "Só os dele" no Financeiro, a pessoa só lê as parcelas dos próprios
  // leads, e a Receita (pela venda) sairia errada: essa meta fica de fora.
  const soDele = Boolean(donoFiltro(appUser, 'financeiro'));
  const daPessoa = useMemo(
    () => (metas || []).filter((m) => pessoasDosNiveis(niveisDaMeta(m, niveis)).includes(appUser?.id) && !(soDele && m.tipo === 'receita')),
    [metas, niveis, appUser?.id, soDele]
  );
  const precisaTitulos = daPessoa.some((m) => m.tipo === 'receita');
  const titulos = useTitulosPagosDoMes({ db, mes, active: enabled && precisaTitulos });
  // Os contratos só são normalizados com meta para a pessoa, e não a cada minuto do relógio.
  const temMeta = daPessoa.length > 0;
  const normalizados = useMemo(() => (temMeta ? normalizeContracts(contratos) : []), [temMeta, contratos]);
  const minhas = useMemo(() => {
    if (!temMeta || (precisaTitulos && titulos == null)) return [];
    const medidas = medirMetas({ metas: daPessoa, mes, agora: now || new Date(), contratos: normalizados, titulos: titulos || [], niveis });
    return metasDaPessoa(medidas, appUser?.id);
  }, [temMeta, daPessoa, precisaTitulos, titulos, mes, now, normalizados, niveis, appUser?.id]);

  if (!minhas.length) return null;
  return (
    <section aria-labelledby="meta-suas-metas" className="rounded-2xl border border-border bg-card px-4 py-3.5 shadow-card">
      <div className="flex items-baseline justify-between gap-2.5">
        <h3 id="meta-suas-metas" className="font-display text-[14px] font-bold tracking-[-0.01em]">Suas metas do mês</h3>
        <span className="text-[12px] text-muted-foreground">{monthText(mes)}</span>
      </div>
      <ul className="mt-3 flex flex-col gap-3">
        {minhas.map((m) => {
          const parte = m.parte;
          const emNiveis = m.trilha.length > 1;
          const ate = parte.proximo || parte.trilha[parte.trilha.length - 1];
          const bateu = emNiveis ? Boolean(parte.nivelBatido) : parte.todosBatidos;
          return (
            <li key={m.id} className="flex items-center gap-3">
              <Anel pct={parte.pctProximo} cor={corDoAnel({ ...parte, tipo: m.tipo }, niveis)} size={38} stroke={5}>
                <span className="num text-[9.5px] font-bold">{pctTexto(parte.pctProximo)}</span>
              </Anel>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold">{nomeDaMeta(m, planos)}</p>
                <p className={cn('num text-[12px]', bateu ? 'font-semibold text-emerald-700 dark:text-emerald-300' : 'text-muted-foreground')}>
                  {emNiveis
                    ? nivelTexto(parte, m.tipo)
                    : <>{bateu ? 'Sua parte foi batida: ' : ''}{valorTexto(m.tipo, parte.feito)} de {valorTexto(m.tipo, ate?.alvo)}</>}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
