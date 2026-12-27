// Lançar uma conta, editar a que está em aberto ou editar a que se repete todo
// mês (`modelo`). Uma página só, sem passos: o que é, quanto e quando, e o que é
// opcional no fim. O rodapé diz o que falta e, com tudo preenchido, o que vai
// ser lançado. As contas são do contas.js e do recorrentes.js.
import { useId, useRef, useState } from 'react';
import { ChoiceChips } from '../../../components/dailygoal/popup/PopupShell.jsx';
import { Campo } from '../../../components/financeiro/receberPartes.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { cn } from '../../../lib/utils.js';
import { plural, diaValido } from '../../../lib/financeiro/telaFinanceiro.js';
import { ehDaComissao } from '../../../lib/contasPagar/comissao.js';
import { LIMITES_DA_CONTA, contaVazia, mesDoDia, mesPorExtenso, problemaDaConta, rascunhoDaConta, resumoDaConta, rotuloDaParcela } from '../../../lib/contasPagar/contas.js';
import { mesMais, problemaDoModelo, rascunhoDoModelo, valeAPartirDe } from '../../../lib/contasPagar/recorrentes.js';
import { editarConta, lancarConta } from '../../../lib/contasPagar/contasWrites.js';
import { anexarOuAvisar } from '../../../lib/contasPagar/anexosWrites.js';
import { editarModelo } from '../../../lib/contasPagar/cadastrosWrites.js';
import { BOTAO_CHEIO, BOTAO_CONTORNO, BOTAO_FANTASMA } from '../estilos.js';
import { CampoDoArquivo } from './Anexos.jsx';
import { CampoDoFornecedor, CampoDoValor, Gaveta, Grupo, Lista } from './partesDaGaveta.jsx';
import { CAMPO, useGravar } from './useGravar.js';

const REPETE = [{ id: 'uma', label: 'Uma vez' }, { id: 'parcelas', label: 'Em parcelas' }, { id: 'mensal', label: 'Todo mês' }];
const VALOR_DO_MES = [{ id: 'fixo', label: 'Sempre o mesmo valor' }, { id: 'estimado', label: 'Muda todo mês' }];
const MES_DO_VENCIMENTO = 'mesmo';
const SEM_FIM = 'sem-fim';
const MESES_ATE_O_FIM = 36;
const comoOpcao = (m) => ({ id: m, nome: mesPorExtenso(m) });

