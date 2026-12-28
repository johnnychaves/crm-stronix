import { useEffect, useState, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { signInWithEmailAndPassword, setPersistence } from 'firebase/auth';
import { auth, persistenceFor } from '../../lib/firebase.js';
import { ArrowRight, Check, Lock, Mail } from 'lucide-react';
import { AuthLayout, AuthTenantChip } from './AuthLayout.jsx';
import { telaDaStronix } from '../../lib/marca.js';
import { AuthField, AuthInput, AuthPasswordToggle } from './AuthField.jsx';
import { AuthAlert, AuthStatus } from './AuthNotice.jsx';
import { NA_STRONIX, TITULO_NA_STRONIX } from './entrada.js';
import { RESET_PATH, PASSWORD_SAVED_MESSAGE, TOO_MANY_MESSAGE, readLoginArrival, resetLinkState, clearResetMemory } from '../../lib/passwordReset.js';

// O que a pessoa lê quando o Firebase recusa a entrada. O código do erro fica só
// no console.
function loginErrorMessage(code) {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'E-mail ou senha inválidos.';
    case 'auth/too-many-requests':
      return TOO_MANY_MESSAGE;
    case 'auth/network-request-failed':
      return 'Sem conexão com a internet. Confira a rede e tente de novo.';
    case 'auth/user-disabled':
      return 'Essa conta está desativada. Fale com o administrador da sua academia.';
    default:
      return 'Não deu para entrar agora. Tente de novo.';
  }
}

