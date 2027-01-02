// As janelas da Meta diária na STRONIX Gestão: como foi o contato, o desfecho da
// renovação, quando voltar a falar e o registro do professor. A casca é a das
// janelas da ficha, e a gravação é a mesma dos pop-ups do Stronilead
// (desfechoDaMeta.js, useMetaDiaria e useRegistrarContato).
import { useState } from 'react';
import { CalendarDays, Check, MessageCircle, RefreshCw, X } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext.jsx';
import { useRegistrarContato } from '../../hooks/useRegistrarContato.js';
import { chaveDoDia } from '../../lib/agenda/horariosExp.js';
import { HORAS_LIVRES, instanteDe, maisDias } from '../../lib/agendarGestao.js';
import { VARIANTES_DA_RENOVACAO, contextoDaRenovacao, contextoDoContato, gravarDesfechoDoContato, gravarNaoRenova, gravarRenovacaoReagendada } from '../../lib/desfechoDaMeta.js';
import { CANAIS, RESULTADOS } from '../../lib/faltosos/metaProfessor.js';
import { firstName } from '../../lib/guardian.js';
import { zapProofText } from '../../lib/metaFocoTexts.js';
import { MOMENTOS, OUTRO_PEDE_FRASE, faltaFrase, opcoesDe } from '../../lib/motivos.js';
import { CampoDaJanela, Pilulas } from '../ficha/CamposDaJanela.jsx';
import { Calendario, Horarios } from '../ficha/DiaEHora.jsx';
import { Grupo, JanelaDaFicha, Opcao } from '../ficha/JanelaDaFicha.jsx';

const NAO_SALVOU = 'Não deu para salvar. Tente de novo.';

// O dia e a hora do próximo contato, sempre a partir de amanhã. Nasce em amanhã às 9h.
function useQuando() {
  const [hoje] = useState(() => chaveDoDia(new Date()));
  const min = maisDias(hoje, 1);
  const [dia, setDia] = useState(min);
  const [hora, setHora] = useState('09:00');
  // A janela pode ter ficado aberta até o dia virar.
  const falta = () => (dia > chaveDoDia(new Date()) ? '' : 'Escolha um dia a partir de amanhã.');
  return { hoje, min, dia, setDia, hora, setHora, falta: falta(), confere: falta, em: () => instanteDe(dia, hora) };
}

function Quando({ q }) {
  return (
    <div className="grid items-start gap-5 sm:grid-cols-2">
      <Calendario valor={q.dia} min={q.min} hoje={q.hoje} onEscolher={q.setDia} />
      <Horarios dia={q.dia} hora={q.hora} onEscolher={q.setHora} horas={HORAS_LIVRES} />
    </div>
  );
}

// Grava uma vez só e mostra a falha na própria janela.
function useGravar() {
  const toast = useToast();
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const gravar = async (fn, depois) => {
    if (salvando) return;
    setSalvando(true);
    setErro('');
    try {
      const aviso = await fn();
      if (aviso) toast.success(aviso);
      depois?.();
    } catch (err) {
      console.error('JanelasDaMeta', err);
      setErro(NAO_SALVOU);
      setSalvando(false);
    }
  };
  return { salvando, erro, setErro, gravar };
}

const Motivo = ({ valor, onMudar }) => (
  <CampoDaJanela Como="textarea" nome="Motivo do reagendamento" placeholder="Ex.: pediu para falar depois do dia 5" value={valor} onChange={(e) => onMudar(e.target.value)} />
);

