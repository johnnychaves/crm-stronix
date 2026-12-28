import { coresDaCena } from '../../lib/accentColor.js';
import { FORMAS, QUADRO, formaDaAcademia } from '../../lib/indicacaoPecas.js';

// A primeira tela do link de indicação como o aluno vê: o logo sobre o fundo preto e as
// duas peças na cor da academia. Sem logo, o nome. É só um desenho, então fica fora da
// leitura de tela (a legenda e os campos já dizem o que muda).
export function PreviaDoConvite({ logo, name, accent, tenantId }) {
  const { cor } = coresDaCena(accent);
  const { d } = FORMAS[formaDaAcademia(tenantId)];
  return (
    <div
      aria-hidden="true"
      className="w-full max-w-[360px] overflow-hidden rounded-[26px] border border-neutral-700 bg-black px-6 pb-6 pt-5 font-[-apple-system,BlinkMacSystemFont,Inter,system-ui,sans-serif] text-white"
    >
      <div className="grid min-h-11 grid-cols-[52px_minmax(0,1fr)_52px] items-center">
        <span />
        {logo
          ? <img src={logo} alt="" className="block h-[26px] w-auto max-w-full justify-self-center object-contain" />
          : <b className="truncate text-center text-[16px] font-semibold">{name}</b>}
        <span className="justify-self-end text-[14px] text-[#A1A1A8]">1 de 4</span>
      </div>
      <svg viewBox={`-20 -20 ${QUADRO.w + 130} ${QUADRO.h + 130}`} className="mx-auto my-7 block h-40 w-auto">
        <path d={d} fill={cor} />
        <path d={d} fill="none" stroke="#fff" strokeOpacity=".62" strokeWidth="12" transform={`translate(${QUADRO.w + 83} ${QUADRO.h + 83}) rotate(180)`} />
      </svg>
      <p className="text-[36px] font-bold leading-[1.04] tracking-[-.035em]">Traga um amigo.</p>
      <p className="mt-2.5 max-w-[34ch] text-[15px] text-[#A1A1A8]">Confirme que você é aluno e mande o convite. A equipe chama o seu amigo.</p>
      <div className="mt-5 flex h-[54px] items-center justify-center rounded-full bg-white text-[17px] font-semibold text-[#1D1D1F]">Continuar</div>
    </div>
  );
}
