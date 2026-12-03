// A gaveta de uma aula da Agenda, pela direita (o Sheet, como a da Grade de
// horários), sem fundo escuro e sem prender o foco: o quadro continua ao lado.
// Provisória: a Tarefa 9 do plano do PR 2 das Agendas completa a gaveta com os
// assentos, o Marcar aluno, o Cancelar e o horário fixo. A assinatura já é a final.
import { useRef } from 'react';
import { X } from 'lucide-react';
import { DIAS_DA_SEMANA } from '../../lib/agenda/grades.js';
import { estiloDaModalidade } from '../../lib/agenda/quadro.js';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../components/ui/sheet.jsx';
import { SettingsBtn } from '../settings/settingsBits.jsx';

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// eslint-disable-next-line no-unused-vars -- grade, aulas, fixos, contratos, planos, appUser e db são da Tarefa 9.
export function AulaGaveta({ aula, grade, aulas, fixos, contratos, planos, modalities, appUser, db, onClose }) {
  const tituloRef = useRef(null);
  const modalidade = modalities.find((m) => m.id === aula.modalidadeId)?.name || 'Sem modalidade';
  const dia = DIAS_DA_SEMANA.find((d) => d.id === aula.diaSemana)?.nome || '';
  const marcados = aula.reservas.filter((r) => r?.status === 'marcada' || r?.status === 'presente' || r?.status === 'faltou');
  const vagas = Number(aula.vagas) || 0;

  return (
    <Sheet open modal={false} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent
        side="right"
        showCloseButton={false}
        onInteractOutside={(e) => e.preventDefault()}
        onOpenAutoFocus={(e) => { e.preventDefault(); tituloRef.current?.focus(); }}
        className="z-[130] w-full gap-0 border-border bg-white p-0 sm:max-w-[520px] dark:bg-ink-900"
        style={estiloDaModalidade(aula.modalidadeId, modalities)}
      >
        <header className="flex items-start justify-between gap-3 border-b border-border px-6 pb-3.5 pt-5">
          <div>
            <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--mt)] dark:text-[var(--mtd)]">
              <span className="size-2 rounded-full bg-[var(--m)]" aria-hidden="true" />
              {[modalidade, aula.professorName].filter(Boolean).join(' · ')}
            </span>
            <SheetTitle ref={tituloRef} tabIndex={-1} className="mt-1 font-display text-[20px] font-bold leading-tight text-foreground outline-none">
              {`${dia}, ${aula.dia.slice(8, 10)}/${aula.dia.slice(5, 7)} às ${aula.inicio}`}
            </SheetTitle>
            <SheetDescription className="mt-1 text-[13px] text-muted-foreground">
              {`${aula.ocupadas} de ${plural(vagas, 'vaga', 'vagas')}. ${plural(Number(aula.duracaoMin) || 60, 'minuto', 'minutos')}.`}
            </SheetDescription>
          </div>
          <button type="button" aria-label="Fechar" onClick={onClose} className="grid size-8 place-items-center rounded-[9px] text-muted-foreground outline-none hover:bg-muted focus-visible:anel-foco">
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto overscroll-y-contain px-6 py-4">
          <h4 className="mb-2 flex items-center justify-between font-display text-[14px] font-bold">
            Marcados <small className="font-sans text-[12.5px] font-medium text-muted-foreground">{marcados.length}</small>
          </h4>
          {marcados.length ? (
            <ul className="flex flex-col">
              {marcados.map((r) => (
                <li key={r.leadId} className="flex items-center gap-2 border-t border-border py-2 first:border-t-0">
                  <span className="text-[13.5px] font-semibold text-foreground">{r.nome || 'Aluno'}</span>
                  <span className="rounded-md bg-[var(--mbg)] px-1.5 text-[11.5px] font-semibold text-[var(--mt)] dark:text-[var(--mtd)]">{r.origem === 'fixo' ? 'Fixo' : 'Avulso'}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border-[1.5px] border-dashed border-border px-3 py-2.5 text-[12.5px] text-muted-foreground">Ninguém marcado nesta aula.</p>
          )}
        </div>
        <footer className="flex justify-end border-t border-border px-6 py-3.5">
          <SettingsBtn onClick={onClose}>Fechar</SettingsBtn>
        </footer>
      </SheetContent>
    </Sheet>
  );
}
