// Configurações → Administrativo → Metas da academia, só com o Stronix 2.0
// (spec 2026-11-29-comissao-no-contrato-e-metas, Parte 2). O mês mora no
// endereço (`mes`, na tabela `settings` do screenParams), com as setas. Até o
// PR 3, o corpo é a lista simples das metas do mês; o PR 3 troca pela lista com
// os anéis e pelo painel da meta escolhida. O "Configurar metas" abre o diálogo
// com a lista e o editor em passos (ConfigurarMetas).
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Settings2 } from 'lucide-react';
import { addMonthsToKey, monthKeyOf, monthText } from '../../../lib/operacional/month.js';
import { alvoTexto, nomeDaMeta, vendedoresDaDivisao } from '../../../lib/metas/metas.js';
import { useScreenParams } from '../../../hooks/useScreenParams.js';
import { useMetasDoMes } from '../../../hooks/useMetasDoMes.js';
import { SettingsSectionHeader } from '../../../components/ui/SettingsCard.jsx';
import { EmptyState, SettingsBtn } from '../settingsBits.jsx';
import { ChipDoTipo, ConfigurarMetas } from './ConfigurarMetas.jsx';

const SETA = 'grid size-8 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground outline-none focus-visible:anel-foco disabled:opacity-40 disabled:hover:bg-transparent';
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// `agora` só para teste.
export function MetasSection({ db, appUser, planos, usersList, listenersActive = true, agora = null }) {
  const atual = monthKeyOf(agora || new Date());
  const ctx = useMemo(() => ({ currentKey: atual }), [atual]);
  const [filtros, setFiltros] = useScreenParams('settings', ctx);
  const mes = filtros.mesMetas || atual;
  const [configurando, setConfigurando] = useState(false);

  const doMes = useMetasDoMes({ db, mes, active: listenersActive });
  // O mês anterior só é lido com o mês aberto vazio, para o "Copiar de outubro".
  const doAnterior = useMetasDoMes({ db, mes: addMonthsToKey(mes, -1), active: listenersActive && doMes.metas?.length === 0 });
  const vendedores = useMemo(() => vendedoresDaDivisao(usersList), [usersList]);
  const nomeDe = (id) => (usersList || []).find((u) => u.id === id)?.name;
  const metas = doMes.metas;

  return (
    <div className="flex flex-col gap-5">
      <SettingsSectionHeader
        title="Metas da academia"
        hint="O que a academia quer alcançar no mês: faturamento, receita, alunos ativos e vendas de um contrato."
      >
        <div className="inline-flex items-center gap-0.5 rounded-full border border-border bg-card p-[3px]">
          <button type="button" aria-label="Mês anterior" disabled={mes <= addMonthsToKey(atual, -12)} onClick={() => setFiltros({ mesMetas: addMonthsToKey(mes, -1) })} className={SETA}>
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <span className="min-w-[150px] px-1 text-center text-[13.5px] font-semibold" aria-live="polite">{monthText(mes)}</span>
          <button type="button" aria-label="Mês seguinte" disabled={mes >= addMonthsToKey(atual, 12)} onClick={() => setFiltros({ mesMetas: addMonthsToKey(mes, 1) })} className={SETA}>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
        <SettingsBtn kind="primary" size={36} icon={<Settings2 size={13} />} onClick={() => setConfigurando(true)} disabled={metas == null}>
          Configurar metas
        </SettingsBtn>
      </SettingsSectionHeader>

      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
        {doMes.erro ? (
          <EmptyState>Não deu para ler as metas. Recarregue a página.</EmptyState>
        ) : metas == null ? (
          <EmptyState>Carregando as metas…</EmptyState>
        ) : metas.length === 0 ? (
          <EmptyState>Nenhuma meta em {monthText(mes, { capitalized: false })}. Monte as metas do mês em “Configurar metas”.</EmptyState>
        ) : (
          <ul>
            {metas.map((m) => {
              const divididos = (m.divisao || []).map((d) => nomeDe(d.userId)).filter(Boolean);
              return (
                <li key={m.id} className="flex items-center gap-3.5 border-b border-border px-5 py-3.5 last:border-b-0">
                  <ChipDoTipo tipo={m.tipo} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14.5px] font-semibold">{nomeDaMeta(m, planos)}</p>
                    <p className="text-[12.5px] text-muted-foreground">
                      {divididos.length ? `Dividida entre ${plural(divididos.length, 'consultor', 'consultores')}: ${divididos.join(', ')}` : 'Da academia inteira'}
                    </p>
                  </div>
                  <span className="num text-[15px] font-semibold">{alvoTexto(m)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {configurando && (
        <ConfigurarMetas
          db={db}
          appUser={appUser}
          mes={mes}
          metas={metas}
          metasAnteriores={doAnterior.metas}
          planos={planos}
          vendedores={vendedores}
          onClose={() => setConfigurando(false)}
        />
      )}
    </div>
  );
}
