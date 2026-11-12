import { useEffect, useRef, useState } from 'react';
import './universalReferral.css';
import { formatCPF, formatPhone, phoneDigits } from '../../lib/masks.js';
import { isValidCpf } from '../../lib/brazilLookups.js';
import {
  NOT_FOUND_MESSAGE, TOO_MANY_MESSAGE, PASS_EXPIRED_MESSAGE, NETWORK_MESSAGE, FAILED_MESSAGE, UNAVAILABLE_MESSAGE,
  cpfDigitsOf, formatBirth, birthToIso, maskedCpf, identifyStudent, sendReferral,
} from '../../lib/universalReferral.js';

// O passo a passo do link universal de indicação (mockup F, aprovado em
// 11/11/2026). O estado todo mora aqui, na memória da página: o CPF e o
// nascimento saem dela assim que o servidor reconhece a pessoa, e nada vai para
// a URL, o título ou o armazenamento do navegador.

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
  birth: 'E a sua data de nascimento?',
  friend: 'Quem vem treinar com você?',
  phone: 'Qual o WhatsApp do seu amigo?',
  modality: 'O que seu amigo quer treinar?',
};
const LABEL = {
  cpf: 'Seu CPF',
  birth: 'Data de nascimento',
  friend: 'Nome do amigo',
  phone: 'WhatsApp',
  modality: 'Modalidade',
};
const firstName = (value) => String(value || '').trim().split(/\s+/)[0] || '';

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

function Step({ n, status, question, label, summary, editLabel, onEdit, children }) {
  return (
    <section className="ur-step" data-status={status}>
      <div className="ur-step-head">
        <span className="ur-dot" aria-hidden="true">{n}</span>
        {status === 'active'
          ? <h2 className="ur-step-q">{question}</h2>
          : <span className="ur-step-l">{label}</span>}
        {status === 'done' && (
          <span className="ur-step-sum">
            <b>{summary}</b>
            <button className="ur-link" type="button" aria-label={editLabel} onClick={onEdit}>Editar</button>
          </span>
        )}
      </div>
      {status === 'active' && <div className="ur-step-body">{children}</div>}
    </section>
  );
}

