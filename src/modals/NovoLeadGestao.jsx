// O Novo lead da STRONIX Gestão: a mesma gaveta passo a passo do Stronilead (AddLeadModal.jsx),
// na mesma ordem, no visual novo (Johnny, 28/12/2026: "eu gosto do visual atual, só atualiza
// daí"). As regras e a gravação são as do useNovoLead; aqui é só o desenho.
import { useEffect, useRef } from 'react';
import { Baby, Check, ChevronRight, ExternalLink, Loader2, LockKeyhole, X } from 'lucide-react';
import { Avatar, AvatarFallback } from '../components/gestao/avatar.jsx';
import { Badge } from '../components/gestao/badge.jsx';
import { Button } from '../components/gestao/button.jsx';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../components/gestao/sheet.jsx';
import { Switch } from '../components/gestao/switch.jsx';
import { CamposDaGestao } from '../components/lancar/CamposDaMatricula.jsx';
import { LeadLink } from '../components/nav/AppLink.jsx';
import { GuardianNameField } from '../components/profile/GuardianLink.jsx';
import { useNovoLead } from '../hooks/useNovoLead.js';
import { HORARIOS } from '../lib/cadastroObrigatorio.js';
import { GUARDIAN_RELATIONSHIPS } from '../lib/guardian.js';
import { getKanbanInitials } from '../lib/kanban.js';
import { STEP_HINT, STEP_TITLE } from '../lib/leadSignupSteps.js';
import { formatCPF, formatPhone } from '../lib/masks.js';
import { cn } from '../lib/utils.js';
import { CampoDaJanela, Pilulas } from '../views/ficha/CamposDaJanela.jsx';
import { linhaDaPessoa, PessoaDaJanela } from '../views/ficha/PessoaDaJanela.jsx';
import { corDaEtapa } from '../views/pipeline/coresDasEtapas.js';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.userAgent);
const TECLAS = isMac ? '⌘↵' : 'Ctrl+Enter';

// Na Gestão a dor se chama objetivo, como na ficha e nas Listas do cadastro.
const TITULO = { ...STEP_TITLE, dor: () => 'Objetivo' };
const DICA = { ...STEP_HINT, dor: 'O que a pessoa quer alcançar?' };

const CAMPO = 'h-12 w-full rounded-[14px] bg-muted px-4 text-[16px] outline-none placeholder:text-muted-foreground focus-visible:anel-foco';
const NOTA = 'text-[14px] leading-5 text-muted-foreground';

// Escolha única em pílulas. `itens` é [{ valor, texto, cor }]. A primeira recebe o foco
// quando o passo abre (ou a marcada, com focoNaMarcada), para o teclado seguir sem mouse.
function Opcoes({ nome, itens, valor, onEscolher, foco = false, focoNaMarcada = false }) {
  return (
    <div role="radiogroup" aria-label={nome} className="flex flex-wrap gap-2">
      {itens.map(({ valor: v, texto = v, cor }, i) => {
        const ligada = valor === v;
        return (
          <button
            key={v} type="button" role="radio" aria-checked={ligada}
            autoFocus={foco ? i === 0 : focoNaMarcada && ligada}
            onClick={() => onEscolher(v)}
            className={cn(
              'inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-left text-[15px] leading-5 outline-none transition-colors focus-visible:anel-foco pointer-coarse:min-h-11',
              ligada ? 'bg-marca/14 dark:bg-foreground/[.12] font-semibold text-marca-texto ring-[1.5px] ring-marca ring-inset' : 'bg-foreground/[.06] hover:bg-foreground/10 dark:bg-foreground/[.11]',
            )}
          >
            {ligada ? <Check aria-hidden="true" className="size-4 shrink-0" strokeWidth={2.4} /> : cor && <span aria-hidden="true" data-assunto={cor} className="size-2 shrink-0 rounded-full bg-assunto" />}
            {texto}
          </button>
        );
      })}
    </div>
  );
}

const Rotulo = ({ children }) => <p className="px-1 pb-2 text-[14px] font-semibold">{children}</p>;

