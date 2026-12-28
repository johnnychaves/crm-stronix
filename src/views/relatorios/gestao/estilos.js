// O que as partes dos Relatórios da Gestão repetem. JS sem JSX.
export const FOCO = 'outline-none focus-visible:anel-foco';
export const LINHA = 'flex w-full items-center rounded-2xl text-left transition-colors hover:bg-muted motion-reduce:transition-none';
export const TITULO = 'text-[17px] font-semibold tracking-[-.01em]';
export const H1 = 'text-[clamp(26px,2.4vw,32px)] leading-[1.15] font-bold tracking-[-.025em] outline-none';
export const TEXTO_LINK = 'rounded-full text-[14px] font-medium text-marca-texto hover:underline';
// O tom é a gravidade; a cor nunca vai sem o texto ao lado.
export const PINTA = Object.freeze({
  grave: 'bg-grave', atencao: 'bg-atencao', bom: 'bg-tranquilo', marca: 'bg-marca', forte: 'bg-foreground', neutro: 'bg-foreground/30',
});
export const ESCREVE = Object.freeze({ grave: 'text-grave-texto', atencao: 'text-atencao-texto', bom: 'text-tranquilo-texto' });
