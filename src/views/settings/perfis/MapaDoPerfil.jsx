// O mapa das áreas de um perfil e o detalhe da área escolhida (perfis livres,
// PR 2; mockup polido em https://claude.ai/artifact/4sgEnnXibbgSabPzq3Pi64).
// À esquerda as áreas em três grupos, cada uma com um selo de ícone e texto
// (nunca só a cor), o ponto das que mudaram e, comparando, o que difere. À
// direita o nível, o Atende leads (em Pipeline e leads), o alcance, as ações
// uma a uma ou o papel no STRONIX Coach. As contas moram em perfisTela.js.
import { Check, ChevronRight, Eye, Lock, Minus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { RadioGroup, RadioGroupOption } from '@/components/ui/radio-group';
import { Switch } from '@/components/ui/switch';
import { aplicarNivel, NOMES_DAS_PERMISSOES as NOMES } from '../../../lib/perfis.js';
import {
  GRUPOS_DE_AREAS, SOBRE_A_AREA, COACH_OPCOES, areaDoMapa, itensDaArea, nivelNoPerfil, seloDaArea, diferencaDaArea,
} from '../../../lib/perfisTela.js';

const PILULA = (on) => cn(
  'h-9 rounded-full border px-3.5 text-[13px] font-semibold whitespace-nowrap transition',
  on ? 'border-brand-600 bg-brand-600 text-white focus-visible:ring-offset-2 focus-visible:ring-offset-background'
    : 'border-border bg-card text-muted-foreground hover:bg-muted/60'
);
const CARTAO = (on) => cn('flex flex-col rounded-xl border p-3 text-left',
  on ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/15' : 'border-border bg-card hover:bg-muted/60');
const LINK = 'h-8 rounded-[10px] px-2 text-[12.5px] font-semibold outline-none focus-visible:anel-foco';

// Os níveis que a área oferece: com tela e ações, os três; só com telas (a
// Visão geral), entra ou não; sem tela própria, ligada ou não.
function niveisDa(area) {
  if (area.telas.length === 0) return [['off', 'Desligada'], ['edit', 'Ligada']];
  if (area.acoes.length === 0) return [['off', 'Não entra'], ['view', 'Entra']];
  return [['off', 'Não entra'], ['view', 'Só vê'], ['edit', 'Vê e mexe']];
}

export function SeloDaArea({ nivel, children }) {
  const Icone = nivel === 'off' ? Minus : nivel === 'view' ? Eye : Check;
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold whitespace-nowrap',
      nivel === 'off' && 'bg-muted text-muted-foreground',
      nivel === 'view' && 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300',
      nivel === 'edit' && 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300')}>
      <Icone size={12} strokeWidth={2.6} aria-hidden="true" />{children}
    </span>
  );
}

function textoDaDiferenca(area, d) {
  const outro = d.outro && (area.coach ? 'Papel diferente' : 'Atende leads diferente');
  return [outro, d.mais && `${d.mais} a mais`, d.menos && `${d.menos} a menos`].filter(Boolean).join(', ');
}

export function MapaDasAreas({ rascunho, sel, onSel, cmp, mudadas }) {
  return (
    <nav aria-label="Áreas do perfil" className="flex flex-col gap-3">
      {cmp && (
        <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[12px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
          Em amarelo, o que muda em relação ao perfil {cmp.nome}.
        </p>
      )}
      {GRUPOS_DE_AREAS.map(([grupo, ids]) => (
        <div key={grupo}>
          <p className="px-2 pb-1 text-[11.5px] font-semibold text-muted-foreground">{grupo}</p>
          <ul className="flex flex-col gap-0.5">
            {ids.map((id) => {
              const area = areaDoMapa(id);
              const selo = seloDaArea(area, rascunho);
              const dif = textoDaDiferenca(area, diferencaDaArea(area, rascunho, cmp));
              const mudou = mudadas.includes(id);
              const on = sel === id;
              return (
                <li key={id}>
                  <button
                    type="button"
                    aria-current={on ? 'true' : undefined}
                    onClick={() => onSel(id)}
                    className={cn('flex w-full items-center gap-2 rounded-[10px] px-2 py-2 text-left outline-none transition hover:bg-muted focus-visible:anel-foco',
                      on && 'bg-brand-50 ring-1 ring-brand-600/30 hover:bg-brand-50 dark:bg-brand-500/15 dark:hover:bg-brand-500/15')}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-[13.5px] font-semibold">
                        <span className="truncate">{area.nome}</span>
                        {mudou && <span className="size-1.5 shrink-0 rounded-full bg-accent-500" aria-hidden="true" />}
                        {mudou && <span className="sr-only">(mudou)</span>}
                      </span>
                      {dif && <span className="block text-[11.5px] text-amber-700 dark:text-amber-300">{dif}</span>}
                    </span>
                    <SeloDaArea nivel={selo.nivel}>{selo.texto}</SeloDaArea>
                    <ChevronRight size={14} aria-hidden="true" className={cn('shrink-0 text-muted-foreground', on ? 'opacity-100' : 'opacity-0')} />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Painel({ area, children }) {
  return (
    <section aria-labelledby={`area-${area.id}`} className="flex min-w-0 flex-col gap-4 rounded-xl border border-border p-4">
      <div>
        <h4 id={`area-${area.id}`} tabIndex={-1} className="font-display text-[16px] font-semibold outline-none">{area.nome}</h4>
        <p className="text-[12.5px] text-muted-foreground">{SOBRE_A_AREA[area.id][0]}</p>
      </div>
      {children}
    </section>
  );
}

// `atendeTravado` é o motivo de o Atende leads não mudar (perfil de fábrica
// ou com gente), ou null.
export function DetalheDaArea({ areaId, rascunho, onChange, cmp, atendeTravado }) {
  const area = areaDoMapa(areaId);
  const { permissoes } = rascunho;

  if (area.coach) {
    const coach = rascunho.coach || 'off';
    return (
      <Painel area={area}>
        <RadioGroup aria-label="Papel no STRONIX Coach" value={coach}
          onValueChange={(v) => onChange({ ...rascunho, coach: v })} className="grid gap-2">
          {COACH_OPCOES.map(([v, nome, sobre]) => (
            <RadioGroupOption key={v} value={v} className={CARTAO(coach === v)}>
              <span className="text-[14px] font-semibold">{nome}</span>
              <span className="text-[12.5px] text-muted-foreground">{sobre}</span>
            </RadioGroupOption>
          ))}
        </RadioGroup>
        {cmp && (cmp.coach || 'off') !== coach && (
          <p className="text-[12px] text-amber-700 dark:text-amber-300">No perfil {cmp.nome}, o papel é outro.</p>
        )}
        <p className="text-[12px] text-muted-foreground">Vale no próximo login da pessoa no STRONIX Coach, que confere o acesso de hora em hora.</p>
      </Painel>
    );
  }

  const nivel = nivelNoPerfil(area, rascunho);
  const itens = itensDaArea(area);
  const ligadas = itens.filter((p) => permissoes.includes(p)).length;
  const alcance = rascunho.alcance?.[area.id] === 'meu' ? 'meu' : 'tudo';
  const mostraItens = itens.length > 1 && (nivel === 'edit' || (area.acoes.length === 0 && nivel !== 'off'));

  const setNivel = (v) => onChange({ ...rascunho, permissoes: aplicarNivel(permissoes, area, v) });
  const alternar = (p, ligar) => {
    const sem = permissoes.filter((x) => x !== p);
    let novas = ligar ? [...sem, p] : sem;
    // Ação ligada em área com tela traz a tela junto.
    if (ligar && area.acoes.includes(p) && !area.telas.some((t) => novas.includes(t))) novas = [...novas, ...area.telas];
    onChange({ ...rascunho, permissoes: novas });
  };
  const todas = (ligar) => {
    const sem = permissoes.filter((x) => !itens.includes(x));
    const telas = ligar ? area.telas.filter((t) => !sem.includes(t)) : [];
    onChange({ ...rascunho, permissoes: ligar ? [...sem, ...itens, ...telas.filter((t) => !itens.includes(t))] : sem });
  };

  return (
    <Painel area={area}>
      <div className="flex flex-col gap-1.5">
        <span className="text-[12.5px] font-semibold text-muted-foreground">Nível</span>
        <RadioGroup aria-label={`Nível em ${area.nome}`} value={nivel} onValueChange={setNivel} className="flex flex-wrap gap-1.5">
          {niveisDa(area).map(([v, t]) => <RadioGroupOption key={v} value={v} className={PILULA(nivel === v)}>{t}</RadioGroupOption>)}
        </RadioGroup>
      </div>

      {area.id === 'leads' && (
        <div className={cn('flex items-start justify-between gap-3 rounded-xl border p-3',
          rascunho.atende ? 'border-brand-600/40 bg-brand-50 dark:bg-brand-500/10' : 'border-border bg-muted/30')}>
          <div className="min-w-0">
            <label htmlFor="perfil-atende" className="text-[13.5px] font-semibold">Atende leads</label>
            <p className="text-[12.5px] text-muted-foreground">
              Fica com leads, tem a Meta diária de vendas e ocupa vaga do plano. Desligado, a pessoa não fica com lead nenhum.
            </p>
            {atendeTravado && (
              <p className="mt-1 flex items-center gap-1 text-[12px] text-muted-foreground">
                <Lock size={12} aria-hidden="true" /> {atendeTravado}
              </p>
            )}
            {cmp && (cmp.atende !== false) !== (rascunho.atende !== false) && (
              <p className="mt-1 text-[12px] text-amber-700 dark:text-amber-300">
                No perfil {cmp.nome}, {cmp.atende !== false ? 'atende' : 'não atende'}.
              </p>
            )}
          </div>
          <Switch id="perfil-atende" checked={rascunho.atende !== false} disabled={!!atendeTravado}
            onCheckedChange={(v) => onChange({ ...rascunho, atende: v })} className="mt-0.5 focus-visible:anel-foco" />
        </div>
      )}

      {area.alcance && nivel !== 'off' && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[12.5px] font-semibold text-muted-foreground">Vê os dados de</span>
          <RadioGroup aria-label={`Dados que vê em ${area.nome}`} value={alcance}
            onValueChange={(v) => onChange({ ...rascunho, alcance: { ...rascunho.alcance, [area.id]: v } })} className="flex flex-wrap gap-1.5">
            <RadioGroupOption value="tudo" className={PILULA(alcance === 'tudo')}>Toda a academia</RadioGroupOption>
            <RadioGroupOption value="meu" className={PILULA(alcance === 'meu')}>Só os dele</RadioGroupOption>
          </RadioGroup>
          {/* O Financeiro já vale desde o PR 5a; as outras áreas, nos PRs 5b e 6. */}
          {alcance === 'meu' && area.id !== 'financeiro' && (
            <span className="text-[12px] text-amber-700 dark:text-amber-300">Só os dele passa a valer numa próxima atualização.</span>
          )}
        </div>
      )}

      {nivel === 'off' && (
        <p className="rounded-xl border border-dashed border-border p-3 text-[13px] text-muted-foreground">
          {area.telas.length ? `${SOBRE_A_AREA[area.id][1]} não aparece no menu desta pessoa.` : 'Nenhuma ação desta área está liberada.'}
        </p>
      )}
      {nivel === 'view' && area.acoes.length > 0 && (
        <p className="rounded-xl border border-dashed border-border p-3 text-[13px] text-muted-foreground">
          Abre a tela, mas os botões de ação ficam escondidos.
        </p>
      )}

      {mostraItens && (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12.5px] font-semibold text-muted-foreground">
              {area.acoes.length ? 'Ações' : 'Painéis'}, {ligadas} de {itens.length} ligadas
            </span>
            <span className="flex gap-1">
              <button type="button" onClick={() => todas(true)}
                className={cn(LINK, 'text-brand-700 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-500/15')}>Ligar todas</button>
              <button type="button" onClick={() => todas(false)} className={cn(LINK, 'text-muted-foreground hover:bg-muted')}>Desligar todas</button>
            </span>
          </div>
          <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
            {itens.map((p) => {
              const on = permissoes.includes(p);
              const dif = cmp && cmp.permissoes.includes(p) !== on;
              const id = `perm-${p.replace('.', '-')}`;
              return (
                <li key={p} className={cn('flex items-center justify-between gap-3 px-3 py-2.5', !on && 'bg-muted/30')}>
                  <span className="min-w-0">
                    <label htmlFor={id} className={cn('block text-[13.5px]', !on && 'text-muted-foreground')}>{NOMES[p] || p}</label>
                    {dif && (
                      <span className="text-[11.5px] text-amber-700 dark:text-amber-300">
                        O perfil {cmp.nome} {cmp.permissoes.includes(p) ? 'tem' : 'não tem'}
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span aria-hidden="true" className={cn('text-[12px] font-semibold', on ? 'text-emerald-700 dark:text-emerald-300' : 'text-muted-foreground')}>
                      {on ? 'Ligada' : 'Desligada'}
                    </span>
                    <Switch id={id} checked={on} onCheckedChange={(v) => alternar(p, v)} className="focus-visible:anel-foco" />
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Painel>
  );
}
