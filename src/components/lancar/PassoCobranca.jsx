// O passo "Cobrança no cartão" do plano com recorrência (STRONIX Pay): só
// mostra o combinado, que vem do cadastro do plano e do dia do início. As
// linhas saem do linhasDaCobranca (src/lib/lancarContrato.js).
export function PassoCobranca({ linhas = [] }) {
  if (!linhas.length) return <p className="text-[13.5px] text-muted-foreground">Sem valor a cobrar, o aluno não precisa de cartão.</p>;
  return (
    <>
      <dl data-slot="cobranca-linhas" className="divide-y divide-border rounded-xl border border-border">
        {linhas.map((l) => (
          <div key={l.rotulo} className="flex items-baseline justify-between gap-3 px-3.5 py-2.5 text-[13.5px]">
            <dt className="text-muted-foreground">{l.rotulo}</dt>
            <dd className="num text-right font-semibold">{l.valor}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2.5 text-[12.5px] leading-snug text-muted-foreground">Tudo isso vem do cadastro do plano. O dia da cobrança é o do início do contrato.</p>
    </>
  );
}
