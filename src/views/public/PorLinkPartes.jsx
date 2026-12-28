import './universalReferral.css';
import './porLink.css';
import { coresClaras } from '../../lib/accentColor.js';
import { useFontesDaIndicacao } from '../../hooks/useFontesDaIndicacao.js';

// O que o contrato para assinar, o cartão do plano e o comprovante dividem: a casca clara
// (ou escura, como o celular), o topo com o logo e os avisos. São páginas abertas por
// link, sem login, na mesma família das de indicação.

// O logo de cada fundo. Com um só, o outro fundo mostra o nome da academia.
function Logo({ info }) {
  const nome = <b className="ur-gname">{info.academia}</b>;
  if (!info.logoUrl && !info.logoEscuroUrl) return nome;
  return (
    <>
      <span className="ur-logo-claro">{info.logoUrl ? <img src={info.logoUrl} alt={info.academia} /> : nome}</span>
      <span className="ur-logo-escuro">{info.logoEscuroUrl ? <img src={info.logoEscuroUrl} alt={info.academia} /> : nome}</span>
    </>
  );
}

export function PaginaClara({ info = null, larga = false, topo = true, children }) {
  useFontesDaIndicacao();
  return (
    <div className="ur-root ur-claro" style={coresClaras(info?.cor)}>
      <main className={`ur-page${larga ? ' ur-larga' : ''}`}>
        {topo && info?.found && <div className="ur-topo ur-nao-imprime"><Logo info={info} /></div>}
        {children}
      </main>
    </div>
  );
}

export function Recado({ titulo, texto, tituloRef }) {
  return (
    <div className="ur-aviso ur-meio">
      <h1 className="ur-pt" ref={tituloRef} tabIndex={-1}>{titulo}</h1>
      {texto && <p className="ur-sub">{texto}</p>}
    </div>
  );
}

export const Abrindo = ({ children }) => <div className="ur-aviso ur-meio"><p className="ur-sub" role="status">{children}</p></div>;

// Rótulo e valor em linhas. O valor vazio some.
export const Linhas = ({ itens }) => (
  <dl className="ur-linhas">
    {itens.filter((i) => i?.[1]).map(([r, v]) => <div key={r}><dt>{r}</dt><dd>{v}</dd></div>)}
  </dl>
);
