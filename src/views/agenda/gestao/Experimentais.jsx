// A vista "Experimentais e visitas" da Agenda diária na STRONIX Gestão: a semana
// em linha do tempo, com quem está marcado e o que está livre. A pessoa se
// arrasta para outro dia e hora, de 15 em 15 minutos, e o encaixe que vem da
// ficha se solta no quadro. `x` é o useExperimentais, que a AgendaGestao chama.
import { useRef, useState } from 'react';
import { CalendarClock, GripVertical, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../../components/gestao/button.jsx';
import { ENCAIXE_PASSO_MIN, FAIXA_ENCAIXE, diaPorExtenso, horaDoMinuto, minutoDoPonto, professoresOcupados, textoDoEncaixe } from '../../../lib/agenda/encaixe.js';
import { DURACAO_DO_REGISTRO, TIPOS_DE_HORARIO, horaDe, nomeCurto } from '../../../lib/agenda/horariosExp.js';
import { assuntoDaModalidade, inicioEmMinutos } from '../../../lib/agenda/quadro.js';
import { ladoALado, linhasDoBloco } from '../../../lib/agenda/linhaDoTempo.js';
import { blocoDoTutorial } from '../../../lib/agendaTutorial.js';
import { Grupo, JanelaDaFicha, Linha } from '../../ficha/JanelaDaFicha.jsx';
import { GavetaDoHorario } from './GavetaDoHorario.jsx';
import { Alerta, CabecaDaSemana, TiraDeDias } from './PartesDaAgenda.jsx';

const ALTURA = 84; // px por hora: a aula de 50 minutos mostra as três linhas
const CAMPO = 'h-10 rounded-full bg-background px-3.5 text-[16px] font-medium outline-none focus-visible:anel-foco pointer-coarse:h-11 sm:text-[15px] dark:bg-foreground/10 dark:[color-scheme:dark]';
const NOMES_DIA = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const STATUS = { attended: 'Compareceu', no_show: 'Não veio' };
const primeiroNome = (nome) => nomeCurto(nome || 'Lead').split(' ')[0];

// O que um horário mostra: quem está marcado, ou que está livre.
function doHorario(info) {
  const [um] = info.ocupantes;
  const n = info.ocupantes.length;
  const visita = info.tipo === TIPOS_DE_HORARIO.VISITA;
  const oQue = visita ? 'Visita' : info.modalidade || um?.modality || 'Aula';
  if (!n) return { nome: info.estado === 'passou' ? 'Ninguém' : oQue, nota: info.estado === 'passou' ? oQue : info.vagas > 1 ? `${info.vagas} livres` : 'Livre' };
  if (n > 1) return { nome: info.ocupantes.map((r) => primeiroNome(r.leadName)).join(', '), nota: `${oQue}, ${n} de ${info.vagas || n}` };
  const quem = visita ? um.unit : (um.professorNames?.filter(Boolean).join(', ') || um.professorName || (um.soloTraining ? 'Treina sozinho' : ''));
  return { nome: nomeCurto(um.leadName || 'Lead'), nota: STATUS[um.status] || (info.estado === 'passou' ? 'Sem desfecho' : [oQue, quem, info.vagas > 1 && `${n} de ${info.vagas}`].filter(Boolean).join(', ')) };
}

// A bandeja do encaixe e a faixa de mudar o horário: arrasta-se a pessoa ou
// escolhe-se o dia e a hora (o único caminho no toque e no teclado).
function Bandeja({ faixaRef, rotulo, assunto, nome, detalhe, texto, toque, id, formDia, setFormDia, formHora, setFormHora, dias, botao, onVer, onPegar, onLargar, desistir, onDesistir }) {
  return (
    <section ref={faixaRef} tabIndex={-1} aria-label={rotulo} data-assunto={assunto} data-slot="quadro" className="mt-5 flex flex-col gap-3 rounded-[24px] bg-tinta px-4 py-4 outline-none focus-visible:anel-foco sm:px-5">
      <div className="flex flex-wrap items-center gap-3">
        <div
          draggable={!toque || undefined}
          onDragStart={(e) => { e.dataTransfer.setData('text/plain', id); e.dataTransfer.effectAllowed = 'move'; onPegar?.(); }}
          onDragEnd={onLargar}
          className={cn('flex items-center gap-2 rounded-xl bg-assunto px-3 py-2 text-white dark:text-black', !toque && 'cursor-grab active:cursor-grabbing')}
        >
          {!toque && <GripVertical aria-hidden="true" className="size-4 opacity-70" />}
          <span><span className="block text-[15px] leading-5 font-semibold">{nome}</span><span className="block text-[13px] leading-[18px]">{detalhe}</span></span>
        </div>
        <p aria-live="polite" className="min-w-0 flex-1 basis-56 text-[14px] leading-5">{texto}</p>
        <Button size="icon-lg" variant="ghost" className="hover:bg-tinta-forte" aria-label={desistir} onClick={onDesistir}><X /></Button>
      </div>
      <form onSubmit={onVer} className="flex flex-wrap items-center gap-2">
        {!toque && <span className="mr-1 text-[14px] text-muted-foreground">Ou escolha:</span>}
        <select aria-label="Dia" value={formDia} onChange={(e) => setFormDia(e.target.value)} className={CAMPO}>
          <option value="">Dia</option>
          {dias.map(({ dia: d, i }) => (
            <option key={d} value={d}>{`${NOMES_DIA[i]}, ${d.slice(8)}/${d.slice(5, 7)}`}</option>
          ))}
        </select>
        <input aria-label="Hora" type="time" step={ENCAIXE_PASSO_MIN * 60} value={formHora} onChange={(e) => setFormHora(e.target.value)} className={CAMPO} />
        <Button type="submit" size="lg" aria-disabled={!formDia || !formHora || undefined}>{botao}</Button>
      </form>
    </section>
  );
}

export function Experimentais(props) {
  const { appUser, db, modalities = [], agora, listenersActive, dia, onDia, x } = props;
  const {
    registros, encaixe, faixaRef, gravando, formDia, setFormDia, formHora, setFormHora, dias, movivel, movendo, sobre, soltou, alvo, quadro, planoSoltou, textoSobre, linhaAgora, desistir, confirmar,
    pararDeMover, confirmarMudanca, infoDaAula, aberto, fecharBloco, nomeDoLead, oQue, diasFuturos, verPeloForm, oQueMove, toque, deTexto, abrirBloco, podeArrastar, pegar, sobrevoar,
    pararDeSobrevoar, soltarEm, largar, naoConfirmar, mudarPelaGaveta,
  } = x;
  const areaRef = useRef(null);
  // O bloco que se arrasta com o mouse, e onde o dedo o pegou.
  const [puxando, setPuxando] = useState(null);
  const moveu = useRef(false);

  const blocos = quadro.grades.flatMap((g) => (g.horarios || []).map((h) => {
    const info = infoDaAula(g, h);
    const ini = inicioEmMinutos(h.inicio) ?? 0;
    const daEncaixe = g.modalidadeId === FAIXA_ENCAIXE;
    const nomeMod = daEncaixe ? info?.ocupantes[0]?.modality : info?.modalidade;
    return info && { id: h.id, dia: Number(h.diaSemana), ini, fim: ini + (Number(h.duracaoMin) || 60), info, assunto: assuntoDaModalidade(modalities.find((m) => m.name === nomeMod)?.id, modalities) };
  })).filter(Boolean);
  const comDomingo = Boolean(alvo) || blocos.some((b) => b.dia === 7) || linhaAgora?.diaSemana === 7;
  const ids = comDomingo ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5, 6];
  const de = Math.max(0, Math.min(8, ...blocos.map((b) => Math.floor(b.ini / 60) - (alvo ? 1 : 0))));
  const ate = Math.min(24, Math.max(20, ...blocos.map((b) => Math.ceil(b.fim / 60) + (alvo ? 1 : 0))));
  const topo = (min) => ((min - de * 60) / 60) * ALTURA;
  const lugar = new Map(ladoALado(blocos).map((b) => [b.id, b]));

  // Onde o ponteiro está: a coluna do dia e o minuto, de 15 em 15.
  const ponto = (e, dy = 0) => {
    const r = areaRef.current.getBoundingClientRect();
    const col = Math.max(0, Math.min(ids.length - 1, Math.floor((e.clientX - r.left) / (r.width / ids.length))));
    return [ids[col], minutoDoPonto({ y: e.clientY - r.top - dy, de, ate, alturaHora: ALTURA, duracaoMin: DURACAO_DO_REGISTRO })];
  };
  const arrasto = (b) => (podeArrastar(b.info) ? {
    onPointerDown: (e) => {
      moveu.current = false;
      if (e.pointerType === 'touch' || e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      setPuxando({ id: b.id, dy: e.clientY - e.currentTarget.getBoundingClientRect().top, x: e.clientX, y: e.clientY });
    },
    onPointerMove: (e) => {
      if (puxando?.id !== b.id) return;
      if (!moveu.current) {
        if (Math.hypot(e.clientX - puxando.x, e.clientY - puxando.y) < 5) return;
        moveu.current = true;
        pegar(b.info, b.id);
      }
      sobrevoar(...ponto(e, puxando.dy));
    },
    onPointerUp: (e) => {
      if (puxando?.id === b.id && moveu.current) soltarEm(...ponto(e, puxando.dy));
      setPuxando(null);
    },
    onPointerCancel: () => { setPuxando(null); largar(); },
  } : {});

  const alturaDe = (b) => Math.max(30, ((b.fim - b.ini) / 60) * ALTURA);
  const cartao = (b, lista = false) => {
    const { info } = b;
    const { nome, nota } = doHorario(info);
    const livre = info.ocupantes.length === 0;
    const pega = !lista && podeArrastar(info);
    const aceso = props.f.bloco === b.id;
    // O livre diz tudo em duas linhas. O marcado usa a terceira quando ela cabe.
    const cabem = lista ? 3 : linhasDoBloco(alturaDe(b));
    const linhas = Math.min(livre ? 2 : 3, cabem);
    const oNome = <span className={cn('min-w-0 truncate text-[14px] leading-5', livre ? 'font-medium text-assunto-texto' : 'font-semibold')}>{nome}</span>;
    return (
      <button
        type="button"
        data-assunto={b.assunto}
        data-tutorial={blocoDoTutorial(info)}
        aria-pressed={aceso}
        aria-label={info.rotulo}
        onClick={() => { if (moveu.current) { moveu.current = false; return; } abrirBloco(b.id); }}
        {...(pega && arrasto(b))}
        className={cn(
          'group @container flex size-full flex-col overflow-hidden rounded-xl px-2.5 text-left outline-none focus-visible:anel-foco',
          linhas === 1 ? 'justify-center' : 'py-1.5',
          livre ? cn('border-[1.5px] border-dashed hover:bg-tinta', info.estado === 'passou' ? 'border-foreground/15' : 'border-assunto/45') : 'bg-background bg-[linear-gradient(var(--tinta-forte),var(--tinta-forte))]',
          pega && 'cursor-grab touch-pan-y select-none active:cursor-grabbing', info.estado === 'passou' && 'opacity-60 hover:opacity-90', movendo?.deId === b.id && sobre && 'opacity-30',
          aceso && 'ring-2 ring-assunto', info.realce === 'ok' && 'ring-2 ring-assunto', info.realce === 'aviso' && 'ring-2 ring-atencao',
        )}
      >
        <span className={cn('flex w-full shrink-0 items-center gap-1.5 text-[13px] leading-[18px] tabular-nums', livre ? 'text-muted-foreground' : 'font-medium text-assunto-texto')}>
          <span className="shrink-0">{horaDoMinuto(b.ini)}</span>
          {linhas === 1 && oNome}
          {linhas === 2 && nota && <span className="ml-auto hidden min-w-0 truncate font-normal text-muted-foreground @[7rem]:block">{nota}</span>}
          {pega && <GripVertical aria-hidden="true" className={cn('size-3.5 shrink-0 opacity-0 group-hover:opacity-60', linhas !== 2 && 'ml-auto')} />}
        </span>
        {linhas > 1 && oNome}
        {/* No bloco estreito, dividido com outro, a nota desce para a linha de baixo, se houver. */}
        {linhas === 2 && cabem > 2 && nota && <span className="w-full truncate text-[13px] leading-[18px] text-muted-foreground @[7rem]:hidden">{nota}</span>}
        {linhas > 2 && nota && <span className="w-full truncate text-[13px] leading-[18px] text-muted-foreground">{nota}</span>}
      </button>
    );
  };

  const horas = Array.from({ length: ate - de + 1 }, (_, i) => de + i);
  const doDia = blocos.filter((b) => b.dia === dia).sort((a, b) => a.ini - b.ini);
  const textoSolto = textoSobre ? <><b className="font-semibold">{textoSobre.quando}.</b> {textoSobre.aviso || textoSobre.ocupa}</> : null;
  const bandeja = { toque, formDia, setFormDia, formHora, setFormHora, dias: diasFuturos, onVer: verPeloForm, onLargar: pararDeSobrevoar };
  const plano = soltou && planoSoltou ? textoDoEncaixe(planoSoltou, agora) : null;
  const cheio = Boolean(planoSoltou?.cheios.length);
  const profs = movendo && planoSoltou ? professoresOcupados({ registro: movendo.registro, at: planoSoltou.at, registros: registros || [] }) : [];
  const igual = Boolean(movendo?.de && planoSoltou && planoSoltou.at.getTime() === movendo.de.getTime());
  const tipoVisita = (y) => y?.tipo === TIPOS_DE_HORARIO.VISITA;
  const assuntoDe = (y) => assuntoDaModalidade(tipoVisita(y) ? null : modalities.find((m) => m.name === y?.modalidade)?.id, modalities);

  return (
    <>
      {encaixe && (
        <Bandeja
          {...bandeja} rotulo="Para encaixar" assunto={assuntoDe(encaixe)} id={encaixe.leadId} nome={encaixe.nome || 'Lead'} detalhe={`${oQue}, 1 hora`} botao="Ver o encaixe"
          texto={textoSolto || 'Arraste para o dia e a hora do encaixe. Fora dos horários, ele ocupa uma vaga de cada horário que cruza.'} desistir="Desistir do encaixe" onDesistir={desistir}
        />
      )}
      {movendo && !movendo.arrastando && !encaixe && (
        <Bandeja
          {...bandeja} faixaRef={faixaRef} rotulo="Mudar o horário" assunto={assuntoDe(movendo)} id={movendo.registro.id} nome={movendo.nome} detalhe={`${oQueMove}. ${deTexto}`} botao="Ver a mudança"
          texto={textoSolto || (toque ? 'Escolha o novo dia e a hora. O horário anda de 15 em 15 minutos.' : 'Arraste para o novo dia e hora. O horário anda de 15 em 15 minutos.')}
          desistir="Desistir de mudar o horário" onDesistir={pararDeMover}
        />
      )}

      <TiraDeDias dias={ids} datas={dias} dia={dia} onDia={onDia} conta={(d) => `${blocos.filter((b) => b.dia === d).length} horários`} />
      <div data-tutorial="agenda-quadro" className="mt-4 @max-3xl:hidden">
        <CabecaDaSemana dias={ids} datas={dias} hoje={linhaAgora?.diaSemana} />
        <div className="grid grid-cols-[52px_minmax(0,1fr)] gap-x-1.5 pt-3">
          <div className="relative" style={{ height: (ate - de) * ALTURA }}>
            {horas.map((h) => <span key={h} className="absolute -mt-2 text-[13px] text-muted-foreground tabular-nums" style={{ top: (h - de) * ALTURA }}>{horaDoMinuto(h * 60)}</span>)}
          </div>
          <div
            ref={areaRef}
            className="relative"
            style={{ height: (ate - de) * ALTURA }}
            {...(alvo && {
              onDragOver: (e) => { e.preventDefault(); sobrevoar(...ponto(e)); },
              onDrop: (e) => { e.preventDefault(); soltarEm(...ponto(e)); },
              onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) pararDeSobrevoar(); },
            })}
          >
            {horas.map((h) => <i key={h} aria-hidden="true" className="absolute inset-x-0 border-t border-foreground/8" style={{ top: (h - de) * ALTURA }} />)}
            {linhaAgora && linhaAgora.minutos >= de * 60 && linhaAgora.minutos <= ate * 60 && (
              <span aria-hidden="true" className="pointer-events-none absolute z-10 h-[2px] bg-marca" style={{ top: topo(linhaAgora.minutos), left: `${(ids.indexOf(linhaAgora.diaSemana) * 100) / ids.length}%`, width: `${100 / ids.length}%` }}><i className="absolute -top-[3px] -left-1 size-2 rounded-full bg-marca" /></span>
            )}
            {blocos.map((b) => {
              const { coluna, colunas } = lugar.get(b.id);
              return <div key={b.id} className="absolute px-[3px] py-px" style={{ top: topo(b.ini), height: alturaDe(b), left: `${((ids.indexOf(b.dia) + coluna / colunas) * 100) / ids.length}%`, width: `${100 / ids.length / colunas}%` }}>{cartao(b)}</div>;
            })}
            {sobre && (
              <div aria-hidden="true" data-assunto={cheio || textoSobre?.aviso ? 'atencao' : assuntoDe(encaixe || movendo)} className="pointer-events-none absolute z-20 px-[3px]" style={{ top: topo(sobre.minuto), height: (DURACAO_DO_REGISTRO / 60) * ALTURA, left: `${(ids.indexOf(sobre.dia) * 100) / ids.length}%`, width: `${100 / ids.length}%` }}>
                <span className="flex size-full flex-col rounded-xl bg-popover bg-[linear-gradient(var(--tinta-forte),var(--tinta-forte))] px-2.5 py-1.5 shadow-lg ring-2 ring-assunto"><b className="text-[15px] tabular-nums">{horaDoMinuto(sobre.minuto)}</b><span className="truncate text-[14px]">{nomeDoLead.split(' ')[0]}</span></span>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="mt-4 flex flex-col gap-2 @3xl:hidden">
        {doDia.length ? doDia.map((b) => <div key={b.id}>{cartao(b, true)}</div>) : <p className="py-10 text-center text-[15px] text-muted-foreground">Nenhum horário neste dia.</p>}
      </div>

      {aberto && <GavetaDoHorario key={props.f.bloco} aberto={aberto} appUser={appUser} db={db} agora={agora} listenersActive={listenersActive} modalities={modalities} podeMover={movivel} onMover={mudarPelaGaveta} onFechar={fecharBloco} />}

      {plano && encaixe && (
        <JanelaDaFicha
          titulo={`Encaixar ${encaixe.nome || 'o lead'}`} sub={tipoVisita(encaixe) ? `Visita na unidade ${encaixe.unidade}` : `Aula experimental de ${encaixe.modalidade}`} assunto={assuntoDe(encaixe)} Icone={CalendarClock}
          botao={cheio ? 'Encaixar assim mesmo' : 'Encaixar'} falta={planoSoltou.passou ? 'Esse horário já passou. Escolha outro.' : ''} voltar="Cancelar" onVoltar={naoConfirmar} onFechar={naoConfirmar} onConfirmar={confirmar}
        >
          <Grupo><Linha nome="Fica"><span className="font-semibold">{plano.quando}</span></Linha></Grupo>
          {!planoSoltou.passou && (cheio ? <div role="alert"><Alerta>{plano.aviso}</Alerta></div> : <p className="px-1 text-[15px]">{plano.ocupa}</p>)}
          <p className="px-1 text-[14px] text-muted-foreground">{tipoVisita(encaixe) ? 'A ficha abre com o Agendar pronto para confirmar.' : 'A ficha abre com o Agendar pronto: falta escolher quem dá a aula e confirmar.'}</p>
        </JanelaDaFicha>
      )}
      {plano && movendo && !encaixe && (
        <JanelaDaFicha
          titulo="Mudar o horário?" sub={`${movendo.nome}. ${tipoVisita(movendo) ? `Visita na unidade ${movendo.unidade}` : `Aula experimental de ${movendo.modalidade}`}`} assunto={assuntoDe(movendo)} Icone={CalendarClock}
          botao={cheio || profs.length ? 'Mudar assim mesmo' : 'Mudar o horário'} falta={planoSoltou.passou ? 'Esse horário já passou. Escolha outro.' : igual ? 'É o mesmo horário de antes.' : ''} salvando={gravando} salvandoTexto="Mudando…"
          voltar="Cancelar" onVoltar={naoConfirmar} onFechar={naoConfirmar} onConfirmar={confirmarMudanca}
        >
          <Grupo>
            <Linha nome="Era"><span className="font-normal text-muted-foreground">{deTexto}</span></Linha>
            <Linha nome="Fica"><span className="font-semibold">{`${diaPorExtenso(planoSoltou.at, agora)}, ${horaDe(planoSoltou.at)}`}</span></Linha>
          </Grupo>
          {!planoSoltou.passou && !igual && (
            <>
              {cheio ? <div role="alert"><Alerta>{plano.aviso}</Alerta></div> : <p className="px-1 text-[15px]">{plano.ocupa}</p>}
              {profs.length > 0 && <Alerta>{profs.map((p) => `${p.nome} já tem a aula experimental de ${p.com} às ${p.hora}.`).join(' ')} Dá para mudar assim mesmo.</Alerta>}
            </>
          )}
          <p className="px-1 text-[14px] text-muted-foreground">{`${tipoVisita(movendo) ? 'A unidade continua a mesma' : 'Os professores continuam os mesmos'}, e a ficha de ${primeiroNome(movendo.nome)} ganha uma anotação com a mudança.`}</p>
        </JanelaDaFicha>
      )}
    </>
  );
}
