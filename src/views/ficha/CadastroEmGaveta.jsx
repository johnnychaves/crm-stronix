// O cadastro da pessoa em gaveta (Johnny, 27/12/2026: "O cadastro, tu vai tirar
// dali debaixo e tu vai colocar ao lado de conversar"). O endereço /cadastro
// abre a gaveta, e fechar volta para a aba que estava atrás.
//
// Todos os campos já abrem prontos para editar, com um Salvar para tudo. A
// gravação continua por seção (lib/cadastroSections.js): só a seção em que a
// pessoa mexeu é gravada, só com as chaves dela. Os avisos e as travas são os da
// aba do Stronilead (hooks/useCadastro.js).
import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../components/gestao/sheet.jsx';
import { Switch } from '../../components/gestao/switch.jsx';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { GuardianNameField } from '../../components/profile/GuardianLink.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { useBuscaCep } from '../../hooks/useBuscaCep.js';
import { useAvisosDaIdentidade, whatsappDeOutroLead } from '../../hooks/useCadastro.js';
import { isValidCpf } from '../../lib/brazilLookups.js';
import { avisoDaFicha, DIAS_SEMANA, HORARIOS } from '../../lib/cadastroObrigatorio.js';
import { CADASTRO_SECTIONS, capFirst, missingOf, readSectionForm, sectionIssue, shortcutFieldOf } from '../../lib/cadastroSections.js';
import { MARITAL_STATUS_OPTIONS, computeCompleteness, readClientRegistration } from '../../lib/clientRegistration.js';
import { GUARDIAN_RELATIONSHIPS } from '../../lib/guardian.js';
import { formatCPF, formatPhone } from '../../lib/masks.js';
import { cn } from '../../lib/utils.js';
import { linhaDaPessoa } from './PessoaDaJanela.jsx';

const GRUPO = 'divide-y divide-border rounded-[22px] bg-foreground/[.045] px-4 dark:bg-foreground/[.07]';
// 16 px no celular: abaixo disso o iPhone aproxima a tela ao focar o campo.
const ENTRADA = '-mr-2 h-9 min-w-0 flex-1 rounded-lg bg-transparent px-2 text-right text-[16px] outline-none placeholder:text-muted-foreground/70 focus-visible:anel-foco sm:text-[15px]';

// Uma linha do cadastro: o nome do campo à esquerda, o valor à direita e, quando
// há o que dizer, a dica ou o erro embaixo.
function Linha({ rotulo, dica, erro, atencao, msgId, children }) {
  const texto = erro || atencao || dica;
  return (
    <div className="py-1.5">
      <label className="flex min-h-9 items-center gap-3 text-[15px] pointer-coarse:min-h-11">
        <span className="w-[116px] shrink-0 text-muted-foreground">{rotulo}</span>
        {children}
      </label>
      {/* Montada desde o começo: o aviso que chega depois é lido. */}
      <div id={msgId} aria-live="polite" className={cn('text-[13px]', texto && 'pb-1.5', erro ? 'text-grave-texto' : atencao ? 'text-atencao-texto' : 'text-muted-foreground')}>{texto}</div>
    </div>
  );
}

function Campo({ rotulo, dica, erro, atencao, nome, form, set, mascara, className, ...props }) {
  const msgId = `${useId()}-msg`;
  return (
    <Linha rotulo={rotulo} dica={dica} erro={erro} atencao={atencao} msgId={msgId}>
      <input
        name={nome}
        value={form[nome] ?? ''}
        onChange={(e) => set(nome, mascara ? mascara(e.target.value) : e.target.value)}
        autoComplete="off"
        placeholder="Preencher"
        aria-invalid={erro ? 'true' : undefined}
        aria-describedby={dica || erro || atencao ? msgId : undefined}
        className={cn(ENTRADA, className)}
        {...props}
      />
    </Linha>
  );
}

