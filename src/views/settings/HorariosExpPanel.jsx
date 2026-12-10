import { useState } from 'react';
import { BookOpen, MapPin } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { settingsColorTone } from '../../components/ui/ColorPicker.jsx';
import { SettingsPanel } from '../../components/ui/SettingsCard.jsx';
import { DialogField, EmptyState, FIELD_INPUT, FormDialog, SettingsAddBtn } from './settingsBits.jsx';
import { DIAS_DA_SEMANA } from '../../lib/agenda/grades.js';
import {
  TIPOS_DE_HORARIO, VAGAS_MAX, DURACAO_MIN, DURACAO_MAX,
  listaComRascunho, listaSemHorario, problemaDoHorarioExp, rascunhoDoHorario,
} from '../../lib/agenda/horariosExp.js';
import { salvarHorariosExp } from '../../lib/agenda/horariosExpWrites.js';

// Horários de aula experimental e de visita, em Configurações → Modalidades e
// unidades (só com o Stronix 2.0). Cada horário de aula é de uma ou mais
// modalidades; o de visita, de uma unidade. O Agendar da ficha mostra só os
// horários livres, e o professor é escolhido na hora de agendar
// (src/lib/agenda/horariosExp.js).

const TEXTOS = {
  [TIPOS_DE_HORARIO.AULA]: {
    titulo: 'Horários de aula experimental',
    dica: 'Cada horário é de uma modalidade. Ao agendar, aparecem só os horários livres da modalidade escolhida, e o consultor marca os professores. Quando as vagas acabam, o horário fecha.',
    vazio: 'Nenhum horário ainda. Sem horário, o Agendar continua com a hora livre.',
    novo: 'Novo horário de aula experimental',
    descricao: 'O horário aparece no Agendar da aula experimental da modalidade. Os professores são escolhidos na hora de agendar.',
  },
  [TIPOS_DE_HORARIO.VISITA]: {
    titulo: 'Horários de visita',
    dica: 'Cada horário é de uma unidade. Ao agendar a visita, aparecem só os horários livres da unidade escolhida.',
    vazio: 'Nenhum horário ainda. Sem horário, a visita continua com a hora livre.',
    novo: 'Novo horário de visita',
    descricao: 'O horário aparece no Agendar da visita da unidade.',
  },
};

const CHIP = 'h-8 px-3 inline-flex items-center gap-1.5 rounded-full border text-[12.5px] font-semibold transition outline-none focus-visible:anel-foco';
const CHIP_ON = 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300';
const CHIP_OFF = 'border-border bg-card text-muted-foreground hover:border-slate-300 dark:hover:border-white/20';

function Escolhas({ legenda, dica, children }) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{legenda}</legend>
      <div className="flex flex-wrap gap-1.5">{children}</div>
      {dica && <span className="text-[11.5px] text-muted-foreground">{dica}</span>}
    </fieldset>
  );
}

