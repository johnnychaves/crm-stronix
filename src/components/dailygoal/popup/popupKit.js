// Campo de texto, data, hora e lista dos pop-ups da Meta Diária. Mora fora do
// .jsx porque não é componente. O color-scheme escuro faz o seletor nativo de
// data e hora abrir escuro no tema escuro.
export const POPUP_FIELD = 'h-10 rounded-xl border border-border bg-card px-3 text-[14px] text-foreground outline-none transition focus-visible:anel-foco dark:[color-scheme:dark]';

// A recusa da gravação dentro do pop-up (role="alert"), sem fechar a janela.
export const POPUP_ALERT = 'text-[13px] leading-snug text-rose-700 dark:text-rose-300';
