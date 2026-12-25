import { useEffect, useRef, useState } from 'react';
import './universalReferral.css';
import { formatPhone, phoneDigits } from '../../lib/masks.js';
import { accentVars, coresDaCena } from '../../lib/accentColor.js';
import { formaDaAcademia } from '../../lib/indicacaoPecas.js';
import { NETWORK_MESSAGE, FAILED_MESSAGE, sendReferral } from '../../lib/universalReferral.js';
import { useFontesDaIndicacao } from '../../hooks/useFontesDaIndicacao.js';
import { Alert, Marca } from './IndicacaoPartes.jsx';
import { PecasDaIndicacao } from './PecasDaIndicacao.jsx';

// O convite que o amigo abre pelo link pessoal do aluno (/i/<academia>?ref=...), aprovado
// pelo Johnny em 25/12/2026. O mesmo desenho do link universal: a peça do aluno chega com
// o nome dele e abre lugar para a do amigo, que enche com os dados e se encaixa no envio.

// A peça fica cinza quando não há convite para mostrar.
const CINZA = '#3A3A3C';
const firstName = (value) => String(value || '').trim().split(/\s+/)[0] || '';

// A casca das telas: fundo, peças, logo e o espaço do desenho.
function Pagina({ slug, info, step, cor, enviado = false, aluno, amigo, pronto, children, anuncio }) {
  const palcoRef = useRef(null);
  const cores = coresDaCena(info?.accentColor);
  useFontesDaIndicacao();
  return (
    <div
      className="ur-root"
      style={{ ...accentVars(info?.accentColor), '--ur-cena': cores.cor, '--ur-cena-sobre': cores.sobre, '--ur-cena-texto': cores.texto }}
    >
      <main className={`ur-page${enviado ? ' ur-cheia' : ''}`}>
        <PecasDaIndicacao
          step={step} forma={formaDaAcademia(slug)} palcoRef={palcoRef} cor={cor || cores.cor} corSobre={cores.sobre}
          aluno={aluno} amigo={amigo} pronto={pronto}
        />
        <div className="ur-topo">
          <span aria-hidden="true" />
          {/* Na de enviado a cor da academia toma a tela e pode ser a mesma do logo. */}
          {info && !enviado && <Marca logo={info.logoDarkUrl || info.logoUrl || null} gymName={info.displayName || 'Academia'} />}
        </div>
        <div className="ur-palco" ref={palcoRef} aria-hidden="true" />
        {children}
      </main>
      <p className="ur-sr ur-live" aria-live="polite">{anuncio}</p>
    </div>
  );
}

// O convite que não vale mais e a página que não abriu.
export function AvisoDoConvite({ slug, info = null, titulo, texto, onTentar }) {
  return (
    <Pagina slug={slug} info={info} step="vencido" cor={CINZA}>
      <div className="ur-tela">
        <div className={`ur-corpo${onTentar ? '' : ' ur-ultimo'}`}>
          <h1 className="ur-pt">{titulo}</h1>
          <p className="ur-sub">{texto}</p>
        </div>
        {onTentar && (
          <div className="ur-acao">
            <button className="ur-btn" type="button" onClick={onTentar}>Tentar de novo</button>
          </div>
        )}
      </div>
    </Pagina>
  );
}