function Escolha({ rotulo, nome, form, set, opcoes }) {
  return (
    <Linha rotulo={rotulo}>
      <span className="relative flex min-w-0 flex-1 items-center">
        <select
          name={nome}
          value={form[nome] ?? ''}
          onChange={(e) => set(nome, e.target.value)}
          autoComplete="off"
          className={cn(ENTRADA, 'mr-0 cursor-pointer appearance-none pr-6 [text-align-last:right] [&>option]:bg-popover [&>option]:text-popover-foreground', !form[nome] && 'text-muted-foreground/70')}
        >
          <option value="">Escolher</option>
          {opcoes.map((o) => (typeof o === 'string' ? { valor: o, nome: o } : o)).map((o) => <option key={o.valor} value={o.valor}>{o.nome}</option>)}
        </select>
        <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-0 size-4 text-muted-foreground" />
      </span>
    </Linha>
  );
}

function Grupo({ titulo, nota, children }) {
  return (
    <fieldset className="mt-7 min-w-0">
      <legend className="mb-2 px-1 text-[15px] font-semibold">{titulo}</legend>
      <div className={GRUPO}>{children}</div>
      {nota && <p className="mt-2 px-1 text-[14px] text-muted-foreground">{nota}</p>}
    </fieldset>
  );
}

function Identidade({ form, set, setForm, lead, db }) {
  const a = useAvisosDaIdentidade({ form, lead, db });
  const chave = useId();
  return (
    <>
      <Grupo titulo="Identidade">
        <Campo rotulo="Nome" nome="name" form={form} set={set} aria-required="true" />
        <Campo
          rotulo={form.isMinor ? 'WhatsApp do aluno' : 'WhatsApp'} nome="whatsapp" form={form} set={set} mascara={formatPhone} inputMode="numeric"
          erro={a.duplicate && `Já existe: ${a.duplicate.name}${a.duplicate.consultantName ? `, de ${a.duplicate.consultantName}` : ''}${a.duplicate.status ? ` (${a.duplicate.status})` : ''}.`}
          atencao={a.sameAsGuardian && 'Esse é o telefone do responsável. Se o aluno não tem WhatsApp próprio, deixe em branco.'}
          dica={a.ownNotice[0] || (form.isMinor ? 'Opcional.' : null)}
        />
        <Campo rotulo="E-mail" nome="email" form={form} set={set} type="email" />
        <Campo rotulo="CPF" nome="cpf" form={form} set={set} mascara={formatCPF} inputMode="numeric" erro={a.cpfInvalid && 'CPF inválido.'} />
        <Campo rotulo="RG" nome="rg" form={form} set={set} />
        <Campo rotulo="Nascimento" nome="birthDate" form={form} set={set} type="date" className="ml-auto w-[150px] flex-none dark:[color-scheme:dark]" />
        <Escolha rotulo="Sexo" nome="sexo" form={form} set={set} opcoes={['Feminino', 'Masculino', 'Outro']} />
        <label htmlFor={chave} className="flex min-h-14 cursor-pointer items-center justify-between gap-3 py-2 text-[15px]">
          <span className="min-w-0">
            Menor de idade
            <span className="block text-[13px] text-muted-foreground">{a.adultNote || 'O contato passa a ser o responsável.'}</span>
          </span>
          <Switch id={chave} checked={form.isMinor} onCheckedChange={(on) => set('isMinor', on)} />
        </label>
      </Grupo>

      {form.isMinor && (
        <Grupo titulo="Responsável" nota="Conversas, cobranças e o contrato vão para o responsável.">
          {a.linked ? (
            <div className="flex min-h-12 items-center gap-3 py-1.5 text-[15px]">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{form.guardianName || 'Sem nome'}</span>
                <span className="block truncate text-[13px] text-muted-foreground">{form.guardianPhone}</span>
              </span>
              <LeadLink leadId={form.guardianLeadId} target="_blank" rel="noopener" className="rounded-md text-[14px] font-medium text-primary outline-none hover:underline focus-visible:anel-foco">Abrir ficha</LeadLink>
              <Button type="button" variant="ghost" size="icon-sm" className="-mr-1.5 pointer-coarse:size-11" aria-label="Desvincular responsável" onClick={() => set('guardianLeadId', '')}><X aria-hidden="true" /></Button>
            </div>
          ) : (
            <div className="py-1.5">
              <label className="flex min-h-9 items-center gap-3 text-[15px] pointer-coarse:min-h-11">
                <span className="w-[116px] shrink-0 text-muted-foreground">Nome</span>
                <span className="min-w-0 flex-1">
                  <GuardianNameField
                    renderLinha={linhaDaPessoa} db={db} excludeId={lead.id} name={form.guardianName}
                    onName={(v) => set('guardianName', v)}
                    // Outro responsável, outro CPF: o do cadastro dele, quando é um CPF de verdade.
                    onPick={(fields, escolhido) => setForm((f) => ({ ...f, ...fields, guardianCpf: isValidCpf(escolhido?.cpf) ? formatCPF(escolhido.cpf) : '' }))}
                    renderInput={(p) => <input {...p} name="guardianName" aria-required="true" className={cn(ENTRADA, 'mr-0 w-full')} />}
                  />
                </span>
              </label>
            </div>
          )}
          {/* Vinculado com telefone no cadastro dele: o número já está em cima. */}
          {!(a.linked && a.guardianDigits.length >= 10) && (
            <Campo
              rotulo="Telefone" nome="guardianPhone" form={form} set={set} mascara={formatPhone} inputMode="numeric" aria-required="true"
              atencao={a.guardianTooShort && 'Número incompleto. Inclua DDD e 9 dígitos.'} dica={a.guardianNotice.join(' ')}
            />
          )}
          <Escolha rotulo="Parentesco" nome="guardianRelation" form={form} set={set} opcoes={GUARDIAN_RELATIONSHIPS} />
          <Campo
            rotulo="CPF" nome="guardianCpf" form={form} set={set} mascara={formatCPF} inputMode="numeric"
            erro={a.guardianCpfInvalid && 'CPF inválido.'} dica="Abre o contrato para assinar."
          />
        </Grupo>
      )}
    </>
  );
}

