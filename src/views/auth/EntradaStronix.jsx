import { LogoStronix, SimboloStronix } from '../../components/brand/LogoStronix.jsx';
import { NOME_DA_STRONIX } from '../../lib/marca.js';

// A entrada da STRONIX (login, esqueci a senha, convite e os avisos de acesso):
// o logo, o formulário no meio e nada em volta. O símbolo grande e apagado, no
// canto, é o único enfeite. As outras academias ficam com a entrada do
// Stronilead. O miolo é o mesmo nas duas: dentro da classe `gestao` as cores
// dele viram as da STRONIX.
export function EntradaStronix({ children }) {
  return (
    <div className="gestao relative flex min-h-[100dvh] flex-col overflow-hidden bg-background px-6 text-foreground">
      <SimboloStronix className="pointer-events-none absolute -right-[12vmin] -bottom-[14vmin] w-[72vmin] text-foreground/[.035] dark:text-foreground/[.05]" />
      <main className="relative mx-auto flex w-full max-w-[360px] flex-1 flex-col justify-center py-12">
        <LogoStronix className="mb-10 h-9 self-center" />
        {children}
      </main>
      <p className="relative pb-6 text-center text-[13px] text-muted-foreground">{NOME_DA_STRONIX} © 2026</p>
    </div>
  );
}
