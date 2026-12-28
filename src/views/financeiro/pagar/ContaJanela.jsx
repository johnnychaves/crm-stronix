// Lançar uma conta, editar a que está em aberto ou editar a que se repete todo
// mês (`modelo`). A nova vai em três passos, como as outras janelas da Gestão: o
// que é, quanto e quando, e o que é opcional. Editar é uma página só, porque ali
// se muda uma coisa. As contas são do contas.js e do recorrentes.js.
import { useId, useRef, useState } from 'react';
import { CalendarDays, Pencil, Plus } from 'lucide-react';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { plural, diaValido } from '../../../lib/financeiro/telaFinanceiro.js';
import { maskReais } from '../../../lib/financeiro/recebimento.js';
import { ehDaComissao } from '../../../lib/contasPagar/comissao.js';
import { LIMITES_DA_CONTA, contaVazia, mesDoDia, mesPorExtenso, nomeDaCategoria, problemaDaConta, rascunhoDaConta, resumoDaConta, rotuloDaParcela } from '../../../lib/contasPagar/contas.js';
import { mesMais, problemaDoModelo, rascunhoDoModelo, valeAPartirDe } from '../../../lib/contasPagar/recorrentes.js';
import { editarConta, lancarConta } from '../../../lib/contasPagar/contasWrites.js';
import { anexarOuAvisar } from '../../../lib/contasPagar/anexosWrites.js';
import { editarModelo } from '../../../lib/contasPagar/cadastrosWrites.js';
import { Escolha } from '../../configuracoes/pecas.jsx';
import { CampoDaJanela, CampoNaLinha, DiaDaJanela, NumeroGrande, Pilulas, Segmento } from '../../ficha/CamposDaJanela.jsx';
import { Grupo, JanelaDaFicha, Linha, Passos, TituloDoPasso } from '../../ficha/JanelaDaFicha.jsx';
import { CampoDoArquivo } from './Anexos.jsx';
import { CampoDoFornecedor } from './CampoDoFornecedor.jsx';
import { useGravar } from './useGravar.js';

const REPETE = [['uma', 'Uma vez'], ['parcelas', 'Em parcelas'], ['mensal', 'Todo mês']];
const VALOR_DO_MES = [['fixo', 'Sempre o mesmo valor'], ['estimado', 'Muda todo mês']];
const PASSOS = ['conta', 'valor', 'pagar'];
const NOMES = { conta: 'O que é', valor: 'Quanto e quando', pagar: 'Para pagar depois' };
// Em que passo fica cada campo que o problemaDaConta aponta.
const PASSO_DO_CAMPO = { descricao: 'conta', categoria: 'conta' };
const MESES_ATE_O_FIM = 36;
const comoOpcao = (m) => ({ value: m, label: mesPorExtenso(m) });
const soNumeros = (v) => v.replace(/\D/g, '').slice(0, 2);

// O mês da conta: até um ano antes e dois meses depois do vencimento.
function mesesDaConta(vencimento, escolhido) {
  const base = mesDoDia(vencimento);
  const meses = Array.from({ length: 15 }, (_, i) => mesMais(base, 2 - i)).filter((m) => m !== base);
  const todos = escolhido && escolhido !== base && !meses.includes(escolhido) ? [escolhido, ...meses] : meses;
  return [{ value: '', label: mesPorExtenso(base) }, ...todos.map(comoOpcao)];
}
// O último mês de uma conta que se repete, do primeiro mês em diante.
function mesesDoFim(inicio, escolhido) {
  const meses = Array.from({ length: MESES_ATE_O_FIM }, (_, i) => mesMais(inicio, i));
  const todos = escolhido && !meses.includes(escolhido) ? [escolhido, ...meses].sort() : meses;
  return [{ value: '', label: 'Sem data para acabar' }, ...todos.map(comoOpcao)];
}

function textoDoAlto(conta, modelo) {
  if (modelo) return `Vale a partir de ${valeAPartirDe(modelo)}. As contas já lançadas não mudam.`;
  if (!conta) return 'O que a academia tem para pagar.';
  const parcela = rotuloDaParcela(conta);
  if (parcela) return `Parcela ${parcela}. As outras parcelas não mudam.`;
  if (conta.recorrenciaId) return 'Só a conta deste mês muda. Para mudar as próximas, abra Cadastros.';
  if (ehDaComissao(conta)) return 'Veio do fechamento das comissões. Mudar aqui não muda o extrato da pessoa.';
  return 'Só a conta em aberto pode ser editada.';
}
const rascunhoInicial = ({ conta, modelo, vencimento, repete }) => {
  if (modelo) return rascunhoDoModelo(modelo);
  return conta ? rascunhoDaConta(conta) : { ...contaVazia({ vencimento }), repete };
};

