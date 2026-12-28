import { useId, useRef, useState } from 'react';
import { ChevronDown, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { lookupCep } from '../../lib/brazilLookups.js';
import { campoDoCadastro, DIAS_SEMANA, ENDERECO, HORARIOS, problemaDoCampo } from '../../lib/cadastroObrigatorio.js';
import { isMinorNow } from '../../lib/guardian.js';
import { formatCPF } from '../../lib/masks.js';

// Os campos do Cadastro obrigatório, desenhados onde a equipe os responde: no
// Novo lead e no passo "Dados do aluno" de quem lança o contrato. Quais campos
// aparecem e o que falta sai de src/lib/cadastroObrigatorio.js; aqui é só o
// desenho, no visual das duas gavetas. `form` é o do cadastro
// (`readClientRegistration`), e `onChange` recebe só o que mudou.
const INPUT = 'h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-[14px] font-medium text-slate-900 outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:border-brand-500 focus:ring-4 focus:ring-brand-500/12 aria-invalid:border-rose-400 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-white dark:[color-scheme:dark]';
const CHIP = 'inline-flex h-10 items-center rounded-full border px-3.5 text-[13.5px] font-medium transition active:scale-[.98] focus-visible:anel-foco';
const CHIP_ON = 'border-brand-600 bg-brand-50 font-semibold text-brand-700 dark:border-brand-400 dark:bg-brand-500/15 dark:text-brand-200';
const CHIP_OFF = 'border-slate-200 bg-white text-slate-700 hover:border-brand-200 dark:border-white/[0.1] dark:bg-white/[0.03] dark:text-slate-200 dark:hover:border-white/20';
const SEXOS = ['Feminino', 'Masculino', 'Outro'];

const formatCep = (v) => String(v ?? '').replace(/\D/g, '').slice(0, 8).replace(/^(\d{5})(\d)/, '$1-$2');
const opcoesDe = (lista) => (lista || []).map((o) => (typeof o === 'string' ? { valor: o, nome: o } : o));

function Campo({ rotulo, dica, erro, id, className, children }) {
  return (
    <div className={cn('min-w-0', className)}>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-[13px] font-semibold text-slate-700 dark:text-slate-200">{rotulo}</label>
        {dica && <span className="text-[12px] text-slate-500 dark:text-slate-400">{dica}</span>}
      </div>
      {children}
      {erro && <p id={`${id}-erro`} className="mt-1.5 text-[12.5px] text-rose-600 dark:text-rose-400">{erro}</p>}
    </div>
  );
}

function Escolha({ rotulo, opcoes, valor, onEscolher, className }) {
  return (
    <div className={className}>
      <p className="mb-1.5 text-[13px] font-semibold text-slate-700 dark:text-slate-200">{rotulo}</p>
      <div role="group" aria-label={rotulo} className="flex flex-wrap gap-2">
        {opcoes.map((o) => {
          const on = String(valor ?? '') === String(o.valor);
          return (
            <button key={o.valor} type="button" aria-pressed={on} aria-label={o.fala} onClick={() => onEscolher(o.valor)} className={cn(CHIP, on ? CHIP_ON : CHIP_OFF)}>
              {o.nome}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function CamposObrigatorios({ ids, form, onChange, hoje, catalogos = {}, opcionais = [], autoFocus = false, ondeLigarMenor = 'na ficha' }) {
  const base = useId();
  // O erro de formato só aparece depois de a pessoa sair do campo.
  const [tocado, setTocado] = useState({});
  const [cep, setCep] = useState('');
  const pedidoDoCep = useRef('');
  const tem = (id) => ids.includes(id);

  const buscarCep = async (valor) => {
    pedidoDoCep.current = valor;
    if (valor.replace(/\D/g, '').length !== 8) { setCep(''); return; }
    setCep('buscando');
    const achado = await lookupCep(valor);
    if (pedidoDoCep.current !== valor) return;
    if (!achado) { setCep('nao-achou'); return; }
    setCep('');
    // O CEP único da cidade não traz rua nem bairro: fica o que a pessoa digitou.
    onChange(Object.fromEntries(Object.entries({
      street: achado.street, neighborhood: achado.neighborhood, city: achado.city, state: achado.state,
    }).filter(([, v]) => v)));
  };

  const texto = (id, props = {}) => {
    const campo = campoDoCadastro(id);
    const { chave = campo.chave, rotulo = campo.nome, dica = opcionais.includes(id) ? 'opcional' : null, erro: erroProprio, className, mascara = (v) => v, ...input } = props;
    const domId = `${base}-${chave}`;
    const valor = form[chave] ?? '';
    const erro = erroProprio ?? (tocado[chave] && String(valor).trim() ? problemaDoCampo(id, form, hoje) : null);
    return (
      <Campo key={chave} id={domId} rotulo={rotulo} dica={dica} erro={erro} className={className}>
        <input
          id={domId} name={chave} autoComplete="off" value={valor} className={INPUT}
          aria-invalid={erro ? true : undefined} aria-describedby={erro ? `${domId}-erro` : undefined}
          autoFocus={autoFocus && ids[0] === id && chave === campo.chave}
          onBlur={() => setTocado((t) => ({ ...t, [chave]: true }))}
          onChange={(e) => onChange({ [chave]: mascara(e.target.value) })}
          {...input}
        />
      </Campo>
    );
  };

  const lista = (id, className) => {
    const campo = campoDoCadastro(id);
    const domId = `${base}-${campo.chave}`;
    return (
      <Campo key={id} id={domId} rotulo={campo.nome} className={className}>
        <div className="relative">
          <select id={domId} name={campo.chave} value={form[campo.chave] ?? ''} autoFocus={autoFocus && ids[0] === id} onChange={(e) => onChange({ [campo.chave]: e.target.value })} className={cn(INPUT, 'cursor-pointer appearance-none pr-9')}>
            <option value="">Selecione…</option>
            {opcoesDe(catalogos[id]).map((o) => <option key={o.valor} value={o.valor}>{o.nome}</option>)}
          </select>
          <ChevronDown size={15} aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-slate-400" />
        </div>
      </Campo>
    );
  };

  const chips = (id, opcoes) => (
    <Escolha
      key={id} className="@md:col-span-2" rotulo={campoDoCadastro(id).nome} opcoes={opcoes}
      valor={form[campoDoCadastro(id).chave]} onEscolher={(valor) => onChange({ [campoDoCadastro(id).chave]: valor })}
    />
  );

  const comEndereco = ids.some((id) => ENDERECO.includes(id));
  const menorPelaData = tem('nascimento') && !form.isMinor && !problemaDoCampo('nascimento', form, hoje)
    && isMinorNow({ isMinor: true, birthDate: new Date(`${form.birthDate}T00:00:00`) }, new Date(`${hoje}T12:00:00`));

  return (
    <div className="@container">
      <div className="grid gap-4 @md:grid-cols-2">
        {tem('cpf') && (form.isMinor ? (
          <>
            {texto('cpf', { rotulo: 'CPF do aluno', dica: 'um dos dois', inputMode: 'numeric', placeholder: '000.000.000-00', mascara: formatCPF })}
            {texto('cpf', {
              chave: 'guardianCpf', rotulo: 'CPF do responsável', inputMode: 'numeric', placeholder: '000.000.000-00', mascara: formatCPF,
              erro: tocado.guardianCpf && form.guardianCpf ? problemaDoCampo('cpf', { cpf: form.guardianCpf }) : null,
            })}
          </>
        ) : texto('cpf', { inputMode: 'numeric', placeholder: '000.000.000-00', mascara: formatCPF }))}
        {tem('nascimento') && texto('nascimento', { type: 'date', max: hoje })}
        {tem('email') && texto('email', { type: 'email', inputMode: 'email', placeholder: 'nome@exemplo.com', className: tem('cpf') !== tem('nascimento') ? '' : '@md:col-span-2' })}
        {menorPelaData && (
          <p role="status" className="text-[12.5px] text-amber-700 @md:col-span-2 dark:text-amber-400">Pela data, tem menos de 18 anos. Ligue a chave Menor de idade {ondeLigarMenor} para guardar o responsável.</p>
        )}
        {tem('sexo') && chips('sexo', SEXOS.map((s) => ({ valor: s, nome: s })))}
        {comEndereco && (
          <fieldset className="grid min-w-0 gap-4 @md:col-span-2 @md:grid-cols-6">
            <legend className="sr-only">Endereço</legend>
            {tem('cep') && texto('cep', {
              inputMode: 'numeric', placeholder: '00000-000', mascara: formatCep, className: '@md:col-span-2',
              ...(cep === 'buscando' ? { dica: <Loader2 size={13} role="img" aria-label="Buscando o CEP" className="animate-spin" /> } : {}),
              erro: cep === 'nao-achou' ? 'CEP não encontrado. Confira o número ou preencha o endereço.' : undefined,
              onChange: (e) => { const v = formatCep(e.target.value); onChange({ cep: v }); buscarCep(v); },
            })}
            {tem('rua') && texto('rua', { className: tem('cep') ? '@md:col-span-4' : '@md:col-span-6' })}
            {tem('numero') && texto('numero', { placeholder: '123 ou S/N', className: '@md:col-span-2' })}
            {tem('complemento') && texto('complemento', { placeholder: 'Apto, bloco', className: '@md:col-span-2' })}
            {tem('bairro') && texto('bairro', { className: '@md:col-span-2' })}
            {cep === 'nao-achou' ? (
              <>
                {texto('bairro', { chave: 'city', rotulo: 'Cidade', erro: null, className: '@md:col-span-4' })}
                {texto('bairro', { chave: 'state', rotulo: 'UF', erro: null, maxLength: 2, mascara: (v) => v.toUpperCase(), className: '@md:col-span-2' })}
              </>
            ) : form.city && (
              <p role="status" className="text-[13px] text-slate-500 @md:col-span-6 dark:text-slate-400">{[form.city, form.state].filter(Boolean).join(', ')}</p>
            )}
          </fieldset>
        )}
        {tem('origem') && lista('origem')}
        {tem('objetivo') && lista('objetivo')}
        {tem('modalidade') && chips('modalidade', opcoesDe(catalogos.modalidade))}
        {tem('horario') && chips('horario', HORARIOS.map((h) => ({ valor: h.id, nome: h.nome })))}
        {tem('professor') && lista('professor', '@md:col-span-2')}
        {tem('dias') && chips('dias', DIAS_SEMANA.map((n) => ({ valor: n, nome: String(n), fala: n === 1 ? '1 dia por semana' : `${n} dias por semana` })))}
      </div>
    </div>
  );
}
