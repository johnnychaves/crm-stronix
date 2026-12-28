// A janela Exportar de Aulas e Visitas na Gestão: o período, os recortes e as duas
// saídas, a planilha e o PDF. As regras moram no useExportarCompromissos.
import { FileDown, Printer } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import { useExportarCompromissos } from '../../hooks/useExportarCompromissos.js';
import { REPORT_OUTCOME_OPTIONS } from '../../lib/appointmentReport.js';
import { toDateInputValue } from '../../lib/dates.js';
import { DiaDaJanela } from '../ficha/CamposDaJanela.jsx';
import { ACESA, JanelaDaFicha } from '../ficha/JanelaDaFicha.jsx';

// Nenhuma escolhida vale por todas, e a primeira pílula diz isso.
function VariasPilulas({ titulo, todas, itens, valor, limpar, trocar }) {
  if (!itens.length) return null;
  const pilula = (chave, texto, ligada, onClick) => (
    <button
      key={chave}
      type="button"
      aria-pressed={ligada}
      onClick={onClick}
      className={cn('inline-flex min-h-9 items-center rounded-full px-3.5 text-[14px] outline-none transition-colors focus-visible:anel-foco pointer-coarse:min-h-11 motion-reduce:transition-none', ligada ? cn('font-semibold', ACESA) : 'bg-foreground/[.06] hover:bg-foreground/10 dark:bg-foreground/[.11]')}
    >{texto}</button>
  );
  return (
    <div role="group" aria-label={titulo}>
      <h4 className="px-1 pb-2 text-[14px] font-semibold">{titulo}</h4>
      <div className="flex flex-wrap gap-2">
        {pilula('todas', todas, valor.length === 0, limpar)}
        {itens.map((i) => pilula(i.value, i.label, valor.includes(i.value), () => trocar(i.value)))}
      </div>
    </div>
  );
}

export function ExportarCompromissos({ onFechar, db, appointmentType, isAula, usersList }) {
  const x = useExportarCompromissos({ db, appointmentType, isAula, usersList });
  const hoje = toDateInputValue(new Date());
  return (
    <JanelaDaFicha
      titulo="Exportar"
      sub={isAula ? 'Aulas experimentais do período escolhido.' : 'Visitas do período escolhido.'}
      assunto="azul"
      Icone={FileDown}
      botao="Baixar CSV"
      voltar="Cancelar"
      onVoltar={onFechar}
      salvando={x.busy !== null}
      salvandoTexto="Gerando…"
      onConfirmar={x.handleDownloadCsv}
      onFechar={onFechar}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[15px]">
        <span aria-hidden="true">De</span>
        <DiaDaJanela nome="De" valor={x.draftStart} onMudar={x.setDraftStart} hoje={hoje} max={x.draftEnd || undefined} />
        <span aria-hidden="true">até</span>
        <DiaDaJanela nome="Até" valor={x.draftEnd} onMudar={x.setDraftEnd} hoje={hoje} min={x.draftStart || undefined} />
      </div>
      <VariasPilulas titulo="Responsável" todas="Toda a equipe" itens={x.respOptions} valor={x.respIds} limpar={() => x.setRespIds([])} trocar={x.toggle(x.setRespIds)} />
      {isAula && <VariasPilulas titulo="Professor" todas="Todos os professores" itens={x.profOptions} valor={x.profIds} limpar={() => x.setProfIds([])} trocar={x.toggle(x.setProfIds)} />}
      {isAula && <VariasPilulas titulo="Modalidade" todas="Todas as modalidades" itens={x.modalityOptions} valor={x.modalityNames} limpar={() => x.setModalityNames([])} trocar={x.toggle(x.setModalityNames)} />}
      <VariasPilulas titulo="Desfecho" todas="Todos os desfechos" itens={REPORT_OUTCOME_OPTIONS} valor={x.outcomes} limpar={() => x.setOutcomes([])} trocar={x.toggle(x.setOutcomes)} />
      <Button variant="secondary" size="lg" className="self-start" onClick={x.handlePrint}><Printer data-icon="inline-start" aria-hidden="true" />Imprimir / PDF</Button>
    </JanelaDaFicha>
  );
}
