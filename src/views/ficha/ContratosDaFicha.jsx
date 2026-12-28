// A aba Contratos da ficha na STRONIX Gestão: o freepass que corre, o contrato
// em uso com a vigência e os dados à vista, o próximo e os anteriores. As
// regras são as do Stronilead (useContratosDaFicha); aqui é só o desenho. A cor
// do quadro é a mesma do quadro Contrato, no topo da ficha.
import { useId, useState } from 'react';
import {
  ArrowRightLeft, Ban, CalendarClock, CalendarPlus, CalendarX2, ChevronDown, Ellipsis, FileSignature, PauseCircle, Pencil, PlayCircle, Undo2,
} from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { AssinaturaDialog } from '../../components/profile/contracts/AssinaturaDialog.jsx';
import { useContratosDaFicha } from '../../hooks/useContratosDaFicha.js';
import { adicionalTexto } from '../../lib/adicionais.js';
import { AULA_STATUS } from '../../lib/aulas.js';
import { CONTRACT_ORIGIN, HISTORY_STATUS, HISTORY_STATUS_LABEL } from '../../lib/contractHistory.js';
import { CONTRACT_STATUS, CONTRACT_STATUS_LABEL } from '../../lib/contracts.js';
import { comoTerminou, fimDoAnterior, fmtDia, fraseDaVigencia, origemDoContrato } from '../../lib/contratoNaFicha.js';
import { calendarDaysBetween, getSafeDateOrNull } from '../../lib/dates.js';
import { fmtBRL } from '../../lib/format.js';
import { aulasDoFreepass, aulaText, elapsedPct, progressOf } from '../../lib/freepassNaFicha.js';
import { cn } from '../../lib/utils.js';
import { MenuDaFicha, Titulo, Vazio } from './PartesDaFicha.jsx';

const COR = {
  [CONTRACT_STATUS.AGENDADO]: { quadro: 'azul', selo: 'azul' },
  [CONTRACT_STATUS.ATIVO]: { quadro: 'azul', selo: 'tranquilo' },
  [CONTRACT_STATUS.A_VENCER]: { quadro: 'laranja', selo: 'atencao' },
  [CONTRACT_STATUS.TRANCADO]: { quadro: 'atencao', selo: 'atencao' },
  [CONTRACT_STATUS.VENCIDO]: { quadro: 'neutro', selo: 'neutro' },
  [CONTRACT_STATUS.CANCELADO]: { quadro: 'neutro', selo: 'grave' },
};
const ITEM = {
  corrigir: ['Corrigir contrato', Pencil],
  trancar: ['Trancar', PauseCircle],
  reativar: ['Reativar', PlayCircle],
  mudarVolta: ['Mudar a volta', CalendarClock],
  desfazer: ['Desfazer trancamento', Undo2],
  transferir: ['Transferir', ArrowRightLeft],
  darDias: ['Mudar validade', CalendarPlus],
  assinatura: ['Assinatura', FileSignature],
  cancelar: ['Cancelar contrato', Ban],
};
const LISTA = 'mt-2 divide-y divide-border border-y';
const TOQUE = 'pointer-coarse:min-h-11';
const plural = (n, um, mais) => `${n} ${n === 1 ? um : mais}`;
const semQuebra = (t) => (typeof t === 'string' ? t.replaceAll('R$ ', 'R$\u00a0') : t);

const Selo = ({ assunto, children }) => (
  <span data-assunto={assunto} className="inline-flex h-7 shrink-0 items-center rounded-full bg-tinta-forte px-3 text-[14px] font-semibold text-assunto-texto">{children}</span>
);

function Fato({ nome, apoio, tom, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-muted-foreground">{nome}</dt>
      <dd className="mt-0.5 text-[15px] leading-snug font-medium tabular-nums [overflow-wrap:anywhere]">{semQuebra(children)}</dd>
      {apoio && <dd className={cn('text-[13px] leading-snug [overflow-wrap:anywhere]', tom || 'text-muted-foreground')}>{semQuebra(apoio)}</dd>}
    </div>
  );
}