export function ContaJanela({ db, appUser, hoje, conta = null, modelo = null, vencimento = '', repete = 'uma', fornecedores = null, categorias, podePagar = false, onPagar, onClose }) {
  const toast = useToast();
  const [r, setR] = useState(() => rascunhoInicial({ conta, modelo, vencimento, repete }));
  const [arquivo, setArquivo] = useState(null);
  const nova = !conta && !modelo;
  const [passo, setPasso] = useState('conta');
  const { busy, erro, limparErro, gravar } = useGravar();
  const tituloRef = useRef(null);
  const vencId = useId();
  const muda = (patch) => { limparErro(); setR((antes) => ({ ...antes, ...patch })); };
  const parcelada = r.repete === 'parcelas';
  const mensal = r.repete === 'mensal';
  const problema = modelo ? problemaDoModelo(r) : problemaDaConta(r);
  const falta = (campo) => (problema?.campo === campo ? '' : undefined);
  const passoDoProblema = problema ? PASSO_DO_CAMPO[problema.campo] || 'valor' : null;
  const indice = PASSOS.indexOf(passo);
  const ultimo = !nova || passo === 'pagar';
  const dica = categorias.find((c) => c.id === r.categoriaId)?.dica;
  const opcoesDeCategoria = categorias.filter((c) => c.ativa || c.id === r.categoriaId).map((c) => [c.id, c.nome]);
  const inicio = modelo ? modelo.inicio : mesDoDia(r.vencimento);
  const mostra = (p) => !nova || p === passo;

  const irPara = (p) => {
    limparErro();
    setPasso(p);
    setTimeout(() => tituloRef.current?.focus(), 0);
  };
  const salvar = (depois) => {
    if (problema) return;
    gravar(async () => {
      if (modelo) {
        await editarModelo({ db, appUser, modelo, rascunho: r, hoje });
        toast.success('Conta de todo mês salva.');
      } else if (conta) {
        await editarConta({ db, appUser, conta, rascunho: r, fornecedores });
        toast.success('Conta salva.');
      } else {
        const lancadas = await lancarConta({ db, appUser, rascunho: r, fornecedores, hoje });
        toast.success(mensal ? `Conta de todo mês criada, com ${plural(lancadas.length, 'conta lançada', 'contas lançadas')}.` : lancadas.length > 1 ? `${lancadas.length} contas lançadas.` : 'Conta lançada.');
        // A conta já está gravada: o arquivo que não subiu só avisa.
        if (arquivo && !mensal) await anexarOuAvisar({ db, appUser, conta: lancadas[0], arquivo, tipo: 'boleto', toast, aviso: 'A conta foi lançada, mas o arquivo não subiu. Abra a conta e anexe de novo.' });
        if (depois === 'pagar') { onPagar(lancadas.slice(0, 1)); return; }
      }
      onClose();
    });
  };

  const resumo = modelo ? '' : resumoDaConta(r);
  return (
    <JanelaDaFicha
      titulo={modelo ? 'Editar conta de todo mês' : conta ? 'Editar conta' : 'Nova conta'}
      sub={textoDoAlto(conta, modelo)}
      assunto="ciano"
      Icone={modelo ? CalendarDays : conta ? Pencil : Plus}
      botao={!ultimo ? 'Continuar' : !nova ? 'Salvar' : parcelada ? 'Lançar parcelas' : mensal ? 'Lançar todo mês' : 'Lançar conta'}
      segundo={ultimo && nova && !parcelada && podePagar ? { texto: mensal ? 'Lançar e pagar a primeira' : 'Lançar e pagar', onClick: () => salvar('pagar') } : null}
      falta={problema && (ultimo || passoDoProblema === passo) ? problema.texto : ''}
      nota={ultimo || passo === 'valor' ? resumo : null}
      salvando={busy}
      salvandoTexto="Gravando…"
      erro={erro}
      onConfirmar={() => (ultimo ? salvar() : irPara(PASSOS[indice + 1]))}
      voltar={nova && indice > 0 ? 'Voltar' : null}
      onVoltar={() => irPara(PASSOS[indice - 1])}
      onFechar={onClose}
    >
      {nova && (
        <>
          <Passos passos={PASSOS} atual={passo} nomes={NOMES} valores={{ conta: r.descricao || nomeDaCategoria(r.categoriaId, categorias), valor: r.valor ? `R$ ${r.valor}` : '' }} onIr={irPara} />
          <TituloDoPasso ref={tituloRef} nota={passo === 'pagar' ? 'Tudo aqui é opcional.' : null}>{{ conta: 'O que você vai pagar?', valor: 'Quanto e quando?', pagar: 'O que ajuda na hora de pagar' }[passo]}</TituloDoPasso>
        </>
      )}

      {mostra('conta') && (
        <>
          <div data-falta={falta('descricao')}>
            <CampoDaJanela nome="Descrição" data-campo="descricao" value={r.descricao} maxLength={LIMITES_DA_CONTA.descricao} placeholder="Conserto da esteira" onChange={(e) => muda({ descricao: e.target.value })} />
          </div>
          <CampoDoFornecedor r={r} fornecedores={fornecedores} cadastra={!modelo} onMuda={muda} />
          <section data-falta={falta('categoria')}>
            <h4 className="px-1 pb-1.5 text-[14px] font-semibold">Categoria</h4>
            <Pilulas nome="Categoria" itens={opcoesDeCategoria} valor={r.categoriaId} onMudar={(v) => muda({ categoriaId: v })} />
            <p aria-live="polite" className="mt-2 min-h-[18px] px-1 text-[13px] leading-[18px] text-muted-foreground">{dica}</p>
          </section>
        </>
      )}

      {mostra('valor') && (
        <>
          {nova && <Segmento nome="Quantas vezes" itens={REPETE} valor={r.repete} onMudar={(v) => muda({ repete: v })} />}
          <div data-falta={falta('valor')}>
            <NumeroGrande
              nome={parcelada ? 'Valor total' : mensal && r.estimado ? 'Valor aproximado' : 'Valor'}
              visivel
              data-campo="valor"
              valor={r.valor}
              onMudar={(v) => muda(conta ? { valor: maskReais(v), estimado: false } : { valor: maskReais(v) })}
            />
            {conta && r.estimado && <p className="text-center text-[14px] text-muted-foreground">É uma estimativa. Troque pelo valor da conta que chegou.</p>}
          </div>
          {mensal && (
            <div>
              <Segmento nome="O valor" itens={VALOR_DO_MES} valor={r.estimado ? 'estimado' : 'fixo'} onMudar={(v) => muda({ estimado: v === 'estimado' })} />
              {r.estimado && <p className="px-1 pt-2 text-[14px] leading-5 text-muted-foreground">Cada mês entra com o valor aproximado, e você confirma quando a conta chegar.</p>}
            </div>
          )}
          <Grupo falta={['vezes', 'dia', 'vencimento', 'fim', 'competencia'].includes(problema?.campo)}>
            {parcelada && <CampoNaLinha nome="Em quantas parcelas" prefixo="" placeholder="10" data-campo="vezes" valor={r.vezes} onMudar={(v) => muda({ vezes: soNumeros(v) })} />}
            {modelo
              ? <CampoNaLinha nome="Vence todo dia" prefixo="" placeholder="10" data-campo="dia" valor={r.dia} onMudar={(v) => muda({ dia: soNumeros(v) })} />
              : (
                <Linha nome={<label htmlFor={vencId}>{parcelada ? 'Vencimento da primeira' : mensal ? 'Primeiro vencimento' : 'Vencimento'}</label>}>
                  <DiaDaJanela id={vencId} nome="Vencimento" valor={r.vencimento} onMudar={(v) => muda({ vencimento: v })} hoje={hoje} />
                </Linha>
              )}
            {mensal && (modelo || diaValido(r.vencimento)) && <Linha nome="Último mês"><Escolha nome="Último mês" valor={r.fim} mudar={(v) => muda({ fim: v })} opcoes={mesesDoFim(inicio, r.fim)} /></Linha>}
            {!parcelada && !mensal && diaValido(r.vencimento) && (
              <Linha nome="É a conta de qual mês?"><Escolha nome="É a conta de qual mês?" valor={r.competencia} mudar={(v) => muda({ competencia: v })} opcoes={mesesDaConta(r.vencimento, r.competencia)} /></Linha>
            )}
          </Grupo>
        </>
      )}

      {mostra('pagar') && (
        <>
          {!mensal && <CampoDaJanela nome="Código de barras do boleto" value={r.codigoBarras} maxLength={LIMITES_DA_CONTA.codigoBarras} inputMode="numeric" onChange={(e) => muda({ codigoBarras: e.target.value })} />}
          <CampoDaJanela nome="Chave Pix" value={r.pix} maxLength={LIMITES_DA_CONTA.pix} onChange={(e) => muda({ pix: e.target.value })} />
          {nova && !mensal && <CampoDoArquivo rotulo="Boleto ou nota" arquivo={arquivo} onChange={setArquivo} dica={parcelada ? 'Fica na primeira parcela.' : ''} />}
          <CampoDaJanela Como="textarea" nome="Observação" rows={2} value={r.obs} maxLength={LIMITES_DA_CONTA.obs} onChange={(e) => muda({ obs: e.target.value })} />
        </>
      )}
    </JanelaDaFicha>
  );
}