export function UniversalReferralFlow({ slug, info }) {
  const modalities = info.modalities || [];
  const order = ['cpf', 'birth', 'friend', 'phone', ...(modalities.length ? ['modality'] : []), 'review', 'sent'];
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
  const [pulse, setPulse] = useState({ kind: 'enter', n: 0 });
  const rootRef = useRef(null);
  const prevStep = useRef(null);

  // Quando o passo muda, o campo do passo que abriu ganha o foco. Na abertura da
  // página não: o teclado do celular não deve subir sozinho. Comparar com o passo
  // anterior (e não com "já pintou") também vale no StrictMode do dev, que roda o
  // efeito duas vezes com o mesmo passo.
  useEffect(() => {
    if (prevStep.current === null) { prevStep.current = step; return; }
    if (prevStep.current === step) return;
    prevStep.current = step;
    rootRef.current?.querySelector('[data-ur-focus]')?.focus({ preventScroll: true });
  }, [step]);

  const idx = order.indexOf(step);
  const cpfOk = isValidCpf(cpfDigitsOf(cpf));
  const birthIso = birthToIso(birth);
  const nome = who?.firstName || '';
  const statusOf = (key) => {
    const i = order.indexOf(key);
    return i < idx ? 'done' : i === idx ? 'active' : 'wait';
  };
  const nextAfter = (key) => order[order.indexOf(key) + 1];
  // Como no mockup, o passe só dá o tranco (ou cai, ao emitir) quando a pessoa
  // avança. Voltar (Editar, Não sou eu, Indicar outro amigo) não mexe nele.
  const goTo = (next, kind = 'tick') => {
    setStep(next);
    setPulse((p) => ({ kind: order.indexOf(next) > idx ? kind : '', n: p.n + 1 }));
  };
  const setFriendField = (patch) => setFriend((f) => ({ ...f, ...patch }));

  // Quem volta a se identificar recomeça: o passe do amigo e os dados da pessoa
  // saem da memória.
  const restart = (failKind = null) => {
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
    if (busy || !cpfOk || !birthIso) return;
    setBusy(true);
    setFail(null);
    const r = await identifyStudent({ slug, cpf, birthIso, website });
    setBusy(false);
    if (r.kind === 'ok') {
      setWho({ firstName: r.firstName, token: r.token });
      setCpf('');
      setBirth('');
      goTo('friend');
      return;
    }
    setFail(r.kind);
  };

  const emit = async () => {
    if (busy || !who) return;
    setBusy(true);
    setSendError('');
    const r = await sendReferral({
      slug, token: who.token, name: friend.name.trim(), whatsapp: friend.phone, modalidade: friend.modality, website,
    });
    setBusy(false);
    if (r.kind === 'ok') {
      setSentName(r.firstName || firstName(friend.name));
      goTo('sent', 'enter');
      return;
    }
    if (r.kind === 'expirou') { restart('expirou'); return; }
    setSendError(r.kind === 'rede' ? NETWORK_MESSAGE : r.message || FAILED_MESSAGE);
  };

  const passName = step === 'sent' ? sentName : firstName(friend.name);
  const announce = step === 'sent'
    ? `Passe emitido${nome ? `, ${nome}` : ''}.`
    : step === 'review' ? `Tudo certo${nome ? `, ${nome}` : ''}?` : QUESTION[step];

  return (
    <div className="ur-root" ref={rootRef}>
      <main className="ur-page">
        <div className="ur-gym">
          {info.logoUrl
            ? <img className="ur-logo" src={info.logoUrl} alt="" />
            : <div className="ur-logo" aria-hidden="true">{(info.displayName || 'A').slice(0, 1).toUpperCase()}</div>}
          <div className="ur-gname">{info.displayName}</div>
        </div>

        <h1 className="ur-h1">{step === 'sent' ? `Passe emitido${nome ? `, ${nome}` : ''}.` : 'Traga um amigo.'}</h1>

        <div key={pulse.n} className={`ur-pass ${pulse.kind}${step === 'sent' ? ' big' : ''}`} aria-hidden="true">
          <div className="ur-pass-in">
            <div className="ur-seal">EMITIDO</div>
            <div className="ur-pass-main">
              <p className="ur-pass-k">Passe de visita para</p>
              <p className={`ur-pass-name${passName ? '' : ' empty'}`}>{passName || 'Para quem?'}</p>
              <p className="ur-pass-line">
                <span className={friend.phone ? '' : 'off'}>{friend.phone || 'WhatsApp pendente'}</span>
                <span>{friend.modality}</span>
              </p>
            </div>
            <div className="ur-pass-stub">
              <span>{who ? `Indicação de ${nome || 'aluno'}` : 'Indicação sua'}</span>
              <span>{info.displayName}</span>
            </div>
          </div>
        </div>

        {step !== 'sent' ? (
          <div className="ur-steps">
            {!who && (
              <>
                <Step
                  n={1} status={statusOf('cpf')} question={QUESTION.cpf} label={LABEL.cpf}
                  summary={maskedCpf(cpf)} editLabel="Editar CPF" onEdit={() => { setFail(null); goTo('cpf'); }}
                >
                  <form
                    autoComplete="off"
                    onSubmit={(e) => { e.preventDefault(); if (cpfOk) goTo('birth'); }}
                  >
                    <input
                      className="ur-input cpf" data-ur-focus type="text" inputMode="numeric" autoComplete="off"
                      aria-label="Seu CPF" placeholder="000.000.000-00" value={cpf}
                      onChange={(e) => setCpf(formatCPF(e.target.value))}
                    />
                    <p className="ur-hint">
                      {cpfDigitsOf(cpf).length === 11 && !cpfOk
                        ? 'Confira o CPF, ele parece incorreto.'
                        : 'Usamos só para achar o seu cadastro de aluno.'}
                    </p>
                    {fail === 'expirou' && <Alert>{FAIL_TEXT.expirou}</Alert>}
                    <button className="ur-btn" type="submit" disabled={!cpfOk}>Continuar</button>
                  </form>
                </Step>

                <Step n={2} status={statusOf('birth')} question={QUESTION.birth} label={LABEL.birth}>
                  <form
                    autoComplete="off"
                    onSubmit={(e) => { e.preventDefault(); confirmIdentity(); }}
                  >
                    <input
                      className="ur-input" data-ur-focus type="text" inputMode="numeric" autoComplete="off"
                      aria-label="Sua data de nascimento" placeholder="dd/mm/aaaa" value={birth}
                      onChange={(e) => { setBirth(formatBirth(e.target.value)); if (fail) setFail(null); }}
                    />
                    {birth.length === 10 && !birthIso && <p className="ur-hint">Confira a data.</p>}
                    {fail && fail !== 'expirou' && <Alert>{FAIL_TEXT[fail]}</Alert>}
                    <button className="ur-btn" type="submit" disabled={!birthIso || busy || fail === 'limite'}>
                      {busy ? 'Conferindo…' : 'Confirmar que sou aluno'}
                    </button>
                  </form>
                </Step>
              </>
            )}

            {who && (
              <div className="ur-who">
                <span className="ur-who-dot" aria-hidden="true">✓</span>
                <div>
                  <div className="ur-who-t">{nome || 'Aluno'}</div>
                  <div className="ur-who-s">Aluno confirmado</div>
                </div>
                <button className="ur-link" type="button" onClick={() => restart()}>Não sou eu</button>
              </div>
            )}

            <Step
              n={3} status={statusOf('friend')} question={QUESTION.friend} label={LABEL.friend}
              summary={friend.name.trim()} editLabel="Editar nome do amigo" onEdit={() => goTo('friend')}
            >
              <form
                autoComplete="off"
                onSubmit={(e) => { e.preventDefault(); if (friend.name.trim().length >= 2) goTo('phone'); }}
              >
                <input
                  className="ur-input" data-ur-focus type="text" autoComplete="off" maxLength={120}
                  aria-label="Nome do seu amigo" placeholder="Nome e sobrenome" value={friend.name}
                  onChange={(e) => setFriendField({ name: e.target.value })}
                />
                <button className="ur-btn" type="submit" disabled={friend.name.trim().length < 2}>Continuar</button>
              </form>
            </Step>

            <Step
              n={4} status={statusOf('phone')} question={QUESTION.phone} label={LABEL.phone}
              summary={friend.phone} editLabel="Editar WhatsApp do amigo" onEdit={() => goTo('phone')}
            >
              <form
                autoComplete="off"
                onSubmit={(e) => { e.preventDefault(); if (phoneDigits(friend.phone).length >= 10) goTo(nextAfter('phone')); }}
              >
                <input
                  className="ur-input" data-ur-focus type="tel" inputMode="tel" autoComplete="off"
                  aria-label="WhatsApp do seu amigo" placeholder="(51) 9 9999-0000" value={friend.phone}
                  onChange={(e) => setFriendField({ phone: formatPhone(e.target.value) })}
                />
                <p className="ur-hint">A equipe chama nesse número para combinar a primeira visita.</p>
                <button className="ur-btn" type="submit" disabled={phoneDigits(friend.phone).length < 10}>Continuar</button>
              </form>
            </Step>

            {modalities.length > 0 && (
              <Step
                n={5} status={statusOf('modality')} question={QUESTION.modality} label={LABEL.modality}
                summary={friend.modality || 'Sem preferência'} editLabel="Editar modalidade" onEdit={() => goTo('modality')}
              >
                <div className="ur-chips" role="group" aria-label="Modalidade">
                  {modalities.map((m, i) => (
                    <button
                      key={m} type="button" className="ur-chip" aria-pressed={friend.modality === m}
                      data-ur-focus={i === 0 ? '' : undefined}
                      onClick={() => setFriendField({ modality: friend.modality === m ? '' : m })}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <button className="ur-btn" type="button" onClick={() => goTo(nextAfter('modality'))}>Continuar</button>
                <button
                  className="ur-link ur-skip" type="button"
                  onClick={() => { setFriendField({ modality: '' }); goTo(nextAfter('modality')); }}
                >
                  Ainda não sabe? Pular
                </button>
              </Step>
            )}

            {step === 'review' && (
              <section className="ur-final">
                {/* O foco cai no título, não no botão: Enter duas vezes seguidas não emite o passe sem querer. */}
                <p className="ur-final-q" tabIndex={-1} data-ur-focus>Tudo certo{nome ? `, ${nome}` : ''}?</p>
                <p className="ur-final-sub">
                  O passe do seu amigo está pronto no alto da tela. Ao emitir, a equipe chama no WhatsApp para combinar a primeira visita.
                </p>
                {sendError && <Alert>{sendError}</Alert>}
                <button className="ur-btn" type="button" disabled={busy} onClick={emit}>
                  {busy ? 'Emitindo…' : 'Emitir passe'}
                </button>
              </section>
            )}
          </div>
        ) : (
          <div className="ur-sent-actions">
            <button
              className="ur-btn" type="button" data-ur-focus
              onClick={() => { setFriend(EMPTY_FRIEND); setSentName(''); setSendError(''); goTo('friend'); }}
            >
              Indicar outro amigo
            </button>
            <button className="ur-btn ghost" type="button" onClick={() => restart()}>Terminar</button>
            <p className="ur-foot">Pode fechar esta página.</p>
          </div>
        )}

        {step !== 'sent' && <p className="ur-foot">Tem dúvida ou não é aluno ativo? Fale com a recepção.</p>}
      </main>

      <p className="ur-sr" aria-live="polite">{announce}</p>
      <input
        type="text" name="website" className="ur-hp" tabIndex={-1} aria-hidden="true" autoComplete="off"
        value={website} onChange={(e) => setWebsite(e.target.value)}
      />
    </div>
  );
}