function Bolinha({ estado, n }) {
  return (
    <span className={cn(
      'grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-semibold tabular-nums',
      estado === 'done' ? 'check-pop bg-primary text-primary-foreground' : estado === 'active' ? 'text-marca-texto ring-2 ring-marca ring-inset' : 'bg-foreground/[.06] text-muted-foreground',
    )}>
      {estado === 'done' ? <Check className="size-4" strokeWidth={2.6} aria-hidden="true" /> : n}
    </span>
  );
}

// Trancado mostra só o título, feito vira resumo com Editar, aberto mostra as opções.
// `fixo` é o passo feito que não muda. O `z-10` do passo aberto põe a lista da busca na
// frente dos resumos de baixo (a entrada anima com transform e cria camada).
function Passo({ n, titulo, dica, estado, resumo, onEditar, fixo = null, ultimo, corpo }) {
  const Resumo = fixo ? 'div' : 'button';
  return (
    <div className={cn('relative flex gap-3.5', estado === 'active' && 'z-10')}>
      <div className="flex flex-col items-center">
        <Bolinha estado={estado} n={n} />
        {!ultimo && <div className={cn('conn my-1 w-0.5 flex-1 rounded-full', estado === 'done' ? 'bg-primary' : 'bg-foreground/10')} />}
      </div>
      <div className={cn('min-w-0 flex-1', !ultimo && (estado === 'active' ? 'pb-7' : 'pb-4'))}>
        {estado === 'locked' && <p className="pt-0.5 text-[15px] leading-6 text-muted-foreground">{titulo}</p>}
        {estado === 'done' && (
          <Resumo
            {...(fixo ? {} : { type: 'button', onClick: onEditar })}
            className={cn('sum-in flex min-h-14 w-full items-center justify-between gap-3 rounded-[16px] bg-muted px-4 py-2 text-left', !fixo && 'outline-none hover:bg-foreground/[.07] focus-visible:anel-foco')}
          >
            <span className="min-w-0">
              <span className="block text-[13px] leading-[18px] text-muted-foreground">{titulo}</span>
              <span className={cn('block text-[15px] leading-5 font-semibold', fixo ? '[overflow-wrap:anywhere]' : 'truncate')}>{resumo}</span>
            </span>
            {fixo
              ? <span className="inline-flex shrink-0 items-center gap-1.5 text-[13px] text-muted-foreground"><LockKeyhole className="size-3.5" aria-hidden="true" />{fixo}</span>
              : <span className="shrink-0 text-[14px] font-medium text-marca-texto">Editar</span>}
          </Resumo>
        )}
        {estado === 'active' && (
          <div className="step-reveal scroll-my-3" data-falta="" data-passo="">
            <h3 className="pt-0.5 text-[17px] leading-6 font-semibold">{titulo}</h3>
            <p className={cn(NOTA, 'mb-4')}>{dica}</p>
            {corpo()}
          </div>
        )}
      </div>
    </div>
  );
}

function OQueOSistemaAchou({ numero, duplicate, isMinor, onClose }) {
  if (numero.tipo === 'vazio') return <p className={NOTA}>Digite com o DDD. O sistema confere se a pessoa já tem cadastro.</p>;
  if (numero.tipo === 'curto') return <p className="text-[14px] leading-5 text-atencao-texto">Número incompleto. Inclua o DDD e os 9 dígitos.</p>;
  if (numero.tipo === 'repetido') {
    return (
      <div data-assunto="grave" className="rounded-[16px] bg-tinta p-3.5">
        <p className="text-[14px] font-semibold text-assunto-texto">Esse número já tem cadastro</p>
        <div className="mt-2.5 flex flex-wrap items-center gap-3">
          <Avatar className="size-10"><AvatarFallback className="text-[14px]">{getKanbanInitials(duplicate.name)}</AvatarFallback></Avatar>
          <div className="min-w-[150px] flex-1">
            <p className="text-[15px] leading-5 font-semibold [overflow-wrap:anywhere]">{duplicate.name}</p>
            {numero.onde && <p className="text-[13px] leading-[18px] text-muted-foreground">{numero.onde}</p>}
          </div>
          <Button asChild variant="secondary" size="lg" className="shrink-0 bg-background dark:bg-secondary">
            <LeadLink leadId={duplicate.id} onNavigate={onClose}>Abrir ficha <ExternalLink aria-hidden="true" /></LeadLink>
          </Button>
        </div>
      </div>
    );
  }
  if (numero.tipo === 'conferindo') return <p className={cn(NOTA, 'flex items-center gap-2')}><Loader2 className="size-4 animate-spin" aria-hidden="true" />Conferindo se já existe…</p>;
  if (numero.tipo === 'aviso') return <div className={NOTA}>{numero.linhas.map((linha) => <p key={linha}>{linha}</p>)}</div>;
  return (
    <p className="flex items-start gap-1.5 text-[14px] leading-5 font-medium text-tranquilo-texto">
      <Check className="mt-0.5 size-4 shrink-0" strokeWidth={2.4} aria-hidden="true" />{isMinor ? 'Número do responsável anotado.' : 'Número novo. Ninguém tem esse WhatsApp ainda.'}
    </p>
  );
}

