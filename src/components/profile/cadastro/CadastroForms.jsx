import { useId } from 'react';
import { AlertTriangle, Baby, Briefcase, Calendar, IdCard, Mail, Phone, User, Users } from 'lucide-react';
import { isValidCpf } from '../../../lib/brazilLookups.js';
import { MARITAL_STATUS_OPTIONS } from '../../../lib/clientRegistration.js';
import { GUARDIAN_RELATIONSHIPS } from '../../../lib/guardian.js';
import { formatCPF, formatPhone } from '../../../lib/masks.js';
import { cn } from '../../../lib/utils.js';
import { useBuscaCep } from '../../../hooks/useBuscaCep.js';
import { useAvisosDaIdentidade } from '../../../hooks/useCadastro.js';
import { StyledInput, StyledSelect } from '../../ui/Field.jsx';
import { Switch } from '../../ui/switch.jsx';
import { GuardianLinkCard, GuardianNameField } from '../GuardianLink.jsx';

// Os formulários das quatro seções do Cadastro da ficha. Cada controle leva
// `name` com a chave do formulário: é por ele que a aba (CadastroTab) acha o
// campo onde o cursor cai ao abrir a seção. O rótulo é em frase normal: o
// `Field` antigo escreve em caixa alta. A grade quebra pelo espaço do cartão
// (`@container` no corpo da seção), e não pela largura da janela.
const GRID = 'grid grid-cols-1 gap-3.5 @xs:grid-cols-6';

// `msgId` é o id da dica ou do erro, para o campo apontar com aria-describedby.
export function Fld({ label, required, hint, error, msgId, className, children }) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <label className="flex min-w-0 flex-col gap-1.5">
        <span className="text-[12.5px] gestao:text-[14px] font-medium text-muted-foreground">
          {label}
          {required && <span aria-hidden="true" className="ml-0.5 text-accent-600 dark:text-accent-400">*</span>}
        </span>
        {children}
      </label>
      {hint && !error && <span id={msgId} className="text-[12px] text-muted-foreground">{hint}</span>}
      {error && <span id={msgId} className="text-[12px] text-rose-700 dark:text-rose-300">{error}</span>}
    </div>
  );
}

