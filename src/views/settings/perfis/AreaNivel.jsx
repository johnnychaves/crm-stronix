// Uma área do catálogo no editor de perfil (desenho C do mockup
// 2026-12-01-perfis-de-acesso): os níveis, o alcance e o ajuste fino das
// ações. O nível é tirado das permissões (nivelDaArea), nunca gravado.
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { RadioGroup, RadioGroupOption } from '@/components/ui/radio-group';
import { Switch } from '@/components/ui/switch';
import { nivelDaArea, aplicarNivel, AINDA_SO_DO_GESTOR, NOMES_DAS_PERMISSOES as NOMES } from '../../../lib/perfis.js';

const PILULA = (on) => cn(
  'h-8 rounded-full border px-3 text-[12.5px] font-semibold whitespace-nowrap transition',
  on ? 'border-brand-600 bg-brand-600 text-white focus-visible:ring-offset-2 focus-visible:ring-offset-background'
    : 'border-border bg-card text-muted-foreground hover:bg-muted/60'
);

// Os níveis que a área oferece: com tela e ações, os três; só com telas (a
// Visão geral), entra ou não; sem tela própria, pode ou não.
function niveisDa(area) {
  if (area.telas.length === 0) return [['off', 'Não pode'], ['edit', 'Pode']];
  if (area.acoes.length === 0) return [['off', 'Não entra'], ['view', 'Entra']];
  return [['off', 'Não entra'], ['view', 'Só vê'], ['edit', 'Vê e mexe']];
}

function resumo(area, permissoes, nivel) {
  const ajustaveis = area.acoes.length ? area.acoes : area.telas;
  const n = ajustaveis.filter((p) => permissoes.includes(p)).length;
  if (nivel === 'off') return area.telas.length ? 'Não aparece no menu' : 'Nenhuma ação liberada';
  if (nivel === 'view' && area.acoes.length) return 'Abre a tela, sem botões de ação';
  if (n === ajustaveis.length) return area.acoes.length ? 'Pode tudo nesta área' : 'Abre todos os painéis';
  return area.acoes.length ? `${n} de ${ajustaveis.length} ações` : `${n} de ${ajustaveis.length} painéis`;
}

export function AreaNivel({ area, rascunho, onChange, somenteLeitura = false }) {
  const [ajuste, setAjuste] = useState(false);
  const { permissoes } = rascunho;
  const nivel = nivelDaArea(permissoes, area);
  // A Visão geral não tem ação: o ajuste escolhe os painéis.
  const ajustaveis = area.acoes.length ? area.acoes : area.telas;
  const podeAjustar = nivel !== 'off' && (area.acoes.length ? nivel === 'edit' : true) && ajustaveis.length > 1;
  const alcance = rascunho.alcance?.[area.id] === 'meu' ? 'meu' : 'tudo';

  const setNivel = (v) => onChange({ ...rascunho, permissoes: aplicarNivel(permissoes, area, v) });
  const alternar = (p, ligar) => {
    const sem = permissoes.filter((x) => x !== p);
    let novas = ligar ? [...sem, p] : sem;
    // Ação ligada em área com tela traz a tela junto.
    if (ligar && area.acoes.includes(p) && !area.telas.some((t) => novas.includes(t))) novas = [...novas, ...area.telas];
    onChange({ ...rascunho, permissoes: novas });
  };
  const setAlcance = (v) => onChange({ ...rascunho, alcance: { ...rascunho.alcance, [area.id]: v } });
  const idAjuste = `ajuste-${area.id}`;

  return (
    <div className="border-t border-border py-3 first:border-t-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-[180px] flex-1">
          <p className="text-[14px] font-semibold">{area.nome}</p>
          <p className="text-[12.5px] text-muted-foreground">{resumo(area, permissoes, nivel)}</p>
        </div>
        <RadioGroup
          aria-label={`Nível em ${area.nome}`}
          value={nivel}
          onValueChange={setNivel}
          disabled={somenteLeitura}
          className="flex flex-wrap gap-1.5"
        >
          {niveisDa(area).map(([v, t]) => (
            <RadioGroupOption key={v} value={v} className={PILULA(nivel === v)}>{t}</RadioGroupOption>
          ))}
        </RadioGroup>
        {podeAjustar && !somenteLeitura && (
          <button
            type="button"
            aria-expanded={ajuste}
            aria-controls={idAjuste}
            onClick={() => setAjuste((a) => !a)}
            className="h-8 rounded-[10px] px-2 text-[12.5px] font-semibold text-brand-700 outline-none hover:bg-brand-50 focus-visible:anel-foco dark:text-brand-300 dark:hover:bg-brand-500/15"
          >
            {ajuste ? 'Fechar ajuste' : area.acoes.length ? 'Ajustar ações' : 'Escolher painéis'}
          </button>
        )}
      </div>

      {area.alcance && nivel !== 'off' && (
        <div className="mt-2 flex flex-wrap items-center gap-2 pl-0.5">
          <span className="text-[12.5px] text-muted-foreground">Vê os dados de</span>
          <RadioGroup
            aria-label={`Dados que vê em ${area.nome}`}
            value={alcance}
            onValueChange={setAlcance}
            disabled={somenteLeitura}
            className="flex gap-1.5"
          >
            <RadioGroupOption value="tudo" className={PILULA(alcance === 'tudo')}>Toda a academia</RadioGroupOption>
            <RadioGroupOption value="meu" className={PILULA(alcance === 'meu')}>Só os dele</RadioGroupOption>
          </RadioGroup>
          {alcance === 'meu' && (
            <span className="text-[12px] text-amber-700 dark:text-amber-300">Só os dele passa a valer numa próxima atualização.</span>
          )}
        </div>
      )}

      {podeAjustar && ajuste && !somenteLeitura && (
        <ul id={idAjuste} className="mt-3 flex flex-col gap-1 rounded-xl border border-border bg-muted/30 p-2">
          {ajustaveis.map((p) => {
            const ligada = permissoes.includes(p);
            const id = `perm-${p.replace('.', '-')}`;
            return (
              <li key={p} className="flex items-start justify-between gap-3 rounded-lg px-2 py-1.5">
                <label htmlFor={id} className="min-w-0 text-[13px]">
                  {NOMES[p] || p}
                  {ligada && AINDA_SO_DO_GESTOR.includes(p) && (
                    <span className="block text-[12px] text-amber-700 dark:text-amber-300">Só passa a valer por completo numa próxima atualização.</span>
                  )}
                </label>
                <Switch id={id} checked={ligada} onCheckedChange={(v) => alternar(p, v)} className="mt-0.5 focus-visible:anel-foco" />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