// `itens`: [{ id, nome?, acao }]. O Cancelar fica no grupo de baixo, em vermelho.
function MenuDoContrato({ itens, rotulo, loading }) {
  const item = ({ id, nome, acao }) => ({ id, nome: nome || ITEM[id][0], Icone: ITEM[id][1], acao, janela: true, perigo: id === 'cancelar' });
  return (
    <MenuDaFicha
      gatilho={<Button size="icon-lg" variant="ghost" className={cn('shrink-0 pointer-coarse:size-11')} aria-label={rotulo} disabled={loading}><Ellipsis /></Button>}
      grupos={[{ itens: itens.filter((i) => i.id !== 'cancelar').map(item) }, { itens: itens.filter((i) => i.id === 'cancelar').map(item) }]}
    />
  );
}

// ── O freepass que corre ───────────────────────────────────────────────────
const AULA = {
  [AULA_STATUS.AGENDADA]: ['Agendada', 'azul'],
  [AULA_STATUS.ATTENDED]: ['Compareceu', 'tranquilo'],
  [AULA_STATUS.NO_SHOW]: ['Não veio', 'grave'],
  [AULA_STATUS.CANCELLED]: ['Cancelada', 'neutro'],
};

function Freepass({ freepass, now, aulas, loading, onEnd, onRemarcar, onAgendar }) {
  const { main, sub } = progressOf(freepass, now);
  const { rows, vagas, takenBut } = aulasDoFreepass(freepass, aulas);
  return (
    <section data-assunto="ciano" className="@container rounded-3xl bg-tinta p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <Titulo className="[overflow-wrap:anywhere]">{freepass.typeName}</Titulo>
            <Selo assunto="ciano">Freepass</Selo>
          </div>
          <p className="mt-0.5 text-[14px] text-muted-foreground">{freepass.modalidadeName}</p>
        </div>
        {onEnd && <Button size="lg" variant="secondary" className={TOQUE} onClick={() => onEnd(freepass)} disabled={loading}>Encerrar freepass</Button>}
      </div>
      <div className="mt-5 h-2 overflow-hidden rounded-full bg-foreground/10" aria-hidden="true">
        <div className="h-full rounded-full bg-assunto" style={{ width: `${elapsedPct(freepass, now)}%` }} />
      </div>
      <p className="mt-2 flex flex-wrap justify-between gap-x-4 text-[14px] tabular-nums"><span className="font-semibold">{main}</span><span className="text-muted-foreground">{sub}</span></p>
      {(rows.length > 0 || vagas.length > 0) && (
        <ul aria-label={`Aulas do freepass ${freepass.typeName}`} className="mt-4 divide-y divide-border border-t">
          {rows.map(({ a, number }) => {
            const [rotulo, assunto] = AULA[a.status] || AULA[AULA_STATUS.AGENDADA];
            const remarca = onRemarcar && a.status === AULA_STATUS.AGENDADA;
            return (
              <li key={a.id} className="flex min-h-14 items-center gap-3 py-2">
                <span className={cn('min-w-0 flex-1 text-[15px] tabular-nums', !number && 'text-muted-foreground line-through')}>
                  {number && <span className="font-medium">Aula {number}, </span>}{aulaText(a)}
                </span>
                <span data-assunto={assunto} className="shrink-0 text-[14px] font-medium text-assunto-texto">{rotulo}</span>
                {remarca && (
                  <Button variant="secondary" className={cn('shrink-0', TOQUE)} onClick={() => onRemarcar(a, { number, taken: takenBut(a.id) })} disabled={loading} aria-label={`Remarcar a aula ${number}`}>Remarcar</Button>
                )}
              </li>
            );
          })}
          {vagas.map((number) => (
            <li key={`vaga-${number}`} className="flex min-h-14 items-center gap-3 py-2">
              <span className="min-w-0 flex-1 text-[15px]"><span className="font-medium">Aula {number}, </span>ainda sem dia</span>
              {onAgendar
                ? <Button className={cn('shrink-0', TOQUE)} onClick={() => onAgendar(freepass)} disabled={loading}>Agendar<span className="sr-only"> a aula {number}</span></Button>
                : <span data-assunto="atencao" className="shrink-0 text-[14px] font-medium text-assunto-texto">A agendar</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ── O contrato em destaque ─────────────────────────────────────────────────
const descontoDe = (f) => ({
  texto: f.discount > 0.005 ? fmtBRL(f.discount) : 'Sem desconto',
  apoio: f.discount > 0.005 ? [f.discountReason, f.listValue > 0 && `tabela ${fmtBRL(f.listValue)}`].filter(Boolean).join(', ') : null,
});
const valorDe = (f) => ({
  texto: f.origin?.kind === CONTRACT_ORIGIN.TRANSFERENCIA ? 'Sem valor' : f.value != null ? fmtBRL(f.value) : '—',
  apoio: f.monthly != null ? `${fmtBRL(f.monthly)} por mês` : null,
});

// Uma faixa curta com o que está marcado para acontecer com o contrato.
function Faixa({ assunto, Icone, texto, acao }) {
  return (
    <div data-assunto={assunto} className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-tinta-forte py-2 pr-2 pl-4">
      <Icone className="size-[18px] shrink-0 text-assunto-texto" aria-hidden="true" />
      <p className="min-w-0 flex-1 py-1 text-[14px] leading-snug tabular-nums">{texto}</p>
      {acao}
    </div>
  );
}

function Destaque({ destaque, lead, isReadOnly, loading, freepassesLoading, onRenew, onEditContract, onContractAction, onActivate, onEnroll, onLaunchFreepass }) {
  const {
    hero, status, hasNext, closed, vigencia, facts, missed, assinatura, modalidades, pagamento, trancamento, countdown, actions, aviso,
    marcado, podeDesmarcar, encerra, podeDesfazerFim,
  } = destaque;
  const transferido = status === CONTRACT_STATUS.CANCELADO && Boolean(hero?.transferidoPara);
  const cor = COR[status] || COR[CONTRACT_STATUS.ATIVO];
  const [selo, corDoSelo] = hasNext ? [HISTORY_STATUS_LABEL[HISTORY_STATUS.EM_USO], 'tranquilo']
    : transferido ? [HISTORY_STATUS_LABEL[HISTORY_STATUS.TRANSFERIDO], 'neutro'] : [CONTRACT_STATUS_LABEL[status], cor.selo];
  const pct = vigencia?.elapsedPct ?? 0;
  const { frase, apoio } = fraseDaVigencia({ contrato: hero, status, facts, countdown, pct });
  const fimRotulo = status === CONTRACT_STATUS.VENCIDO ? 'Venceu' : status === CONTRACT_STATUS.CANCELADO ? 'Iria até' : 'Vence';
  const origem = origemDoContrato(facts.origin);
  const valor = valorDe(facts), desconto = descontoDe(facts);
  const menu = [
    ...actions.actions.map((id) => ({ id, acao: id === 'corrigir' ? () => onEditContract(hero) : () => onContractAction(id, hero) })),
    ...(assinatura ? [{ id: 'assinatura', acao: assinatura.onAbrir }] : []),
  ];
  const principal = {
    renovar: ['Renovar contrato', onRenew],
    reativar: [hero?.voltaDia ? 'Reativar agora' : 'Reativar', () => onContractAction('reativar', hero)],
    ativar: ['Ativar agora', () => onActivate(hero)],
  }[actions.primary];
  const rodape = missed || (closed && !transferido && status !== CONTRACT_STATUS.CANCELADO ? 'O cliente conta como inativo até renovar.' : null)
    || (transferido ? 'Os dias que restavam foram para outra pessoa.' : closed ? `Interrompido a ${pct}% da vigência.` : null);

  return (
    <section data-assunto={cor.quadro} data-slot="contrato-destaque" className="@container rounded-3xl bg-tinta p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <Titulo className="text-[20px] [overflow-wrap:anywhere]">{facts.planName || 'Plano'}</Titulo>
            <Selo assunto={corDoSelo}>{selo}</Selo>
          </div>
          <p className="mt-1 text-[14px] text-muted-foreground tabular-nums">{facts.months ? `${plural(facts.months, 'mês', 'meses')}, ` : ''}contrato {facts.shortId}</p>
          {facts.adicionais?.map((l) => <p key={l.id} className="mt-0.5 text-[14px] text-muted-foreground [overflow-wrap:anywhere]">{semQuebra(`Adicional: ${adicionalTexto(l)}`)}</p>)}
        </div>
        {!isReadOnly && (
          <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
            {closed ? (
              <>
                {onEnroll && <Button size="lg" className={cn('max-sm:flex-1', TOQUE)} onClick={onEnroll} disabled={loading}>Nova matrícula</Button>}
                {onLaunchFreepass && <Button size="lg" variant="secondary" className={cn('max-sm:flex-1', TOQUE)} onClick={onLaunchFreepass} disabled={loading || freepassesLoading}>Lançar freepass</Button>}
                {actions.actions.length > 0 && <MenuDoContrato itens={menu} rotulo="Mais ações do contrato" loading={loading} />}
              </>
            ) : (
              <>
                {principal && <Button size="lg" className={cn('max-sm:flex-1', TOQUE)} onClick={principal[1]} disabled={loading}>{principal[0]}</Button>}
                <MenuDoContrato itens={menu} rotulo="Mais ações do contrato" loading={loading} />
              </>
            )}
          </div>
        )}
      </div>

      <div className="mt-6">
        <p className="flex flex-wrap items-baseline gap-x-3 tabular-nums">
          <span className="text-[28px] leading-tight font-semibold tracking-tight">{frase}</span>
          {apoio && <span className="text-[14px] text-muted-foreground">{apoio}</span>}
        </p>
        {aviso?.alerta && <p className="mt-1 text-[14px] font-medium text-atencao-texto">{aviso.texto}</p>}
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-foreground/10" aria-hidden="true">
          <div className="h-full rounded-full bg-assunto" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2 flex flex-wrap justify-between gap-x-4 text-[13px] text-muted-foreground tabular-nums">
          <span>Início {fmtDia(facts.start)}</span><span>{fimRotulo} {fmtDia(hero.endsAt)}</span>
        </p>
      </div>

      {marcado && (
        <Faixa
          assunto="atencao" Icone={PauseCircle} texto={marcado.texto}
          acao={!isReadOnly && podeDesmarcar && <Button variant="ghost" className={TOQUE} onClick={() => onContractAction('desmarcar', hero)} disabled={loading}>Desmarcar</Button>}
        />
      )}
      {encerra && (
        <Faixa
          assunto="atencao" Icone={CalendarX2} texto={encerra}
          acao={!isReadOnly && podeDesfazerFim && <Button variant="ghost" className={TOQUE} onClick={() => onContractAction('desfazerSaida', hero)} disabled={loading}>Desfazer</Button>}
        />
      )}
      {rodape && <p className={cn('mt-5 text-[14px]', missed ? 'font-medium text-atencao-texto' : 'text-muted-foreground')}>{rodape}</p>}

      <dl className="mt-7 grid grid-cols-1 gap-x-5 gap-y-6 @2xs:grid-cols-2 @2xl:grid-cols-4">
        <Fato nome="Valor do contrato" apoio={valor.apoio}>{valor.texto}</Fato>
        <Fato nome="Desconto" apoio={desconto.apoio}>{desconto.texto}</Fato>
        {pagamento && <Fato nome="Pagamento" apoio={pagamento.apoio} tom={pagamento.alerta && 'font-medium text-grave-texto'}>{pagamento.texto}</Fato>}
        {assinatura && (
          <Fato nome="Assinatura" tom="font-medium text-atencao-texto" apoio={assinatura.selo?.mudou ? 'o contrato mudou depois' : assinatura.selo?.pendenteNovo ? 'versão nova esperando' : null}>
            <button
              type="button" onClick={assinatura.onAbrir}
              className={cn('relative rounded text-left underline decoration-foreground/25 underline-offset-4 outline-none after:absolute after:-inset-2.5 hover:decoration-current focus-visible:anel-foco', assinatura.selo?.tom === 'ok' ? 'text-tranquilo-texto' : 'text-atencao-texto')}
            >
              {assinatura.selo?.texto || 'Não enviado'}
            </button>
          </Fato>
        )}
        {modalidades && <Fato nome="Modalidades" apoio={modalidades.semana}>{modalidades.nomes}</Fato>}
        {trancamento && <Fato nome="Trancamento" apoio={trancamento.apoio}>{trancamento.texto}</Fato>}
        <Fato nome="Origem" apoio={origem.apoio}>{origem.texto}</Fato>
        <Fato nome="Fechado por" apoio={facts.closedAt ? `em ${fmtDia(facts.closedAt)}` : null}>{facts.closedBy || lead.consultantName || 'Não informado'}</Fato>
      </dl>
    </section>
  );
}

// ── O próximo contrato ─────────────────────────────────────────────────────
function Proximo({ proximo, now, pode, isReadOnly, loading, onActivate, onEditContract, onContractAction }) {
  const { next, facts, joinText, canUndo, assinatura } = proximo;
  const inicio = getSafeDateOrNull(next.startsAt);
  const faltam = inicio ? Math.max(0, calendarDaysBetween(now, inicio) || 0) : 0;
  const menu = [
    pode.corrigir !== false && { id: 'corrigir', acao: () => onEditContract(next) },
    pode.darDias && { id: 'darDias', acao: () => onContractAction('darDias', next) },
    assinatura && { id: 'assinatura', acao: assinatura.onAbrir },
    pode.cancelar !== false && { id: 'cancelar', nome: canUndo ? 'Cancelar renovação' : null, acao: () => onContractAction('cancelar', next) },
  ].filter(Boolean);
  return (
    <section data-assunto="roxo" data-slot="proximo-contrato" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 rounded-3xl bg-tinta p-5 sm:px-7">
      <div className="min-w-0 flex-[1_1_20rem]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Titulo className="[overflow-wrap:anywhere]">{facts.planName || 'Plano'}</Titulo>
          <Selo assunto="roxo">Próximo</Selo>
          {assinatura?.selo && (
            <button type="button" onClick={assinatura.onAbrir} className={cn('relative rounded text-[14px] font-medium underline decoration-foreground/25 underline-offset-4 outline-none after:absolute after:-inset-2.5 hover:decoration-current focus-visible:anel-foco', assinatura.selo.tom === 'ok' ? 'text-tranquilo-texto' : 'text-atencao-texto')}>
              {assinatura.selo.texto}{assinatura.selo.mudou ? ', o contrato mudou' : assinatura.selo.pendenteNovo ? ', versão nova esperando' : ''}
            </button>
          )}
        </div>
        <p className="mt-1 text-[15px] leading-snug tabular-nums">Começa em {fmtDia(inicio)}, daqui a {plural(faltam, 'dia', 'dias')}, e vai até {fmtDia(next.endsAt)}.</p>
        <p className="mt-0.5 text-[14px] text-muted-foreground tabular-nums">
          {semQuebra(`${facts.value != null ? fmtBRL(facts.value) : 'Sem valor'}${facts.monthly != null ? `, ${fmtBRL(facts.monthly)} por mês` : ''}.`)}
          {joinText && ` ${joinText.charAt(0).toLocaleUpperCase('pt-BR')}${joinText.slice(1)}`}
        </p>
      </div>
      {!isReadOnly && (
        <div className="flex items-center gap-2 max-sm:w-full">
          {pode.corrigir !== false && <Button size="lg" variant="secondary" className={cn('max-sm:flex-1', TOQUE)} onClick={() => onActivate(next)} disabled={loading}>Ativar agora</Button>}
          <MenuDoContrato itens={menu} rotulo="Mais ações do próximo contrato" loading={loading} />
        </div>
      )}
    </section>
  );
}

// ── Os anteriores ──────────────────────────────────────────────────────────
const pausa = (p) => `${p.to ? `${fmtDia(p.from)} a ${fmtDia(p.to)}` : `desde ${fmtDia(p.from)}`}${p.fromImport ? ' (da importação)' : p.reconstructed ? ' (refeito pelo total de dias)' : ''}`;

function Anterior({ f, comTrancamento }) {
  const [aberta, setAberta] = useState(false);
  const painel = useId();
  const fim = comoTerminou(f), origem = origemDoContrato(f.origin), valor = valorDe(f), desconto = descontoDe(f);
  return (
    <li className="@container">
      <h3>
        <button type="button" onClick={() => setAberta((v) => !v)} aria-expanded={aberta} aria-controls={painel} className="flex min-h-14 w-full items-center gap-3 rounded-lg py-3 text-left outline-none focus-visible:anel-foco">
          <span className="flex min-w-0 flex-1 flex-col gap-x-4 @md:flex-row @md:items-baseline @md:justify-between">
            <span className="text-[15px] font-medium [overflow-wrap:anywhere]">{f.planName || 'Contrato'}</span>
            <span className="shrink-0 text-[14px] text-muted-foreground tabular-nums">{fimDoAnterior(f)}</span>
          </span>
          <ChevronDown className={cn('size-5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', aberta && 'rotate-180')} aria-hidden="true" />
        </button>
      </h3>
      {aberta && (
        <div id={painel} className="pt-1 pb-6">
          {f.adicionais?.map((l) => <p key={l.id} className="mb-4 text-[14px] text-muted-foreground">{semQuebra(`Adicional: ${adicionalTexto(l)}`)}</p>)}
          <dl className="grid grid-cols-1 gap-x-5 gap-y-5 @2xs:grid-cols-2 @2xl:grid-cols-4">
            <Fato nome="Valor" apoio={valor.apoio}>{valor.texto}</Fato>
            <Fato nome="Desconto" apoio={desconto.apoio}>{desconto.texto}</Fato>
            <Fato nome="Início">{fmtDia(f.start)}</Fato>
            <Fato nome="Fim previsto" apoio={f.months ? plural(f.months, 'mês', 'meses') : null}>{fmtDia(f.plannedEnd)}</Fato>
            {fim && <Fato nome="Como terminou" apoio={[fim.apoio, f.cancelNote].filter(Boolean).join('. ') || null}>{fim.texto}</Fato>}
            {comTrancamento && (
              <Fato nome="Trancamento" apoio={f.pauses.length ? f.pauses.map(pausa).join('; ') : null}>
                {f.pauseCount ? `${plural(f.pausedDays, 'dia', 'dias')}, ${plural(f.pauseCount, 'vez', 'vezes')}` : 'Nunca trancou'}
              </Fato>
            )}
            <Fato nome="Origem" apoio={origem.apoio}>{origem.texto}</Fato>
            <Fato nome="Fechado por" apoio={f.closedAt ? `em ${fmtDia(f.closedAt)}` : null}>{f.closedBy || 'Não informado'}</Fato>
          </dl>
          <p className="mt-4 text-[13px] text-muted-foreground">
            Contrato {f.shortId}.{f.lockedAtRenewalStart ? ' Estava trancado quando a renovação começou e voltou a correr junto com ela.' : ''}
          </p>
        </div>
      )}
    </li>
  );
}

// ── Sem contrato ───────────────────────────────────────────────────────────
// O lead lança o freepass aqui e se matricula pelo Marcar venda, no alto da
// ficha. O cliente sem contrato não tem Marcar venda, então matricula aqui.
function SemContrato({ firstName, isClient, freepassOn, experimentando, perdido, lancar, matricular, loading }) {
  const freepass = freepassOn && !isClient;
  const texto = freepass && perdido ? `${firstName} está em Perda. Reative o lead no alto da ficha para lançar o freepass.`
    : freepass && experimentando ? `${firstName} está experimentando a academia. A matrícula é pelo Marcar venda, no alto da ficha.`
      : freepass ? `Quando ${firstName} aceitar experimentar a academia, lance o freepass aqui. A matrícula é pelo Marcar venda, no alto da ficha.`
        : `Quando ${firstName} fechar um plano, o contrato aparece aqui.`;
  return (
    <Vazio titulo="Ainda sem contrato" texto={texto}>
      {freepass
        ? lancar && !perdido && <Button size="lg" variant={experimentando ? 'secondary' : 'default'} className={TOQUE} onClick={lancar} disabled={loading}>{experimentando ? 'Lançar outro freepass' : 'Lançar freepass'}</Button>
        : matricular && <Button size="lg" className={TOQUE} onClick={matricular} disabled={loading}>Matricular agora</Button>}
    </Vazio>
  );
}

export function ContratosDaFicha({
  lead, leadContracts, firstName, isReadOnly, loading, contractThresholdDays, renewalCheckpoints,
  onEnroll, onRenew, onEditContract, onContractAction, onActivate, pode = {},
  isClient, freepasses = [], freepassesLoading = false, freepassOn = false, canFreepass = false, onLaunchFreepass, onEndFreepass,
  leadAulas = [], canSchedule = false, onRemarcarAula, onAgendarAula, db = null, appUser = null, titulos = null,
}) {
  const { now, running, hasContract, destaque, proximo, rows, assinaturaAberta } = useContratosDaFicha({
    lead, leadContracts, contractThresholdDays, renewalCheckpoints, pode, isReadOnly, freepasses, freepassOn, titulos,
  });
  const matricular = !isReadOnly && pode.vender !== false ? onEnroll : null;
  const lancar = !isReadOnly && freepassOn && canFreepass ? onLaunchFreepass : null;
  const acoes = { isReadOnly, loading, onEditContract, onContractAction, onActivate };

  return (
    <div className="flex flex-col gap-3">
      {running.map((fp) => (
        <Freepass
          key={fp.id} freepass={fp} now={now} loading={loading} aulas={leadAulas.filter((r) => r.freepassId === fp.id)}
          onEnd={canFreepass && !isReadOnly ? onEndFreepass : null} onRemarcar={canSchedule ? onRemarcarAula : null} onAgendar={canSchedule ? onAgendarAula : null}
        />
      ))}
      {hasContract ? (
        <Destaque destaque={destaque} lead={lead} freepassesLoading={freepassesLoading} onRenew={onRenew} onEnroll={matricular} onLaunchFreepass={lancar} {...acoes} />
      ) : (
        <SemContrato
          firstName={firstName} isClient={isClient} freepassOn={freepassOn} experimentando={running.length > 0} perdido={lead.status === 'Perda'}
          lancar={lancar} matricular={matricular} loading={loading || freepassesLoading}
        />
      )}
      {proximo && <Proximo proximo={proximo} now={now} pode={pode} {...acoes} />}
      {(rows.length > 0 || hasContract) && (
        <section className="mt-6">
          <Titulo>Contratos anteriores</Titulo>
          {rows.length > 0
            ? <ul className={LISTA}>{rows.map((f) => <Anterior key={f.id} f={f} comTrancamento={freepassOn || rows.some((r) => r.pauseCount > 0 || r.pauses?.length > 0)} />)}</ul>
            : <p className="mt-1 text-[15px] text-muted-foreground">Este é o primeiro contrato de {firstName}.</p>}
        </section>
      )}
      {assinaturaAberta && <AssinaturaDialog key={assinaturaAberta.contrato.id} db={db} appUser={appUser} {...assinaturaAberta} />}
    </div>
  );
}
