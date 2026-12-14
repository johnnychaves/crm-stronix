import { useId } from 'react';
import { AlertTriangle, FileSignature, Info, Lock, Loader2 } from 'lucide-react';
import { formatCPF } from '../../lib/masks.js';
import { nomeDoCampo } from '../../lib/contratoModelos/campos.js';
import { emailPode, mascaraDeData, pedidosDoPasso } from '../../lib/contratoModelos/assinatura.js';
import { cn } from '../../lib/utils.js';
import { Switch } from '../ui/switch.jsx';

// O passo "Contrato para assinar" da gaveta de lançamento (modelos de contrato,
// etapa 2). Aparece só quando o contrato vendido tem modelo. Mostra o modelo e
// quem assina, pede na hora o que falta no cadastro (CPF, nascimento, RG,
// e-mail; o endereço fica para a aba Cadastro) e marca por onde mandar. O
// contrato sai junto com o lançamento. O estado mora na gaveta.
const CAMPO = 'h-11 rounded-xl border border-border bg-white px-3 text-[14px] font-normal text-foreground outline-none focus-visible:anel-foco dark:bg-white/[0.04]';
const MASCARA = {
  'aluno.cpf': formatCPF,
  'responsavel.cpf': formatCPF,
  'aluno.nascimento': mascaraDeData,
};
const DICA = { 'aluno.cpf': '000.000.000-00', 'responsavel.cpf': '000.000.000-00', 'aluno.nascimento': 'dd/mm/aaaa', 'aluno.email': 'nome@email.com' };

function Canal({ id, rotulo, detalhe, marcado, pode, onMudar }) {
  return (
    <label
      htmlFor={id}
      className={cn(
        'flex items-start gap-3 rounded-xl border border-border px-3.5 py-3 text-[13.5px] transition',
        pode ? 'cursor-pointer hover:border-slate-300' : 'cursor-not-allowed opacity-60',
        marcado && pode && 'border-brand-300 bg-brand-50/60 dark:border-brand-500/40 dark:bg-brand-500/10',
      )}
    >
      <input id={id} type="checkbox" className="mt-0.5 size-4 accent-brand-600" checked={marcado && pode} disabled={!pode} onChange={(e) => onMudar(e.target.checked)} />
      <span className="min-w-0">
        <span className="block font-semibold text-foreground">{rotulo}</span>
        <span className="block break-words text-[12.5px] text-muted-foreground">{detalhe}</span>
      </span>
    </label>
  );
}