function Endereco({ form, set, setForm }) {
  const { buscando, buscar } = useBuscaCep(setForm);
  return (
    <Grupo titulo="Endereço">
      <Campo rotulo="CEP" nome="cep" form={form} set={set} inputMode="numeric" onBlur={() => buscar(form.cep)} dica={buscando && 'Buscando…'} />
      <Campo rotulo="Rua" nome="street" form={form} set={set} />
      <Campo rotulo="Número" nome="number" form={form} set={set} />
      <Campo rotulo="Complemento" nome="complement" form={form} set={set} />
      <Campo rotulo="Bairro" nome="neighborhood" form={form} set={set} />
      <Campo rotulo="Cidade" nome="city" form={form} set={set} />
      <Campo rotulo="UF" nome="state" form={form} set={set} maxLength={2} mascara={(v) => v.toUpperCase()} />
    </Grupo>
  );
}

const lerTudo = (lead) => Object.fromEntries(CADASTRO_SECTIONS.map(({ id }) => [id, readSectionForm(lead, id)]));
const juntar = (base) => Object.assign({}, ...Object.values(base));
const daSecao = (base, id, form) => Object.fromEntries(Object.keys(base[id]).map((k) => [k, form[k]]));
const mexidas = (base, form) => Object.keys(base).filter((id) => Object.keys(base[id]).some((k) => base[id][k] !== form[k]));

