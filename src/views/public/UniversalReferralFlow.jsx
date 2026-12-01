import { useEffect, useRef, useState } from 'react';
import './universalReferral.css';
import { formatCPF, formatPhone, phoneDigits } from '../../lib/masks.js';
import { isValidCpf } from '../../lib/brazilLookups.js';
import { accentVars } from '../../lib/accentColor.js';
import {
  NOT_FOUND_MESSAGE, TOO_MANY_MESSAGE, PASS_EXPIRED_MESSAGE, NETWORK_MESSAGE, FAILED_MESSAGE, UNAVAILABLE_MESSAGE,
  cpfDigitsOf, formatBirth, birthToIso, identifyStudent, sendReferral,
} from '../../lib/universalReferral.js';

// O passo a passo do link universal de indicação, no visual da pesquisa de NPS dos
// professores (opção A do mockup de 01/12/2026): uma pergunta por tela, barra de
// progresso em segmentos e botão fixo embaixo. O logo e a cor de destaque são da
// academia. O estado todo mora aqui, na memória da página: o CPF e o nascimento saem
// dela assim que o servidor reconhece a pessoa, e nada vai para a URL, o título ou o
// armazenamento do navegador.

const FONTES = 'https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700&family=Saira:wdth,wght@75..100,600..800&display=swap';
const STEPS = ['cpf', 'birth', 'hello', 'friend'];
const TOTAL = STEPS.length;
const EMPTY_FRIEND = { name: '', phone: '', modality: '' };
const FAIL_TEXT = {
  erro: NOT_FOUND_MESSAGE,
  limite: TOO_MANY_MESSAGE,
  rede: NETWORK_MESSAGE,
  indisponivel: UNAVAILABLE_MESSAGE,
  falha: FAILED_MESSAGE,
  expirou: PASS_EXPIRED_MESSAGE,
};
const QUESTION = {
  cpf: 'Qual é o seu CPF?',
  birth: 'Qual é a sua data de nascimento?',
  friend: 'Quem você quer trazer?',
};
const FOOT = 'Tem dúvida ou não é aluno ativo? Fale com a recepção.';
const firstName = (value) => String(value || '').trim().split(/\s+/)[0] || '';

const icon = (children, props = {}) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    {children}
  </svg>
);
const IconBack = () => icon(<path d="M15 5l-7 7 7 7" />);
const IconClock = () => icon(<><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>);
const IconPeople = () => icon(<><circle cx="9" cy="8.5" r="3.2" /><path d="M3.5 19c.6-3.3 2.8-5 5.5-5s4.9 1.7 5.5 5M16 6.2a3 3 0 0 1 0 5.6M18 14.4c1.6.7 2.5 2.2 2.9 4.1" /></>);
const IconLock = () => icon(<><rect x="5" y="11" width="14" height="9" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>, { strokeWidth: 2.2 });
const IconCheck = () => icon(<path d="M5 12.5l4.5 4.5L19 7.5" />, { strokeWidth: 2.8 });

function Alert({ children }) {
  return (
    <div className="ur-alert" role="alert">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5h.01" />
      </svg>
      <span>{children}</span>
    </div>
  );
}

function Barra({ n, onBack }) {
  return (
    <div className="ur-barra">
      {onBack
        ? <button type="button" className="ur-volta" aria-label="Voltar" onClick={onBack}><IconBack /></button>
        : <span aria-hidden="true" />}
      <div className="ur-segs" style={{ gridTemplateColumns: `repeat(${TOTAL}, 1fr)` }} role="img" aria-label={`Passo ${n} de ${TOTAL}`}>
        {Array.from({ length: TOTAL }, (_, i) => <i key={i} className={i < n ? 'on' : ''} />)}
      </div>
      <span className="ur-conta" aria-hidden="true">{n}/{TOTAL}</span>
    </div>
  );
}

