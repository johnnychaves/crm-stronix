// O Agora da avaliação física que está para vencer ou venceu, na Meta da
// coordenação e do gestor. A tarefa vem do STRONIX Coach e a conversa volta para lá.
import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import { diaEmBrasilia } from '../../lib/faltosos/dias.js';
import { contactOf, stronizapHref, whatsappHref } from '../../lib/guardian.js';
import { assuntoDoTom, fatosDoTreino, partesDe } from '../../lib/metaTreinos.js';
import { BOTAO, Conversar, Fatos, Frase, SECAO } from './PartesDaMeta.jsx';
import { Outro, Pular, Topo } from './PartesDoAgora.jsx';

const abrir = (href) => window.open(href, '_blank', 'noopener,noreferrer');

export function AgoraDaAvaliacao({ ref, tarefa, lead, professor, now, zapOn, entrando, onRegistrar, onPronta, onPular }) {
  const hojeDia = diaEmBrasilia(now);
  const nome = lead?.name || tarefa.nome || 'Aluno';
  const contato = useMemo(() => (lead ? contactOf(lead, now) : null), [lead, now]);
  const href = contato ? whatsappHref(contato.phone) : null;
  const assunto = assuntoDoTom(tarefa.tom);
  const fatos = fatosDoTreino({ ...tarefa, fato: '' }, hojeDia);
  return (
    <section ref={ref} tabIndex={-1} aria-label={`Agora: ${nome}`} data-assunto={assunto} data-slot="quadro" className={cn(SECAO, entrando && 'meta-entra')}>
      <Topo leadId={tarefa.leadId} nome={nome} lead={lead} assunto={assunto} etiqueta={tarefa.tag} etiquetaNoCelular />
      <p className="mt-3 text-[16px] leading-[22px] text-foreground/90"><Frase partes={partesDe(tarefa.texto)} /></p>
      <Fatos itens={professor ? [...fatos, ['Professor', professor]] : fatos} />
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button size="lg" className={BOTAO} onClick={onRegistrar}>Registrar conversa</Button>
        {href && <Conversar key={tarefa.id} onWhatsapp={() => abrir(href)} onStronizap={zapOn ? () => abrir(stronizapHref(contato.phone)) : null} />}
        {onPronta && <Outro onClick={onPronta}>Mensagem pronta</Outro>}
        <Pular onPular={onPular} />
      </div>
    </section>
  );
}
