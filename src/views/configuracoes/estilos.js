// As classes que as páginas das Configurações da Gestão dividem (desenho
// https://claude.ai/artifact/FGC2xzEaBJdbUNAw2Y66yG).
export const FOCO = 'outline-none focus-visible:anel-foco';
export const TITULO = 'leading-[1.15] font-bold tracking-[-.025em] text-balance outline-none';
// A chave que liga a página inteira é a única em laranja.
export const CHAVE_DA_PAGINA = 'data-[state=checked]:border-marca data-[state=checked]:bg-marca';
export const CAMPO = `h-9 rounded-xl bg-muted text-[16px] text-foreground md:text-[15px] pointer-coarse:h-11 ${FOCO}`;
// O campo solto, que ocupa a largura do formulário.
export const FIELD_INPUT = `${CAMPO} w-full px-3.5 placeholder:text-muted-foreground`;
// A escolha em pílula de um formulário, sozinha ou dentro do RadioGroup.
export const CHIP = 'inline-flex h-9 items-center rounded-full bg-muted px-3.5 text-[14px] font-medium text-foreground outline-none hover:bg-muted/70 focus-visible:anel-foco focus-visible:ring-offset-2 focus-visible:ring-offset-background pointer-coarse:h-11 data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground';
