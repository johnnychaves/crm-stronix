import { useEffect, useState } from 'react';
import './universalReferral.css';
import { ConviteDoAmigo, AvisoDoConvite } from './ConviteDoAmigo.jsx';
import { UniversalReferralFlow } from './UniversalReferralFlow.jsx';

// A porta das duas páginas públicas de indicação (docs/indicacoes.md), sem login:
// - /i/<academia>?ref=<cliente>, o link pessoal que o aluno manda pelo app ou que a equipe
//   copia da ficha. Quem abre é o amigo (ConviteDoAmigo);
// - /i/<academia>, o link universal, para o aluno indicar alguém (UniversalReferralFlow),
//   só na academia com o módulo ligado.
// Sem convite que valha, a página avisa antes de a pessoa preencher: o servidor recusa o envio.

// Por que a página não abriu. Só a falha passageira oferece tentar de novo.
const PROBLEMAS = {
  inexistente: { titulo: 'Não achamos esta academia.', texto: 'Confira o link com quem mandou para você.' },
  indisponivel: { titulo: 'Esta página está fora do ar.', texto: 'Fale com a recepção da academia.' },
  falha: { titulo: 'Não deu para abrir a página.', texto: 'Confira a internet e tente de novo.', tentar: true },
};
const problemaDe = (status) => (status === 400 || status === 404 ? 'inexistente' : status === 403 ? 'indisponivel' : 'falha');

export function ReferralLandingScreen({ slug, refId }) {
  const [info, setInfo] = useState(null);
  const [problema, setProblema] = useState(null);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/tenant-resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'referral-info', slug, ref: refId })
    })
      .then(async (r) => {
        const d = r.ok ? await r.json().catch(() => null) : null;
        if (cancelled) return;
        if (d) setInfo(d);
        else setProblema(r.ok ? 'falha' : problemaDe(r.status));
      })
      .catch(() => { if (!cancelled) setProblema('falha'); });
    return () => { cancelled = true; };
  }, [slug, refId, tentativa]);

  if (problema) {
    const { titulo, texto, tentar } = PROBLEMAS[problema];
    const denovo = () => { setProblema(null); setTentativa((n) => n + 1); };
    return <AvisoDoConvite slug={slug} titulo={titulo} texto={texto} onTentar={tentar ? denovo : undefined} />;
  }
  if (!info) {
    return (
      <div className="ur-root ur-carregando">
        <span className="ur-roda" role="status" aria-label="Carregando" />
      </div>
    );
  }
  if (info.universal && !refId) return <UniversalReferralFlow slug={slug} info={info} />;
  if (!refId || info.refInvalido) {
    return <AvisoDoConvite slug={slug} info={info} titulo="Este convite não vale mais." texto="Peça um link novo a quem chamou você." />;
  }
  return <ConviteDoAmigo slug={slug} refId={refId} info={info} />;
}
