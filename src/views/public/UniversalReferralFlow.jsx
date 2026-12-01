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
  // O que foi no POST (nome, telefone e modalidade). A tela do passe emitido mostra
  // isto, e não o que a pessoa editou enquanto a resposta demorava.
  const [sentFriend, setSentFriend] = useState(null);
  const [pulse, setPulse] = useState({ kind: 'enter', n: 0 });
  const rootRef = useRef(null);
  const prevStep = useRef(null);
  // Cada pedido ao servidor guarda a época em que saiu. Quem recomeça (Não sou eu,
  // Editar CPF) sobe a época, e a resposta que chega depois é ignorada por inteiro.
  const epoch = useRef(0);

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
    setSendError('');
    setStep(next);
    setPulse((p) => ({ kind: order.indexOf(next) > idx ? kind : '', n: p.n + 1 }));
  };
  const setFriendField = (patch) => setFriend((f) => ({ ...f, ...patch }));

  // Abandona o pedido que está no ar: o botão destrava e a resposta dele, quando
  // chegar, não mexe em nada.
  const cancelPending = () => {
    epoch.current += 1;
    setBusy(false);
  };

  // Quem volta a se identificar recomeça: o passe do amigo e os dados da pessoa
  // saem da memória.
  const restart = (failKind = null) => {
    cancelPending();
    setWho(null);
    setFriend(EMPTY_FRIEND);
    setCpf('');
    setBirth('');
    setSendError('');
    setSentName('');
    setSentFriend(null);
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
      goTo('friend');
      return;
    }
    setFail(r.kind);
  };

  const emit = async () => {
    if (busy || !who) return;
    const mine = epoch.current;
    const sending = { name: friend.name.trim(), phone: friend.phone, modality: friend.modality };
    setBusy(true);
    setSendError('');
    const r = await sendReferral({
      slug, token: who.token, name: sending.name, whatsapp: sending.phone, modalidade: sending.modality, website,
    });
    if (mine !== epoch.current) return;
    setBusy(false);
    if (r.kind === 'ok') {
      setSentFriend(sending);
      setSentName(r.firstName || firstName(sending.name));
      goTo('sent', 'enter');
      return;
    }
    if (r.kind === 'expirou') { restart('expirou'); return; }
    setSendError(r.kind === 'rede' ? NETWORK_MESSAGE : r.message || FAILED_MESSAGE);
  };

  const gymName = info.displayName || 'Sua academia';
  const shown = step === 'sent' && sentFriend ? sentFriend : friend;
  const passName = step === 'sent' ? sentName : firstName(friend.name);
  const issuedText = `Passe emitido${nome ? `, ${nome}` : ''}.`;
  const reviewText = `Tudo certo${nome ? `, ${nome}` : ''}?`;
  const announce = step === 'sent' ? issuedText : step === 'review' ? reviewText : QUESTION[step];
  const cpfBad = cpfDigitsOf(cpf).length === 11 && !cpfOk;
  const birthBad = birth.length === 10 && !birthIso;
  const friendOk = friend.name.trim().length >= 2;
  const phoneOk = phoneDigits(friend.phone).length >= 10;
  // O passe é uma imagem para o leitor de tela, com o que está escrito nele agora.
  const passLabel = `${[
    passName ? `Passe de visita para ${passName}` : 'Passe de visita, ainda sem nome', shown.phone, shown.modality,
  ].filter(Boolean).join(', ')}. ${who ? `Indicação de ${nome || 'aluno'}` : 'Indicação sua'}. ${gymName}.${step === 'sent' ? ' Emitido.' : ''}`;

  return (
    <div className="ur-root" ref={rootRef}>
      <main className="ur-page">
        <div className="ur-gym">
          {info.logoUrl
            ? <img className="ur-logo" src={info.logoUrl} alt="" />
            : <div className="ur-logo" aria-hidden="true">{(info.displayName || 'A').slice(0, 1).toUpperCase()}</div>}
          <div className="ur-gname">{gymName}</div>
        </div>

        <h1 className="ur-h1">{step === 'sent' ? issuedText : 'Traga um amigo.'}</h1>

        <div key={pulse.n} className={`ur-pass ${pulse.kind}${step === 'sent' ? ' big' : ''}`} role="img" aria-label={passLabel}>
          <div className="ur-pass-in">
            <div className="ur-seal">EMITIDO</div>
            <div className="ur-pass-main">
              <p className="ur-pass-k">Passe de visita para</p>
              <p className={`ur-pass-name${passName ? '' : ' empty'}`}>{passName || 'Para quem?'}</p>
              <p className="ur-pass-line">
                <span className={shown.phone ? '' : 'off'}>{shown.phone || 'WhatsApp pendente'}</span>
                <span>{shown.modality}</span>
              </p>
            </div>
            <div className="ur-pass-stub">
              <span>{who ? `Indicação de ${nome || 'aluno'}` : 'Indicação sua'}</span>
              <span>{gymName}</span>
            </div>
          </div>
        </div>

        {step !== 'sent' ? (
          <div className="ur-steps">
            {!who && (
              <>
                <Step
                  n={1} status={statusOf('cpf')} question={QUESTION.cpf} label={LABEL.cpf}
                  summary={maskedCpf(cpf)} editLabel="Editar CPF" onEdit={() => { cancelPending(); setFail(null); goTo('cpf'); }}
                >
                  <form
                    autoComplete="off"
                    onSubmit={(e) => { e.preventDefault(); if (cpfOk) goTo('birth'); }}
                  >
                    <input
                      className="ur-input cpf" data-ur-focus type="text" inputMode="numeric" autoComplete="off"
                      spellCheck={false} autoCorrect="off"
                      aria-label="Seu CPF" aria-describedby={cpfBad ? 'ur-err-cpf' : 'ur-hint-cpf'} aria-invalid={cpfBad ? 'true' : undefined}
                      placeholder="000.000.000-00" value={cpf}
                      onChange={(e) => setCpf(formatCPF(e.target.value))}
                    />
                    {!cpfBad && <p id="ur-hint-cpf" className="ur-hint">Usamos só para achar o seu cadastro de aluno.</p>}
                    {/* Fica sempre montado, vazio quando o CPF está certo: região viva que nasce já com o texto não é anunciada. */}
                    <p id="ur-err-cpf" className="ur-status" role="status">{cpfBad ? 'Confira o CPF, ele parece incorreto.' : null}</p>
                    <p id="ur-sr-cpf" className="ur-sr">Digite os 11 números do CPF para continuar.</p>
                    {fail === 'expirou' && <Alert>{FAIL_TEXT.expirou}</Alert>}
                    <button
                      className="ur-btn" type="submit" aria-describedby={cpfOk ? undefined : cpfBad ? 'ur-err-cpf' : 'ur-sr-cpf'}
                      aria-disabled={cpfOk ? undefined : 'true'}
                    >
                      Continuar
                    </button>
                  </form>
                </Step>

                <Step n={2} status={statusOf('birth')} question={QUESTION.birth} label={LABEL.birth}>
                  <form
                    autoComplete="off"
                    onSubmit={(e) => { e.preventDefault(); confirmIdentity(); }}
                  >
                    {/* autoComplete="off" também aqui: troca consciente, o nascimento da pessoa não fica no preenchimento do navegador. */}
                    <input
                      className="ur-input" data-ur-focus type="text" inputMode="numeric" autoComplete="off"
                      spellCheck={false} autoCorrect="off"
                      aria-label="Sua data de nascimento" aria-describedby={birthBad ? 'ur-err-birth' : undefined}
                      aria-invalid={birthBad ? 'true' : undefined} placeholder="dd/mm/aaaa" value={birth}
                      onChange={(e) => { setBirth(formatBirth(e.target.value)); if (fail) setFail(null); }}
                    />
                    <p id="ur-err-birth" className="ur-status" role="status">{birthBad ? 'Confira a data.' : null}</p>
                    <p id="ur-sr-birth" className="ur-sr">Digite a data de nascimento com dia, mês e ano para continuar.</p>
                    {fail && fail !== 'expirou' && <Alert>{FAIL_TEXT[fail]}</Alert>}
                    <button
                      className="ur-btn" type="submit" aria-describedby={birthIso ? undefined : birthBad ? 'ur-err-birth' : 'ur-sr-birth'}
                      aria-disabled={!birthIso || busy || fail === 'limite' ? 'true' : undefined}
                    >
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
                onSubmit={(e) => { e.preventDefault(); if (friendOk) goTo('phone'); }}
              >
                <input
                  className="ur-input" data-ur-focus type="text" autoComplete="off" maxLength={120} spellCheck={false}
                  aria-label="Nome do seu amigo" aria-describedby="ur-sr-friend" placeholder="Nome e sobrenome" value={friend.name}
                  onChange={(e) => setFriendField({ name: e.target.value })}
                />
                <p id="ur-sr-friend" className="ur-sr">Escreva o nome do seu amigo para continuar.</p>
                <button className="ur-btn" type="submit" aria-describedby={friendOk ? undefined : 'ur-sr-friend'} aria-disabled={friendOk ? undefined : 'true'}>
                  Continuar
                </button>
              </form>
            </Step>

            <Step
              n={4} status={statusOf('phone')} question={QUESTION.phone} label={LABEL.phone}
              summary={friend.phone} editLabel="Editar WhatsApp do amigo" onEdit={() => goTo('phone')}
            >
              <form
                autoComplete="off"
                onSubmit={(e) => { e.preventDefault(); if (phoneOk) goTo(nextAfter('phone')); }}
              >
                <input
                  className="ur-input" data-ur-focus type="tel" inputMode="tel" autoComplete="off"
                  spellCheck={false} autoCorrect="off"
                  aria-label="WhatsApp do seu amigo" aria-describedby="ur-hint-phone" placeholder="(51) 9 9999-0000" value={friend.phone}
                  onChange={(e) => setFriendField({ phone: formatPhone(e.target.value) })}
                />
                <p id="ur-hint-phone" className="ur-hint">A equipe chama nesse número para combinar a primeira visita.</p>
                <p id="ur-sr-phone" className="ur-sr">Digite o WhatsApp do seu amigo com DDD para continuar.</p>
                <button className="ur-btn" type="submit" aria-describedby={phoneOk ? undefined : 'ur-sr-phone'} aria-disabled={phoneOk ? undefined : 'true'}>
                  Continuar
                </button>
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
                <h2 className="ur-final-q" tabIndex={-1} data-ur-focus>{reviewText}</h2>
                <p className="ur-final-sub">
                  O passe do seu amigo está pronto no alto da tela. Ao emitir, a equipe chama no WhatsApp para combinar a primeira visita.
                </p>
                {sendError && <Alert>{sendError}</Alert>}
                <button className="ur-btn" type="button" aria-disabled={busy ? 'true' : undefined} onClick={emit}>
                  {busy ? 'Emitindo…' : 'Emitir passe'}
                </button>
              </section>
            )}
          </div>
        ) : (
          <div className="ur-sent-actions">
            <button
              className="ur-btn" type="button" data-ur-focus
              onClick={() => { setFriend(EMPTY_FRIEND); setSentName(''); setSentFriend(null); setSendError(''); goTo('friend'); }}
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