function Cadastro({ lead, db, campo, obrigatorio, onFechar, onSave, perguntar, setPerguntar, mudouRef }) {
  const toast = useToast();
  // O que estava gravado na abertura, por seção, e o formulário inteiro.
  const [base, setBase] = useState(() => lerTudo(lead));
  const [form, setForm] = useState(() => juntar(base));
  const [salvando, setSalvando] = useState(false);
  const raiz = useRef(null);
  const set = (k, v) => { setPerguntar(false); setForm((f) => ({ ...f, [k]: v })); };
  const mudou = mexidas(base, form).length > 0;
  // A gaveta pergunta por aqui se há o que perder antes de fechar.
  useEffect(() => { mudouRef.current = mudou && !salvando; }, [mudouRef, mudou, salvando]);

  const focar = (nome) => raiz.current?.querySelector(`[name="${nome}"]`)?.focus();
  const inteiro = { ...readClientRegistration(lead), ...form };
  const faltam = missingOf(inteiro);
  const pct = computeCompleteness(inteiro);
  // O que as Configurações pedem (Cadastro obrigatório). Só avisa: nunca trava quem já está cadastrado.
  const aviso = obrigatorio ? avisoDaFicha(obrigatorio.config, obrigatorio.quem, inteiro, obrigatorio) : null;

  const salvar = async () => {
    const secoes = mexidas(base, form);
    if (!secoes.length) { onFechar(); return; }
    const impede = secoes.map((id) => sectionIssue(id, daSecao(base, id, form))).find(Boolean);
    if (impede) {
      toast.warning(impede);
      if (!String(form.name || '').trim()) focar('name');
      return;
    }
    setSalvando(true);
    let gravada = base;
    try {
      const repetido = secoes.includes('identidade') ? await whatsappDeOutroLead({ db, lead, whatsapp: form.whatsapp }) : null;
      if (repetido) { toast.warning(repetido); setSalvando(false); focar('whatsapp'); return; }
      for (const id of secoes) {
        const valores = daSecao(base, id, form);
        if ((await onSave(id, valores, { avisa: false })) === false) { setSalvando(false); return; }
        // O que já foi gravado não se grava de novo se a próxima seção falhar.
        gravada = { ...gravada, [id]: valores };
        setBase(gravada);
      }
      toast.success('Cadastro salvo!');
      onFechar();
    } catch (e) {
      console.error(e);
      toast.error('Erro ao salvar o cadastro. Tente novamente.');
      setSalvando(false);
    }
  };

  return (
    <form ref={raiz} noValidate data-campo={campo || undefined} className="flex min-h-0 flex-1 flex-col" onSubmit={(e) => { e.preventDefault(); if (!salvando) salvar(); }}>
      {/* Durante a gravação os campos ficam parados: o que fosse digitado depois
          do Salvar sumiria. */}
      <div inert={salvando || undefined} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-8 sm:px-6">
        <section aria-label="O que falta" className="rounded-[22px] bg-foreground/[.045] p-4 dark:bg-foreground/[.07]">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-[15px] font-semibold">{pct}% preenchido</p>
            {faltam.length > 0 && <p className="text-[14px] text-muted-foreground">{faltam.length === 1 ? 'Falta 1' : `Faltam ${faltam.length}`}</p>}
          </div>
          <div aria-hidden="true" data-assunto={pct === 100 ? 'tranquilo' : 'azul'} className="mt-2.5 h-2 overflow-hidden rounded-full bg-foreground/10">
            <div className="h-full rounded-full bg-assunto transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
          </div>
          {faltam.length > 0 && (
            <div className="mt-3.5 flex flex-wrap gap-2">
              {faltam.map((f) => (
                <Button key={f.id} type="button" variant="secondary" className="rounded-full bg-background pointer-coarse:min-h-11 dark:bg-secondary" onClick={() => focar(shortcutFieldOf(f, inteiro))}>
                  {capFirst(f.label)}
                </Button>
              ))}
            </div>
          )}
          {aviso && (
            <p data-slot="obrigatorios-que-faltam" className="mt-3.5 text-[14px] leading-5 text-atencao-texto">{[aviso.texto, aviso.onde].filter(Boolean).join(' ')}</p>
          )}
        </section>

        <Identidade form={form} set={set} setForm={setForm} lead={lead} db={db} />
        <Endereco form={form} set={set} setForm={setForm} />
        <Grupo titulo="Contato de emergência">
          <Campo rotulo="Nome" nome="emgName" form={form} set={set} />
          <Campo rotulo="Telefone" nome="emgPhone" form={form} set={set} mascara={formatPhone} inputMode="numeric" />
          <Campo rotulo="Parentesco" nome="emgRelation" form={form} set={set} />
        </Grupo>
        <Grupo titulo="Rotina de treino">
          <Escolha rotulo="Melhor horário" nome="melhorHorario" form={form} set={set} opcoes={HORARIOS.map((h) => ({ valor: h.id, nome: h.nome }))} />
          <Escolha rotulo="Dias por semana" nome="diasSemana" form={form} set={set} opcoes={DIAS_SEMANA.map((n) => ({ valor: String(n), nome: String(n) }))} />
        </Grupo>
        <Grupo titulo="Dados pessoais">
          <Escolha rotulo="Estado civil" nome="maritalStatus" form={form} set={set} opcoes={MARITAL_STATUS_OPTIONS} />
          <Campo rotulo="Profissão" nome="profession" form={form} set={set} />
        </Grupo>
      </div>

      <div className="shrink-0 border-t bg-popover px-5 pt-4 pb-5 sm:px-6">
        {perguntar ? (
          <div role="alertdialog" aria-label="Descartar o que mudou?">
            <p className="mb-3 text-[15px] font-medium">Descartar o que você mudou no cadastro?</p>
            <div className="flex gap-2">
              <Button size="lg" type="button" variant="destructive" className="flex-1" onClick={onFechar}>Descartar</Button>
              <Button size="lg" type="button" variant="secondary" className="flex-1" autoFocus onClick={() => setPerguntar(false)}>Continuar editando</Button>
            </div>
          </div>
        ) : (
          <>
            {salvando && <p role="status" className="mb-3 text-[14px] text-muted-foreground">Se fechar, a gravação continua.</p>}
            <div className="flex gap-2">
              <Button size="lg" type="button" variant="secondary" className="flex-1" onClick={() => (mudou && !salvando ? setPerguntar(true) : onFechar())}>{salvando ? 'Fechar' : 'Cancelar'}</Button>
              <Button size="lg" type="submit" className="flex-1" aria-disabled={salvando || undefined}>{salvando ? 'Salvando…' : 'Salvar'}</Button>
            </div>
          </>
        )}
      </div>
    </form>
  );
}

