// O mês, os filtros e o "Nova conta", no alto do Contas a pagar. Tudo mora no
// endereço; trocar de mês solta o dia escolhido, que era do mês de antes.
import { FolderCog, Plus } from 'lucide-react';
import { Button } from '../../../components/gestao/button.jsx';
import { MESES_A_FRENTE, MESES_ATRAS } from '../../../lib/notaFiscalMes.js';
import { somarMes } from '../../../lib/pay/conta.js';
import { FILTROS_DE_SITUACAO, mesPorExtenso } from '../../../lib/contasPagar/contas.js';
import { Passador, UmFiltro } from '../filtros.jsx';

const TODAS = '';
const SITUACOES = [{ id: TODAS, nome: 'Todas as situações' }, ...FILTROS_DE_SITUACAO];
const comMaiuscula = (s) => s.replace(/^./, (c) => c.toUpperCase());

export function BarraDoPagar({ params, hoje, categorias, onParams, onCadastros, onNova }) {
  const { mesNotas: mes, catPagar, sitPagar } = params;
  // A categoria desligada continua no filtro: há contas antigas nela.
  const opcoesDeCategoria = [{ id: TODAS, nome: 'Todas as categorias' }, ...categorias.map((c) => ({ id: c.id, nome: c.ativa ? c.nome : `${c.nome} (desligada)` }))];
  const atual = hoje.slice(0, 7);
  const primeiro = somarMes(atual, -MESES_ATRAS);
  const ultimo = somarMes(atual, MESES_A_FRENTE);
  const meses = Array.from({ length: MESES_ATRAS + MESES_A_FRENTE + 1 }, (_, i) => somarMes(ultimo, -i));
  const trocarMes = (m) => onParams({ mesNotas: m, diaPagar: null });
  return (
    <>
      <Passador
        rotulo="Mês do vencimento"
        texto={comMaiuscula(mesPorExtenso(mes))}
        antes={{ nome: 'Mês anterior', vai: mes > primeiro ? () => trocarMes(somarMes(mes, -1)) : null }}
        depois={{ nome: 'Próximo mês', vai: mes < ultimo ? () => trocarMes(somarMes(mes, 1)) : null }}
        valor={mes}
        opcoes={meses.map((m) => ({ id: m, nome: `${comMaiuscula(mesPorExtenso(m))}${m === atual ? ' (este mês)' : ''}` }))}
        onValor={trocarMes}
      />
      <UmFiltro rotulo="Categoria" valor={catPagar || TODAS} padrao={TODAS} opcoes={opcoesDeCategoria} onValor={(v) => onParams({ catPagar: v || null })} />
      <UmFiltro rotulo="Situação" valor={sitPagar || TODAS} padrao={TODAS} opcoes={SITUACOES} onValor={(v) => onParams({ sitPagar: v || null })} />
      {onCadastros && <Button size="lg" variant="secondary" onClick={onCadastros}><FolderCog data-icon="inline-start" aria-hidden="true" />Cadastros</Button>}
      {onNova && <Button size="lg" onClick={onNova}><Plus data-icon="inline-start" aria-hidden="true" />Nova conta</Button>}
    </>
  );
}
