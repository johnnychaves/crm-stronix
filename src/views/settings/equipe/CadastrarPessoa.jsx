import { useEffect, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { FUNCAO_TEXTO, VINCULOS, dataBR, vinculoTexto } from '../../../lib/equipe/ficha.js';
import { faltaNoPasso, formVazio, modosDeAcesso, passosDe } from '../../../lib/equipe/cadastro.js';
import { criarPessoa } from '../../../lib/equipe/equipeWrites.js';
import { Fld } from '../../../components/profile/cadastro/CadastroForms.jsx';
import { FIELD_INPUT, SettingsBtn } from '../settingsBits.jsx';
import { PassoAcesso, ResultadoAcesso } from './PassoAcesso.jsx';
import { pedirAcesso } from './pedirAcesso.js';

const TITULOS = { funcao: 'Função', quem: 'Quem é', modalidades: 'Modalidades em que dá aula', vinculo: 'Vínculo e admissão', acesso: 'Acesso ao app' };
const FUNCOES = [
  ['consultor', 'Atende os leads e tem Meta diária. Ocupa uma vaga do plano.'],
  ['professor', 'Dá aula e tem carteira de alunos. Não ocupa vaga do plano.'],
  ['gestor', 'Configura a academia e vê a equipe toda. Entra por convite.'],
];
const ACESSO_TEXTO = { convite: 'Convite por link', senha: 'Senha temporária', sem: 'Sem acesso por enquanto' };
const CARTAO = (on) => cn('flex w-full flex-col rounded-xl border p-3 text-left outline-none focus-visible:anel-foco',
  on ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/15' : 'border-border bg-card hover:bg-muted/60');
const PILULA = (on) => cn('h-9 rounded-full border px-3 text-[13px] font-semibold outline-none focus-visible:anel-foco',
  on ? 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300' : 'border-border bg-card text-muted-foreground hover:bg-muted/60');

// A gaveta "Cadastrar pessoa" (mockup A), no desenho do Novo lead. Um passo só
// fica feito depois de confirmado: a Função no clique, os outros no Continuar,
// para o "Quem é" não fechar na primeira letra. Grava o professor e a ficha, e
// depois o acesso; se o acesso falhar, a pessoa já está na lista e a gaveta
// oferece tentar de novo, sem criar outra ficha.
export function CadastrarPessoa({ open, onOpenChange, db, appUser, professorEnabled, modalities, professores, seats, consultantCount, onAbrirFicha, agora = new Date() }) {
  const toast = useToast();
  const [form, setForm] = useState(() => formVazio(agora));
  const [confirmados, setConfirmados] = useState(() => new Set());
  const [editando, setEditando] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [criada, setCriada] = useState(null); // { fichaId, professorId }
  const [fim, setFim] = useState(null); // { senha?, link?, semLigar?, erroAcesso? }
  const [extraAceito, setExtraAceito] = useState(false);
  const [descartar, setDescartar] = useState(null); // null, { tipo: 'cadastro' } ou { tipo: 'senha', depois }
  const corpoRef = useRef(null);
  const abridorRef = useRef(null);
  const tituloFimRef = useRef(null);
  const cadastrarRef = useRef(null);
  const focoAntes = useRef(null);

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

  const ctx = { professorEnabled, agora, professores };
  const passos = passosDe(form);
  const feito = (p) => confirmados.has(p) && !faltaNoPasso(p, form, ctx);
  const aberto = editando && passos.includes(editando) ? editando : (passos.find((p) => p !== 'acesso' && !feito(p)) ?? 'acesso');
  const falta = faltaNoPasso(aberto, form, ctx);
  const vagasCheias = seats?.maxConsultants != null && consultantCount >= seats.maxConsultants;
  const extra = form.funcao === 'consultor' && vagasCheias ? seats.extraUserPrice ?? null : null;
  const sujo = Boolean(form.funcao || form.nome.trim() || form.celular || form.email || form.modalidadeIds.length || form.vinculo || form.acesso);

  // O passo que abre leva o foco, senão ele cai no body quando o botão clicado
  // some: o escolhido, ou o primeiro campo. No fim, o título do comprovante.
  // O comprovante foca o título depois do redesenho, com o corpo já sem o
  // inert: o Tentar de novo some quando dá certo e o foco cairia no body.
  const focoKey = open && !fim ? aberto : null;
  useEffect(() => { if (fim) tituloFimRef.current?.focus(); }, [fim]);
  // O passo aberto recebe o foco: a opção marcada ou o primeiro campo.
  const focarPassoAberto = () => {
    const el = corpoRef.current?.querySelector('[data-passo-aberto]');
    (el?.querySelector('[aria-checked="true"]') || el?.querySelector('input, button'))?.focus();
  };
  useEffect(() => { if (focoKey) focarPassoAberto(); }, [focoKey]);

  // Trocar a função zera o acesso, ou já marca a opção quando ela é a única.
  const acessoDe = (funcao) => { const m = modosDeAcesso(funcao, professorEnabled); return m.length === 1 ? m[0] : ''; };
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v, ...(k === 'funcao' && v !== f.funcao ? { acesso: acessoDe(v) } : {}) }));
  const confirmar = (p) => { setConfirmados((s) => new Set(s).add(p)); setEditando(null); };
  const recomecar = () => {
    setForm(formVazio(agora)); setConfirmados(new Set()); setEditando(null); setCriada(null); setFim(null); setExtraAceito(false);
  };
  const fechar = () => onOpenChange(false);
  const voltarAoCadastro = () => { setDescartar(null); setTimeout(() => focoAntes.current?.focus?.(), 0); };
  // Sair com a senha temporária na tela pergunta antes, porque ela não volta.
  const sair = (depois) => {
    if (!fim?.senha) { depois(); return; }
    focoAntes.current = document.activeElement;
    setDescartar({ tipo: 'senha', depois });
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
      fichaId: ids.fichaId, nome: form.nome.trim(), email: form.email.trim().toLowerCase(), funcao: form.funcao,
      professorId: ids.professorId, modo: form.acesso, allowExtra: extra != null || extraAceito,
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
    funcao: FUNCAO_TEXTO[form.funcao],
    quem: [form.nome.trim(), form.celular, form.email].filter(Boolean).join(', '),
    modalidades: (modalities || []).filter((m) => form.modalidadeIds.includes(m.id)).map((m) => m.name).join(' e '),
    vinculo: `${vinculoTexto(form.vinculo)}, admissão em ${dataBR(form.admissao)}`,
    acesso: ACESSO_TEXTO[form.acesso],
  }[p]);

  const corpo = (p) => {
    if (p === 'funcao') {
      return (
        <div role="radiogroup" aria-label="Função" className="flex flex-col gap-2">
          {FUNCOES.map(([id, desc]) => (
            <button key={id} type="button" role="radio" aria-checked={form.funcao === id} className={CARTAO(form.funcao === id)}
              onClick={() => { set('funcao', id); confirmar('funcao'); }}>
              <span className="text-[14px] font-semibold">{FUNCAO_TEXTO[id]}</span>
              <span className="text-[12.5px] text-muted-foreground">{desc}</span>
            </button>
          ))}
        </div>
      );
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
      if (!(modalities || []).length) return <p className="text-[13px] text-muted-foreground">Nenhuma modalidade cadastrada. Adicione em Agendamento.</p>;
      return (
        <div className="flex flex-wrap gap-2">
          {modalities.map((m) => {
            const on = form.modalidadeIds.includes(m.id);
            return (
              <button key={m.id} type="button" aria-pressed={on} className={PILULA(on)}
                onClick={() => set('modalidadeIds', on ? form.modalidadeIds.filter((x) => x !== m.id) : [...form.modalidadeIds, m.id])}>{m.name}</button>
            );
          })}
        </div>
      );
    }
    if (p === 'vinculo') {
      return (
        <>
          <div role="radiogroup" aria-label="Vínculo" className="flex flex-wrap gap-2">
            {VINCULOS.map((v) => (
              <button key={v.id} type="button" role="radio" aria-checked={form.vinculo === v.id} className={PILULA(form.vinculo === v.id)} onClick={() => set('vinculo', v.id)}>{v.label}</button>
            ))}
          </div>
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
    : falta || (aberto === 'acesso' ? 'Tudo certo para cadastrar.' : '');

  return (
    <Sheet open={open} onOpenChange={(v) => { if (!v) pedirFechar(); }}>
      <SheetContent
        side="right" showCloseButton={false}
        onOpenAutoFocus={(e) => { abridorRef.current = document.activeElement; e.preventDefault(); focarPassoAberto(); }}
        onCloseAutoFocus={focoAoFechar}
        overlayClassName="z-[130] bg-ink-950/35"
        className="z-[130] flex w-full flex-col gap-0 border-border bg-white p-0 sm:max-w-[520px] dark:bg-ink-900"
      >
        <div className="flex min-h-0 flex-1 flex-col" inert={descartar ? true : undefined}>
          <div className="flex items-start justify-between gap-3 border-b border-border px-6 py-5">
            <div className="min-w-0">
              <SheetTitle className="font-display text-[19px] font-bold">Cadastrar pessoa</SheetTitle>
              <SheetDescription className="mt-1 text-[13px] text-muted-foreground">O resto da ficha (CPF, endereço, foto) fica para depois.</SheetDescription>
            </div>
            <button type="button" aria-label="Fechar" onClick={pedirFechar}
              className="-mr-2 grid size-9 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:anel-foco">
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <div ref={corpoRef} className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-6 py-2" inert={salvando || undefined}>
            {fim ? (
              <div className="flex flex-col gap-4 py-4">
                <h3 ref={tituloFimRef} tabIndex={-1} className="font-display text-[20px] font-bold outline-none">{form.nome.trim()} entrou na equipe</h3>
                <ResultadoAcesso fim={fim} />
                {fim.extra != null ? (
                  <p className="rounded-xl bg-amber-500/[0.14] p-3 text-[13px] text-amber-800 dark:text-amber-300">{fim.erroAcesso} A pessoa já está na lista, sem acesso até confirmar.</p>
                ) : fim.erroAcesso && <p role="alert" className="rounded-xl bg-rose-500/10 p-3 text-[13px] text-rose-700 dark:text-rose-300">{fim.erroAcesso} A pessoa já está na lista, sem acesso.</p>}
                <p className="text-[13px] text-muted-foreground">Falta completar na ficha: foto, CPF, RG, nascimento e endereço.</p>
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
                        <span className="block text-[12.5px] text-muted-foreground">{TITULOS[p]}</span>
                        <span className="block truncate text-[14px] font-semibold text-brand-700 dark:text-brand-300">{resumo(p)}</span>
                      </span>
                      <span className="text-[13px] font-semibold text-muted-foreground group-hover:text-foreground">Editar</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2.5">
                      {numero}
                      <span className={cn('flex-1 text-[14px] font-semibold', estado === 'espera' && 'text-muted-foreground')}>{TITULOS[p]}</span>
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
            <p role="status" className="min-w-0 flex-1 text-[13px]">{statusTexto}</p>
            {fim ? (
              <>
                {fim.erroAcesso && <SettingsBtn size={38} onClick={tentarDeNovo}>{salvando ? 'Tentando…' : fim.extra != null ? 'Confirmar o extra' : 'Tentar de novo'}</SettingsBtn>}
                <SettingsBtn size={38} onClick={() => sair(recomecar)}>Cadastrar outra pessoa</SettingsBtn>
                <SettingsBtn size={38} kind="primary" onClick={() => sair(() => { onAbrirFicha(criada.fichaId); fechar(); })}>Completar a ficha</SettingsBtn>
              </>
            ) : (
              <>
                <SettingsBtn size={38} onClick={pedirFechar}>Cancelar</SettingsBtn>
                {aberto === 'acesso' && (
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
            className="absolute inset-0 z-30 grid place-items-center bg-white/85 px-6 backdrop-blur-[2px] dark:bg-ink-900/85">
            <div className="w-full rounded-2xl border border-border bg-white p-5 shadow-card-lg dark:bg-ink-800">
              <h3 id="descartar-pessoa-titulo" className="font-display text-[18px] font-bold">{descartar.tipo === 'senha' ? 'A senha temporária some ao fechar. Copiou?' : 'Descartar este cadastro?'}</h3>
              <p id="descartar-pessoa-texto" className="mt-1 text-[13.5px] text-muted-foreground">
                {descartar.tipo === 'senha' ? 'Ela só aparece aqui. Sem ela, a pessoa precisa de uma senha nova pela ficha.' : 'O que você já preencheu vai ser perdido.'}
              </p>
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <SettingsBtn size={38} kind="primary" autoFocus onClick={voltarAoCadastro}>{descartar.tipo === 'senha' ? 'Ainda não' : 'Continuar cadastrando'}</SettingsBtn>
                <SettingsBtn size={38} onClick={confirmarSaida}>{descartar.tipo === 'senha' ? 'Sim, fechar' : 'Descartar'}</SettingsBtn>
              </div>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
