// As peças de tela que o link universal de indicação e o convite do amigo dividem.
// O estilo é o universalReferral.css, então só valem dentro de um .ur-root.

export function Alert({ children }) {
  return (
    <div className="ur-alert" role="alert">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5h.01" />
      </svg>
      <span>{children}</span>
    </div>
  );
}

// O logo da academia ou, sem ele, o nome dela.
export function Marca({ logo, gymName }) {
  return logo ? <img src={logo} alt={gymName} /> : <b className="ur-gname">{gymName}</b>;
}
