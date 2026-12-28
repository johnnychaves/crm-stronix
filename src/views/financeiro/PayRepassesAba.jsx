// A aba Repasses do STRONIX Pay (só o gestor): o que vai cair em cada dia e os
// depósitos que a Stripe já fez no mês, cada um com os pagamentos de dentro.
// O de dentro de um depósito é lido no clique (useDentroDoRepasse).
import { useId, useState } from 'react';
import { ChevronDown, Landmark } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { plural } from '../../lib/financeiro/telaFinanceiro.js';
import { chegou, diaTexto, dinheiro, previsaoPorDia, situacaoDoRepasse, vaiChegar } from '../../lib/pay/conta.js';
import { nomeDoMes } from '../../lib/pay/recorrentesTela.js';
import { Button } from '../../components/gestao/button.jsx';
import { LinhasDoRepasse } from './LinhaDoRepasse.jsx';
import { CAIXA, FOCO, NOTA } from './aparencia.js';
import { Aviso, Bloco, Icone, Selo } from './pecas.jsx';

const soma = (l, campo) => l.reduce((s, x) => s + x[campo], 0);

function Linha({ titulo, sub, centavos, selo, aberta, onAbrir, children }) {
  const id = useId();
  return (
    <li className="border-b border-border last:border-b-0">
      <button type="button" aria-expanded={aberta} aria-controls={id} onClick={onAbrir} className={cn('-mx-3 flex w-[calc(100%+24px)] items-center gap-3 rounded-2xl px-3 py-3 text-left text-[15px] transition-colors hover:bg-tinta motion-reduce:transition-none', FOCO)}>
        <span className="min-w-0 flex-1">
          <span className="font-semibold">{titulo}</span>
          <span className={cn(NOTA, 'block')}>{sub}</span>
        </span>
        {selo}
        <span className="text-right font-semibold whitespace-nowrap tabular-nums">{dinheiro(centavos)}</span>
        <ChevronDown aria-hidden="true" className={cn('size-4 flex-none text-muted-foreground transition-transform motion-reduce:transition-none', aberta && 'rotate-180')} />
      </button>
      <div id={id} hidden={!aberta} className="mb-3 rounded-[18px] bg-tinta px-4 py-1">{aberta && children}</div>
    </li>
  );
}

function DentroDoRepasse({ dentro, mapas, onTentar }) {
  if (!dentro) return <p className={cn(NOTA, 'py-3')}>Lendo os pagamentos deste repasse…</p>;
  if (dentro.erro) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 py-2.5">
        <p role="alert" className="text-[14px] text-grave-texto">{dentro.erro}</p>
        <Button variant="secondary" className="bg-background dark:bg-secondary" onClick={onTentar}>Tentar de novo</Button>
      </div>
    );
  }
  if (!dentro.itens.length) return <p className={cn(NOTA, 'py-3')}>A Stripe não separou os pagamentos deste repasse.</p>;
  return (
    <>
      <p className="border-b border-border py-2.5 text-[14px] text-muted-foreground tabular-nums">
        {plural(dentro.itens.length, 'movimento', 'movimentos')}: {dinheiro(soma(dentro.itens, 'valorCentavos'))} menos {dinheiro(soma(dentro.itens, 'taxaCentavos'))} de taxa.{dentro.cortado && ' A lista é longa e foi cortada.'}
      </p>
      <LinhasDoRepasse itens={dentro.itens} mapas={mapas} />
    </>
  );
}

export function PayRepassesAba({ conta, hoje, mapas, repasses, onAbrirRepasse }) {
  const [aberta, setAberta] = useState(null);
  if (!conta) return <Aviso>Lendo os repasses na Stripe…</Aviso>;
  const mes = nomeDoMes(conta.mes);
  const feitos = conta.repasses.filter((r) => !vaiChegar(r) && r.dia?.startsWith(conta.mes)).sort((a, b) => b.dia.localeCompare(a.dia));
  const noBanco = feitos.filter(chegou);
  const previstos = previsaoPorDia(conta);
  const banco = conta.repasses.find((r) => r.final);
  const alternar = (id, repasse) => {
    const abrir = aberta !== id;
    setAberta(abrir ? id : null);
    if (abrir && repasse) onAbrirRepasse(id);
  };
  const dentroDe = (id) => <DentroDoRepasse dentro={repasses[id]} mapas={mapas} onTentar={() => onAbrirRepasse(id)} />;
  return (
    <div className="flex flex-col gap-8">
      <p data-assunto="neutro" className={cn(CAIXA, 'flex items-center gap-3 px-5 py-4 text-[15px] leading-6')}>
        <Icone de={Landmark} assunto="ciano" />
        <span>
          O dinheiro cai sozinho {banco ? `na conta final ${banco.final}${banco.banco ? `, do ${banco.banco}` : ''}` : 'na conta do banco cadastrada na Stripe'}, nos dias úteis. O Pix leva até 2 dias úteis, e o cartão, cerca de 30 dias.
        </span>
      </p>
      <div className={cn('grid gap-9 @4xl:items-start @4xl:gap-12', conta.atual && '@4xl:grid-cols-2')}>
        {conta.atual && (
          <Bloco id="repasses-a-caminho" titulo="A caminho" nota={previstos.length ? `${dinheiro(soma(previstos, 'centavos'))}, no dia em que a Stripe libera` : null}>
            {previstos.length === 0 ? <p className={cn(NOTA, 'py-4')}>Nada a caminho do banco agora.</p> : (
              <ul className="mt-1">
                {previstos.map((d) => (
                  <Linha
                    key={d.id}
                    titulo={diaTexto(d.dia, hoje)}
                    sub={d.saiu ? 'Já saiu da Stripe' : plural(d.itens.length, 'pagamento', 'pagamentos')}
                    centavos={d.centavos}
                    aberta={aberta === d.id}
                    onAbrir={() => alternar(d.id, d.saiu)}
                  >
                    {d.saiu ? dentroDe(d.id) : <LinhasDoRepasse itens={d.itens} mapas={mapas} />}
                  </Linha>
                ))}
              </ul>
            )}
          </Bloco>
        )}
        <Bloco id="repasses-no-banco" titulo={`Já no banco em ${mes}`} nota={noBanco.length ? `${dinheiro(soma(noBanco, 'valorCentavos'))} em ${plural(noBanco.length, 'repasse', 'repasses')}` : null}>
          {feitos.length === 0 ? <p className={cn(NOTA, 'py-4')}>Nenhum repasse caiu no banco em {mes}.</p> : (
            <ul className="mt-1">
              {feitos.map((r) => {
                const s = situacaoDoRepasse(r);
                return (
                  <Linha
                    key={r.id}
                    titulo={diaTexto(r.dia, hoje)}
                    sub={chegou(r) ? 'Depósito no banco' : r.motivo || 'O dinheiro voltou para a Stripe'}
                    centavos={r.valorCentavos}
                    selo={chegou(r) ? null : <Selo tom={s.tom}>{s.texto}</Selo>}
                    aberta={aberta === r.id}
                    onAbrir={() => alternar(r.id, true)}
                  >
                    {dentroDe(r.id)}
                  </Linha>
                );
              })}
            </ul>
          )}
        </Bloco>
      </div>
    </div>
  );
}
