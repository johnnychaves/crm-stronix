import { LogoStronix, SimboloStronix } from '../../components/brand/LogoStronix.jsx';
import { NOME_DA_STRONIX } from '../../lib/marca.js';
import './entradaStronix.css';

// A entrada da STRONIX (login, esqueci a senha, convite e os avisos de acesso):
// a tela inteira na cor da marca, com o símbolo gigante flutuando à esquerda, como
// a do STRONIX Coach (Johnny, 28/12/2026). É igual no claro e no escuro. As cores e
// o movimento moram na classe `entrada-stronix` (entradaStronix.css).
// As outras academias ficam com a entrada do Stronilead; o miolo é o mesmo nas duas.
export function EntradaStronix({ children }) {
  return (
    <div className="gestao entrada-stronix relative isolate flex min-h-[100dvh] flex-col overflow-hidden bg-background px-6 py-6 text-foreground sm:px-10 sm:py-9 lg:px-16">
      <div aria-hidden="true" className="entrada-flutua pointer-events-none absolute -bottom-[10vh] -left-[7vw] -z-10 hidden aspect-[442/338] w-[min(62vw,112vh)] min-[900px]:block">
        <SimboloStronix parte={0} className="absolute inset-0 size-full overflow-visible" />
        <SimboloStronix parte={1} className="entrada-flutua-parte absolute inset-0 size-full overflow-visible" />
      </div>
      <header><LogoStronix umaCor className="h-8 sm:h-10" /></header>
      <main className="grid flex-1 items-center py-10 min-[900px]:grid-cols-[1fr_minmax(0,38%)]">
        <div className="mx-auto w-full max-w-[440px] min-[900px]:col-start-2">{children}</div>
      </main>
      <p className="text-[13px] min-[900px]:text-right">{NOME_DA_STRONIX} © 2026</p>
    </div>
  );
}
