// A aba Repasses do STRONIX Pay (só o gestor): o que vai cair em cada dia e os
// depósitos que a Stripe já fez no mês, cada um com os pagamentos de dentro.
// O de dentro de um depósito é lido no clique (useDentroDoRepasse).
import { useId, useState } from 'react';
import { ChevronDown, Landmark } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { plural } from '../../lib/financeiro/telaFinanceiro.js';
import { chegou, diaTexto, dinheiro, oQuePagou, previsaoPorDia, quemPagou, situacaoDoRepasse, vaiChegar } from '../../lib/pay/conta.js';
import { nomeDoMes } from '../../lib/pay/recorrentesTela.js';
import { Aviso, Bloco, LinhaDoRepasse, Selo } from './payPartes.jsx';

const soma = (l, campo) => l.reduce((s, x) => s + x[campo], 0);

function Linha({ titulo, sub, centavos, selo, aberta, onAbrir, children }) {
  const id = useId();
  return (
    <li>
      <button type="button" aria-expanded={aberta} aria-controls={id} onClick={onAbrir} className="flex w-full items-center gap-3 px-5 py-3 text-left text-[13.5px] outline-none hover:bg-muted/50 focus-visible:anel-foco focus-visible:ring-inset">
        <span className="min-w-0 flex-1">
          <span className="font-semibold">{titulo}</span>
          <span className="block text-[12.5px] text-muted-foreground">{sub}</span>
        </span>
        {selo}
        <span className="num text-right text-[15px] font-semibold">{dinheiro(centavos)}</span>
        <ChevronDown size={16} aria-hidden="true" className={cn('flex-none text-muted-foreground transition-transform', aberta && 'rotate-180')} />
      </button>
      <div id={id} hidden={!aberta} className="border-t border-border bg-muted/40">{aberta && children}</div>
    </li>
  );
}

function Dentro({ itens, mapas }) {
  return <ul className="divide-y divide-border">{itens.map((l) => <LinhaDoRepasse key={l.id} linha={l} nome={quemPagou(l, mapas)} detalhe={oQuePagou(l, mapas)} />)}</ul>;
}

function DentroDoRepasse({ dentro, mapas, onTentar }) {
  if (!dentro) return <p className="px-5 py-4 text-[13px] text-muted-foreground">Lendo os pagamentos deste repasse…</p>;
  if (dentro.erro) {
    return (
      <p role="alert" className="px-5 py-4 text-[13px] text-rose-700 dark:text-rose-300">
        {dentro.erro} <button type="button" onClick={onTentar} className="rounded-md font-semibold underline outline-none focus-visible:anel-foco">Tentar de novo</button>
      </p>
    );
  }
  if (!dentro.itens.length) return <p className="px-5 py-4 text-[13px] text-muted-foreground">A Stripe não separou os pagamentos deste repasse.</p>;
  return (
    <>
      <p className="border-b border-border px-5 py-2.5 text-[12.5px] text-muted-foreground">
        {plural(dentro.itens.length, 'movimento', 'movimentos')}: {dinheiro(soma(dentro.itens, 'valorCentavos'))} menos {dinheiro(soma(dentro.itens, 'taxaCentavos'))} de taxa.{dentro.cortado && ' A lista é longa e foi cortada.'}
      </p>
      <Dentro itens={dentro.itens} mapas={mapas} />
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
    <div className="flex flex-col gap-5">
      <p className="flex items-start gap-2.5 rounded-xl bg-muted px-4 py-3 text-[13.5px]">
        <Landmark size={17} aria-hidden="true" className="mt-0.5 flex-none text-muted-foreground" />
        <span>
          O dinheiro cai sozinho {banco ? `na conta final ${banco.final}${banco.banco ? `, do ${banco.banco}` : ''}` : 'na conta do banco cadastrada na Stripe'}, nos dias úteis. O Pix leva até 2 dias úteis, e o cartão, cerca de 30 dias.
        </span>
      </p>
      <div className={cn('grid gap-5 lg:items-start', conta.atual && 'lg:grid-cols-2')}>
        {conta.atual && (
          <Bloco id="repasses-a-caminho" titulo="A caminho" nota={previstos.length ? `${dinheiro(soma(previstos, 'centavos'))}, no dia em que a Stripe libera` : null}>
            {previstos.length === 0 ? <p className="px-5 py-6 text-[13.5px] text-muted-foreground">Nada a caminho do banco agora.</p> : (
              <ul className="divide-y divide-border">
                {previstos.map((d) => (
                  <Linha
                    key={d.id}
                    titulo={diaTexto(d.dia, hoje)}
                    sub={d.saiu ? 'Já saiu da Stripe' : plural(d.itens.length, 'pagamento', 'pagamentos')}
                    centavos={d.centavos}
                    aberta={aberta === d.id}
                    onAbrir={() => alternar(d.id, d.saiu)}
                  >
                    {d.saiu ? dentroDe(d.id) : <Dentro itens={d.itens} mapas={mapas} />}
                  </Linha>
                ))}
              </ul>
            )}
          </Bloco>
        )}
        <Bloco id="repasses-no-banco" titulo={`Já no banco em ${mes}`} nota={noBanco.length ? `${dinheiro(soma(noBanco, 'valorCentavos'))} em ${plural(noBanco.length, 'repasse', 'repasses')}` : null}>
          {feitos.length === 0 ? <p className="px-5 py-6 text-[13.5px] text-muted-foreground">Nenhum repasse caiu no banco em {mes}.</p> : (
            <ul className="divide-y divide-border">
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