export function CadastroEmGaveta({ aberta, onFechar, lead, db, request, obrigatorio = null, onSave }) {
  const [perguntar, setPerguntar] = useState(false);
  const mudouRef = useRef(false);
  const fechar = () => { setPerguntar(false); mudouRef.current = false; onFechar(); };
  return (
    // Esc, o X e o clique fora perguntam antes de jogar fora o que foi digitado.
    <Sheet open={aberta} onOpenChange={(v) => { if (!v) { if (mudouRef.current) setPerguntar(true); else fechar(); } }}>
      <SheetContent
        tabIndex={-1}
        className="gap-0 outline-none data-[side=right]:w-full data-[side=right]:sm:max-w-[500px]"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          const alvo = request?.field && e.currentTarget.querySelector(`[name="${request.field}"]`);
          (alvo || e.currentTarget).focus();
        }}
        // A gaveta abre pelo endereço, sem gatilho: o foco volta ao Editar cadastro.
        onCloseAutoFocus={(e) => { e.preventDefault(); document.querySelector('[data-editar-cadastro]')?.focus(); }}
      >
        <div className="shrink-0 px-5 pt-5 pb-4 sm:px-6">
          <SheetTitle className="pr-12 text-[22px] leading-tight font-bold tracking-tight">Editar cadastro</SheetTitle>
          <SheetDescription className="mt-1 text-[15px] text-muted-foreground">{lead.name}</SheetDescription>
        </div>
        <Cadastro lead={lead} db={db} campo={request?.field} obrigatorio={obrigatorio} onFechar={fechar} onSave={onSave} perguntar={perguntar} setPerguntar={setPerguntar} mudouRef={mudouRef} />
      </SheetContent>
    </Sheet>
  );
}
