import { useEffect, useRef, useState } from 'react';
import './universalReferral.css';
import { formatCPF, formatPhone, phoneDigits } from '../../lib/masks.js';
import { isValidCpf } from '../../lib/brazilLookups.js';
import { accentVars, coresDaCena } from '../../lib/accentColor.js';
import { formaDaAcademia } from '../../lib/indicacaoPecas.js';
import { PecasDaIndicacao } from './PecasDaIndicacao.jsx';
import {
  NOT_FOUND_MESSAGE, TOO_MANY_MESSAGE, PASS_EXPIRED_MESSAGE, NETWORK_MESSAGE, FAILED_MESSAGE, UNAVAILABLE_MESSAGE,
  cpfDigitsOf, formatBirth, birthToIso, identifyStudent, sendReferral,
} from '../../lib/universalReferral.js';

// O passo a passo do link universal de indicação, no padrão Apple e com as duas peças
// que se encaixam (opção A do mockup de 23/12/2026): uma pergunta por tela e botão fixo
// embaixo. O logo e a cor de destaque são da academia. O estado todo mora aqui, na memória da página: o CPF e o nascimento saem
// dela assim que o servidor reconhece a pessoa, e nada vai para a URL, o título ou o
// armazenamento do navegador.

const FONTES = 'https://fonts.googleapis.com/css2?family=Inter:opsz,wght@14..32,400..700&display=swap';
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

const IconBack = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M15 5l-7 7 7 7" />
  </svg>
);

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

