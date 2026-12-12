// Configurações → Equipe → Perfis de acesso (spec 2026-12-01-perfis-de-acesso;
// desde os perfis livres, PR 2, o editor do mockup polido). Só com o Stronix 2.0 e só para o gestor (a tela de
// Configurações já é do gestor). A lista fica à esquerda e o editor à direita.
// O perfil escolhido mora no endereço (?perfil=<id>); o rascunho de um perfil
// novo, até ser salvo, fica no estado.
import { useMemo, useState } from 'react';
import { Lock, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SettingsSectionHeader } from '../../../components/ui/SettingsCard.jsx';
import { EmptyState, SettingsBtn } from '../settingsBits.jsx';
import { useScreenParams } from '../../../hooks/useScreenParams.js';
import { usePerfis } from '../../../hooks/usePerfis.js';
import { PERFIL_GESTOR, pessoasPorPerfil } from '../../../lib/perfis.js';
import { PerfilEditor } from './PerfilEditor.jsx';

const VAZIO = { id: null, nome: '', atende: false, coach: 'off', permissoes: [], alcance: {}, fabrica: false, versao: 0, salvo: false };
const pessoasTexto = (n) => (n === 1 ? '1 pessoa' : `${n} pessoas`);
const ITEM = (on) => cn(
  'flex w-full flex-col rounded-[14px] px-3 py-2.5 text-left outline-none transition hover:bg-muted focus-visible:anel-foco',
  on && 'bg-brand-50 hover:bg-brand-50 dark:bg-brand-500/15 dark:hover:bg-brand-500/15'
);