// `inicial` 'reagendar' (o Reagendar do Agora) abre direto no dia e horário.
export function JanelaDoContato({ lead, categorySlug, inicial = null, appUser, db, onFechar }) {
  const direto = inicial === 'reagendar';
  const [passo, setPasso] = useState(direto ? 'quando' : 'como');
  const [motivo, setMotivo] = useState('');
  const q = useQuando();
  const { salvando, erro, setErro, gravar } = useGravar();
  const contexto = `${lead.name || 'Lead sem nome'}. ${contextoDoContato(lead, categorySlug, new Date())}`;
  const dados = { db, lead, appUser, categorySlug };
  if (passo === 'quando') {
    return (
      <JanelaDaFicha
        titulo="Reagendar contato" sub={contexto} assunto="roxo" Icone={CalendarDays} tamanho="larga" botao="Reagendar"
        falta={q.falta || (motivo.trim() ? '' : 'Escreva o motivo do reagendamento.')} salvando={salvando} erro={erro}
        voltar={direto ? 'Cancelar' : 'Voltar'} onVoltar={() => (direto ? onFechar() : setPasso('como'))} onFechar={onFechar}
        onConfirmar={() => { const falta = q.confere(); if (falta) setErro(falta); else gravar(() => gravarDesfechoDoContato({ ...dados, at: q.em(), motivo }), onFechar); }}
      >
        <Quando q={q} />
        <Motivo valor={motivo} onMudar={setMotivo} />
      </JanelaDaFicha>
    );
  }
  const prova = zapProofText(lead.zapProofToday, appUser);
  return (
    <JanelaDaFicha
      titulo="O contato foi feito?" sub={contexto} assunto="azul" Icone={MessageCircle} botao="Concluir" salvando={salvando} erro={erro}
      voltar="Cancelar" onVoltar={onFechar} onFechar={onFechar} onConfirmar={() => gravar(() => gravarDesfechoDoContato(dados), onFechar)}
    >
      {prova && <p className="flex items-center gap-1.5 px-1 text-[14px] font-medium text-tranquilo-texto"><Check aria-hidden="true" className="size-4 shrink-0" strokeWidth={2.6} />{prova}</p>}
      <Grupo>
        <Opcao nome="Contato feito" nota="Conclui a tarefa, sem novo contato." Icone={Check} assunto="tranquilo" ligada onClick={() => {}} />
        <Opcao nome="Reagendar" nota="Volta à sua Meta em outra data." Icone={CalendarDays} assunto="roxo" onClick={() => setPasso('quando')} />
      </Grupo>
    </JanelaDaFicha>
  );
}

const MOTIVOS = opcoesDe('renovar').map((m) => m.label);

// onPronto('renovou') não gravou nada: quem abriu segue para o Lançar contrato.
export function JanelaDaRenovacao({ lead, variant = 'renovacao', activeCheckpoint, inicial = null, appUser, db, onPronto, onFechar }) {
  const v = VARIANTES_DA_RENOVACAO[variant];
  const direto = inicial === 'reagendar';
  const [passo, setPasso] = useState(direto ? 'quando' : 'como');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [motivo, setMotivo] = useState('');
  const q = useQuando();
  const { salvando, erro, setErro, gravar } = useGravar();
  const { texto, marco } = contextoDaRenovacao(lead, variant, activeCheckpoint, new Date());
  const sub = [lead.name || 'Cliente', texto, marco].filter(Boolean).join('. ');
  const dados = { db, lead, appUser, variant, activeCheckpoint };
  const pedeFrase = faltaFrase(reason, '');
  if (passo === 'quando') {
    return (
      <JanelaDaFicha
        titulo="Reagendar contato" sub={sub} assunto="roxo" Icone={CalendarDays} tamanho="larga" botao="Reagendar"
        falta={q.falta || (motivo.trim() ? '' : 'Escreva o motivo do reagendamento.')} salvando={salvando} erro={erro}
        voltar={direto ? 'Cancelar' : 'Voltar'} onVoltar={() => (direto ? onFechar() : setPasso('como'))} onFechar={onFechar}
        onConfirmar={() => { const falta = q.confere(); if (falta) setErro(falta); else gravar(() => gravarRenovacaoReagendada({ ...dados, at: q.em(), motivo }), () => onPronto('reagendar')); }}
      >
        <Quando q={q} />
        <Motivo valor={motivo} onMudar={setMotivo} />
      </JanelaDaFicha>
    );
  }
  if (passo === 'motivo') {
    return (
      <JanelaDaFicha
        titulo={v.noLabel} sub={sub} assunto="grave" Icone={X} botao="Registrar perda" nota="Continua cliente. Não vai para a Perda do funil."
        falta={!reason ? 'Escolha o motivo da perda.' : pedeFrase && !note.trim() ? OUTRO_PEDE_FRASE : ''} salvando={salvando} erro={erro}
        onVoltar={() => setPasso('como')} onFechar={onFechar} onConfirmar={() => gravar(() => gravarNaoRenova({ ...dados, reason, note }), () => onPronto('nao_renova'))}
      >
        <section data-falta={reason ? undefined : true}>
          <h3 className="px-1 pb-2 text-[14px] font-semibold">{MOMENTOS.renovar.pergunta}</h3>
          <Pilulas nome={MOMENTOS.renovar.pergunta} itens={MOTIVOS} valor={reason} onMudar={setReason} />
        </section>
        <CampoDaJanela Como="textarea" nome="Observação" placeholder={pedeFrase ? 'Ex.: mudou o turno do trabalho' : 'O que ele disse, se ajudar'} value={note} onChange={(e) => setNote(e.target.value)} />
      </JanelaDaFicha>
    );
  }
  return (
    <JanelaDaFicha
      titulo={v.title} sub={sub} assunto="azul" Icone={RefreshCw} botao={v.okFooter} voltar="Cancelar" onVoltar={onFechar} onFechar={onFechar} onConfirmar={() => onPronto('renovou')}
    >
      <Grupo titulo={v.question}>
        <Opcao nome={v.okLabel} nota="Abre a nova matrícula com os dados dele." Icone={Check} assunto="tranquilo" ligada onClick={() => {}} />
        <Opcao nome={v.noLabel} nota="Continua cliente. Sai desta cobrança." Icone={X} assunto="grave" onClick={() => setPasso('motivo')} />
        <Opcao nome="Reagendar contato" nota="Volta à sua Meta em outra data." Icone={CalendarDays} assunto="roxo" onClick={() => setPasso('quando')} />
      </Grupo>
    </JanelaDaFicha>
  );
}