// O topo de todas as telas: voltar, o logo da academia e o passo. Na de enviado fica
// vazio, porque a cor da academia toma a tela e pode ser a mesma do logo.
function Topo({ n, onBack, logo, gymName }) {
  return (
    <div className="ur-topo">
      {onBack
        ? <button type="button" className="ur-volta" aria-label="Voltar" onClick={onBack}><IconBack /></button>
        : <span aria-hidden="true" />}
      {n > 0 && (logo ? <img src={logo} alt={gymName} /> : <b className="ur-gname">{gymName}</b>)}
      {n > 0 && <span className="ur-conta" role="img" aria-label={`Passo ${n} de ${TOTAL}`}>{n} de {TOTAL}</span>}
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
  const palcoRef = useRef(null);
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
  const cpfBad = cpfDigitsOf(cpf).length === 11 && !cpfOk;
  const birthBad = birth.length === 10 && !birthIso;
  const friendOk = friend.name.trim().length >= 2;
  const phoneOk = phoneDigits(friend.phone).length >= 10;
  const friendReady = friendOk && phoneOk;
  const cores = coresDaCena(info.accentColor);
  const passo = STEPS.indexOf(step) + 1;
  const onBack = {
    birth: () => { cancelPending(); setFail(null); goTo('cpf'); },
    friend: () => goTo('hello'),
  }[step];

  // Enter com o formulário incompleto leva o foco ao campo que falta, em vez de calar.
  const submitFriend = (e) => {
    e.preventDefault();
    if (busy) return;
    if (!friendOk) { rootRef.current?.querySelector('[data-ur-name]')?.focus(); return; }
    if (!phoneOk) { rootRef.current?.querySelector('[data-ur-phone]')?.focus(); return; }
    emit();
  };

  return (
    <div
      className="ur-root" ref={rootRef}
      style={{ ...accentVars(info.accentColor), '--ur-cena': cores.cor, '--ur-cena-sobre': cores.sobre, '--ur-cena-texto': cores.texto }}
    >
      <main className={`ur-page${step === 'sent' ? ' ur-cheia' : ''}`}>
        <PecasDaIndicacao
          step={step} forma={formaDaAcademia(slug)} palcoRef={palcoRef} cor={cores.cor} corSobre={cores.sobre}
          aluno={nome} amigo={firstName(step === 'sent' ? sentName : friend.name)}
          nascimento={birth.replace(/\D/g, '').length / 8} pronto={(friendOk ? 0.5 : 0) + (phoneOk ? 0.5 : 0)}
        />
        <Topo n={passo} onBack={onBack} logo={logo} gymName={gymName} />
        <div className="ur-palco" ref={palcoRef} aria-hidden="true" />

        {step === 'cpf' && (
          <form
            className="ur-tela" autoComplete="off"
            onSubmit={(e) => { e.preventDefault(); if (cpfOk) goTo('birth'); }}
          >
            <div className="ur-corpo">
              <h1 className="ur-h1">Traga um amigo.</h1>
              <p className="ur-sub">Confirme que você é aluno e mande o convite. A equipe chama o seu amigo.</p>
              <div className="ur-grupo">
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
              </div>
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
        )}

        {step === 'birth' && (
          <form
            className="ur-tela" autoComplete="off"
            onSubmit={(e) => { e.preventDefault(); confirmIdentity(); }}
          >
            <div className="ur-corpo">
              <h1 className="ur-pt">{QUESTION.birth}</h1>
              <div className="ur-grupo">
                <label className="ur-campo">
                  <span className="ur-rot">Data</span>
                  {/* autoComplete="off" também aqui: o nascimento da pessoa não fica no preenchimento do navegador. */}
                  <input
                    className="ur-input" data-ur-focus type="text" inputMode="numeric" autoComplete="off"
                    spellCheck={false} autoCorrect="off"
                    aria-label="Sua data de nascimento" aria-describedby={birthBad ? 'ur-err-birth' : undefined}
                    aria-invalid={birthBad ? 'true' : undefined} placeholder="dd/mm/aaaa" value={birth}
                    onChange={(e) => { setBirth(formatBirth(e.target.value)); if (fail) setFail(null); }}
                  />
                </label>
              </div>
              <p id="ur-err-birth" className="ur-status" role="status">{birthBad ? 'Confira a data.' : null}</p>
              <p id="ur-sr-birth" className="ur-sr">Digite a data de nascimento com dia, mês e ano para continuar.</p>
              <p className="ur-hint">Usamos o CPF e a data só para conferir o seu cadastro de aluno.</p>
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
        )}

        {step === 'hello' && who && (
          <div className="ur-tela">
            <div className="ur-corpo">
              {/* O foco cai no título, não no botão: Enter duas vezes seguidas não confirma sem querer. */}
              <h1 className="ur-pt" tabIndex={-1} data-ur-focus>{helloText}</h1>
              <p className="ur-sub">Aluno confirmado. Confira se é você antes de indicar alguém.</p>
              <p className="ur-foot">{FOOT}</p>
            </div>
            <div className="ur-acao">
              <button className="ur-btn" type="button" onClick={() => goTo('friend')}>Sim, sou eu</button>
              <button className="ur-btn texto" type="button" onClick={() => restart()}>Não sou eu</button>
            </div>
          </div>
        )}

        {step === 'friend' && who && (
          <form className="ur-tela" autoComplete="off" onSubmit={submitFriend}>
            <div className="ur-corpo">
              <h1 className="ur-pt">{QUESTION.friend}</h1>
              <div className="ur-quem">
                <span>Convite de {nome || 'Aluno'}</span>
                <button className="ur-link" type="button" onClick={() => restart()}>Não sou eu</button>
              </div>
              <div className="ur-grupo">
                <label className="ur-campo">
                  <span className="ur-rot">Nome</span>
                  <input
                    className="ur-input" data-ur-focus data-ur-name type="text" autoComplete="off" maxLength={120} spellCheck={false}
                    aria-label="Nome do seu amigo" aria-describedby="ur-sr-friend" placeholder="Do seu amigo" value={friend.name}
                    onChange={(e) => setFriendField({ name: e.target.value })}
                  />
                </label>
                <label className="ur-campo">
                  <span className="ur-rot">WhatsApp</span>
                  <input
                    className="ur-input" data-ur-phone type="tel" inputMode="tel" autoComplete="off"
                    spellCheck={false} autoCorrect="off"
                    aria-label="WhatsApp do seu amigo" aria-describedby="ur-hint-phone" placeholder="(51) 9 9999-0000" value={friend.phone}
                    onChange={(e) => setFriendField({ phone: formatPhone(e.target.value) })}
                  />
                </label>
              </div>
              <p id="ur-sr-friend" className="ur-sr">Escreva o nome do seu amigo para continuar.</p>
              <p id="ur-hint-phone" className="ur-hint">A equipe chama nesse número para combinar a primeira visita.</p>
              <p id="ur-sr-phone" className="ur-sr">Digite o WhatsApp do seu amigo com DDD para continuar.</p>
              {modalities.length > 0 && (
                <div className="ur-modalidades" role="group" aria-labelledby="ur-mod-rot">
                  <span id="ur-mod-rot" className="ur-hint">O que seu amigo quer treinar? (opcional)</span>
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
        )}

        {step === 'sent' && (
          <div className="ur-tela ur-enviado">
            <div className="ur-corpo">
              <h1 className="ur-h1">Convite enviado.</h1>
              <p className="ur-sub">A equipe da {gymName} vai chamar {sentName} no WhatsApp.</p>
              <p className="ur-foot">Pode fechar esta página.</p>
            </div>
            <div className="ur-acao">
              <button
                className="ur-btn" type="button" data-ur-focus
                onClick={() => { setFriend(EMPTY_FRIEND); setSentName(''); setSendError(''); goTo('friend'); }}
              >
                Indicar outro amigo
              </button>
              <button className="ur-btn texto" type="button" onClick={() => restart()}>Terminar</button>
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