export function ConviteDoAmigo({ slug, refId, info }) {
  const modalities = info.modalities || [];
  const [form, setForm] = useState({ name: '', phone: '', modality: '' });
  const [website, setWebsite] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sentName, setSentName] = useState(null);
  const nameRef = useRef(null);
  const phoneRef = useRef(null);
  const fimRef = useRef(null);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const gymName = info.displayName || 'academia';
  const quemChamou = info.referrerFirstName || '';
  const titulo = quemChamou ? `${quemChamou} chamou você.` : 'Você recebeu um convite.';
  const nameOk = form.name.trim().length >= 2;
  const phoneOk = phoneDigits(form.phone).length >= 10;
  const enviado = sentName !== null;

  useEffect(() => {
    if (enviado) fimRef.current?.focus({ preventScroll: true });
  }, [enviado]);

  // Enviar com o formulário incompleto leva o foco ao campo que falta, em vez de calar.
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!nameOk) { nameRef.current?.focus(); return; }
    if (!phoneOk) { phoneRef.current?.focus(); return; }
    const name = form.name.trim();
    setBusy(true);
    setError('');
    const r = await sendReferral({
      slug, ref: refId, name, whatsapp: form.phone, modalidade: form.modality, website,
    });
    setBusy(false);
    if (r.kind === 'ok') { setSentName(r.firstName || firstName(name)); return; }
    setError(r.kind === 'rede' ? NETWORK_MESSAGE : r.message || FAILED_MESSAGE);
  };

  if (enviado) {
    return (
      <Pagina slug={slug} info={info} step="sent" enviado aluno={quemChamou} amigo={sentName} pronto={1} anuncio="Pronto, seu contato foi enviado.">
        <div className="ur-tela ur-enviado">
          <div className="ur-corpo ur-ultimo">
            <h1 className="ur-h1" tabIndex={-1} ref={fimRef}>Pronto, {sentName}.</h1>
            <p className="ur-sub">A equipe da {gymName} vai chamar você no WhatsApp para combinar a sua primeira visita.</p>
            <p className="ur-foot">Pode fechar esta página.</p>
          </div>
        </div>
      </Pagina>
    );
  }

  return (
    <Pagina
      slug={slug} info={info} step={quemChamou ? 'convite' : 'friend'} aluno={quemChamou}
      amigo={firstName(form.name)} pronto={(nameOk ? 0.5 : 0) + (phoneOk ? 0.5 : 0)}
    >
      <form className="ur-tela" onSubmit={submit} noValidate>
        <div className="ur-corpo">
          <h1 className="ur-pt">{titulo}</h1>
          <p className="ur-sub">Deixe seu contato e a equipe da {gymName} combina a sua primeira visita.</p>
          <div className="ur-grupo">
            <label className="ur-campo">
              <span className="ur-rot">Nome</span>
              <input
                className="ur-input" ref={nameRef} type="text" autoComplete="name" maxLength={120} spellCheck={false}
                aria-label="Seu nome" placeholder="Nome e sobrenome" value={form.name}
                onChange={(e) => set({ name: e.target.value })}
              />
            </label>
            <label className="ur-campo">
              <span className="ur-rot">WhatsApp</span>
              <input
                className="ur-input" ref={phoneRef} type="tel" inputMode="tel" autoComplete="tel"
                aria-label="Seu WhatsApp" placeholder="(51) 9 9999-0000" value={form.phone}
                onChange={(e) => set({ phone: formatPhone(e.target.value) })}
              />
            </label>
          </div>
          <p className="ur-hint">Seus dados vão só para a academia.</p>
          <p id="ur-falta" className="ur-sr">Escreva seu nome e seu WhatsApp com DDD para continuar.</p>
          {modalities.length > 0 && (
            <div className="ur-modalidades" role="group" aria-labelledby="ur-mod-rot">
              <span id="ur-mod-rot" className="ur-hint">O que você quer treinar? (opcional)</span>
              <div className="ur-chips">
                {modalities.map((m) => (
                  <button
                    key={m} type="button" className="ur-chip" aria-pressed={form.modality === m}
                    onClick={() => set({ modality: form.modality === m ? '' : m })}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          )}
          {error && <Alert>{error}</Alert>}
        </div>
        <div className="ur-acao">
          <button
            className="ur-btn" type="submit" aria-describedby={nameOk && phoneOk ? undefined : 'ur-falta'}
            aria-disabled={nameOk && phoneOk && !busy ? undefined : 'true'}
          >
            {busy ? 'Enviando…' : 'Quero conhecer'}
          </button>
        </div>
        <input
          type="text" name="website" className="ur-hp" tabIndex={-1} aria-hidden="true" autoComplete="off"
          value={website} onChange={(e) => setWebsite(e.target.value)}
        />
      </form>
    </Pagina>
  );
}