function IdentityForm({ form, set, setMany, lead, db }) {
  const ids = useId();
  const cpfMsgId = `${ids}-cpf`;
  const zapMsgId = `${ids}-zap`;
  const guardianCpfMsgId = `${ids}-guardian-cpf`;
  const {
    linked, guardianDigits, guardianTooShort, guardianNotice, duplicate, ownNotice, sameAsGuardian, cpfInvalid, guardianCpfInvalid, adultNote,
  } = useAvisosDaIdentidade({ form, lead, db });

  return (
    <div className={GRID}>
      <Fld label="Nome completo" required className="@xs:col-span-6">
        <StyledInput autoComplete="off" name="name" aria-required="true" icon={<User size={15} />} value={form.name}
          onChange={(e) => set('name', e.target.value)} placeholder="Nome e sobrenome" />
      </Fld>

      <div className="min-w-0 @xs:col-span-3">
        <Fld label={form.isMinor ? 'WhatsApp do aluno' : 'WhatsApp'} required={!form.isMinor} hint={form.isMinor ? 'Opcional' : undefined}>
          <StyledInput autoComplete="off" name="whatsapp" icon={<Phone size={15} />} inputMode="numeric" value={form.whatsapp}
            aria-invalid={duplicate ? 'true' : undefined}
            aria-describedby={duplicate || sameAsGuardian || ownNotice.length > 0 ? zapMsgId : undefined}
            onChange={(e) => set('whatsapp', formatPhone(e.target.value))} placeholder="(51) 9 0000-0000"
            className={duplicate ? '!border-rose-400 focus:!ring-rose-400/15' : (sameAsGuardian ? '!border-amber-400' : '')} />
        </Fld>
        {/* Região viva desde a montagem: o aviso que chega depois do debounce é lido. */}
        <div id={zapMsgId} aria-live="polite">
          {duplicate ? (
            <div className="mt-1.5 flex items-start gap-1.5 text-[12px] text-rose-700 dark:text-rose-300">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>Já existe: <strong>{duplicate.name}</strong>{duplicate.consultantName ? ` · ${duplicate.consultantName}` : ''}{duplicate.status ? ` (${duplicate.status})` : ''}</span>
            </div>
          ) : sameAsGuardian ? (
            <div className="mt-1.5 flex items-start gap-1.5 text-[12px] text-amber-700 dark:text-amber-300">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>Esse é o telefone do responsável. Se o aluno não tem WhatsApp próprio, deixe em branco.</span>
            </div>
          ) : ownNotice.length > 0 ? (
            <div className="mt-1.5 text-[12px] text-muted-foreground">{ownNotice[0]}</div>
          ) : null}
        </div>
      </div>

      <Fld label="CPF" error={cpfInvalid ? 'CPF inválido' : undefined} msgId={cpfMsgId} className="@xs:col-span-3">
        <StyledInput autoComplete="off" name="cpf" icon={<IdCard size={15} />} inputMode="numeric" value={form.cpf}
          aria-invalid={cpfInvalid ? 'true' : undefined}
          aria-describedby={cpfInvalid ? cpfMsgId : undefined}
          onChange={(e) => set('cpf', formatCPF(e.target.value))} placeholder="000.000.000-00" />
      </Fld>

      <div className="flex flex-col gap-3 rounded-xl border border-border p-3 @xs:col-span-6">
        <label className="flex cursor-pointer items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-500/[0.12] dark:text-brand-300">
              <Baby size={16} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold leading-tight text-foreground">Menor de idade</span>
              <span className="block text-[12px] text-muted-foreground">{adultNote || 'O contato passa a ser o responsável'}</span>
            </span>
          </span>
          <Switch checked={form.isMinor} onCheckedChange={(on) => set('isMinor', on)} />
        </label>
        {form.isMinor && (
          <div className="grid grid-cols-1 gap-3.5 @xs:grid-cols-2">
            {linked ? (
              <div className="@xs:col-span-2">
                <GuardianLinkCard name={form.guardianName} phone={form.guardianPhone} leadId={form.guardianLeadId}
                  onUnlink={() => set('guardianLeadId', '')} />
              </div>
            ) : (
              <Fld label="Nome do responsável" required className="@xs:col-span-2">
                <GuardianNameField db={db} excludeId={lead.id} name={form.guardianName}
                  onName={(v) => set('guardianName', v)}
                  // Outro responsável, outro CPF: o do cadastro dele, quando é um CPF de verdade.
                  onPick={(fields, escolhido) => setMany({ ...fields, guardianCpf: isValidCpf(escolhido?.cpf) ? formatCPF(escolhido.cpf) : '' })}
                  renderInput={(p) => (
                    <StyledInput {...p} name="guardianName" aria-required="true" icon={<Users size={15} />} />
                  )} />
              </Fld>
            )}
            {/* Vinculado com telefone no cadastro dele: o número já está no card. */}
            <div className={cn('min-w-0', linked && guardianDigits.length >= 10 && 'hidden')}>
              <Fld label="Telefone do responsável" required>
                <StyledInput autoComplete="off" name="guardianPhone" aria-required="true" icon={<Phone size={15} />} inputMode="numeric" value={form.guardianPhone}
                  onChange={(e) => set('guardianPhone', formatPhone(e.target.value))} placeholder="(51) 9 0000-0000"
                  className={guardianTooShort ? '!border-amber-400' : ''} />
              </Fld>
              {guardianTooShort && (
                <div className="mt-1.5 text-[12px] text-amber-700 dark:text-amber-300">Número incompleto. Inclua DDD + 9 dígitos.</div>
              )}
            </div>
            <Fld label="Parentesco">
              <StyledSelect autoComplete="off" name="guardianRelation" value={form.guardianRelation} onChange={(e) => set('guardianRelation', e.target.value)}>
                <option value="">Selecione…</option>
                {GUARDIAN_RELATIONSHIPS.map((r) => <option key={r}>{r}</option>)}
              </StyledSelect>
            </Fld>
            <Fld label="CPF do responsável" error={guardianCpfInvalid ? 'CPF inválido' : undefined} msgId={guardianCpfMsgId}
              hint="Abre o contrato para assinar">
              <StyledInput autoComplete="off" name="guardianCpf" icon={<IdCard size={15} />} inputMode="numeric" value={form.guardianCpf || ''}
                aria-invalid={guardianCpfInvalid ? 'true' : undefined}
                aria-describedby={guardianCpfMsgId}
                onChange={(e) => set('guardianCpf', formatCPF(e.target.value))} placeholder="000.000.000-00" />
            </Fld>
            {guardianNotice.length > 0 && (
              <div className="flex flex-col gap-0.5 text-[12px] text-muted-foreground @xs:col-span-2">
                {guardianNotice.map((linha) => <span key={linha}>{linha}</span>)}
              </div>
            )}
          </div>
        )}
      </div>

      <Fld label="RG" className="@xs:col-span-3">
        <StyledInput autoComplete="off" name="rg" value={form.rg} onChange={(e) => set('rg', e.target.value)} placeholder="Documento de identidade" />
      </Fld>
      <Fld label="Data de nascimento" className="@xs:col-span-3">
        <StyledInput autoComplete="off" name="birthDate" type="date" icon={<Calendar size={15} />} value={form.birthDate}
          onChange={(e) => set('birthDate', e.target.value)} />
      </Fld>
      <Fld label="Sexo" className="@xs:col-span-3">
        <StyledSelect autoComplete="off" name="sexo" value={form.sexo} onChange={(e) => set('sexo', e.target.value)}>
          <option value="">Selecione…</option>
          <option>Feminino</option>
          <option>Masculino</option>
          <option>Outro</option>
        </StyledSelect>
      </Fld>
      <Fld label="E-mail" className="@xs:col-span-6">
        <StyledInput autoComplete="off" name="email" type="email" icon={<Mail size={15} />} value={form.email}
          onChange={(e) => set('email', e.target.value)} placeholder="email@exemplo.com" />
      </Fld>
    </div>
  );
}