function MaisDetalhes({ n, tags }) {
  const { form, set, pedeNoLead, duplicate, numeroDoAluno } = n;
  const avisoDoNumero = {
    repetido: ['grave', `Já existe: ${duplicate?.name}${duplicate?.consultantName ? `, de ${duplicate.consultantName}` : ''}${duplicate?.status ? ` (${duplicate.status})` : ''}.`],
    'do-responsavel': ['atencao', 'Esse é o telefone do responsável. Se o aluno não tem WhatsApp próprio, deixe em branco.'],
    curto: ['atencao', 'Número incompleto. Inclua o DDD e os 9 dígitos.'],
    aviso: [undefined, n.ownNotice[0]],
  }[numeroDoAluno] || [];
  const nomes = (tags || []).map((t) => t.name);
  return (
    <div className="fade-in mt-5 flex flex-col gap-5">
      {form.isMinor && (
        <div data-falta={['grave', 'atencao'].includes(avisoDoNumero[0]) || undefined}>
          <CampoDaJanela
            nome="WhatsApp do aluno" type="tel" inputMode="numeric" placeholder="(51) 9 0000-0000"
            value={formatPhone(form.whatsapp)} onChange={(e) => set({ whatsapp: formatPhone(e.target.value) })}
            nota={avisoDoNumero[1]} notaCor={avisoDoNumero[0]} aria-invalid={numeroDoAluno === 'repetido' || undefined}
          />
        </div>
      )}
      <div>
        <Rotulo>Etiquetas</Rotulo>
        {nomes.length > 0
          ? <Pilulas nome="Etiquetas" itens={nomes} valor={form.tags} onMudar={n.toggleTag} />
          : <p className={cn(NOTA, 'px-1')}>Nenhuma etiqueta cadastrada.</p>}
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-5" data-falta={n.adultByDate || undefined}>
        {!pedeNoLead('nascimento') && <CampoDaJanela nome="Nascimento" type="date" value={form.birthDate} onChange={(e) => set({ birthDate: e.target.value })} />}
        {!pedeNoLead('cpf') && <CampoDaJanela nome="CPF" inputMode="numeric" placeholder="000.000.000-00" value={form.cpf} onChange={(e) => set({ cpf: formatCPF(e.target.value) })} />}
        {!pedeNoLead('sexo') && (
          <CampoDaJanela nome="Sexo" Como="select" value={form.sexo} onChange={(e) => set({ sexo: e.target.value })}>
            <option value="">Selecione…</option>
            <option value="Feminino">Feminino</option>
            <option value="Masculino">Masculino</option>
            <option value="Outro">Outro</option>
          </CampoDaJanela>
        )}
        {!pedeNoLead('email') && <CampoDaJanela nome="E-mail" type="email" placeholder="nome@exemplo.com" value={form.email} onChange={(e) => set({ email: e.target.value })} />}
      </div>
      {n.adultByDate && <p className="px-1 text-[14px] leading-5 text-atencao-texto">Pela data, já tem 18 anos. Confira a data ou desligue a chave Menor de idade.</p>}
      <CampoDaJanela
        nome="Observação" Como="textarea" rows={2} placeholder="Algo importante para o primeiro atendimento?"
        value={form.observation} onChange={(e) => set({ observation: e.target.value })}
      />
    </div>
  );
}

