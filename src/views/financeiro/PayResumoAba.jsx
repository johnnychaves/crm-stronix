// A aba Resumo do STRONIX Pay (só o gestor): os três números, o que vai cair em
// cada dia, de onde veio o dinheiro do mês e quem pede atenção. Só desenha: a
// conta vem do useContaDoPay, e as contas são de src/lib/pay/conta.js.
import { useState } from 'react';
import { brl, ddmm, plural } from '../../lib/financeiro/telaFinanceiro.js';
import { diaTexto, numerosDaConta, oQuePagou, origensDoMes, previsaoPorDia, quemPagou } from '../../lib/pay/conta.js';
import { nomeDoMes } from '../../lib/pay/recorrentesTela.js';
import { FaixaFinanceiro } from './FaixaFinanceiro.jsx';
import { PedemAtencao } from './RecorrentesAba.jsx';
import { Aviso, Bloco, Colunas, LinhaDoRepasse } from './payPartes.jsx';
import { BOTAO_PEQUENO } from './estilos.js';

const DIAS_NAS_COLUNAS = 12;

function Previsao({ dias, hoje, mapas, onVerRepasses }) {
  const [escolhido, setEscolhido] = useState(null);
  // Abre no primeiro dia que diz quem pagou: o depósito que já saiu da Stripe só
  // mostra os pagamentos em Repasses.
  const dia = dias.find((d) => d.id === escolhido) || dias.find((d) => d.itens) || dias[0];
  return (
    <Bloco
      id="pay-previsao"
      titulo="O que vai cair"
      nota="Já sem a taxa, no dia em que a Stripe libera."
      acao={<button type="button" onClick={onVerRepasses} className={BOTAO_PEQUENO}>Ver repasses</button>}
    >
      {!dia ? <p className="px-5 py-6 text-[13.5px] text-muted-foreground">Nada a caminho do banco agora.</p> : (
        <>
          <Colunas
            rotulo="O que vai cair em cada dia"
            escolhida={dia.id}
            onEscolher={setEscolhido}
            dados={dias.slice(0, DIAS_NAS_COLUNAS).map((d) => ({ id: d.id, rotulo: ddmm(d.dia), texto: `${diaTexto(d.dia, hoje)}, ${brl(d.centavos)}`, partes: [Math.max(0, d.centavos)] }))}
          />
          <div className="border-t border-border">
            <p className="flex justify-between gap-3 bg-muted/60 px-5 py-2 text-[12.5px] font-semibold text-muted-foreground">
              <span>{diaTexto(dia.dia, hoje)}</span>
              <span className="num">{dia.itens ? `${plural(dia.itens.length, 'pagamento', 'pagamentos')}, ${brl(dia.centavos)}` : brl(dia.centavos)}</span>
            </p>
            {dia.itens
              ? <ul className="divide-y divide-border">{dia.itens.map((l) => <LinhaDoRepasse key={l.id} linha={l} nome={quemPagou(l, mapas)} detalhe={oQuePagou(l, mapas)} />)}</ul>
              : <p className="px-5 py-4 text-[13.5px] text-muted-foreground">Esse depósito já saiu da Stripe. Veja quem pagou em Repasses.</p>}
          </div>
        </>
      )}
    </Bloco>
  );
}

function Origens({ origens, mes }) {
  const maior = Math.max(1, ...origens.map((o) => o.centavos));
  return (
    <Bloco id="pay-origens" titulo={`De onde veio o dinheiro de ${nomeDoMes(mes)}`}>
      {origens.length === 0 ? <p className="px-5 py-6 text-[13.5px] text-muted-foreground">Ninguém pagou pelo STRONIX Pay neste mês ainda.</p> : (
        <ul className="flex flex-col gap-3 px-5 py-4">
          {origens.map((o) => (
            <li key={o.id} className="text-[13.5px]">
              <div className="flex justify-between gap-3">
                <span>{o.longo} <span className="num text-muted-foreground">· {o.qtd}</span></span>
                <span className="num font-semibold">{brl(o.centavos)}</span>
              </div>
              <div aria-hidden="true" className="mt-1.5 h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-brand-600 dark:bg-brand-500" style={{ width: `${(o.centavos / maior) * 100}%` }} /></div>
            </li>
          ))}
        </ul>
      )}
    </Bloco>
  );
}

export function PayResumoAba({ conta, hoje, mapas, atencao, conferir, podeLink, nomeDoContrato, onAcao, onAba }) {
  if (!conta) return <Aviso>Lendo a conta na Stripe…</Aviso>;
  const n = numerosDaConta(conta);
  const dias = previsaoPorDia(conta);
  const nomeMes = nomeDoMes(conta.mes);
  const primeiro = dias[0];
  return (
    <div className="flex flex-col gap-5">
      <FaixaFinanceiro numeros={[
        { key: 'pago', label: `Pago em ${nomeMes}`, valor: brl(n.pagos.centavos), sub: `${plural(n.pagos.qtd, 'pagamento', 'pagamentos')}, ${brl(n.pagos.taxaCentavos)} de taxa` },
        { key: 'banco', label: `Caiu no banco em ${nomeMes}`, valor: brl(n.noBanco.centavos), sub: `${plural(n.noBanco.qtd, 'repasse', 'repasses')}, já sem a taxa`, tom: n.noBanco.qtd ? 'bom' : null },
        { key: 'caminho', label: 'A caminho do banco', valor: n.aCaminho ? brl(n.aCaminho.centavos) : '—', sub: primeiro ? `O próximo, ${brl(primeiro.centavos)}, em ${ddmm(primeiro.dia)}` : 'Nada a caminho' },
      ]} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-start">
        <div className="flex min-w-0 flex-col gap-5">
          <Previsao dias={dias} hoje={hoje} mapas={mapas} onVerRepasses={() => onAba('repasses')} />
          <Origens origens={origensDoMes(conta.pagamentos)} mes={conta.mes} />
        </div>
        <PedemAtencao atencao={atencao} conferir={conferir} nomeDe={nomeDoContrato} podeLink={podeLink} onAcao={onAcao} onConferir={() => onAba('links')} estreito />
      </div>
    </div>
  );
}