function LoginScreen({ authSetupError, urlTenant }) {
  const location = useLocation();
  const navigate = useNavigate();
  // Quem volta do "Esqueci a senha" chega com o e-mail e o aviso no estado da
  // navegação. O aviso vale uma vez: o estado é limpo logo depois, para o F5
  // não repetir.
  const [arrival] = useState(() => readLoginArrival(location.state));
  const [email, setEmail] = useState(arrival.email);
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(arrival.passwordReset ? PASSWORD_SAVED_MESSAGE : '');
  const [showPass, setShowPass] = useState(false);
  const [remember, setRemember] = useState(true);
  const formRef = useRef(null);
  // Trava do efeito: o estado é limpo uma vez só. O efeito depende do location e
  // o navigate o troca, então sem a trava o efeito rodaria de novo, sem parar.
  const arrivalCleared = useRef(false);

  useEffect(() => {
    if (!arrival.passwordReset || arrivalCleared.current) return;
    arrivalCleared.current = true;
    // O mesmo endereço, com a query e o hash, só que sem o estado. O replace
    // troca a entrada do histórico em vez de empilhar outra.
    navigate(location, { replace: true, state: null });
  }, [arrival.passwordReset, location, navigate]);

  // Dispara a animação de shake no card do formulário ao falhar.
  const triggerShake = () => {
    const el = formRef.current;
    if (!el) return;
    el.classList.remove('shake');
    void el.offsetWidth; // reflow para reiniciar a animação
    el.classList.add('shake');
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);

    try {
      // "Manter conectado" grava no mesmo lugar que o getAuth vigia (IndexedDB),
      // senão abrir outra aba derruba esta. Desmarcado, a sessão fica só nesta
      // aba. Falha aqui não bloqueia o login.
      await persistenceFor(remember).then((p) => setPersistence(auth, p)).catch(() => {});
      const normalizedEmail = email.trim().toLowerCase();
      await signInWithEmailAndPassword(auth, normalizedEmail, password);
      // Quem entrou não está mais no meio do "Esqueci a senha". Num computador
      // dividido, a memória da aba levaria a próxima pessoa ao passo 2 com o
      // e-mail desta conta. O login que falha deixa a memória como está.
      clearResetMemory();
    } catch (err) {
      console.error(err);
      setError(loginErrorMessage(err?.code));
      triggerShake();
    }

    setLoading(false);
  };

  // O "Esqueci a senha" recebe o e-mail digitado e a academia do endereço.
  const resetState = resetLinkState(email, urlTenant);
  const naStronix = telaDaStronix(urlTenant?.slug);

  return (
    <AuthLayout academia={urlTenant?.slug}>
      <div className="mb-7">
        {urlTenant?.found && <AuthTenantChip name={urlTenant.displayName} />}
        <h1 className={`font-display text-[26px] font-semibold tracking-tight ${TITULO_NA_STRONIX}`}>{naStronix ? 'Entrar' : 'Bem-vindo de volta'}</h1>
        <p className="text-[14px] text-gray-500 dark:text-neutral-400 mt-1.5 gestao:hidden">
          {urlTenant?.found
            ? <>Entre para acessar o painel da <span className="font-semibold text-gray-700 dark:text-neutral-200">{urlTenant.displayName}</span>.</>
            : 'Entre para acessar seu painel de vendas.'}
        </p>
        {urlTenant && urlTenant.found === false && (
          <p className="mt-2 text-[12px] text-amber-600 dark:text-amber-400 gestao:text-[15px] gestao:font-medium gestao:text-foreground">
            Academia “{urlTenant.slug}” não encontrada. Confira o link. Você ainda pode entrar normalmente.
          </p>
        )}
      </div>

      <AuthAlert message={authSetupError} className="mb-4" />
      <AuthAlert id="login-erro" message={error} className="mb-4" />
      <AuthStatus id="login-aviso" message={notice} className="mb-4" />

      <form ref={formRef} onSubmit={handleLogin} className="space-y-4">
        <AuthField label="E-mail" icon={Mail}>
          <AuthInput type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder={naStronix ? 'voce@email.com' : 'voce@stronilead.com.br'} autoComplete="username" required />
        </AuthField>

        <div>
          <AuthField label="Senha" icon={Lock}>
            {/* Quem volta com a senha nova já tem o e-mail preenchido, então o cursor
                vai para a senha, e o leitor de tela lê o aviso junto com o campo. */}
            <AuthInput
              type={showPass ? 'text' : 'password'}
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
              autoFocus={arrival.passwordReset}
              aria-describedby={notice ? 'login-aviso' : undefined}
              required
            />
            <AuthPasswordToggle shown={showPass} onToggle={() => setShowPass(s => !s)} />
          </AuthField>
          <div className="mt-2.5 flex items-center justify-between">
            <button type="button" onClick={() => setRemember(r => !r)} aria-pressed={remember} className="inline-flex items-center gap-2 group gestao:min-h-11 gestao:rounded-lg gestao:outline-none gestao:focus-visible:anel-foco">
              <span className={`w-[18px] h-[18px] rounded-[6px] gestao:size-5 grid place-items-center border transition ${remember ? 'bg-brand-600 border-brand-600 text-white' : 'border-gray-300 dark:border-white/20 text-transparent group-hover:border-gray-400 gestao:border-transparent gestao:bg-card'}`}>
                <Check className="w-3 h-3" />
              </span>
              <span className="text-[12.5px] text-gray-600 dark:text-neutral-300 font-medium gestao:text-[15px] gestao:text-foreground">Manter conectado</span>
            </button>
            <Link to={RESET_PATH} state={resetState} className="text-[12.5px] font-semibold text-brand-600 dark:text-brand-400 hover:text-brand-700 hover:underline gestao:inline-flex gestao:min-h-11 gestao:items-center gestao:rounded-lg gestao:text-[15px] gestao:font-semibold gestao:text-marca-texto gestao:outline-none gestao:focus-visible:anel-foco">
              Esqueci a senha
            </Link>
          </div>
        </div>

        <button type="submit" disabled={loading} className={`w-full h-12 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition active:scale-[.99] shadow-sm shadow-brand-600/20 disabled:opacity-90 disabled:cursor-default ${NA_STRONIX}`}>
          {loading
            ? (<><span className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white spin"></span> Entrando…</>)
            : (<>Entrar <ArrowRight className="w-4 h-4 gestao:hidden" /></>)}
        </button>
      </form>

      {/* Na STRONIX sai: é o mesmo caminho do "Esqueci a senha", logo acima. */}
      <p className="mt-7 gestao:hidden text-center text-[12.5px] text-gray-500 dark:text-neutral-400">
        Problemas para acessar?{' '}
        <Link to={RESET_PATH} state={resetState} className="font-semibold text-gray-700 dark:text-neutral-200 hover:underline">Recuperar acesso</Link>
      </p>
    </AuthLayout>
  );
}
export { LoginScreen };
