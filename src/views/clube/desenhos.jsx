// Os desenhos dos prêmios do Clube de recompensas: poucas formas, luz da
// esquerda e sombra à direita. O app do aluno tem os mesmos
// (aluno/src/components/clube/desenhos.tsx, no coach-app), pelos ids de
// src/lib/clube/premios.js.
const D = {
  agua: { fundo: ['#dff3ff', '#b9e2fb'], arte: <>
    <ellipse cx="80" cy="137" rx="27" ry="5" fill="#0b5c8a" opacity=".18" />
    <rect x="70" y="18" width="20" height="13" rx="3" fill="#1677b8" /><rect x="70" y="18" width="7" height="13" rx="3" fill="#4aa8e4" />
    <path d="M71 31h18c0 12 14 15 14 31v64c0 7-4 11-10 11H67c-6 0-10-4-10-11V62c0-16 14-19 14-31z" fill="#8fd0f5" />
    <path d="M89 31c0 12 14 15 14 31v64c0 7-4 11-10 11h-8V31z" fill="#62b6e8" />
    <path d="M57 74h46v30H57z" fill="#fff" /><path d="M85 74h18v30H85z" fill="#dcebf5" />
    <path d="M80 79s8 8.5 8 14a8 8 0 0 1-16 0c0-5.5 8-14 8-14z" fill="#1677b8" />
    <path d="M64 58c1-7 7-10 10-15" stroke="#fff" strokeWidth="4" strokeLinecap="round" fill="none" opacity=".8" /></> },
  isotonico: { fundo: ['#ffe9d2', '#ffcf9e'], arte: <>
    <ellipse cx="80" cy="137" rx="29" ry="5" fill="#8a3b00" opacity=".18" />
    <rect x="69" y="16" width="22" height="16" rx="4" fill="#1d1d1f" /><rect x="69" y="16" width="8" height="16" rx="4" fill="#55555a" />
    <path d="M68 32h24c2 9 14 12 14 26 0 10-5 13-5 22s5 13 5 23v23c0 7-4 11-10 11H64c-6 0-10-4-10-11v-23c0-10 5-14 5-23s-5-12-5-22c0-14 12-17 14-26z" fill="#ff8a2a" />
    <path d="M92 32c2 9 14 12 14 26 0 10-5 13-5 22s5 13 5 23v23c0 7-4 11-10 11h-9V32z" fill="#e5680a" />
    <path d="M59 72h42c0 3 0 5 0 8 0 7 3 11 4 16H55c1-5 4-9 4-16 0-3 0-5 0-8z" fill="#fff" />
    <path d="m84 74-13 12h8l-4 9 13-12h-8z" fill="#e5680a" />
    <path d="M62 56c1-6 6-8 8-12" stroke="#fff" strokeWidth="4" strokeLinecap="round" fill="none" opacity=".7" /></> },
  avaliacao: { fundo: ['#e9f7cc', '#cdeb92'], arte: <>
    <path d="M48 132h66l8 8H56z" fill="#3a5803" opacity=".16" />
    <rect x="46" y="28" width="68" height="106" rx="10" fill="#4a7004" /><rect x="53" y="38" width="54" height="88" rx="4" fill="#fff" />
    <path d="M88 38h15a4 4 0 0 1 4 4v80a4 4 0 0 1-4 4H88z" fill="#eef1ea" />
    <rect x="66" y="21" width="28" height="15" rx="5" fill="#1d1d1f" /><circle cx="80" cy="26" r="3" fill="#cdeb92" />
    <circle cx="80" cy="54" r="7" fill="#94d41d" /><path d="M66 82c0-11 6-17 14-17s14 6 14 17z" fill="#94d41d" />
    <path d="M61 96h38M61 105h28M61 114h33" stroke="#b9c3ad" strokeWidth="4" strokeLinecap="round" /></> },
  aula: { fundo: ['#e2f6f1', '#b2e4d8'], arte: <>
    <ellipse cx="80" cy="134" rx="56" ry="6" fill="#0b5c4c" opacity=".18" />
    <circle cx="60" cy="94" r="38" fill="#20a68c" /><path d="M60 56a38 38 0 0 1 0 76 60 60 0 0 0 0-76z" fill="#168270" />
    <path d="M35 80a27 27 0 0 1 16-14" stroke="#a9ecdd" strokeWidth="5" strokeLinecap="round" fill="none" />
    <circle cx="113" cy="110" r="22" fill="#ff8f6b" /><path d="M113 88a22 22 0 0 1 0 44 34 34 0 0 0 0-44z" fill="#e36a45" />
    <path d="M99 103a15 15 0 0 1 9-8" stroke="#ffd9cc" strokeWidth="4" strokeLinecap="round" fill="none" /></> },
  camiseta: { fundo: ['#e8e8ed', '#cfcfd6'], arte: <>
    <path d="M52 136h58l6 5H58z" fill="#000" opacity=".14" />
    <path d="M62 30 34 44l-12 28 19 8 7-10v64h64V70l7 10 19-8-12-28-28-14c-3 8-10 12-18 12s-15-4-18-12z" fill="#1d1d1f" />
    <path d="M98 30c-3 8-10 12-18 12v92h32V70l7 10 19-8-12-28z" fill="#0c0c0e" />
    <path d="M62 30c3 8 10 12 18 12s15-4 18-12l-5-2c-2 5-7 8-13 8s-11-3-13-8z" fill="#b4f23c" />
    <path d="M89 66H75a6.5 6.5 0 0 0 0 13h10a6.5 6.5 0 0 1 0 13H70" stroke="#b4f23c" strokeWidth="6" strokeLinecap="round" fill="none" /></> },
  desconto: { fundo: ['#fdf0c4', '#f6da80'], arte: <>
    <path d="M38 124h86l6 7H46z" fill="#6b4a00" opacity=".18" />
    <path d="M36 44h88a6 6 0 0 1 6 6v18a11 11 0 0 0 0 22v28a6 6 0 0 1-6 6H36a6 6 0 0 1-6-6V90a11 11 0 0 0 0-22V50a6 6 0 0 1 6-6z" fill="#d79a00" />
    <path d="M102 44h22a6 6 0 0 1 6 6v18a11 11 0 0 0 0 22v28a6 6 0 0 1-6 6h-22z" fill="#b67f00" />
    <path d="M102 52v64" stroke="#fdf0c4" strokeWidth="3" strokeDasharray="5 6" strokeLinecap="round" />
    <text x="67" y="95" textAnchor="middle" fontFamily="Inter, sans-serif" fontWeight="800" fontSize="30" fill="#fff">R$</text></> },
  energetico: { fundo: ['#ece7ff', '#cfc4fb'], arte: <>
    <ellipse cx="80" cy="138" rx="25" ry="5" fill="#2b1a6b" opacity=".2" />
    <path d="M61 26h38l5 10v88l-6 12H62l-6-12V36z" fill="#4b32b8" /><path d="M88 26h11l5 10v88l-6 12H88z" fill="#362191" />
    <path d="M61 26h38l5 10H56z" fill="#d6d6de" /><path d="M88 26h11l5 10H88z" fill="#b1b1bd" /><path d="M56 124h48l-6 12H62z" fill="#d6d6de" /><path d="M88 124h16l-6 12H88z" fill="#b1b1bd" />
    <ellipse cx="80" cy="26" rx="19" ry="3.5" fill="#ededf2" /><ellipse cx="80" cy="26" rx="7" ry="1.6" fill="#8f8f9c" />
    <path d="m86 56-22 30h13l-5 22 23-31H81z" fill="#b4f23c" />
    <path d="M63 44v66" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" opacity=".45" /></> },
  barrinha: { fundo: ['#fbe7d6', '#f1c7a2'], arte: <>
    <path d="M30 116h104l4 6H36z" fill="#5a2a06" opacity=".18" />
    <g transform="rotate(-12 80 80)">
      <path d="M96 58h34a5 5 0 0 1 5 5v32a5 5 0 0 1-5 5H96z" fill="#b8763c" /><path d="M96 80h39v15a5 5 0 0 1-5 5H96z" fill="#8f5524" />
      <circle cx="108" cy="68" r="4" fill="#f1cf9a" /><circle cx="122" cy="74" r="3.5" fill="#6b3a12" /><circle cx="112" cy="84" r="3.5" fill="#f1cf9a" /><circle cx="125" cy="90" r="4" fill="#d9a35f" />
      <path d="m24 54 5 5 5-5 5 5 5-5h52l5 7-5 8 5 8-5 8 5 8-5 7H44l-5 5-5-5-5 5-5-5z" fill="#e4572e" />
      <path d="M24 79h77l-5 6 5 8-5 7H44l-5 5-5-5-5 5-5-5z" fill="#c03f1a" />
      <path d="M48 68h34a4 4 0 0 1 4 4v13a4 4 0 0 1-4 4H48a4 4 0 0 1-4-4V72a4 4 0 0 1 4-4z" fill="#fff" /><path d="M52 75h26M52 82h17" stroke="#e4572e" strokeWidth="3.5" strokeLinecap="round" />
    </g></> },
  garrafinha: { fundo: ['#e6efff', '#bcd2ff'], arte: <>
    <ellipse cx="80" cy="138" rx="28" ry="5" fill="#0c2a7a" opacity=".2" />
    <path d="M97 24c12 0 16 8 16 18" stroke="#1d1d1f" strokeWidth="6" strokeLinecap="round" fill="none" />
    <rect x="70" y="14" width="20" height="14" rx="5" fill="#55555a" /><rect x="60" y="25" width="40" height="17" rx="6" fill="#1d1d1f" /><path d="M86 25h8a6 6 0 0 1 6 6v5a6 6 0 0 1-6 6h-8z" fill="#0c0c0e" />
    <path d="M58 44h44l3 14v68a11 11 0 0 1-11 11H66a11 11 0 0 1-11-11V58z" fill="#2b59ff" /><path d="M88 44h14l3 14v68a11 11 0 0 1-11 11h-6z" fill="#1a3fd0" />
    <path d="M55 74h50v36H55z" fill="#1a3fd0" /><path d="M88 74h17v36H88z" fill="#1230a6" />
    <path d="M90 82H77a5 5 0 0 0 0 10h7a5 5 0 0 1 0 10H70" stroke="#b4f23c" strokeWidth="5" strokeLinecap="round" fill="none" />
    <path d="M63 54v12M63 118v7" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".6" /></> },
  whey: { fundo: ['#ffe3e6', '#f9bcc4'], arte: <>
    <ellipse cx="80" cy="138" rx="42" ry="5" fill="#6b0f1c" opacity=".18" />
    <rect x="42" y="20" width="76" height="22" rx="6" fill="#1d1d1f" /><path d="M98 20h14a6 6 0 0 1 6 6v10a6 6 0 0 1-6 6H98z" fill="#0c0c0e" />
    <path d="M54 25v12M66 25v12M78 25v12M90 25v12" stroke="#55555a" strokeWidth="3" strokeLinecap="round" />
    <path d="M46 42h68l4 10v74a11 11 0 0 1-11 11H53a11 11 0 0 1-11-11V52z" fill="#d72638" /><path d="M98 42h16l4 10v74a11 11 0 0 1-11 11h-9z" fill="#ad1626" />
    <path d="M42 66h76v42H42z" fill="#fff" /><path d="M98 66h20v42H98z" fill="#efe2e4" />
    <text x="78" y="94" textAnchor="middle" fontFamily="Inter, sans-serif" fontWeight="800" fontSize="19" fill="#d72638">WHEY</text>
    <path d="M51 53v6M51 117v9" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".55" /></> },
  scoop: { fundo: ['#f4eee6', '#dccdb9'], arte: <>
    <ellipse cx="70" cy="126" rx="44" ry="6" fill="#4d3a20" opacity=".18" />
    <path d="M98 78h40a7 7 0 0 1 0 14H98z" fill="#3a3a3f" /><path d="M98 85h47a7 7 0 0 1-7 7H98z" fill="#1d1d1f" /><circle cx="135" cy="85" r="2.6" fill="#dccdb9" />
    <path d="M30 72c4-20 16-32 24-26 4-12 20-12 24-1 10-3 22 8 24 27z" fill="#fff8ec" /><path d="M78 45c10-3 22 8 24 27H76c6-9 6-18 2-27z" fill="#ecdcc2" />
    <circle cx="50" cy="60" r="2" fill="#d9c3a0" /><circle cx="66" cy="55" r="2" fill="#d9c3a0" /><circle cx="60" cy="65" r="1.6" fill="#d9c3a0" />
    <path d="M26 72h80l-6 40a12 12 0 0 1-12 11H44a12 12 0 0 1-12-11z" fill="#55555a" /><path d="M84 72h22l-6 40a12 12 0 0 1-12 11h-8z" fill="#3a3a3f" />
    <path d="M38 84l4 24" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".35" /></> },
  presente: { fundo: ['#e3ecff', '#b9cdff'], arte: <>
    <ellipse cx="80" cy="135" rx="46" ry="5" fill="#0c2a7a" opacity=".18" />
    <path d="M42 72h76v52a9 9 0 0 1-9 9H51a9 9 0 0 1-9-9z" fill="#2b59ff" /><path d="M98 72h20v52a9 9 0 0 1-9 9H98z" fill="#1a3fd0" />
    <rect x="36" y="54" width="88" height="22" rx="6" fill="#4a72ff" /><path d="M100 54h18a6 6 0 0 1 6 6v10a6 6 0 0 1-6 6h-18z" fill="#2b59ff" />
    <path d="M72 54h16v79H72z" fill="#ffd45c" /><path d="M82 54h6v79h-6z" fill="#eeb52a" />
    <path d="M80 54c-6-20-14-28-23-26s-10 15-1 20 17 6 24 6z" fill="#ffd45c" /><path d="M80 54c6-20 14-28 23-26s10 15 1 20-17 6-24 6z" fill="#eeb52a" />
    <path d="M73 48c-4-9-9-13-13-12s-4 7 1 9 8 3 12 3zM87 48c4-9 9-13 13-12s4 7-1 9-8 3-12 3z" fill="#b9861a" opacity=".55" /></> },
};

// Só o desenho: quem usa diz o nome do prêmio ao lado.
export function Desenho({ nome, className = '' }) {
  const d = D[nome] ?? D.presente;
  return (
    <span aria-hidden="true" className={`grid place-items-center overflow-hidden ${className}`} style={{ background: `linear-gradient(160deg, ${d.fundo[0]}, ${d.fundo[1]})` }}>
      <svg viewBox="0 0 160 156" className="h-full w-full">{d.arte}</svg>
    </span>
  );
}
