// A aba Resumo do STRONIX Pay (só o gestor): os três números, o que vai cair em
// cada dia, de onde veio o dinheiro do mês e quem pede atenção. Só desenha: a
// conta vem do useContaDoPay, e as contas são de src/lib/pay/conta.js.
import { useState } from 'react';
import { Button } from '../../components/gestao/button.jsx';
import { brl, ddmm, plural } from '../../lib/financeiro/telaFinanceiro.js';
import { diaTexto, dinheiro, numerosDaConta, origensDoMes, previsaoPorDia } from '../../lib/pay/conta.js';
import { nomeDoMes } from '../../lib/pay/recorrentesTela.js';
import { LinhasDoRepasse } from './LinhaDoRepasse.jsx';
import { PedemAtencao } from './RecorrentesAba.jsx';
import { NOTA } from './aparencia.js';
import { Aviso, Bloco, Colunas, DiaDaLista, LinhaComBarra, Numeros } from './pecas.jsx';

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
      acao={<Button variant="secondary" onClick={onVerRepasses}>Ver repasses</Button>}
    >
      {!dia ? <p className={`${NOTA} py-4`}>Nada a caminho do banco agora.</p> : (
        <>
          <Colunas
            rotulo="O que vai cair em cada dia"
            valorTexto={dinheiro}
            escolhida={dia.id}
            onEscolher={setEscolhido}
            dados={dias.slice(0, DIAS_NAS_COLUNAS).map((d) => ({ id: d.id, rotulo: ddmm(d.dia), texto: `${diaTexto(d.dia, hoje)}, ${brl(d.centavos)}`, partes: [Math.max(0, d.centavos)] }))}
          />
          <DiaDaLista className="pt-3" total={dia.itens ? `${plural(dia.itens.length, 'pagamento', 'pagamentos')}, ${brl(dia.centavos)}` : brl(dia.centavos)}>{diaTexto(dia.dia, hoje)}</DiaDaLista>
          {dia.itens
            ? <LinhasDoRepasse itens={dia.itens} mapas={mapas} />
            : <p className={`${NOTA} py-4`}>Esse depósito já saiu da Stripe. Veja quem pagou em Repasses.</p>}
        </>
      )}
    </Bloco>
  );
}

function Origens({ origens, mes }) {
  const maior = Math.max(1, ...origens.map((o) => o.centavos));
  return (
    <Bloco id="pay-origens" titulo={`De onde veio o dinheiro de ${nomeDoMes(mes)}`}>
      {origens.length === 0 ? <p className={`${NOTA} py-4`}>Ninguém pagou pelo STRONIX Pay neste mês ainda.</p> : (
        <ul className="mt-1.5">
          {origens.map((o) => <LinhaComBarra key={o.id} nome={<>{o.longo} <span className="text-muted-foreground tabular-nums">· {o.qtd}</span></>} valor={brl(o.centavos)} parte={o.centavos / maior} />)}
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
    <div className="flex flex-col gap-9">
      <Numeros numeros={[
        { key: 'pago', label: `Pago em ${nomeMes}`, valor: brl(n.pagos.centavos), sub: `${plural(n.pagos.qtd, 'pagamento', 'pagamentos')}, ${brl(n.pagos.taxaCentavos)} de taxa` },
        { key: 'banco', label: `Caiu no banco em ${nomeMes}`, valor: brl(n.noBanco.centavos), sub: `${plural(n.noBanco.qtd, 'repasse', 'repasses')}, já sem a taxa`, tom: n.noBanco.qtd ? 'bom' : null, icone: 'banco' },
        { key: 'caminho', label: 'A caminho do banco', valor: n.aCaminho ? brl(n.aCaminho.centavos) : '—', sub: primeiro ? `O próximo, ${brl(primeiro.centavos)}, em ${ddmm(primeiro.dia)}` : 'Nada a caminho', icone: 'depois' },
      ]} />
      <div className="grid gap-9 @4xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] @4xl:items-start @4xl:gap-12">
        <div className="flex min-w-0 flex-col gap-9">
          <Previsao dias={dias} hoje={hoje} mapas={mapas} onVerRepasses={() => onAba('repasses')} />
          <Origens origens={origensDoMes(conta.pagamentos)} mes={conta.mes} />
        </div>
        <PedemAtencao atencao={atencao} conferir={conferir} nomeDe={nomeDoContrato} leadsById={mapas.leadsById} podeLink={podeLink} onAcao={onAcao} onConferir={() => onAba('links')} estreito />
      </div>
    </div>
  );
}