export function AddressForm({ form, set, setForm }) {
  const { buscando, buscar } = useBuscaCep(setForm);
  return (
    <div className={GRID}>
      <Fld label="CEP" hint={buscando ? 'Buscando…' : undefined} className="@xs:col-span-2">
        <StyledInput autoComplete="off" name="cep" inputMode="numeric" value={form.cep} onChange={(e) => set('cep', e.target.value)} onBlur={() => buscar(form.cep)} placeholder="00000-000" />
      </Fld>
      <Fld label="Rua" className="@xs:col-span-4">
        <StyledInput autoComplete="off" name="street" value={form.street} onChange={(e) => set('street', e.target.value)} placeholder="Av. Exemplo" />
      </Fld>
      <Fld label="Número" className="@xs:col-span-2">
        <StyledInput autoComplete="off" name="number" value={form.number} onChange={(e) => set('number', e.target.value)} placeholder="123" />
      </Fld>
      <Fld label="Complemento" className="@xs:col-span-4">
        <StyledInput autoComplete="off" name="complement" value={form.complement} onChange={(e) => set('complement', e.target.value)} placeholder="Sala, andar…" />
      </Fld>
      <Fld label="Bairro" className="@xs:col-span-6">
        <StyledInput autoComplete="off" name="neighborhood" value={form.neighborhood} onChange={(e) => set('neighborhood', e.target.value)} placeholder="Centro" />
      </Fld>
      <Fld label="Cidade" className="@xs:col-span-4">
        <StyledInput autoComplete="off" name="city" value={form.city} onChange={(e) => set('city', e.target.value)} placeholder="Cidade" />
      </Fld>
      <Fld label="UF" className="@xs:col-span-2">
        <StyledInput autoComplete="off" name="state" value={form.state} maxLength={2} onChange={(e) => set('state', e.target.value.toUpperCase())} placeholder="UF" />
      </Fld>
    </div>
  );
}

function EmergencyForm({ form, set }) {
  return (
    <div className={GRID}>
      <Fld label="Nome" className="@xs:col-span-6">
        <StyledInput autoComplete="off" name="emgName" icon={<User size={15} />} value={form.emgName} onChange={(e) => set('emgName', e.target.value)}
          placeholder="Quem acionar" />
      </Fld>
      <Fld label="Telefone" className="@xs:col-span-3">
        <StyledInput autoComplete="off" name="emgPhone" icon={<Phone size={15} />} inputMode="numeric" value={form.emgPhone}
          onChange={(e) => set('emgPhone', formatPhone(e.target.value))} placeholder="(51) 9 0000-0000" />
      </Fld>
      <Fld label="Parentesco" className="@xs:col-span-3">
        <StyledInput autoComplete="off" name="emgRelation" value={form.emgRelation} onChange={(e) => set('emgRelation', e.target.value)}
          placeholder="Cônjuge, pai, mãe, amigo…" />
      </Fld>
    </div>
  );
}

function PersonalForm({ form, set }) {
  return (
    <div className={GRID}>
      <Fld label="Estado civil" className="@xs:col-span-3">
        <StyledSelect autoComplete="off" name="maritalStatus" value={form.maritalStatus} onChange={(e) => set('maritalStatus', e.target.value)}>
          <option value="">Selecione…</option>
          {MARITAL_STATUS_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
        </StyledSelect>
      </Fld>
      <Fld label="Profissão" className="@xs:col-span-3">
        <StyledInput autoComplete="off" name="profession" icon={<Briefcase size={15} />} value={form.profession}
          onChange={(e) => set('profession', e.target.value)} placeholder="Ex.: Fisioterapeuta" />
      </Fld>
    </div>
  );
}

export function SectionForm({ sectionId, form, setForm, lead, db }) {
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setMany = (fields) => setForm((f) => ({ ...f, ...fields }));
  if (sectionId === 'identidade') return <IdentityForm form={form} set={set} setMany={setMany} lead={lead} db={db} />;
  if (sectionId === 'endereco') return <AddressForm form={form} set={set} setForm={setForm} />;
  if (sectionId === 'emergencia') return <EmergencyForm form={form} set={set} />;
  return <PersonalForm form={form} set={set} />;
}