function Quadro({ tipo, horarios, modalities, units, onAbrir }) {
  const visita = tipo === TIPOS_DE_HORARIO.VISITA;
  const colunas = DIAS_DA_SEMANA.filter((d) => d.id <= 6 || horarios.some((h) => h.diaSemana === 7));
  return (
    <div className="overflow-x-auto overscroll-x-contain border-t border-border">
      <div className="grid min-w-[760px]" style={{ gridTemplateColumns: `repeat(${colunas.length}, minmax(0, 1fr))` }}>
        {colunas.map((d, i) => (
          <div key={d.id} className={cn('flex flex-col gap-1.5 px-3 py-3.5', i < colunas.length - 1 && 'border-r border-border')}>
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{d.nome}</div>
            {horarios.filter((h) => h.diaSemana === d.id).map((h) => (
              <button key={h.id} type="button" onClick={() => onAbrir(h)}
                aria-label={`Editar o horário de ${d.nome.toLowerCase()} às ${h.inicio}`}
                className="flex flex-col gap-0.5 rounded-[10px] border border-border bg-card px-2.5 py-2 text-left transition outline-none hover:border-brand-500/45 hover:bg-brand-500/5 focus-visible:anel-foco">
                <span className="flex items-center justify-between gap-2">
                  <span className="font-display text-[14.5px] font-bold num">{h.inicio}</span>
                  <span className="text-[11px] text-muted-foreground num">{h.vagas === 1 ? '1 vaga' : `${h.vagas} vagas`}</span>
                </span>
                {visita ? (
                  units.length > 1 && <span className="truncate text-[11px] text-slate-600 dark:text-slate-300">{units.find((u) => u.id === h.unidadeId)?.name || 'Unidade excluída'}</span>
                ) : (
                  <span className="flex flex-wrap gap-x-2 text-[11px] text-slate-600 dark:text-slate-300">
                    {h.modalidadeIds.map((id) => {
                      const m = modalities.find((x) => x.id === id);
                      return (
                        <span key={id} className="inline-flex items-center gap-1">
                          <span className={cn('size-1.5 rounded-full', settingsColorTone(m?.color || 'blue').dot)} />{m?.name || 'Modalidade excluída'}
                        </span>
                      );
                    })}
                  </span>
                )}
                {h.duracaoMin !== 60 && <span className="text-[11px] text-muted-foreground num">{h.duracaoMin} min</span>}
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function rodapeDe(horarios) {
  if (!horarios.length) return null;
  const duracoes = [...new Set(horarios.map((h) => h.duracaoMin))];
  const dur = duracoes.length === 1 ? (duracoes[0] === 60 ? ' · 1 hora cada' : ` · ${duracoes[0]} minutos cada`) : '';
  return `${horarios.length} ${horarios.length === 1 ? 'horário' : 'horários'} por semana${dur}`;
}

export function HorariosExpPanel({ db, tipo }) {
  const toast = useToast();
  const config = useGeneralConfig();
  const visita = tipo === TIPOS_DE_HORARIO.VISITA;
  const horarios = (visita ? config.horariosVisita : config.horariosExperimental) || [];
  const modalities = config.modalities || [];
  const units = config.units || [];
  const t = TEXTOS[tipo];
  const [rascunho, setRascunho] = useState(null);
  const [problema, setProblema] = useState(null);
  const [saving, setSaving] = useState(false);

  const abrir = (h = null) => { setProblema(null); setRascunho(rascunhoDoHorario(h, tipo, { units })); };
  const set = (campo, valor) => { setProblema(null); setRascunho((d) => ({ ...d, [campo]: valor })); };
  const alterna = (campo, valor) => setRascunho((d) => {
    setProblema(null);
    const atual = d[campo] || [];
    return { ...d, [campo]: atual.includes(valor) ? atual.filter((x) => x !== valor) : [...atual, valor] };
  });

  const gravar = async (lista, aviso) => {
    setSaving(true);
    try {
      await salvarHorariosExp(db, tipo, lista);
      setRascunho(null);
      toast.success(aviso);
    } catch (e) {
      console.error(e);
      toast.error('Não foi possível salvar os horários.');
    }
    setSaving(false);
  };

  const salvar = () => {
    const p = problemaDoHorarioExp(rascunho, { existentes: horarios, modalities, units });
    if (p) { setProblema(p); return; }
    const n = rascunho.id ? 1 : rascunho.dias.length;
    gravar(listaComRascunho(horarios, rascunho), rascunho.id ? 'Horário salvo.' : `${n} ${n === 1 ? 'horário criado' : 'horários criados'}.`);
  };

  const excluir = () => gravar(listaSemHorario(horarios, tipo, rascunho.id), 'Horário excluído.');

  const editando = Boolean(rascunho?.id);
  const semCatalogo = visita ? units.length === 0 : modalities.length === 0;

  return (
    <SettingsPanel
      icon={visita ? <MapPin size={16} /> : <BookOpen size={16} />}
      iconTone={visita ? 'violet' : 'brand'}
      title={t.titulo}
      hint={t.dica}
      action={<SettingsAddBtn label="Novo horário" onClick={() => abrir(null)} disabled={semCatalogo} />}
    >
      {horarios.length === 0 ? (
        <div className="border-t border-border">
          <EmptyState>{semCatalogo ? (visita ? 'Cadastre uma unidade antes dos horários de visita.' : 'Cadastre uma modalidade antes dos horários.') : t.vazio}</EmptyState>
        </div>
      ) : (
        <>
          <Quadro tipo={tipo} horarios={horarios} modalities={modalities} units={units} onAbrir={abrir} />
          <p className="border-t border-border px-5 py-3 text-[12px] text-muted-foreground">{rodapeDe(horarios)}</p>
        </>
      )}

      <FormDialog
        open={Boolean(rascunho)}
        onOpenChange={(v) => { if (!v && !saving) setRascunho(null); }}
        title={editando ? `Horário de ${DIAS_DA_SEMANA.find((d) => d.id === rascunho.dias[0])?.nome.toLowerCase()} às ${rascunho.inicio}` : t.novo}
        description={t.descricao}
        submitLabel={editando ? 'Salvar' : 'Criar horários'}
        submitting={saving}
        onSubmit={salvar}
        footerLeft={editando && (
          <button type="button" onClick={excluir} disabled={saving}
            className="text-[12.5px] font-semibold text-rose-600 hover:text-rose-700 dark:text-rose-400">
            Excluir horário
          </button>
        )}
      >
        {rascunho && (
          <>
            {!editando && (
              <Escolhas legenda="Dias da semana" dica="Cria um horário igual em cada dia marcado.">
                {DIAS_DA_SEMANA.map((d) => {
                  const on = rascunho.dias.includes(d.id);
                  return (
                    <button key={d.id} type="button" aria-pressed={on} className={cn(CHIP, on ? CHIP_ON : CHIP_OFF)}
                      onClick={() => alterna('dias', d.id)}>
                      {d.curto}
                    </button>
                  );
                })}
              </Escolhas>
            )}
            <div className="grid grid-cols-3 gap-3">
              <DialogField label="Horário">
                <input className={cn(FIELD_INPUT, 'num')} type="time" value={rascunho.inicio} onChange={(e) => set('inicio', e.target.value)} required
                  aria-invalid={problema?.campo === 'inicio' || undefined} />
              </DialogField>
              <DialogField label="Duração (min)">
                <input className={cn(FIELD_INPUT, 'num')} type="number" min={DURACAO_MIN} max={DURACAO_MAX} value={rascunho.duracaoMin} onChange={(e) => set('duracaoMin', e.target.value)}
                  aria-invalid={problema?.campo === 'duracaoMin' || undefined} />
              </DialogField>
              <DialogField label="Vagas" hint={visita ? 'Visitas ao mesmo tempo.' : 'Alunos ao mesmo tempo.'}>
                <input className={cn(FIELD_INPUT, 'num')} type="number" min={1} max={VAGAS_MAX} value={rascunho.vagas} onChange={(e) => set('vagas', e.target.value)}
                  aria-invalid={problema?.campo === 'vagas' || undefined} />
              </DialogField>
            </div>
            {visita ? (
              <Escolhas legenda="Unidade">
                {units.map((u) => {
                  const on = rascunho.unidadeId === u.id;
                  return (
                    <button key={u.id} type="button" aria-pressed={on} onClick={() => set('unidadeId', u.id)} className={cn(CHIP, on ? CHIP_ON : CHIP_OFF)}>
                      {u.name}
                    </button>
                  );
                })}
              </Escolhas>
            ) : (
              <Escolhas legenda="Modalidade" dica="Obrigatória. Pode marcar mais de uma, se o mesmo horário atende as duas.">
                {modalities.map((m) => {
                  const on = rascunho.modalidadeIds.includes(m.id);
                  return (
                    <button key={m.id} type="button" aria-pressed={on} onClick={() => alterna('modalidadeIds', m.id)} className={cn(CHIP, on ? CHIP_ON : CHIP_OFF)}>
                      <span className={cn('size-2 rounded-full', settingsColorTone(m.color || 'blue').dot)} />{m.name}
                    </button>
                  );
                })}
              </Escolhas>
            )}
            <p role="alert" className={cn('text-[12.5px] font-medium text-rose-600 dark:text-rose-400', !problema && 'sr-only')}>{problema?.mensagem || ''}</p>
          </>
        )}
      </FormDialog>
    </SettingsPanel>
  );
}