export function NovoLeadGestao({ onClose, appUser, sources, statuses, tags, db, funnels, selectedFunnelId, onCreated, dores = [] }) {
  const { phoneRef, submitRef, ...n } = useNovoLead({ onClose, appUser, sources, statuses, db, funnels, selectedFunnelId, nomeDaDor: 'objetivo' });
  const { form, set, active, flow, stepDone, confirmStep, onEnter } = n;
  const formRef = useRef(null);
  const titulo = (id) => TITULO[id](form.isMinor);

  // O botão que ainda não pode agir leva ao que falta.
  const irAoQueFalta = () => formRef.current?.querySelector('[data-falta] :is(input, button, select):not(:disabled)')?.focus();

  // O passo que abre perto do rodapé aparece inteiro, sem a pessoa precisar rolar.
  useEffect(() => { formRef.current?.querySelector('[data-passo]')?.scrollIntoView?.({ block: 'nearest' }); }, [active]);

  const continuar = (id, pode, texto = 'Continuar') => (
    <div className="mt-5 flex justify-end">
      <Button type="button" size="lg" variant={n.canSubmit ? 'secondary' : 'default'} aria-disabled={!pode || undefined} onClick={() => (pode ? confirmStep(id, true) : irAoQueFalta())}>{texto}</Button>
    </div>
  );
  const pular = (onClick) => <Button type="button" variant="ghost" className="mt-3 -ml-1 text-muted-foreground" onClick={onClick}>Pular, ainda não sabe</Button>;

  const corpo = {
    contato: () => (
      <>
        <input
          ref={phoneRef} type="tel" inputMode="numeric" autoComplete="off" autoFocus aria-label={titulo('contato')} placeholder="(51) 9 0000-0000"
          value={formatPhone(form.isMinor ? form.guardianPhone : form.whatsapp)}
          onChange={(e) => set(form.isMinor ? { guardianPhone: formatPhone(e.target.value), guardianLeadId: '' } : { whatsapp: formatPhone(e.target.value) })}
          onKeyDown={onEnter('contato', n.contactValid)}
          aria-invalid={n.numero.tipo === 'repetido' || undefined}
          className={cn(CAMPO, 'h-14 rounded-[16px] text-[22px] font-semibold tracking-tight tabular-nums placeholder:font-normal')}
        />
        <div aria-live="polite" className="mt-3 min-h-10 px-1 has-[[data-assunto]]:px-0"><OQueOSistemaAchou numero={n.numero} duplicate={n.duplicate} isMinor={form.isMinor} onClose={onClose} /></div>
        <label className="mt-3 flex min-h-14 cursor-pointer items-center gap-3 rounded-[16px] bg-muted px-4 py-2">
          <Baby aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.8} />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] leading-5">Menor de idade</span>
            <span className="block text-[13px] leading-[18px] text-muted-foreground">Este número é do responsável</span>
          </span>
          <Switch checked={form.isMinor} onCheckedChange={n.setMinor} aria-label="Menor de idade" />
        </label>
        {continuar('contato', n.contactValid)}
      </>
    ),
    nome: () => (
      <>
        <input
          type="text" autoComplete="off" autoFocus aria-label={titulo('nome')} placeholder="Nome completo" className={CAMPO}
          value={form.name} onChange={(e) => set({ name: e.target.value })} onKeyDown={onEnter('nome', n.nameOk)}
        />
        {continuar('nome', n.nameOk)}
      </>
    ),
    responsavel: () => (
      <>
        {form.guardianLeadId ? (
          <div className="flex min-h-14 items-center gap-3 rounded-[16px] bg-muted px-4 py-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] leading-5 font-semibold">{form.guardianName || 'Sem nome'}</span>
              <span className="block truncate text-[13px] leading-[18px] text-muted-foreground tabular-nums">{form.guardianPhone}</span>
            </span>
            <LeadLink leadId={form.guardianLeadId} target="_blank" rel="noopener" className="inline-flex items-center rounded-md text-[14px] font-medium text-marca-texto outline-none hover:underline focus-visible:anel-foco pointer-coarse:min-h-11">Abrir ficha</LeadLink>
            <Button type="button" variant="ghost" size="icon-sm" className="-mr-1.5" aria-label="Desvincular responsável" onClick={() => set({ guardianLeadId: '' })}><X aria-hidden="true" /></Button>
          </div>
        ) : (
          <GuardianNameField
            renderLinha={linhaDaPessoa} db={db} name={form.guardianName} onName={(v) => set({ guardianName: v })} onPick={(fields) => set(fields)}
            renderInput={(p) => (
              <input
                {...p} autoFocus aria-label="Nome do responsável" className={CAMPO}
                onKeyDown={(e) => { p.onKeyDown(e); if (!e.defaultPrevented) onEnter('responsavel', n.guardianNameOk)(e); }}
              />
            )}
          />
        )}
        <div className="mt-5">
          <Rotulo>Parentesco</Rotulo>
          <Opcoes
            nome="Parentesco" itens={GUARDIAN_RELATIONSHIPS.map((r) => ({ valor: r }))} valor={form.guardianRelation}
            onEscolher={(r) => set({ guardianRelation: form.guardianRelation === r ? '' : r })}
          />
        </div>
        {continuar('responsavel', n.guardianNameOk)}
      </>
    ),
    origem: () => ((sources || []).length === 0 ? (
      <>
        <p className={NOTA}>Nenhuma origem cadastrada. O gestor cria em Configurações, nas Listas do cadastro. Dá para cadastrar sem origem.</p>
        {continuar('origem', true, 'Continuar sem origem')}
      </>
    ) : (
      <>
        <Opcoes nome={titulo('origem')} foco itens={sources.map((s) => ({ valor: s.name }))} valor={form.source} onEscolher={n.pickSource} />
        {n.podePular('origem') && !n.isReferral && pular(n.pularOrigem)}
        {n.isReferral && (
          <div className="mt-5">
            <PessoaDaJanela nome="Quem indicou?" db={db} pessoa={n.referrer} onEscolher={n.pickReferrer} soClientes detalhe="Cliente que indicou" ajuda="Só alunos matriculados podem indicar." />
          </div>
        )}
      </>
    )),
    dor: () => (dores.length === 0 ? (
      <>
        <p className={NOTA}>Nenhum objetivo cadastrado. O gestor cria em Configurações, nas Listas do cadastro.</p>
        {n.podePular('objetivo') && continuar('dor', true, 'Continuar sem objetivo')}
      </>
    ) : (
      <>
        <Opcoes nome={titulo('dor')} foco itens={dores.map((d) => ({ valor: d.name }))} valor={form.dor} onEscolher={n.pickDor} />
        {n.podePular('objetivo') && pular(n.pularDor)}
      </>
    )),
    modalidade: () => (
      <>
        <Opcoes nome={titulo('modalidade')} foco itens={n.modalities.map((m) => ({ valor: m.name }))} valor={form.modalidade} onEscolher={n.pickModalidade} />
        {!n.pedeNoLead('modalidade') && pular(() => n.pickModalidade(''))}
      </>
    ),
    horario: () => <Opcoes nome={titulo('horario')} foco itens={HORARIOS.map((h) => ({ valor: h.id, texto: h.nome }))} valor={form.melhorHorario} onEscolher={n.pickHorario} />,
    dados: () => (
      <>
        <CamposDaGestao
          ids={n.pedidos} opcionais={n.pedidos.filter((id) => !n.pedeNoLead(id))} form={form} onChange={set} hoje={n.hoje}
          autoFocus ondeLigarMenor="no primeiro passo"
        />
        {n.faltaNosDados && <p className={cn(NOTA, 'mt-5 text-right')}>{n.faltaNosDados.problema}</p>}
        {continuar('dados', !n.faltaNosDados)}
      </>
    ),
    // Trocar de funil leva a etapa para a primeira dele, e o passo só fecha no
    // clique numa etapa (o funil padrão já vem marcado).
    funil: () => (
      <>
        <Rotulo>Funil</Rotulo>
        {n.pickerFunnels.length === 0
          ? <p className={cn(NOTA, 'px-1')}>Nenhum funil disponível. O gestor cria em Configurações, em Funis e etapas.</p>
          : <Opcoes nome="Funil" itens={n.pickerFunnels.map((f) => ({ valor: f.id, texto: f.name }))} valor={form.funnelId} onEscolher={n.handleFunnel} />}
        <div className="mt-5">
          <Rotulo>Etapa em que entra</Rotulo>
          {n.stageList.length === 0
            ? <p className="px-1 text-[14px] leading-5 text-atencao-texto">Este funil ainda não tem etapas. Escolha outro funil.</p>
            : <Opcoes nome="Etapa" focoNaMarcada itens={n.stageList.map((s, i) => ({ valor: s.name, cor: corDaEtapa(i) }))} valor={form.status} onEscolher={n.pickEtapa} />}
        </div>
      </>
    ),
  };

  return (
    <Sheet open onOpenChange={(o) => { if (!o) n.requestClose(); }}>
      <SheetContent
        onOpenAutoFocus={(e) => { e.preventDefault(); phoneRef.current?.focus(); }}
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[480px]"
      >
        {n.saved ? (
          <Comprovante
            n={n}
            onVer={() => { if (n.createdId && onCreated) onCreated(n.createdId); onClose(); }}
          />
        ) : (
          <form ref={formRef} onSubmit={n.handleSubmit} onKeyDown={n.onFormKeyDown} autoComplete="off" inert={n.askDiscard} className="flex min-h-0 flex-1 flex-col">
            <div className="shrink-0 px-5 pt-5 pb-3 sm:px-6">
              <SheetTitle className="pr-12 text-[22px] leading-7 font-bold tracking-tight">Novo lead</SheetTitle>
              <SheetDescription className="mt-0.5 text-[15px] leading-5">Cada passo libera o próximo.</SheetDescription>
              <div className="mt-4 flex gap-1.5" aria-hidden="true">
                {flow.map((id) => <span key={id} className={cn('h-1 flex-1 rounded-full transition-colors duration-300', stepDone[id] ? 'bg-primary' : id === active ? 'bg-marca/45' : 'bg-foreground/10')} />)}
              </div>
            </div>
            <p className="sr-only" aria-live="polite">{active ? `Passo ${n.stepNumber} de ${flow.length}: ${titulo(active)}.` : 'Todos os passos feitos.'}</p>

            <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-3 pb-8 sm:px-6">
              {flow.map((id, i) => (
                <Passo
                  key={id} n={i + 1} estado={n.stepState(id)} ultimo={i === flow.length - 1} titulo={titulo(id)} dica={DICA[id]}
                  resumo={stepDone[id] ? n.summaryOf[id]() : ''} fixo={id === 'funil' && n.isReferral ? 'Fixo na indicação' : null}
                  onEditar={() => n.setEditing(id)} corpo={corpo[id]}
                />
              ))}
              <div className="mt-7 border-t pt-3">
                <button
                  type="button" aria-expanded={n.moreOpen} onClick={() => n.setMore((m) => !m)}
                  className="flex min-h-12 w-full items-center gap-3 rounded-xl px-1 text-left outline-none focus-visible:anel-foco"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] leading-5 font-semibold">Mais detalhes</span>
                    <span className="block text-[13px] leading-[18px] text-muted-foreground first-letter:uppercase">{n.maisDetalhes}</span>
                  </span>
                  <ChevronRight aria-hidden="true" className={cn('size-5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', n.moreOpen && 'rotate-90')} />
                </button>
                {n.moreOpen && <MaisDetalhes n={n} tags={tags} />}
              </div>
            </div>

            <footer className="flex shrink-0 items-center justify-between gap-4 border-t bg-popover px-5 pt-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:px-6">
              <p role="status" className={cn('min-w-0 text-[14px] leading-5', n.statusLine.tone === 'bad' ? 'text-grave-texto' : n.statusLine.tone === 'ok' ? 'text-tranquilo-texto' : 'text-muted-foreground')}>{n.statusLine.text}</p>
              {/* Só é botão de envio quando dá para enviar: o Enter num campo opcional não faz nada antes disso. */}
              <Button
                ref={submitRef} type={n.canSubmit ? 'submit' : 'button'} size="lg" className="shrink-0 px-5"
                // Um botão laranja por vez: antes de dar para enviar, é o Continuar do passo.
                variant={n.canSubmit ? 'default' : 'secondary'}
                aria-disabled={!n.canSubmit || n.loading || undefined} onClick={n.canSubmit ? undefined : irAoQueFalta}
              >
                {n.loading ? <><Loader2 className="animate-spin" aria-hidden="true" />Salvando…</> : <>Cadastrar lead {n.canSubmit && <kbd className="font-sans text-[13px] font-normal opacity-80 max-sm:hidden pointer-coarse:hidden">{TECLAS}</kbd>}</>}
              </Button>
            </footer>
          </form>
        )}

        {n.askDiscard && (
          <div role="alertdialog" aria-labelledby="descartar-titulo" aria-describedby="descartar-texto" className="absolute inset-0 z-30 grid place-items-center bg-popover/80 px-5 backdrop-blur-sm sm:px-6">
            <div className="w-full rounded-[22px] border bg-popover p-5 shadow-xl">
              <h3 id="descartar-titulo" className="text-[18px] leading-6 font-semibold">Descartar este cadastro?</h3>
              <p id="descartar-texto" className="mt-1 text-[15px] leading-5 text-muted-foreground">O que você já preencheu vai ser perdido.</p>
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <Button type="button" size="lg" variant="destructive" onClick={onClose}>Descartar</Button>
                <Button type="button" size="lg" autoFocus onClick={n.dismissDiscard}>Continuar cadastrando</Button>
              </div>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

// O que foi gravado, linha a linha: é assim que a pessoa confere o destino do lead sem
// reabrir o formulário. Mesma forma da gaveta, com os botões no mesmo lugar.
function Comprovante({ n, onVer }) {
  const { form, summaryOf } = n;
  const linhas = [
    ['Entra em', `${n.funnel?.name || 'Sem funil'} › ${form.status}`],
    ['Origem', summaryOf.origem()],
    ['Objetivo', summaryOf.dor()],
    form.modalidade && ['Modalidade', form.modalidade],
    form.isMinor && ['Responsável', summaryOf.responsavel()],
    form.tags.length > 0 && ['Etiquetas', <span key="etiquetas" className="flex flex-wrap gap-1.5">{form.tags.map((t) => <Badge key={t} variant="secondary" className="bg-foreground/[.08] text-[13px]">{t}</Badge>)}</span>],
    ['Consultor', 'Você'],
  ].filter(Boolean);
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-5 pb-8 sm:px-6">
        <SheetTitle className="flex min-h-7 items-center gap-2 pr-12 text-[15px] font-semibold text-tranquilo-texto">
          <span aria-hidden="true" className="check-pop grid size-6 place-items-center rounded-full bg-tranquilo text-white"><Check className="size-4" strokeWidth={2.8} /></span>
          Lead cadastrado
        </SheetTitle>
        <SheetDescription className="sr-only">O lead foi cadastrado no funil.</SheetDescription>
        <div className="mt-7 flex items-center gap-4">
          <Avatar className="size-14"><AvatarFallback className="text-[19px]">{getKanbanInitials(form.name)}</AvatarFallback></Avatar>
          <div className="min-w-0">
            <h3 className="text-[22px] leading-7 font-bold tracking-tight [overflow-wrap:anywhere]">{form.name.trim()}</h3>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] text-muted-foreground tabular-nums">
              {formatPhone(form.isMinor ? form.guardianPhone : form.whatsapp)}
              {form.isMinor && <Badge variant="secondary" className="text-[13px]">Menor de idade</Badge>}
            </p>
          </div>
        </div>
        <dl className="mt-7 divide-y divide-border rounded-[20px] bg-muted px-4">
          {linhas.map(([nome, valor]) => (
            <div key={nome} className="grid min-h-12 grid-cols-[96px_minmax(0,1fr)] items-center gap-3 py-2.5 text-[15px] leading-5">
              <dt className="text-muted-foreground">{nome}</dt>
              <dd className="min-w-0 font-medium [overflow-wrap:anywhere]">{valor}</dd>
            </div>
          ))}
        </dl>
      </div>
      <footer className="flex shrink-0 justify-end gap-2 border-t bg-popover px-5 pt-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:px-6">
        <Button type="button" size="lg" variant="secondary" className="max-sm:flex-1" onClick={onVer}>Ver ficha</Button>
        <Button type="button" size="lg" className="max-sm:flex-1" autoFocus onClick={n.reset}>Cadastrar outro</Button>
      </footer>
    </>
  );
}