// O mês da conta: até um ano antes e dois meses depois do vencimento.
function mesesDaConta(vencimento, escolhido) {
  const base = mesDoDia(vencimento);
  const meses = Array.from({ length: 15 }, (_, i) => mesMais(base, 2 - i)).filter((m) => m !== base);
  const todos = escolhido && escolhido !== base && !meses.includes(escolhido) ? [escolhido, ...meses] : meses;
  return [{ id: MES_DO_VENCIMENTO, nome: mesPorExtenso(base) }, ...todos.map(comoOpcao)];
}
// O último mês de uma conta que se repete, do primeiro mês em diante.
function mesesDoFim(inicio, escolhido) {
  const meses = Array.from({ length: MESES_ATE_O_FIM }, (_, i) => mesMais(inicio, i));
  const todos = escolhido && !meses.includes(escolhido) ? [escolhido, ...meses].sort() : meses;
  return [{ id: SEM_FIM, nome: 'Sem data para acabar' }, ...todos.map(comoOpcao)];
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

export function ContaGaveta({ db, appUser, hoje, conta = null, modelo = null, vencimento = '', repete = 'uma', fornecedores = null, categorias, podePagar = false, onPagar, onClose }) {
  const toast = useToast();
  const [r, setR] = useState(() => rascunhoInicial({ conta, modelo, vencimento, repete }));
  const [arquivo, setArquivo] = useState(null);
  const { busy, erro, limparErro, gravar } = useGravar();
  const corpo = useRef(null);
  const base = useId();
  const id = (campo) => `${base}-${campo}`;
  const muda = (patch) => { limparErro(); setR((antes) => ({ ...antes, ...patch })); };
  const nova = !conta && !modelo;
  const parcelada = r.repete === 'parcelas';
  const mensal = r.repete === 'mensal';
  const problema = modelo ? problemaDoModelo(r) : problemaDaConta(r);
  const dica = categorias.find((c) => c.id === r.categoriaId)?.dica;
  const opcoesDeCategoria = categorias.filter((c) => c.ativa || c.id === r.categoriaId).map((c) => ({ id: c.id, label: c.nome }));
  const inicio = modelo ? modelo.inicio : mesDoDia(r.vencimento);

  const irPara = (campo) => {
    const alvo = corpo.current?.querySelector(`[data-campo="${campo}"]`);
    (alvo?.matches('input, button') ? alvo : alvo?.querySelector('input, button'))?.focus();
  };
  const salvar = (depois) => {
    if (problema) { irPara(problema.campo); return; }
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

  return (
    <Gaveta titulo={modelo ? 'Editar conta de todo mês' : conta ? 'Editar conta' : 'Nova conta'} texto={textoDoAlto(conta, modelo)} ocupada={busy} onClose={onClose} onAbrir={() => irPara('descricao')}>
      <div ref={corpo} inert={busy || undefined} className="min-h-0 flex-1 overflow-y-auto">
        <Grupo titulo="O que é">
          <Campo id={id('descricao')} rotulo="Descrição">
            <input id={id('descricao')} data-campo="descricao" value={r.descricao} maxLength={LIMITES_DA_CONTA.descricao} placeholder={mensal ? 'Aluguel' : 'Conserto da esteira'} autoComplete="off" onChange={(e) => muda({ descricao: e.target.value })} className={CAMPO} />
          </Campo>
          <CampoDoFornecedor id={id('fornecedor')} r={r} fornecedores={fornecedores} cadastra={!modelo} onMuda={muda} />
          <div data-campo="categoria">
            <span id={id('categoria')} className="mb-2 block text-[13px] font-medium text-muted-foreground">Categoria</span>
            <ChoiceChips options={opcoesDeCategoria} value={r.categoriaId} onChange={(v) => muda({ categoriaId: v })} labelledBy={id('categoria')} />
            <p aria-live="polite" className="mt-2 min-h-[18px] text-[12.5px] text-muted-foreground">{dica}</p>
          </div>
        </Grupo>

        <Grupo titulo="Quanto e quando">
          {nova && (
            <div>
              <span id={id('repete')} className="sr-only">Quantas vezes</span>
              <ChoiceChips options={REPETE} value={r.repete} onChange={(v) => muda({ repete: v })} labelledBy={id('repete')} />
            </div>
          )}
          {mensal && (
            <div>
              <span id={id('muda')} className="mb-2 block text-[13px] font-medium text-muted-foreground">O valor</span>
              <ChoiceChips options={VALOR_DO_MES} value={r.estimado ? 'estimado' : 'fixo'} onChange={(v) => muda({ estimado: v === 'estimado' })} labelledBy={id('muda')} />
              {r.estimado && <p className="mt-2 text-[12.5px] text-muted-foreground">Cada mês entra com o valor aproximado, e você confirma quando a conta chegar.</p>}
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <CampoDoValor
              id={id('valor')}
              rotulo={parcelada ? 'Valor total' : mensal && r.estimado ? 'Valor aproximado' : 'Valor'}
              valor={r.valor}
              onChange={(valor) => muda(conta ? { valor, estimado: false } : { valor })}
              dica={conta && r.estimado && <p className="mt-1.5 text-[12.5px] text-muted-foreground">É uma estimativa. Troque pelo valor da conta que chegou.</p>}
            />
            {parcelada && (
              <Campo id={id('vezes')} rotulo="Em quantas parcelas">
                <input id={id('vezes')} data-campo="vezes" inputMode="numeric" value={r.vezes} placeholder="10" autoComplete="off" onChange={(e) => muda({ vezes: e.target.value.replace(/\D/g, '').slice(0, 2) })} className={cn(CAMPO, 'num')} />
              </Campo>
            )}
            {modelo ? (
              <Campo id={id('dia')} rotulo="Vence todo dia">
                <input id={id('dia')} data-campo="dia" inputMode="numeric" value={r.dia} autoComplete="off" onChange={(e) => muda({ dia: e.target.value.replace(/\D/g, '').slice(0, 2) })} className={cn(CAMPO, 'num')} />
              </Campo>
            ) : (
              <Campo id={id('vencimento')} rotulo={parcelada ? 'Vencimento da primeira' : mensal ? 'Primeiro vencimento' : 'Vencimento'}>
                <input id={id('vencimento')} data-campo="vencimento" type="date" value={r.vencimento} onChange={(e) => muda({ vencimento: e.target.value })} className={cn(CAMPO, 'num')} />
              </Campo>
            )}
            {mensal && (modelo || diaValido(r.vencimento)) && (
              <div data-campo="fim">
                <span id={id('fim')} className="mb-1.5 block text-[13px] font-medium text-muted-foreground">Último mês</span>
                <Lista labelledBy={id('fim')} valor={r.fim || SEM_FIM} onChange={(v) => muda({ fim: v === SEM_FIM ? '' : v })} opcoes={mesesDoFim(inicio, r.fim)} />
              </div>
            )}
            {!parcelada && !mensal && diaValido(r.vencimento) && (
              <div data-campo="competencia">
                <span id={id('competencia')} className="mb-1.5 block text-[13px] font-medium text-muted-foreground">É a conta de qual mês?</span>
                <Lista labelledBy={id('competencia')} valor={r.competencia || MES_DO_VENCIMENTO} onChange={(v) => muda({ competencia: v === MES_DO_VENCIMENTO ? '' : v })} opcoes={mesesDaConta(r.vencimento, r.competencia)} />
              </div>
            )}
          </div>
        </Grupo>

        <Grupo titulo="Para pagar depois">
          {!mensal && (
            <Campo id={id('barras')} rotulo="Código de barras do boleto" opcional>
              <input id={id('barras')} value={r.codigoBarras} maxLength={LIMITES_DA_CONTA.codigoBarras} autoComplete="off" onChange={(e) => muda({ codigoBarras: e.target.value })} className={cn(CAMPO, 'num')} />
            </Campo>
          )}
          <Campo id={id('pix')} rotulo="Chave Pix" opcional>
            <input id={id('pix')} value={r.pix} maxLength={LIMITES_DA_CONTA.pix} autoComplete="off" onChange={(e) => muda({ pix: e.target.value })} className={CAMPO} />
          </Campo>
          {nova && !mensal && <CampoDoArquivo rotulo="Boleto ou nota" opcional arquivo={arquivo} onChange={setArquivo} dica={parcelada ? 'Fica na primeira parcela.' : ''} />}
          <Campo id={id('obs')} rotulo="Observação" opcional>
            <textarea id={id('obs')} rows={3} value={r.obs} maxLength={LIMITES_DA_CONTA.obs} onChange={(e) => muda({ obs: e.target.value })} className={cn(CAMPO, 'h-auto resize-none py-2')} />
          </Campo>
        </Grupo>
      </div>

      <div className="flex flex-col gap-3 border-t border-border px-6 py-4">
        <p role="status" className={cn('min-h-[18px] text-[13px]', erro ? 'text-rose-700 dark:text-rose-300' : problema ? 'text-muted-foreground' : 'font-medium text-foreground')}>
          {erro || problema?.texto || (!modelo && resumoDaConta(r))}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" aria-disabled={busy} onClick={() => { if (!busy) onClose(); }} className={BOTAO_FANTASMA}>Voltar</button>
          {nova && !parcelada && podePagar && <button type="button" aria-disabled={busy} onClick={() => salvar('pagar')} className={cn(BOTAO_CONTORNO, 'aria-disabled:opacity-60')}>{mensal ? 'Lançar e pagar a primeira' : 'Lançar e pagar'}</button>}
          <button type="button" aria-disabled={busy} onClick={() => salvar()} className={cn(BOTAO_CHEIO, 'aria-disabled:opacity-60')}>{busy ? 'Gravando…' : !nova ? 'Salvar' : parcelada ? 'Lançar parcelas' : mensal ? 'Lançar todo mês' : 'Lançar conta'}</button>
        </div>
      </div>
    </Gaveta>
  );
}
