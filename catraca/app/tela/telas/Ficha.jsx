import { useEffect, useState } from 'react';
import { Printer, CloudOff, Receipt, FileText, ListChecks, ListOrdered } from 'lucide-react';
import { Aviso, Botao, Dialogo, Opcao } from '../ui.jsx';
import { diaBr, horaDe } from '../util.js';

const ESCALA_A4 = 0.62;

// A ficha de treino vem do STRONIX Coach pela ponte e fica guardada no
// computador: sem internet, imprime a última que veio.
export function Ficha({ inicio, pedido, onFechar }) {
  const [r, setR] = useState(null);
  const [formato, setFormato] = useState(inicio.config.impressora.formato || 'cupom');
  const [oQue, setOQue] = useState('proximo');
  const [html, setHtml] = useState('');
  const [indo, setIndo] = useState(false);
  const [erro, setErro] = useState(null);
  const [impresso, setImpresso] = useState(false);

  useEffect(() => {
    let vivo = true;
    window.catraca.ficha({ leadId: pedido.leadId }).then((x) => { if (vivo) setR(x || { erro: 'Algo deu errado aqui. Tente de novo.' }); });
    return () => { vivo = false; };
  }, [pedido.leadId]);

  // O cupom de 80 mm leva só o próximo treino.
  const oQueDeVerdade = formato === 'cupom' ? 'proximo' : oQue;

  useEffect(() => {
    if (!r?.ficha) return undefined;
    let vivo = true;
    window.catraca.previa({ ficha: r.ficha, formato, oQue: oQueDeVerdade }).then((p) => { if (vivo) setHtml(p?.html || ''); });
    return () => { vivo = false; };
  }, [r, formato, oQueDeVerdade]);

  async function imprimir() {
    if (indo || !r?.ficha) return;
    setIndo(true); setErro(null); setImpresso(false);
    const x = await window.catraca.imprimir({ leadId: pedido.leadId, formato, oQue: oQueDeVerdade });
    setIndo(false);
    if (x?.erro) setErro(x.erro); else setImpresso(true);
  }

  return (
    <Dialogo aberto onFechar={onFechar} travado={indo} titulo="Imprimir ficha de treino" sub={pedido.nome} largura={880}
      rodape={(
        <>
          <div className="text-[12.5px]">
            {impresso && <Aviso tom="verde">Mandei para a impressora.</Aviso>}
            {erro && <Aviso>{erro}</Aviso>}
          </div>
          <div className="flex gap-2">
            <Botao onClick={onFechar} aria-disabled={indo || undefined}>Fechar</Botao>
            <Botao tipo="azul" icone={Printer} carregando={indo} aria-disabled={!r?.ficha || undefined} onClick={imprimir}>Imprimir</Botao>
          </div>
        </>
      )}>
      {!r && <p className="text-[13px] text-muted-foreground py-10 text-center" role="status">Buscando o treino no STRONIX Coach…</p>}
      {r?.erro && <div className="py-8"><Aviso>{r.erro}</Aviso></div>}
      {r?.ficha && (
        <div className="grid grid-cols-[250px_minmax(0,1fr)] gap-5">
          <div className="flex flex-col gap-5">
            <div className="rounded-xl bg-muted/60 dark:bg-white/[0.03] px-4 py-3 text-[12.5px] flex flex-col gap-0.5">
              <p className="font-semibold text-[13.5px]">{r.ficha.programa}</p>
              {r.ficha.professor && <p className="text-muted-foreground">Professor: {r.ficha.professor}</p>}
              {r.ficha.proximo && <p className="text-muted-foreground">Próximo treino: {r.ficha.proximo}</p>}
            </div>
            {!r.daInternet && (
              <p className="text-[12px] text-amber-800 dark:text-amber-300 inline-flex items-start gap-1.5">
                <CloudOff aria-hidden="true" className="size-4 shrink-0" />
                Sem internet agora. Esta é a ficha guardada em {diaBr(r.guardadaEm?.slice(0, 10))} às {horaDe(r.guardadaEm)}.
              </p>
            )}
            <fieldset className="flex flex-col gap-2">
              <legend className="text-[12.5px] font-semibold mb-2">Formato</legend>
              <Opcao nome="formato" valor="cupom" marcado={formato === 'cupom'} onEscolher={setFormato} icone={Receipt} titulo="Cupom 80 mm" sub="Impressora térmica" />
              <Opcao nome="formato" valor="a4" marcado={formato === 'a4'} onEscolher={setFormato} icone={FileText} titulo="Folha A4" sub="Impressora comum" />
            </fieldset>
            <fieldset className="flex flex-col gap-2" disabled={formato === 'cupom'}>
              <legend className="text-[12.5px] font-semibold mb-2">O que imprimir</legend>
              <Opcao nome="oque" valor="proximo" marcado={oQueDeVerdade === 'proximo'} onEscolher={setOQue} icone={ListChecks} titulo="Só o próximo treino" />
              <Opcao nome="oque" valor="tudo" marcado={oQueDeVerdade === 'tudo'} onEscolher={setOQue} icone={ListOrdered} titulo="O programa inteiro" sub={formato === 'cupom' ? 'Só na folha A4' : null} />
            </fieldset>
          </div>
          <div className="rounded-xl bg-muted/70 dark:bg-white/[0.04] border border-border p-4 grid place-items-start justify-center overflow-auto max-h-[60vh]">
            {formato === 'cupom' ? (
              <iframe title="Prévia da ficha" sandbox="" srcDoc={html} className="bg-white rounded shadow-card" style={{ width: 302, height: 560 }} />
            ) : (
              // A folha de verdade (794 por 1123) desenhada em escala menor.
              <div style={{ width: 794 * ESCALA_A4, height: 1123 * ESCALA_A4 }} className="overflow-hidden rounded shadow-card bg-white">
                <iframe title="Prévia da ficha" sandbox="" srcDoc={html} style={{ width: 794, height: 1123, transform: `scale(${ESCALA_A4})`, transformOrigin: 'top left' }} />
              </div>
            )}
          </div>
        </div>
      )}
    </Dialogo>
  );
}