// Depois do Compareceu e do Cancelou. O "Sem próximo contato" também grava, e
// fechar no X deixa para depois.
export function JanelaDoProximoContato({ lead, contexto, onEscolher, onSem, onFechar }) {
  const q = useQuando();
  const [nota, setNota] = useState('');
  const [erro, setErro] = useState('');
  // Quem grava avisa e fecha; se a gravação falhou, a janela continua aberta.
  const [enviando, setEnviando] = useState(false);
  const enviar = async (fn) => { if (enviando) return; setEnviando(true); try { await fn(); } finally { setEnviando(false); } };
  return (
    <JanelaDaFicha
      titulo={`Quando voltar a falar com ${firstName(lead?.name) || 'o lead'}?`} sub={contexto || 'Tarefa concluída'} assunto="roxo" Icone={CalendarDays} tamanho="larga"
      botao="Agendar contato" nota="Agendar conta como reaquecimento." falta={q.falta} salvando={enviando} erro={erro}
      voltar="Sem próximo contato" onVoltar={() => enviar(() => onSem(nota))} onFechar={onFechar}
      onConfirmar={() => { const falta = q.confere(); if (falta) setErro(falta); else enviar(() => onEscolher(q.em(), nota)); }}
    >
      <Quando q={q} />
      <CampoDaJanela Como="textarea" nome="Observação" placeholder="Ex.: respondeu no WhatsApp, retornar a proposta" value={nota} onChange={(e) => setNota(e.target.value)} />
    </JanelaDaFicha>
  );
}

const nomeDe = (lista, id) => lista.find((x) => x.id === id)?.label || '';
const idDe = (lista, nome) => lista.find((x) => x.label === nome)?.id || '';

export function JanelaDoRegistro({ lead, contexto, onConfirm, onFechar }) {
  const {
    canal, setCanal, resultado, escolherResultado, momento, motivo, setMotivo, observacao, setObservacao, pedeFrase, falta, salvando, erro, confirmar,
  } = useRegistrarContato({ onConfirm, onClose: onFechar });
  const motivos = momento ? opcoesDe(momento) : [];
  return (
    <JanelaDaFicha
      titulo="Registrar contato" sub={[lead?.name, contexto].filter(Boolean).join('. ')} assunto="ciano" Icone={MessageCircle} botao="Registrar contato"
      falta={falta} salvando={salvando} erro={erro} voltar="Cancelar" onVoltar={onFechar} onFechar={onFechar} onConfirmar={confirmar}
    >
      <section>
        <h3 className="px-1 pb-2 text-[14px] font-semibold">Como foi o contato</h3>
        <Pilulas nome="Como foi o contato" itens={CANAIS.map((c) => c.label)} valor={nomeDe(CANAIS, canal)} onMudar={(nome) => setCanal(idDe(CANAIS, nome))} />
      </section>
      <Grupo titulo="O que aconteceu" falta={!resultado}>
        {RESULTADOS.map((r) => <Opcao key={r.id} fica nome={r.label} nota={r.desc} ligada={resultado === r.id} onClick={() => escolherResultado(r.id)} />)}
      </Grupo>
      {momento && (
        <section data-falta={motivo ? undefined : true}>
          <h3 className="px-1 pb-2 text-[14px] font-semibold">{MOMENTOS[momento].pergunta}</h3>
          <Pilulas nome={MOMENTOS[momento].pergunta} itens={motivos.map((m) => m.label)} valor={nomeDe(motivos, motivo)} onMudar={(nome) => setMotivo(idDe(motivos, nome))} />
        </section>
      )}
      {resultado && <CampoDaJanela Como="textarea" nome={pedeFrase ? 'Conte em uma frase' : 'Observação, se quiser'} value={observacao} onChange={(e) => setObservacao(e.target.value)} />}
    </JanelaDaFicha>
  );
}
