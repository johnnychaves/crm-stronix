import { useState } from 'react';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../../lib/firebase.js';
import { passwordPolicyError, PASSWORD_RULE_TEXT } from '../../lib/passwordPolicy.js';
import { telaDaStronix } from '../../lib/marca.js';
import { Check, User, Lock, ArrowRight } from 'lucide-react';
import { AuthField, AuthInput, AuthPasswordToggle } from './AuthField.jsx';
import { AuthAlert } from './AuthNotice.jsx';
import { CaixaDaEntrada } from './CaixaDaEntrada.jsx';
import { NA_STRONIX, TEXTO_NA_STRONIX, TITULO_NA_STRONIX } from './entrada.js';

// Tela pública de aceite de convite (/?invite=<token>&t=<tenantId>). Cria a
// conta do convidado (e-mail vem do convite) e faz login automático.
function AcceptInviteScreen({ token, tenantId }) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError('');
    if (!name.trim()) { setError('Informe seu nome.'); return; }
    const passwordProblem = passwordPolicyError(password);
    if (passwordProblem) { setError(passwordProblem); return; }
    setLoading(true);
    try {
      const res = await fetch('/api/invite-accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenantId, token, password, name: name.trim() })
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Não foi possível aceitar o convite.');
        setLoading(false);
        return;
      }
      // Login automático e entrada no app (recarrega sem o ?invite).
      try {
        await signInWithEmailAndPassword(auth, data.email, password);
        window.location.replace('/');
        return;
      } catch {
        // Conta criada mas auto-login falhou: orienta login manual.
        setDone(true);
        setLoading(false);
      }
    } catch (err) {
      console.error(err);
      setError('Erro ao aceitar o convite. Tente novamente.');
      setLoading(false);
    }
  };

  return (
    <CaixaDaEntrada academia={tenantId} className="max-w-[400px]">
      {done ? (
        <div className="text-center gestao:text-left">
          <span className="mx-auto mb-4 w-12 h-12 rounded-2xl grid place-items-center bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300 gestao:mx-0 gestao:rounded-full gestao:bg-card gestao:text-tranquilo-texto">
            <Check className="w-6 h-6" />
          </span>
          <h1 className={`font-display text-[20px] font-semibold tracking-tight text-gray-900 dark:text-white ${TITULO_NA_STRONIX}`}>Conta criada!</h1>
          <p className={`mt-2 text-[13.5px] text-gray-500 dark:text-neutral-400 ${TEXTO_NA_STRONIX}`}>Faça login com seu e-mail e a senha que você acabou de definir.</p>
          <button onClick={() => window.location.replace('/')} className={`mt-6 w-full h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-[14px] font-semibold transition ${NA_STRONIX}`}>Ir para o login</button>
        </div>
      ) : (
        <>
          <h1 className={`font-display text-[22px] font-semibold tracking-tight text-gray-900 dark:text-white ${TITULO_NA_STRONIX}`}>Você foi convidado</h1>
          <p className={`mt-1.5 text-[13.5px] text-gray-500 dark:text-neutral-400 ${TEXTO_NA_STRONIX}`}>
            {telaDaStronix(tenantId)
              ? 'Crie sua conta para entrar no sistema da academia.'
              : <>Crie sua conta para acessar a academia <span className="font-semibold text-gray-700 dark:text-neutral-200 num">{tenantId}</span>.</>}
          </p>
          <AuthAlert message={error} className="mt-4" />
          <form onSubmit={submit} className="mt-5 space-y-4 gestao:mt-7">
            <AuthField label="Seu nome" icon={User}>
              <AuthInput type="text" value={name} onChange={e => setName(e.target.value)} placeholder="Nome completo" autoComplete="name" required />
            </AuthField>
            <AuthField label="Senha" icon={Lock} hint={PASSWORD_RULE_TEXT} hintId="convite-senha-regra">
              <AuthInput type={showPass ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} placeholder="Crie sua senha" autoComplete="new-password" aria-describedby="convite-senha-regra" required />
              <AuthPasswordToggle shown={showPass} onToggle={() => setShowPass(s => !s)} />
            </AuthField>
            <button type="submit" disabled={loading} className={`w-full h-12 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition active:scale-[.99] disabled:opacity-90 ${NA_STRONIX}`}>
              {loading ? (<><span className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white spin"></span> Criando…</>) : (<>Aceitar convite <ArrowRight className="w-4 h-4 gestao:hidden" /></>)}
            </button>
          </form>
        </>
      )}
    </CaixaDaEntrada>
  );
}
export { AcceptInviteScreen };