export function PassoAssinatura({ previa, mandar, canais, dados, onMandar, onCanal, onDado }) {
  const id = useId();
  if (!previa) {
    return <p role="status" className="flex items-center gap-2 text-[13.5px] text-muted-foreground"><Loader2 size={15} className="animate-spin" aria-hidden="true" />Lendo o modelo do contrato…</p>;
  }
  if (previa.erro || !previa.modelo) {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-amber-300/60 bg-amber-50 px-3.5 py-2.5 text-[13px] leading-snug text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
        <AlertTriangle size={15} className="mt-px flex-none" aria-hidden="true" />
        <span>{previa.erro || previa.problema || 'Este contrato não tem modelo para assinar.'} O contrato é lançado mesmo assim, e dá para mandar depois pela ficha.</span>
      </div>
    );
  }
  const { pedidos, naFicha } = pedidosDoPasso(previa);
  const academia = previa.faltam?.academia || [];
  const podeEmail = emailPode(previa, dados);
  const email = previa.canais?.email;
  const zap = previa.canais?.zap;
  return (
    <div className="@container flex flex-col gap-3.5">
      <div className="flex items-start gap-3 rounded-2xl bg-slate-50 p-4 dark:bg-white/[0.04]">
        <span className="grid size-9 flex-none place-items-center rounded-xl bg-brand-600 text-white"><FileSignature size={17} aria-hidden="true" /></span>
        <div className="min-w-0 text-[13.5px]">
          <p className="font-semibold text-foreground">{previa.modelo.nome} <span className="font-normal text-muted-foreground">· versão {previa.modelo.versao}</span></p>
          <p className="text-muted-foreground">
            Quem assina: <b className="font-semibold text-foreground">{previa.quem?.nome || 'o aluno'}</b>{previa.quem?.papel === 'responsavel' ? ', responsável pelo aluno' : ''}
          </p>
          {previa.regra?.bloquear && (
            <p className="mt-1 flex items-center gap-1.5 text-[12.5px] text-amber-700 dark:text-amber-300">
              <Lock size={13} aria-hidden="true" />Sem assinar em {previa.regra.prazoDias} {previa.regra.prazoDias === 1 ? 'dia' : 'dias'}, entra em Clientes bloqueados.
            </p>
          )}
        </div>
      </div>

      <label htmlFor={`${id}-mandar`} className="flex items-center justify-between gap-3 rounded-xl border border-border px-3.5 py-3">
        <span className="text-[13.5px]">
          <span className="block font-semibold text-foreground">Mandar agora</span>
          <span className="block text-[12.5px] text-muted-foreground">{mandar ? 'O link vai junto com o lançamento.' : 'O contrato é lançado sem mandar. Dá para mandar pela ficha.'}</span>
        </span>
        <Switch id={`${id}-mandar`} checked={mandar} onCheckedChange={onMandar} />
      </label>

      {mandar && (
        <>
          {academia.length > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-300/60 bg-amber-50 px-3.5 py-2.5 text-[13px] leading-snug text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
              <AlertTriangle size={15} className="mt-px flex-none" aria-hidden="true" />
              <span>Falta no Perfil da academia: {academia.map(nomeDoCampo).join(', ')}. Quem cuida é o gestor, em Configurações.</span>
            </div>
          )}
          {naFicha.length > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-300/60 bg-amber-50 px-3.5 py-2.5 text-[13px] leading-snug text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
              <AlertTriangle size={15} className="mt-px flex-none" aria-hidden="true" />
              <span>Falta no cadastro: {naFicha.map(nomeDoCampo).join(', ')}. Complete na aba Cadastro da ficha.</span>
            </div>
          )}
          {pedidos.length > 0 && (
            <fieldset className="flex flex-col gap-2.5">
              <legend className="mb-1 text-[13px] font-semibold text-foreground">O contrato pede, e o cadastro ainda não tem</legend>
              {pedidos.map((k) => (
                <label key={k} htmlFor={`${id}-${k}`} className="flex flex-col gap-1 text-[12.5px] font-medium text-muted-foreground">
                  {nomeDoCampo(k)}
                  <input
                    id={`${id}-${k}`}
                    value={dados[k] || ''}
                    onChange={(e) => onDado(k, MASCARA[k] ? MASCARA[k](e.target.value) : e.target.value)}
                    inputMode={k === 'aluno.email' ? 'email' : k === 'aluno.rg' ? 'text' : 'numeric'}
                    type={k === 'aluno.email' ? 'email' : 'text'}
                    placeholder={DICA[k] || ''}
                    maxLength={k === 'aluno.email' ? 120 : 30}
                    autoComplete="off"
                    className={CAMPO}
                  />
                </label>
              ))}
              <p className="flex items-start gap-1.5 text-[12px] text-muted-foreground"><Info size={13} className="mt-px flex-none" aria-hidden="true" />Fica gravado no cadastro do aluno.</p>
            </fieldset>
          )}
          <fieldset className="grid gap-2 @md:grid-cols-2">
            <legend className="mb-1 text-[13px] font-semibold text-foreground">Por onde mandar</legend>
            <Canal
              id={`${id}-email`} rotulo="E-mail" marcado={canais.email} pode={podeEmail} onMudar={(v) => onCanal('email', v)}
              detalhe={email?.pode ? email.para : podeEmail ? String(dados['aluno.email'] || '').trim() : email?.motivo || 'Sem e-mail no cadastro.'}
            />
            <Canal
              id={`${id}-zap`} rotulo="WhatsApp, pelo Stronizap" marcado={canais.zap} pode={Boolean(zap?.pode)} onMudar={(v) => onCanal('zap', v)}
              detalhe={zap?.pode ? formatarTelefone(zap.para) : zap?.motivo || 'Sem WhatsApp.'}
            />
            <Canal id={`${id}-app`} rotulo="App do aluno" marcado={false} pode={false} onMudar={() => {}} detalhe="Quando o app for liberado aos alunos." />
          </fieldset>
        </>
      )}
    </div>
  );
}

function formatarTelefone(d) {
  const s = String(d || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  if (s.length === 11) return `(${s.slice(0, 2)}) ${s.slice(2, 7)}-${s.slice(7)}`;
  if (s.length === 10) return `(${s.slice(0, 2)}) ${s.slice(2, 6)}-${s.slice(6)}`;
  return s;
}
