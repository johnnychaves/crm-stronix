import { fmtBRL } from '../../lib/format.js';
import { Aviso } from '../../views/ficha/JanelaDaFicha.jsx';
import { Segmento } from '../../views/ficha/CamposDaJanela.jsx';

// A pergunta das notas fiscais no cancelamento do contrato: o plano pago no
// cartão tem uma nota marcada para cada repasse que ainda vem. Devolvendo o que
// falta, elas param; sem devolver, seguem saindo com o dinheiro. Quem não pode
// parar nota só fica sabendo. `valor` é true, false ou null (sem resposta).
export function DevolucaoNoCartao({ notas, valor, onChange, podeParar }) {
  const uma = notas.length === 1;
  const total = fmtBRL(notas.reduce((s, n) => s + (Number(n.valorCentavos) || 0), 0) / 100);
  const quantas = uma ? '1 nota fiscal marcada' : `${notas.length} notas fiscais marcadas`;

  if (!podeParar) {
    return (
      <Aviso titulo="Este plano foi pago no cartão">
        Ainda tem {quantas}, {total}. {uma ? 'Ela continua saindo' : 'Elas continuam saindo'} depois do cancelamento. Se a academia devolver o dinheiro, peça ao gestor para parar {uma ? 'a nota' : 'as notas'}.
      </Aviso>
    );
  }

  const nota = valor === null
    ? `Este plano ainda tem ${quantas}, ${total}.`
    : valor
      ? `${uma ? 'Essa nota não sai mais' : `As ${notas.length} notas não saem mais`}. As que já saíram continuam valendo. A devolução do dinheiro você faz na maquininha.`
      : uma ? 'A nota sai no dia em que o dinheiro cair da maquininha.' : 'As notas seguem saindo todo mês, junto com o dinheiro da maquininha.';
  return (
    <section data-falta={valor === null || undefined}>
      <h4 className="px-1 pb-2 text-[14px] font-semibold">Você vai devolver o que falta no cartão?</h4>
      <Segmento
        nome="Devolver no cartão"
        valor={valor === null ? null : valor ? 'sim' : 'nao'}
        onMudar={(v) => onChange(v === 'sim')}
        itens={[['sim', 'Sim, devolver'], ['nao', 'Não']]}
      />
      <p aria-live="polite" className="px-1 pt-2 text-[14px] leading-5 text-muted-foreground">{nota}</p>
    </section>
  );
}