export function PerfisSection({ db, usersList, listenersActive = true }) {
  const { perfis, erro } = usePerfis({ db, enabled: true, listenersActive });
  // O perfil recém-criado ainda não chegou pela leitura: o endereço o aceita
  // assim mesmo.
  const [pendente, setPendente] = useState(null);
  const perfilIds = useMemo(
    () => [...(perfis || []).map((p) => p.id), PERFIL_GESTOR, ...(pendente ? [pendente] : [])],
    [perfis, pendente]
  );
  const ctx = useMemo(() => ({ perfilIds }), [perfilIds]);
  const [filtros, setFiltros] = useScreenParams('settings', ctx);
  const [novo, setNovo] = useState(null);
  const porPerfil = useMemo(() => pessoasPorPerfil(usersList), [usersList]);

  const escolher = (id) => { setNovo(null); setFiltros({ perfilEscolhido: id }); };
  const abrirNovo = (base) => setNovo((n) => ({ n: (n?.n || 0) + 1, perfil: base }));
  const escolhidoId = filtros.perfilEscolhido || perfis?.[0]?.id || null;
  const escolhido = (perfis || []).find((p) => p.id === escolhidoId) || null;
  const gestores = porPerfil[PERFIL_GESTOR] || [];

  let painel;
  if (novo) {
    painel = (
      <PerfilEditor
        key={`novo-${novo.n}`}
        perfil={novo.perfil}
        pessoas={[]}
        perfis={perfis}
        onSalvo={(id) => { setPendente(id); escolher(id); }}
        onApagado={() => setNovo(null)}
        onDuplicar={() => {}}
      />
    );
  } else if (escolhidoId === PERFIL_GESTOR) {
    painel = (
      <section aria-label="Perfil Gestor" className="rounded-2xl border border-border bg-card p-5 shadow-card">
        <h3 className="font-display text-[18px] font-semibold">Gestor</h3>
        <p className="text-[12.5px] text-muted-foreground">Perfil fixo, {pessoasTexto(gestores.length)}</p>
        <p className="mt-4 flex max-w-prose gap-2 rounded-xl bg-muted/50 p-3 text-[13px]">
          <Lock size={16} aria-hidden="true" className="mt-0.5 flex-none text-muted-foreground" />
          O Gestor sempre pode tudo, inclusive mexer nos perfis. Esse perfil não se edita nem se apaga. Para dar parte desse poder a alguém, crie um perfil como o de um coordenador.
        </p>
        {gestores.length > 0 && (
          <ul className="mt-4 flex flex-col gap-1 text-[13.5px]">
            {gestores.map((u) => <li key={u.id}>{u.name || u.email || 'Sem nome'}</li>)}
          </ul>
        )}
      </section>
    );
  } else if (escolhido) {
    painel = (
      <PerfilEditor
        key={escolhido.id}
        perfil={escolhido}
        pessoas={porPerfil[escolhido.id] || []}
        perfis={perfis}
        onSalvo={(id) => escolher(id)}
        onApagado={() => escolher(null)}
        onDuplicar={(r) => abrirNovo({
          ...VAZIO, nome: `Cópia de ${r.nome}`.slice(0, 40), atende: r.atende, coach: r.coach, permissoes: [...r.permissoes], alcance: { ...r.alcance },
        })}
      />
    );
  } else {
    painel = <section className="rounded-2xl border border-border bg-card shadow-card"><EmptyState>Carregando o perfil…</EmptyState></section>;
  }

  return (
    <div className="flex flex-col gap-5">
      <SettingsSectionHeader
        title="Perfis de acesso"
        hint="Cada pessoa da equipe tem um perfil. O perfil decide quais telas ela abre, o que pode fazer, se atende leads e o papel dela no STRONIX Coach."
      >
        <SettingsBtn kind="primary" size={36} icon={<Plus size={13} />} onClick={() => abrirNovo(VAZIO)} disabled={!perfis}>
          Novo perfil
        </SettingsBtn>
      </SettingsSectionHeader>

      {erro ? (
        <section className="rounded-2xl border border-border bg-card shadow-card">
          <p role="alert" className="px-5 py-12 text-center text-[12.5px] text-muted-foreground">Não deu para ler os perfis. Recarregue a página.</p>
        </section>
      ) : !perfis ? (
        <section className="rounded-2xl border border-border bg-card shadow-card"><EmptyState>Carregando os perfis…</EmptyState></section>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
          <ul aria-label="Perfis da academia" className="flex flex-col gap-0.5 rounded-2xl border border-border bg-card p-2 shadow-card">
            {novo && (
              <li>
                <button type="button" aria-current="true" className={ITEM(true)}>
                  <span className="text-[14px] font-semibold">{novo.perfil.nome || 'Perfil novo'}</span>
                  <span className="text-[12px] text-muted-foreground">Ainda não salvo</span>
                </button>
              </li>
            )}
            {perfis.map((p) => {
              const on = !novo && p.id === escolhidoId;
              return (
                <li key={p.id}>
                  <button type="button" aria-current={on ? 'true' : undefined} className={ITEM(on)} onClick={() => escolher(p.id)}>
                    <span className="flex items-center gap-2">
                      <span className="truncate text-[14px] font-semibold">{p.nome}</span>
                      {p.atende !== false && (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-muted-foreground">Atende leads</span>
                      )}
                    </span>
                    <span className="text-[12px] text-muted-foreground">{pessoasTexto((porPerfil[p.id] || []).length)}</span>
                  </button>
                </li>
              );
            })}
            <li className="mt-1 border-t border-border pt-1">
              <button type="button" aria-current={!novo && escolhidoId === PERFIL_GESTOR ? 'true' : undefined}
                className={ITEM(!novo && escolhidoId === PERFIL_GESTOR)} onClick={() => escolher(PERFIL_GESTOR)}>
                <span className="flex items-center gap-2 text-[14px] font-semibold">
                  Gestor <Lock size={12} aria-hidden="true" className="text-muted-foreground" />
                </span>
                <span className="text-[12px] text-muted-foreground">{pessoasTexto(gestores.length)}, não se edita</span>
              </button>
            </li>
          </ul>
          {painel}
        </div>
      )}
    </div>
  );
}