export function UniversalReferralFlow({ slug, info }) {
  const modalities = info.modalities || [];
  const [step, setStep] = useState('cpf');
  const [cpf, setCpf] = useState('');
  const [birth, setBirth] = useState('');
  const [fail, setFail] = useState(null);
  const [who, setWho] = useState(null);
  const [friend, setFriend] = useState(EMPTY_FRIEND);
  const [website, setWebsite] = useState('');
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState('');
  const [sentName, setSentName] = useState('');
  const rootRef = useRef(null);
  const prevStep = useRef(null);
  // Cada pedido ao servidor guarda a época em que saiu. Quem recomeça (Não sou eu,
  // Voltar para o CPF) sobe a época, e a resposta que chega depois é ignorada por inteiro.
  const epoch = useRef(0);

  // As fontes do mockup, só nesta página.
  useEffect(() => {
    if (document.querySelector('link[data-ur-fontes]')) return;
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = FONTES;
    l.dataset.urFontes = '';
    document.head.appendChild(l);
  }, []);

  // Quando a tela muda, o campo da tela que abriu ganha o foco. Na abertura da página
  // não: o teclado do celular não deve subir sozinho. Comparar com a tela anterior (e
  // não com "já pintou") também vale no StrictMode do dev, que roda o efeito duas vezes
  // com a mesma tela.
  useEffect(() => {
    if (prevStep.current === null) { prevStep.current = step; return; }
    if (prevStep.current === step) return;
    prevStep.current = step;
    rootRef.current?.querySelector('[data-ur-focus]')?.focus({ preventScroll: true });
  }, [step]);

  const cpfOk = isValidCpf(cpfDigitsOf(cpf));
  const birthIso = birthToIso(birth);
  const nome = who?.firstName || '';
  const goTo = (next) => {
    setSendError('');
    setStep(next);
  };
  const setFriendField = (patch) => setFriend((f) => ({ ...f, ...patch }));

  // Abandona o pedido que está no ar: o botão destrava e a resposta dele, quando
  // chegar, não mexe em nada.
  const cancelPending = () => {
    epoch.current += 1;
    setBusy(false);
  };

  // Quem volta a se identificar recomeça: os dados da pessoa e do amigo saem da memória.
  const restart = (failKind = null) => {
    cancelPending();
    setWho(null);
    setFriend(EMPTY_FRIEND);
    setCpf('');
    setBirth('');
    setSendError('');
    setSentName('');
    setFail(failKind);
    goTo('cpf');
  };

  const confirmIdentity = async () => {
    if (busy || fail === 'limite' || !cpfOk || !birthIso) return;
    const mine = epoch.current;
    setBusy(true);
    setFail(null);
    const r = await identifyStudent({ slug, cpf, birthIso, website });
    if (mine !== epoch.current) return;
    setBusy(false);
    if (r.kind === 'ok') {
      setWho({ firstName: r.firstName, token: r.token });
      setCpf('');
      setBirth('');
      goTo('hello');
      return;
    }
    setFail(r.kind);
  };

  const emit = async () => {
    if (busy || !who) return;
    const mine = epoch.current;
    // O que foi no POST: o nome da tela de "enviado" sai daqui, e não do que a pessoa
    // editou enquanto a resposta demorava.
    const sending = { name: friend.name.trim(), phone: friend.phone, modality: friend.modality };
    setBusy(true);
    setSendError('');
    const r = await sendReferral({
      slug, token: who.token, name: sending.name, whatsapp: sending.phone, modalidade: sending.modality, website,
    });
    if (mine !== epoch.current) return;
    setBusy(false);
    if (r.kind === 'ok') {
      setSentName(r.firstName || firstName(sending.name));
      goTo('sent');
      return;
    }
    if (r.kind === 'expirou') { restart('expirou'); return; }
    setSendError(r.kind === 'rede' ? NETWORK_MESSAGE : r.message || FAILED_MESSAGE);
  };

  const gymName = info.displayName || 'Sua academia';
  const logo = info.logoDarkUrl || info.logoUrl || null;
  const helloText = `Tudo certo${nome ? `, ${nome}` : ''}?`;
  const announce = { cpf: QUESTION.cpf, birth: QUESTION.birth, hello: helloText, friend: QUESTION.friend, sent: 'Convite enviado.' }[step];
  const initials = (nome || 'A').slice(0, 2).toUpperCase();
  const cpfBad = cpfDigitsOf(cpf).length === 11 && !cpfOk;
  const birthBad = birth.length === 10 && !birthIso;
  const friendOk = friend.name.trim().length >= 2;
  const phoneOk = phoneDigits(friend.phone).length >= 10;
  const friendReady = friendOk && phoneOk;

  // Enter com o formulário incompleto leva o foco ao campo que falta, em vez de calar.
  const submitFriend = (e) => {
    e.preventDefault();
    if (busy) return;
    if (!friendOk) { rootRef.current?.querySelector('[data-ur-name]')?.focus(); return; }
    if (!phoneOk) { rootRef.current?.querySelector('[data-ur-phone]')?.focus(); return; }
    emit();
  };

  return (
    <div className="ur-root" ref={rootRef} style={accentVars(info.accentColor)}>
      <main className="ur-page">
        <div className="ur-brilho" aria-hidden="true" />
        <div className="ur-topo">
          {logo ? <img src={logo} alt={gymName} /> : <b className="ur-gname">{gymName}</b>}
        </div>

        {step === 'cpf' && (
          <>
            <Barra n={1} />
            <form
              className="ur-tela" autoComplete="off"
              onSubmit={(e) => { e.preventDefault(); if (cpfOk) goTo('birth'); }}
            >
              <div className="ur-corpo">
                <h1 className="ur-h1">Traga um amigo.</h1>
                <p className="ur-sub">Confirme que você é aluno e mande o convite. A equipe chama o seu amigo.</p>
                <div className="ur-fatos">
                  <span><IconClock />Leva 1 minuto</span>
                  <span><IconPeople />Só para alunos ativos</span>
                </div>
                <label className="ur-campo">
                  <span className="ur-rot">Seu CPF</span>
                  <input
                    className="ur-input" data-ur-focus type="text" inputMode="numeric" autoComplete="off"
                    spellCheck={false} autoCorrect="off"
                    aria-label="Seu CPF" aria-describedby={cpfBad ? 'ur-err-cpf' : 'ur-hint-cpf'} aria-invalid={cpfBad ? 'true' : undefined}
                    placeholder="000.000.000-00" value={cpf}
                    onChange={(e) => setCpf(formatCPF(e.target.value))}
                  />
                </label>
                {!cpfBad && <p id="ur-hint-cpf" className="ur-hint">Usamos só para achar o seu cadastro de aluno.</p>}
                {/* Fica sempre montado, vazio quando o CPF está certo: região viva que nasce já com o texto não é anunciada. */}
                <p id="ur-err-cpf" className="ur-status" role="status">{cpfBad ? 'Confira o CPF, ele parece incorreto.' : null}</p>
                <p id="ur-sr-cpf" className="ur-sr">Digite os 11 números do CPF para continuar.</p>
                {fail === 'expirou' && <Alert>{FAIL_TEXT.expirou}</Alert>}
                <p className="ur-foot">{FOOT}</p>
              </div>
              <div className="ur-acao">
                <button
                  className="ur-btn" type="submit" aria-describedby={cpfOk ? undefined : cpfBad ? 'ur-err-cpf' : 'ur-sr-cpf'}
                  aria-disabled={cpfOk ? undefined : 'true'}
                >
                  Continuar
                </button>
              </div>
            </form>
          </>
        )}

        {step === 'birth' && (
          <>
            <Barra n={2} onBack={() => { cancelPending(); setFail(null); goTo('cpf'); }} />
            <form
              className="ur-tela" autoComplete="off"
              onSubmit={(e) => { e.preventDefault(); confirmIdentity(); }}
            >
              <div className="ur-corpo">
                <h1 className="ur-pt">{QUESTION.birth}</h1>
                <div className="ur-campo">
                  {/* autoComplete="off" também aqui: o nascimento da pessoa não fica no preenchimento do navegador. */}
                  <input
                    className="ur-input" data-ur-focus type="text" inputMode="numeric" autoComplete="off"
                    spellCheck={false} autoCorrect="off"
                    aria-label="Sua data de nascimento" aria-describedby={birthBad ? 'ur-err-birth' : undefined}
                    aria-invalid={birthBad ? 'true' : undefined} placeholder="dd/mm/aaaa" value={birth}
                    onChange={(e) => { setBirth(formatBirth(e.target.value)); if (fail) setFail(null); }}
                  />
                </div>
                <p id="ur-err-birth" className="ur-status" role="status">{birthBad ? 'Confira a data.' : null}</p>
                <p id="ur-sr-birth" className="ur-sr">Digite a data de nascimento com dia, mês e ano para continuar.</p>
                <div className="ur-priv"><IconLock /><span>Usamos o CPF e a data só para conferir o seu cadastro de aluno.</span></div>
                {fail && fail !== 'expirou' && <Alert>{FAIL_TEXT[fail]}</Alert>}
                <p className="ur-foot">{FOOT}</p>
              </div>
              <div className="ur-acao">
                <button
                  className="ur-btn" type="submit" aria-describedby={birthIso ? undefined : birthBad ? 'ur-err-birth' : 'ur-sr-birth'}
                  aria-disabled={!birthIso || busy || fail === 'limite' ? 'true' : undefined}
                >
                  {busy ? 'Conferindo…' : 'Confirmar que sou aluno'}
                </button>
              </div>
            </form>
          </>
        )}

        {step === 'hello' && who && (
          <>
            <Barra n={3} />
            <div className="ur-tela">
              <div className="ur-corpo">
                <div className="ur-prof">
                  <div className="ur-av"><span aria-hidden="true">{initials}</span></div>
                  <div><b>{nome || 'Aluno'}</b><small>Aluno confirmado</small></div>
                </div>
                {/* O foco cai no título, não no botão: Enter duas vezes seguidas não confirma sem querer. */}
                <h1 className="ur-pt" tabIndex={-1} data-ur-focus>{helloText}</h1>
                <p className="ur-sub">Confira se é você antes de indicar alguém.</p>
                <p className="ur-foot">{FOOT}</p>
              </div>
              <div className="ur-acao">
                <div className="ur-botoes">
                  <button className="ur-btn ghost" type="button" onClick={() => restart()}>Não sou eu</button>
                  <button className="ur-btn" type="button" onClick={() => goTo('friend')}>Sim, sou eu</button>
                </div>
              </div>
            </div>
          </>
        )}

        {step === 'friend' && who && (
          <>
            <Barra n={4} onBack={() => goTo('hello')} />
            <form className="ur-tela" autoComplete="off" onSubmit={submitFriend}>
              <div className="ur-corpo">
                <div className="ur-quem">
                  <div className="ur-av mini"><span aria-hidden="true">{initials}</span></div>
                  <b>{nome || 'Aluno'}</b>
                  <button className="ur-link" type="button" onClick={() => restart()}>Não sou eu</button>
                </div>
                <h1 className="ur-pt" style={{ marginTop: 18 }}>{QUESTION.friend}</h1>
                <label className="ur-campo" style={{ marginTop: 20 }}>
                  <span className="ur-rot">Nome do seu amigo</span>
                  <input
                    className="ur-input menor" data-ur-focus data-ur-name type="text" autoComplete="off" maxLength={120} spellCheck={false}
                    aria-label="Nome do seu amigo" aria-describedby="ur-sr-friend" placeholder="Nome e sobrenome" value={friend.name}
                    onChange={(e) => setFriendField({ name: e.target.value })}
                  />
                </label>
                <p id="ur-sr-friend" className="ur-sr">Escreva o nome do seu amigo para continuar.</p>
                <label className="ur-campo" style={{ marginTop: 16 }}>
                  <span className="ur-rot">WhatsApp do seu amigo</span>
                  <input
                    className="ur-input menor" data-ur-phone type="tel" inputMode="tel" autoComplete="off"
                    spellCheck={false} autoCorrect="off"
                    aria-label="WhatsApp do seu amigo" aria-describedby="ur-hint-phone" placeholder="(51) 9 9999-0000" value={friend.phone}
                    onChange={(e) => setFriendField({ phone: formatPhone(e.target.value) })}
                  />
                </label>
                <p id="ur-hint-phone" className="ur-hint">A equipe chama nesse número para combinar a primeira visita.</p>
                <p id="ur-sr-phone" className="ur-sr">Digite o WhatsApp do seu amigo com DDD para continuar.</p>
                {modalities.length > 0 && (
                  <div className="ur-campo" role="group" aria-labelledby="ur-mod-rot" style={{ marginTop: 20 }}>
                    <span id="ur-mod-rot" className="ur-rot">O que seu amigo quer treinar? (opcional)</span>
                    <div className="ur-chips">
                      {modalities.map((m) => (
                        <button
                          key={m} type="button" className="ur-chip" aria-pressed={friend.modality === m}
                          onClick={() => setFriendField({ modality: friend.modality === m ? '' : m })}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {sendError && <Alert>{sendError}</Alert>}
                <p className="ur-foot">{FOOT}</p>
              </div>
              <div className="ur-acao">
                <button
                  className="ur-btn" type="submit"
                  aria-describedby={friendReady ? undefined : friendOk ? 'ur-sr-phone' : 'ur-sr-friend'}
                  aria-disabled={friendReady && !busy ? undefined : 'true'}
                >
                  {busy ? 'Enviando…' : 'Enviar convite'}
                </button>
              </div>
            </form>
          </>
        )}

        {step === 'sent' && (
          <div className="ur-tela">
            <div className="ur-corpo ur-enviado">
              <div className="ur-selo">{logo ? <img src={logo} alt="" /> : <IconCheck />}</div>
              <h1 className="ur-h1">Convite enviado.</h1>
              <p className="ur-sub">A equipe da {gymName} vai chamar {sentName} no WhatsApp.</p>
              <div className="ur-caixa">
                <b>Quer indicar mais alguém?</b>
                <p>É só mandar outro nome e WhatsApp.</p>
              </div>
              <p className="ur-foot">Pode fechar esta página.</p>
            </div>
            <div className="ur-acao">
              <button
                className="ur-btn" type="button" data-ur-focus
                onClick={() => { setFriend(EMPTY_FRIEND); setSentName(''); setSendError(''); goTo('friend'); }}
              >
                Indicar outro amigo
              </button>
              <button className="ur-btn ghost" type="button" onClick={() => restart()}>Terminar</button>
            </div>
          </div>
        )}
      </main>

      <p className="ur-sr ur-live" aria-live="polite">{announce}</p>
      <input
        type="text" name="website" className="ur-hp" tabIndex={-1} aria-hidden="true" autoComplete="off"
        value={website} onChange={(e) => setWebsite(e.target.value)}
      />
    </div>
  );
}
