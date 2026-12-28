// As classes que as páginas das Configurações da Gestão dividem (desenho
// https://claude.ai/artifact/FGC2xzEaBJdbUNAw2Y66yG).
export const FOCO = 'outline-none focus-visible:anel-foco';
export const TITULO = 'leading-[1.15] font-bold tracking-[-.025em] text-balance outline-none';
// O fundo na cor do grupo (data-assunto), para lista e formulário. Leva
// data-slot="quadro" junto, que deixa os campos brancos.
export const QUADRO = 'rounded-[20px] bg-tinta px-5 max-sm:px-4';
// O dia da semana ligado ou desligado, em bolinha.
// Os sete cabem numa linha no celular; o ::after devolve os 44 px do toque.
export const DIAS_DA_SEMANA = 'flex gap-1 sm:gap-2';
export const DIA = `relative aspect-square min-w-0 max-w-11 flex-1 rounded-full after:absolute after:-inset-x-0.5 after:-inset-y-1 bg-muted text-[15px] font-semibold text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-assunto-texto aria-pressed:text-background motion-reduce:transition-none ${FOCO} focus-visible:ring-offset-2 focus-visible:ring-offset-background`;
export const CAMPO = `h-9 rounded-xl bg-muted text-[16px] text-foreground md:text-[15px] pointer-coarse:h-11 ${FOCO}`;
// O campo solto, que ocupa a largura do formulário.
export const FIELD_INPUT = `${CAMPO} w-full px-3.5 placeholder:text-muted-foreground`;
// A escolha em pílula de um formulário, sozinha ou dentro do RadioGroup.
export const CHIP = 'inline-flex h-9 items-center rounded-full bg-muted px-3.5 text-[14px] font-medium text-foreground outline-none hover:bg-muted/70 focus-visible:anel-foco focus-visible:ring-offset-2 focus-visible:ring-offset-background pointer-coarse:h-11 data-[state=checked]:bg-tinta-forte data-[state=checked]:text-assunto-texto aria-pressed:bg-tinta-forte aria-pressed:text-assunto-texto';
