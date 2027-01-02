import { useEffect, useRef, useState } from 'react';
import { useAssunto } from '../../../components/layout/cascaDaGestao.js';
import { Check, X } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { RadioGroup, RadioGroupOption } from '@/components/ui/radio-group';
import { cn } from '@/lib/utils';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { FUNCAO_TEXTO, TRATAMENTOS, VINCULOS, dataBR, nomeLimpo, vinculoTexto } from '../../../lib/equipe/ficha.js';
import { faltaNoPasso, formVazio, funcaoDoPerfil, modosDeAcesso, passosDe, perguntaDaAula, soCadastro } from '../../../lib/equipe/cadastro.js';
import { SOBRE_A_META } from '../../../lib/perfisTela.js';
import { usePerfis } from '../../../hooks/usePerfis.js';
import { isGestor } from '../../../lib/acesso.js';
import { criarPessoa } from '../../../lib/equipe/equipeWrites.js';
import { Fld } from '../../../components/profile/cadastro/CadastroForms.jsx';
import { FIELD_INPUT, SettingsBtn } from '../settingsBits.jsx';
import { PassoAcesso, ResultadoAcesso } from './PassoAcesso.jsx';
import { SOME, pedirAcesso } from './pedirAcesso.js';

const TITULOS = { funcao: 'Função', quem: 'Quem é', modalidades: 'Modalidades em que dá aula', vinculo: 'Vínculo e admissão', acesso: 'Acesso ao app' };
const FUNCOES = [
  ['consultor', 'Atende os leads e tem Meta diária. Ocupa uma vaga do plano.'],
  ['professor', 'Dá aula e tem carteira de alunos. Não ocupa vaga do plano.'],
  ['gestor', 'Configura a academia e vê a equipe toda. Entra por convite.'],
];
// Sem o Stronix 2.0 o professor não entra no app: é só o nome e as modalidades.
const PROFESSOR_SEM_2 = 'Dá as aulas experimentais. Só o nome e as modalidades, sem acesso ao app.';
const ACESSO_TEXTO = { convite: 'Convite por link', senha: 'Senha temporária', sem: 'Sem acesso por enquanto' };
const CARTAO = (on) => cn('flex w-full flex-col rounded-xl border p-3 text-left',
  on ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/15' : 'border-border bg-card hover:bg-muted/60');
const PILULA = (on) => cn('h-9 rounded-full border px-3 text-[13px] font-semibold outline-none focus-visible:anel-foco',
  on ? 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300' : 'border-border bg-card text-muted-foreground hover:bg-muted/60');

// A gaveta "Cadastrar pessoa" (mockup A), no desenho do Novo lead. Um passo só
// fica feito depois de confirmado: a Função no clique, os outros no Continuar,
// para o "Quem é" não fechar na primeira letra. Grava o professor e a ficha, e
// depois o acesso; se o acesso falhar, a pessoa já está na lista e a gaveta
// oferece tentar de novo, sem criar outra ficha.
const SETAS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
const ANUNCIO_MS = 700;

// O rodapé muda a cada tecla. O leitor de tela ouve só o texto final, depois
// da pausa, como no anunciador do modal de contrato.
function Anunciador({ texto }) {
  const [anunciado, setAnunciado] = useState(texto);
  useEffect(() => {
    const t = setTimeout(() => setAnunciado(texto), ANUNCIO_MS);
    return () => clearTimeout(t);
  }, [texto]);
  return <p data-slot="cadastro-anunciador" role="status" className="sr-only">{anunciado}</p>;
}

export function CadastrarPessoa({ open, onOpenChange, db, appUser, professorEnabled, modalities, professores, usersList = [], seats, consultantCount, onAbrirFicha, agora = new Date() }) {
  const assunto = useAssunto();
  const toast = useToast();
  const [form, setForm] = useState(() => formVazio(agora));
  const [confirmados, setConfirmados] = useState(() => new Set());
  const [editando, setEditando] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [criada, setCriada] = useState(null); // { fichaId, professorId }
  const [fim, setFim] = useState(null); // { senha?, link?, semLigar?, erroAcesso? }
  const [extraAceito, setExtraAceito] = useState(false);
  const [descartar, setDescartar] = useState(null); // null, { tipo: 'cadastro' } ou { tipo: 'senha' | 'link', depois }
  const corpoRef = useRef(null);
  const abridorRef = useRef(null);
  const tituloFimRef = useRef(null);
  const cadastrarRef = useRef(null);
  const focoAntes = useRef(null);
  // A seta só troca a função; o clique, o Espaço e o Enter confirmam o passo.
  const setaRef = useRef(false);

  // Cada abertura começa do zero. Ajuste no render, e não no fechar, para a
  // gaveta não piscar o formulário vazio enquanto sai.
  const [abertaAntes, setAbertaAntes] = useState(open);
  if (open !== abertaAntes) {
    setAbertaAntes(open);
    if (open) {
      setForm(formVazio(agora)); setConfirmados(new Set()); setEditando(null); setCriada(null);
      setFim(null); setExtraAceito(false); setDescartar(null);
    }
  }

  const titulo = (p) => (p === 'funcao' && professorEnabled ? 'Perfil de acesso' : TITULOS[p]);
  // Com o Stronix 2.0, o primeiro passo escolhe o perfil de acesso, e a função
  // vem dele (spec 2026-12-01-perfis-de-acesso, PR 3).
  const { perfis } = usePerfis({ db, enabled: professorEnabled && open });
  // Quem cuida da equipe sem ser gestor dá acesso só no perfil Consultor, e o
  // professor entra sem acesso (perfis de acesso, PR 4c). O servidor confere.
  const gestorLogado = isGestor(appUser);
  const opcoesPerfil = [
    ...(perfis || []).filter((p) => gestorLogado || p.id === 'consultor' || p.atende === false)
      .map((p) => [p.id, p.nome, `${p.atende === false ? 'Não atende leads.' : 'Atende leads.'} ${SOBRE_A_META[p.meta].frase}.`]),
    ...(gestorLogado ? [['gestor', 'Gestor', 'Pode tudo, inclusive mexer nos perfis. Entra por convite.']] : [])];
  const ctx = { professorEnabled, agora, professores, logins: (usersList || []).map((u) => u?.email) };
  const simples = soCadastro(form, professorEnabled);
  const passos = passosDe(form, professorEnabled);
  const feito = (p) => confirmados.has(p) && !faltaNoPasso(p, form, ctx);
  // Sem o passo do acesso (o professor sem o Stronix 2.0), com tudo feito não
  // fica passo aberto: só o Cadastrar.
  const aberto = editando && passos.includes(editando) ? editando
    : (passos.find((p) => p !== 'acesso' && !feito(p)) ?? (passos.includes('acesso') ? 'acesso' : null));
  const prontoParaCadastrar = aberto === 'acesso' || aberto === null;
  const falta = aberto ? faltaNoPasso(aberto, form, ctx) : null;
  const vagasCheias = seats?.maxConsultants != null && consultantCount >= seats.maxConsultants;
  // Só ocupa vaga quem atende leads: o consultor num perfil que não atende
  // (Coordenação, Recepção) entra sem vaga (perfis livres, PR 3).
  const perfilEscolhido = (perfis || []).find((p) => p.id === form.perfilId);
  const ocupaVaga = form.funcao === 'consultor' && !(professorEnabled && perfilEscolhido?.atende === false);
  const extra = ocupaVaga && vagasCheias ? seats.extraUserPrice ?? null : null;
  const sujo = Boolean(form.funcao || form.nome.trim() || form.celular || form.email || form.modalidadeIds.length || form.vinculo || form.acesso);

  // O passo que abre leva o foco, senão ele cai no body quando o botão clicado
  // some: o escolhido, ou o primeiro campo. No fim, o título do comprovante.
  // O comprovante foca o título depois do redesenho, com o corpo já sem o
  // inert: o Tentar de novo some quando dá certo e o foco cairia no body.
  const focoKey = open && !fim ? (aberto ?? 'pronto') : null;
  useEffect(() => { if (fim) tituloFimRef.current?.focus(); }, [fim]);
  // O passo aberto recebe o foco: a opção marcada ou o primeiro campo.
  const focarPassoAberto = () => {
    if (!corpoRef.current?.querySelector('[data-passo-aberto]')) { cadastrarRef.current?.focus(); return; }
    const el = corpoRef.current?.querySelector('[data-passo-aberto]');
    (el?.querySelector('[aria-checked="true"]') || el?.querySelector('input, button'))?.focus();
  };
  useEffect(() => { if (focoKey) focarPassoAberto(); }, [focoKey]);

  // Trocar a função zera o acesso, ou já marca a opção quando ela é a única.
  const acessoDe = (funcao) => { const m = modosDeAcesso(funcao, professorEnabled); return m.length === 1 ? m[0] : ''; };
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v, ...(k === 'funcao' && v !== f.funcao ? { acesso: acessoDe(v) } : {}) }));
  // No perfil que não atende leads, a pergunta "Dá aula?" decide a função.
  // Quem cuida da equipe sem ser gestor só põe nesse perfil quem dá aula (o
  // servidor recusa o resto), então para ele a resposta já vem marcada.
  const pergunta = (id) => gestorLogado && perguntaDaAula(id, perfis);
  const escolherPerfil = (id, daAula = null) => setForm((f) => {
    const aula = daAula ?? (perguntaDaAula(id, perfis) && !gestorLogado ? true : null);
    const funcao = funcaoDoPerfil(id, perfis, aula);
    return { ...f, perfilId: id, daAula: aula, funcao, ...(funcao !== f.funcao ? { acesso: acessoDe(funcao) } : {}) };
  });
  // O valor do primeiro passo: o perfil com o módulo, a função sem ele.
  const escolhaPrimeiro = professorEnabled ? form.perfilId : form.funcao;
  const escolherPrimeiro = professorEnabled ? escolherPerfil : (v) => set('funcao', v);
  const confirmar = (p) => { setConfirmados((s) => new Set(s).add(p)); setEditando(null); };
  const recomecar = () => {
    setForm(formVazio(agora)); setConfirmados(new Set()); setEditando(null); setCriada(null); setFim(null); setExtraAceito(false);
  };
  const fechar = () => onOpenChange(false);
  const voltarAoCadastro = () => { setDescartar(null); setTimeout(() => focoAntes.current?.focus?.(), 0); };
  // Sair com a senha temporária ou o link na tela pergunta antes, porque não voltam.
  const sair = (depois) => {
    if (!fim?.senha && !fim?.link) { depois(); return; }
    focoAntes.current = document.activeElement;
    setDescartar({ tipo: fim.senha ? 'senha' : 'link', depois });
  };
  const pedirFechar = () => {
    if (salvando) return;
    if (descartar) { voltarAoCadastro(); return; }
    if (fim) { sair(fechar); return; }
    if (!sujo) { fechar(); return; }
    focoAntes.current = document.activeElement;
    setDescartar({ tipo: 'cadastro' });
  };
  const confirmarSaida = () => { const d = descartar; setDescartar(null); (d?.depois ?? fechar)(); };
  // Sem gatilho, o Radix devolveria o foco ao body: volta ao "Cadastrar pessoa".
  // Se ele saiu da tela (o "Completar a ficha" leva à ficha), a ficha cuida do foco.
  const focoAoFechar = (e) => {
    e.preventDefault();
    const el = abridorRef.current;
    if (el && el !== document.body && el.isConnected) el.focus();
  };

  const acessar = async (ids) => {
    const r = await pedirAcesso({
      fichaId: ids.fichaId, nome: nomeLimpo(form.nome), email: form.email.trim().toLowerCase(), funcao: form.funcao,
      professorId: ids.professorId, modo: form.acesso, allowExtra: extra != null || extraAceito,
      perfilId: professorEnabled && form.perfilId !== 'gestor' ? form.perfilId : null,
      tenantModules: appUser?.tenantModules,
    });
    if (r.extra != null) setExtraAceito(true);
    return r;
  };

  const cadastrar = async () => {
    if (salvando || falta) return;
    setSalvando(true);
    let ids = criada;
    if (!ids) {
      try {
        ids = await criarPessoa(db, form, { id: appUser?.id ?? null, nome: appUser?.name ?? null }, agora, (professores || []).length);
        setCriada(ids);
      } catch (e) {
        console.error('Erro ao cadastrar a pessoa:', e?.code || e?.name);
        toast.error('Não deu para cadastrar. Tente de novo.');
        setSalvando(false);
        cadastrarRef.current?.focus();
        return;
      }
    }
    setFim(form.acesso === 'sem' ? {} : await acessar(ids));
    setSalvando(false);
  };
  const tentarDeNovo = async () => {
    if (salvando) return;
    setSalvando(true);
    setFim(await acessar(criada));
    setSalvando(false);
  };

  const resumo = (p) => ({
    funcao: professorEnabled
      ? [opcoesPerfil.find(([id]) => id === form.perfilId)?.[1], pergunta(form.perfilId) && (form.daAula ? 'dá aula' : 'não dá aula')].filter(Boolean).join(', ')
      : FUNCAO_TEXTO[form.funcao],
    quem: [form.nome.trim(), form.celular, form.email].filter(Boolean).join(', '),
    modalidades: (modalities || []).filter((m) => form.modalidadeIds.includes(m.id)).map((m) => m.name).join(' e '),
    vinculo: `${vinculoTexto(form.vinculo)}, admissão em ${dataBR(form.admissao)}`,
    acesso: ACESSO_TEXTO[form.acesso],
  }[p]);

  const corpo = (p) => {
    if (p === 'funcao') {
      return (
        <>
        <RadioGroup aria-label={professorEnabled ? 'Perfil de acesso' : 'Função'} value={escolhaPrimeiro} className="flex flex-col gap-2"
          onValueChange={(v) => { escolherPrimeiro(v); if (!setaRef.current) confirmar('funcao'); }}
          onKeyDownCapture={(e) => {
            if (SETAS.includes(e.key)) setaRef.current = true;
            // O Radix não marca no Enter; aqui ele escolhe e confirma, como antes.
            if (e.key === 'Enter' && e.target.value) { e.preventDefault(); escolherPrimeiro(e.target.value); confirmar('funcao'); }
          }}
          onKeyUpCapture={() => { setaRef.current = false; }}>
          {(professorEnabled ? opcoesPerfil : FUNCOES.map(([id, desc]) => [id, FUNCAO_TEXTO[id], id === 'professor' ? PROFESSOR_SEM_2 : desc])).map(([id, titulo, desc]) => (
            <RadioGroupOption key={id} value={id} className={CARTAO(escolhaPrimeiro === id)}
              // Clicar na já escolhida não muda o valor, mas confirma o passo.
              onClick={() => { if (escolhaPrimeiro === id && !setaRef.current) confirmar('funcao'); }}>
              <span className="text-[14px] font-semibold">{titulo}</span>
              <span className="text-[12.5px] gestao:text-[14px] text-muted-foreground">{desc}</span>
            </RadioGroupOption>
          ))}
          {professorEnabled && !perfis && <p className="text-[12.5px] gestao:text-[14px] text-muted-foreground">Carregando os perfis…</p>}
        </RadioGroup>
        {pergunta(form.perfilId) && (
          <div className="mt-3 flex flex-col gap-1.5">
            <span id="da-aula-rotulo" className="text-[13px] font-medium">Essa pessoa dá aula?</span>
            <RadioGroup aria-labelledby="da-aula-rotulo" value={form.daAula === null ? '' : form.daAula ? 'sim' : 'nao'} className="flex flex-wrap gap-2"
              onValueChange={(v) => { escolherPerfil(form.perfilId, v === 'sim'); confirmar('funcao'); }}>
              <RadioGroupOption value="sim" className={PILULA(form.daAula === true)}>Sim, tem alunos</RadioGroupOption>
              <RadioGroupOption value="nao" className={PILULA(form.daAula === false)}>Não</RadioGroupOption>
            </RadioGroup>
          </div>
        )}
        </>
      );
    }
    if (p === 'quem' && simples) {
      return <Fld label="Nome"><input name="nome" className={FIELD_INPUT} autoComplete="off" value={form.nome} onChange={(e) => set('nome', e.target.value)} /></Fld>;
    }
    if (p === 'quem') {
      return (
        <>
          <Fld label="Nome completo"><input name="nome" className={FIELD_INPUT} autoComplete="off" value={form.nome} onChange={(e) => set('nome', e.target.value)} /></Fld>
          <div className="grid gap-3 sm:grid-cols-2">
            <Fld label="Celular"><input name="celular" className={FIELD_INPUT} inputMode="tel" autoComplete="off" value={form.celular} onChange={(e) => set('celular', e.target.value)} /></Fld>
            <Fld label={form.funcao === 'professor' ? 'E-mail' : 'E-mail, que vira o login'}>
              <input name="email" type="email" className={FIELD_INPUT} autoComplete="off" value={form.email} onChange={(e) => set('email', e.target.value)} />
            </Fld>
          </div>
        </>
      );
    }
    if (p === 'modalidades') {
      if (!(modalities || []).length) return <p className="text-[13px] text-muted-foreground">Nenhuma modalidade cadastrada. Adicione em {professorEnabled ? 'Modalidades e unidades' : 'Agendamento'}.</p>;
      return (
        <>
          <div className="flex flex-wrap gap-2">
            {modalities.map((m) => {
              const on = form.modalidadeIds.includes(m.id);
              return (
                <button key={m.id} type="button" aria-pressed={on} className={PILULA(on)}
                  onClick={() => set('modalidadeIds', on ? form.modalidadeIds.filter((x) => x !== m.id) : [...form.modalidadeIds, m.id])}>{m.name}</button>
              );
            })}
          </div>
          {!simples && (
            <div className="flex flex-col gap-1.5">
              <span id="trato-rotulo" className="text-[13px] font-medium">Professor ou professora? <span className="font-normal text-muted-foreground">Aparece na pesquisa dos alunos.</span></span>
              <RadioGroup aria-labelledby="trato-rotulo" value={form.tratamento} onValueChange={(v) => set('tratamento', v)} className="flex flex-wrap gap-2">
                {TRATAMENTOS.map((t) => <RadioGroupOption key={t.id} value={t.id} className={PILULA(form.tratamento === t.id)}>{t.label}</RadioGroupOption>)}
              </RadioGroup>
            </div>
          )}
        </>
      );
    }
    if (p === 'vinculo') {
      return (
        <>
          <RadioGroup aria-label="Vínculo" value={form.vinculo} onValueChange={(v) => set('vinculo', v)} className="flex flex-wrap gap-2">
            {VINCULOS.map((v) => (
              <RadioGroupOption key={v.id} value={v.id} className={PILULA(form.vinculo === v.id)}>{v.label}</RadioGroupOption>
            ))}
          </RadioGroup>
          <div className="max-w-[220px]">
            <Fld label="Admissão"><input name="admissao" type="date" className={FIELD_INPUT} value={form.admissao} onChange={(e) => set('admissao', e.target.value)} /></Fld>
          </div>
        </>
      );
    }
    return <PassoAcesso funcao={form.funcao} email={form.email.trim()} professorEnabled={professorEnabled} value={form.acesso} onChange={(v) => set('acesso', v)} extra={extra} />;
  };

  // Enter num campo de texto continua o passo, como no Novo lead.
  const enterContinua = (p) => (e) => {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
    e.preventDefault();
    if (!falta) confirmar(p);
  };

  const statusTexto = fim ? (fim.extra != null ? 'Falta confirmar o extra.' : fim.erroAcesso ? 'O acesso ainda não foi criado.' : 'Salvo.')
    : falta || (prontoParaCadastrar ? 'Tudo certo para cadastrar.' : '');

  return (
    <Sheet open={open} onOpenChange={(v) => { if (!v) pedirFechar(); }}>
      <SheetContent data-assunto={assunto}
        side="right" showCloseButton={false}
        onOpenAutoFocus={(e) => { abridorRef.current = document.activeElement; e.preventDefault(); focarPassoAberto(); }}
        onCloseAutoFocus={focoAoFechar}
        overlayClassName="z-[130] bg-ink-950/35 gestao:bg-black/30"
        className="z-[130] flex w-full flex-col gap-0 border-border bg-white p-0 gestao:bg-popover sm:max-w-[520px] dark:bg-ink-900 dark:gestao:bg-popover"
      >
        <div className="flex min-h-0 flex-1 flex-col" inert={descartar ? true : undefined}>
          <div className="flex items-start justify-between gap-3 border-b border-border px-6 py-5">
            <div className="min-w-0">
              <SheetTitle className="font-display text-[19px] font-bold">Cadastrar pessoa</SheetTitle>
              <SheetDescription className="mt-1 text-[13px] text-muted-foreground">{simples ? 'Só o nome e as modalidades em que dá aula.' : 'O resto da ficha (CPF, endereço, foto) fica para depois.'}</SheetDescription>
            </div>
            <button type="button" aria-label="Fechar" onClick={pedirFechar}
              className="-mr-2 grid size-9 gestao:pointer-coarse:size-11 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:anel-foco">
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <div ref={corpoRef} className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-6 py-2" inert={salvando || undefined}>
            {fim ? (
              <div className="flex flex-col gap-4 py-4">
                <h3 ref={tituloFimRef} tabIndex={-1} className="font-display text-[20px] font-bold outline-none">{form.nome.trim()} entrou na equipe</h3>
                <ResultadoAcesso fim={fim} />
                {fim.extra != null ? (
                  <p className="rounded-xl bg-amber-500/[0.14] p-3 text-[13px] gestao:text-[14px] text-amber-800 dark:text-amber-300">{fim.erroAcesso} A pessoa já está na lista, sem acesso até confirmar.</p>
                ) : fim.erroAcesso && <p role="alert" className="rounded-xl bg-rose-500/10 p-3 text-[13px] gestao:text-[14px] text-rose-700 dark:text-rose-300">{fim.erroAcesso} A pessoa já está na lista, sem acesso.</p>}
                <p className="text-[13px] text-muted-foreground">{simples
                  ? 'Já dá para escolher no Agendar da ficha do lead.'
                  : 'Falta completar na ficha: foto, CPF, RG, nascimento e endereço.'}</p>
              </div>
            ) : passos.map((p, i) => {
              const estado = p === aberto ? 'aberto' : feito(p) ? 'feito' : 'espera';
              const numero = (
                <span className={cn('grid size-6 flex-none place-items-center rounded-full text-[12px] font-bold',
                  estado === 'feito' ? 'bg-brand-600 text-white' : estado === 'aberto' ? 'bg-brand-600 text-white' : 'bg-muted text-muted-foreground')}>
                  {estado === 'feito' ? <Check size={13} aria-hidden="true" /> : i + 1}
                </span>
              );
              return (
                <div key={p} className="border-t border-border py-4 first:border-t-0">
                  {estado === 'feito' ? (
                    <button type="button" onClick={() => setEditando(p)}
                      className="group flex w-full items-center gap-2.5 rounded-lg text-left outline-none focus-visible:anel-foco">
                      {numero}
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12.5px] gestao:text-[14px] text-muted-foreground">{titulo(p)}</span>
                        <span className="block truncate text-[14px] font-semibold text-brand-700 dark:text-brand-300">{resumo(p)}</span>
                      </span>
                      <span className="text-[13px] font-semibold text-muted-foreground group-hover:text-foreground">Editar</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2.5">
                      {numero}
                      <span className={cn('flex-1 text-[14px] font-semibold', estado === 'espera' && 'text-muted-foreground')}>{titulo(p)}</span>
                    </div>
                  )}
                  {estado === 'aberto' && (
                    <div data-passo-aberto className="ml-[34px] mt-3 flex flex-col gap-3" onKeyDown={p !== 'acesso' ? enterContinua(p) : undefined}>
                      {corpo(p)}
                      {p !== 'acesso' && p !== 'funcao' && (
                        <div><SettingsBtn size={38} kind="primary" disabled={!!falta} onClick={() => confirmar(p)}>Continuar</SettingsBtn></div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <footer className="flex flex-wrap items-center gap-3 border-t border-border px-6 py-4">
            <p data-slot="cadastro-status" aria-hidden="true" className="min-w-0 flex-1 text-[13px]">{statusTexto}</p>
            <Anunciador texto={statusTexto} />
            {fim ? (
              <>
                {fim.erroAcesso && <SettingsBtn size={38} onClick={tentarDeNovo}>{salvando ? 'Tentando…' : fim.extra != null ? 'Confirmar o extra' : 'Tentar de novo'}</SettingsBtn>}
                <SettingsBtn size={38} onClick={() => sair(recomecar)}>Cadastrar outra pessoa</SettingsBtn>
                {simples
                  ? <SettingsBtn size={38} kind="primary" onClick={fechar}>Fechar</SettingsBtn>
                  : <SettingsBtn size={38} kind="primary" onClick={() => sair(() => { onAbrirFicha(criada.fichaId); fechar(); })}>Completar a ficha</SettingsBtn>}
              </>
            ) : (
              <>
                <SettingsBtn size={38} onClick={pedirFechar}>Cancelar</SettingsBtn>
                {prontoParaCadastrar && (
                  <SettingsBtn ref={cadastrarRef} size={38} kind="primary" disabled={!!falta} onClick={cadastrar}>
                    {salvando ? 'Cadastrando…' : extra != null && form.acesso !== 'sem' ? 'Cadastrar como extra' : 'Cadastrar'}
                  </SettingsBtn>
                )}
              </>
            )}
          </footer>
        </div>

        {descartar && (
          <div role="alertdialog" aria-labelledby="descartar-pessoa-titulo" aria-describedby="descartar-pessoa-texto"
            className="absolute inset-0 z-30 grid place-items-center bg-white/85 px-6 backdrop-blur-[2px] dark:bg-ink-900/85 dark:gestao:bg-background/85">
            <div className="w-full rounded-2xl border border-border bg-white p-5 shadow-card-lg dark:bg-ink-800 dark:gestao:bg-popover">
              <h3 id="descartar-pessoa-titulo" className="font-display text-[18px] font-bold">{SOME[descartar.tipo]?.[0] ?? 'Descartar este cadastro?'}</h3>
              <p id="descartar-pessoa-texto" className="mt-1 text-[13.5px] text-muted-foreground">
                {SOME[descartar.tipo]?.[1] ?? 'O que você já preencheu vai ser perdido.'}
              </p>
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <SettingsBtn size={38} kind="primary" autoFocus onClick={voltarAoCadastro}>{descartar.tipo !== 'cadastro' ? 'Ainda não' : 'Continuar cadastrando'}</SettingsBtn>
                <SettingsBtn size={38} onClick={confirmarSaida}>{descartar.tipo !== 'cadastro' ? 'Sim, fechar' : 'Descartar'}</SettingsBtn>
              </div>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
