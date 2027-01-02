// A aba Notas fiscais do Financeiro (spec 2026-12-16-nota-fiscal-design): o
// mês em nota, o que precisa de alguém e a lista por dia. As contas são as de
// notaFiscalMes.js; quem lê, grava e fala com o emissor é a casca e o
// servidor. O dia de cada nota é o dia em que o dinheiro entra.
import { AlertTriangle, Ban, Download, FileCode2, FileText, HandCoins, Loader2, Receipt, Send } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { cn } from '../../lib/utils.js';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { useLeadProfile } from '../../contexts/LeadProfileContext.jsx';
import { brl, ddmm, ddmmaaaa, plural } from '../../lib/financeiro/telaFinanceiro.js';
import {
  FILTROS_DAS_NOTAS, MESES_A_FRENTE, MESES_ATRAS, cancelamentoRecusado, detalheDaNota, janelaDoMes, mesDoDia, mesTexto, nomeDoMes, notasPorDia, pedeCadastro, precisamDeVoce, resumoDoMes, seloDaNota, somarMeses,
} from '../../lib/notaFiscalMes.js';
import { ABRIR_FICHA, CAIXA, DINHEIRO, FOCO, LINHA_DA_TABELA, NO_CELULAR, SO_LARGO, TD } from './aparencia.js';
import { Passador } from './filtros.jsx';
import { MenuDaLinha } from './MenuDaParcela.jsx';
import { Alerta, Aviso, Bloco, DiaDaLista, Pessoa, Pilulas, Selo, Tabela, Vazio } from './pecas.jsx';

const NENHUMA = new Set();

const textoDoAndamento = ({ feitos, total }) => (total ? `Juntando ${feitos} de ${total}` : 'Juntando as notas');

// No meio da frase, a forma perde a maiúscula; a marca (STRONIX Fit) não.
const noMeioDaFrase = (rotulo) => (/^[A-Z]{2}/.test(rotulo) ? rotulo : rotulo.toLowerCase());
const LISTRAS = 'bg-[repeating-linear-gradient(135deg,var(--assunto)_0_3px,transparent_3px_7px)] opacity-60';
const PARTES = [
  { id: 'emitidas', rotulo: 'Já saíram', assunto: 'tranquilo', cor: 'bg-assunto' },
  { id: 'saindo', rotulo: 'Saindo agora', assunto: 'azul', cor: 'bg-assunto' },
  { id: 'voce', rotulo: 'Precisam de você', assunto: 'atencao', cor: 'bg-assunto' },
  { id: 'agendadas', rotulo: 'Vão sair', assunto: 'neutro', cor: LISTRAS },
];

function OMes({ mes, mesAtual, onMes, resumo, semNota, onXmls, baixando }) {
  const { ate } = janelaDoMes(mes);
  const partes = PARTES.filter((p) => resumo[p.id].centavos > 0);
  return (
    <section aria-label="O mês em nota">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Passador
          rotulo="Mês"
          texto={mesTexto(mes)}
          antes={{ nome: 'Mês anterior', vai: mes > somarMeses(mesAtual, -MESES_ATRAS) ? () => onMes(somarMeses(mes, -1)) : null }}
          depois={{ nome: 'Próximo mês', vai: mes < somarMeses(mesAtual, MESES_A_FRENTE) ? () => onMes(somarMeses(mes, 1)) : null }}
        />
        {resumo.emitidas.qtd + resumo.canceladas.qtd > 0 && (
          <Button size="lg" variant="secondary" onClick={() => { if (!baixando) onXmls(); }} aria-disabled={Boolean(baixando) || undefined}>
            <Download data-icon="inline-start" aria-hidden="true" />{baixando ? textoDoAndamento(baixando) : 'Notas para o contador'}
          </Button>
        )}
      </div>

      <div data-assunto="neutro" className={cn(CAIXA, 'mt-4 px-5 py-5')}>
        <p className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <span className="text-[32px] leading-9 font-semibold tracking-tight tabular-nums">{brl(resumo.emitidas.centavos)}</span>
          <span className="text-[15px] text-muted-foreground">em {plural(resumo.emitidas.qtd, 'nota', 'notas')}, de {brl(resumo.totalCentavos)} que {mes < mesAtual ? 'entraram' : 'entram'} em {nomeDoMes(mes)}</span>
        </p>
        <div aria-hidden="true" className="mt-4 flex h-2.5 gap-[3px] overflow-hidden rounded-full">
          {partes.map((p) => <i key={p.id} data-assunto={p.assunto} className={cn('block h-full min-w-1.5', p.cor)} style={{ flex: `${resumo[p.id].centavos} 1 0px` }} />)}
        </div>
        <ul className="mt-3.5 flex flex-wrap gap-x-8 gap-y-2.5 text-[14px]">
          {partes.map((p) => (
            <li key={p.id} data-assunto={p.assunto}>
              <span className="flex items-center gap-1.5 text-muted-foreground"><i aria-hidden="true" className={cn('size-2 rounded-full', p.cor)} />{p.id === 'agendadas' && mes === mesAtual ? `Vão sair até ${ddmm(ate)}` : p.rotulo}</span>
              <span className="font-semibold tabular-nums">{brl(resumo[p.id].centavos)}<span className="font-normal text-muted-foreground"> em {resumo[p.id].qtd}</span></span>
            </li>
          ))}
        </ul>
        {semNota.centavos > 0 && (
          <p className="mt-4 border-t border-foreground/10 pt-3.5 text-[14px] leading-5 text-muted-foreground">
            Outros <b className="font-semibold text-foreground tabular-nums">{brl(semNota.centavos)}</b> entraram sem nota pelo sistema: {semNota.partes.map((p) => `${noMeioDaFrase(p.rotulo)} ${brl(p.centavos)}`).join(', ')}. Confira com o contador.
          </p>
        )}
      </div>
    </section>
  );
}

function PrecisamDeVoce({ notas, mes, nomeDe, leadsById, podeEmitir, podeCancelar, ocupadas, onAcao }) {
  const { leadHref, from } = useLeadProfile();
  if (!notas.length) return null;
  const esperam = notas.filter((n) => n.status === 'aguardando');
  const emLote = esperam.some((n) => ocupadas.has(n.id));
  return (
    <Bloco
      id="notas-voce"
      titulo="Precisam de você"
      acao={podeEmitir && esperam.length > 1 && <Button variant="secondary" aria-disabled={emLote || undefined} onClick={() => { if (!emLote) onAcao('emitir-todas', esperam); }}>{emLote ? 'Emitindo…' : `Emitir as ${esperam.length} que esperam`}</Button>}
    >
      <ul className="mt-1.5">
        {notas.map((n) => {
          const erro = n.status === 'erro';
          const nome = nomeDe(n);
          const ficha = leadHref?.(n.leadId);
          const ocupada = ocupadas.has(n.id);
          // A de outro mês diz o dia: ela não está na lista de baixo.
          const deOutroMes = mesDoDia(n.emitirEm) !== mes;
          return (
            <li key={n.id} data-assunto={erro ? 'grave' : 'atencao'} className="flex flex-wrap items-center gap-x-3 gap-y-2.5 border-b border-border py-3 last:border-b-0">
              <span aria-hidden="true" className="grid size-9 flex-none place-items-center rounded-full bg-tinta-forte text-assunto-texto">{erro ? <AlertTriangle className="size-[18px]" /> : <HandCoins className="size-[18px]" />}</span>
              <div className="min-w-[230px] flex-1">
                <Pessoa foto={false} lead={leadsById?.get(n.leadId)} leadId={n.leadId} nome={nome}>{detalheDaNota(n)}</Pessoa>
                <p className={cn('text-[14px] leading-5', erro ? 'font-medium text-assunto-texto' : 'text-muted-foreground')}>
                  {erro ? `${deOutroMes ? `A de ${ddmmaaaa(n.emitirEm)} não saiu.` : 'Não saiu.'} ${n.erro?.mensagem || 'Tente de novo.'}` : `Recebido em ${n.forma.toLowerCase()} no dia ${deOutroMes ? ddmmaaaa(n.emitirEm) : ddmm(n.emitirEm)}. Nessa forma, a nota só sai quando você emite.`}
                </p>
              </div>
              <span className="text-[15px] font-semibold tabular-nums">{brl(n.valorCentavos)}</span>
              <div className="flex items-center justify-end gap-2 @3xl:w-[330px] @max-3xl:w-full @max-3xl:justify-start">
                {erro && pedeCadastro(n) && ficha && <Button asChild variant="secondary"><AppLink to={`${ficha}/cadastro`} state={{ from: from ?? null }}>Completar cadastro</AppLink></Button>}
                {podeEmitir && (
                  <Button variant={erro ? 'secondary' : 'default'} aria-disabled={ocupada || undefined} onClick={() => { if (!ocupada) onAcao(erro ? 'tentar' : 'emitir', n); }}>
                    {ocupada ? 'Emitindo…' : erro ? 'Tentar de novo' : 'Emitir'}<span className="sr-only"> a nota de {nome}</span>
                  </Button>
                )}
                <MenuDaNota nota={n} nome={nome} podeCancelar={podeCancelar} podeEmitir={podeEmitir} onAcao={onAcao} />
              </div>
            </li>
          );
        })}
      </ul>
    </Bloco>
  );
}

function MenuDaNota({ nota, nome, podeCancelar, podeEmitir, onAcao }) {
  const { leadHref } = useLeadProfile();
  const ficha = leadHref?.(nota.leadId);
  const emitida = nota.status === 'autorizada';
  const temArquivo = emitida || nota.status === 'cancelada';
  const aindaNaoSaiu = ['agendada', 'aguardando', 'erro'].includes(nota.status);
  return (
    <MenuDaLinha
      rotulo={`Mais ações da nota de ${nome}`}
      itens={[
        temArquivo && { nome: 'Abrir a nota (PDF)', Icone: FileText, acao: () => onAcao('pdf', nota) },
        temArquivo && { nome: 'Baixar o XML', Icone: FileCode2, acao: () => onAcao('xml', nota) },
        emitida && podeEmitir && { nome: 'Enviar ao aluno', Icone: Send, acao: () => onAcao('enviar', nota) },
        { nome: 'Ver o recebimento', Icone: Receipt, acao: () => onAcao('recebimento', nota) },
        ficha && { ...ABRIR_FICHA, to: `${ficha}/financeiro` },
        podeCancelar && (emitida || aindaNaoSaiu) && { nome: emitida ? 'Cancelar nota' : 'Não emitir esta nota', Icone: Ban, perigo: true, acao: () => onAcao('cancelar', nota) },
      ]}
    />
  );
}

// A situação da nota na linha. A emitida é um botão que abre o PDF.
const COR_DO_SELO = { indo: 'azul', depois: 'cinza', voce: 'ambar' };
function Situacao({ nota, hoje, onAbrir }) {
  const { texto, tom } = seloDaNota(nota, hoje);
  if (tom === 'ok') {
    return (
      <button type="button" data-assunto="tranquilo" onClick={onAbrir} className={cn('inline-flex items-center gap-1.5 rounded-md text-[14px] font-semibold text-assunto-texto tabular-nums hover:underline pointer-coarse:min-h-11', FOCO)}>
        <FileText className="size-4" aria-hidden="true" />{texto}<span className="sr-only">, abrir o PDF da nota</span>
      </button>
    );
  }
  if (tom === 'fora') return <span className="text-[14px] text-muted-foreground tabular-nums">{texto}</span>;
  return <Selo tom={COR_DO_SELO[tom]}>{tom === 'indo' && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}{texto}</Selo>;
}

function Lista({ notas, filtro, onFiltro, resumo, hoje, nomeDe, leadsById, podeCancelar, podeEmitir, onAcao }) {
  const dias = notasPorDia(notas, { filtro, hoje });
  const contagem = { todas: resumo.emitidas.qtd + resumo.saindo.qtd + resumo.canceladas.qtd, emitidas: resumo.emitidas.qtd, agendadas: resumo.agendadas.qtd, canceladas: resumo.canceladas.qtd };
  return (
    <section aria-label="Notas por dia">
      <Pilulas rotulo="Mostrar" opcoes={FILTROS_DAS_NOTAS.map((f) => ({ id: f.id, nome: f.label, qtd: contagem[f.id] }))} valor={filtro} onValor={onFiltro} />
      {dias.length === 0 && <div className="mt-4"><Vazio>Nenhuma nota aqui neste mês.</Vazio></div>}
      {dias.map((d) => (
        <div key={d.dia}>
          <DiaDaLista total={brl(d.centavos)}>{d.rotulo}</DiaDaLista>
          <Tabela legenda={`Notas de ${d.rotulo}`} className="table-fixed" minimo="">
            <colgroup><col /><col className={cn(SO_LARGO, 'w-[160px]')} /><col className={cn(SO_LARGO, 'w-[190px]')} /><col className="w-[100px] @3xl:w-[120px]" /><col className="w-[48px]" /></colgroup>
            <thead className="sr-only"><tr><th scope="col">Aluno</th><th scope="col" className={SO_LARGO}>Forma</th><th scope="col" className={SO_LARGO}>Nota</th><th scope="col">Valor</th><th scope="col">Ações</th></tr></thead>
            <tbody>
              {d.notas.map((n) => {
                const nome = nomeDe(n);
                const fora = n.status === 'cancelada' || n.status === 'dispensada';
                const recusa = cancelamentoRecusado(n);
                return (
                  <tr key={n.id} className={cn(LINHA_DA_TABELA, fora && 'text-muted-foreground')}>
                    <td className={TD}>
                      <Pessoa lead={leadsById?.get(n.leadId)} leadId={n.leadId} nome={nome}>
                        {detalheDaNota(n)}
                        <span className={cn(NO_CELULAR, 'pt-1')}><Situacao nota={n} hoje={hoje} onAbrir={() => onAcao('pdf', n)} /></span>
                        {recusa && <span className="block text-grave-texto">A prefeitura não aceitou cancelar: {recusa}</span>}
                      </Pessoa>
                    </td>
                    <td className={cn(TD, SO_LARGO, 'truncate text-muted-foreground')}>{n.forma}</td>
                    <td className={cn(TD, SO_LARGO)}><Situacao nota={n} hoje={hoje} onAbrir={() => onAcao('pdf', n)} /></td>
                    <td className={cn(TD, DINHEIRO, 'text-[15px] font-semibold', fora && 'line-through')}>{brl(n.valorCentavos)}</td>
                    <td className={cn(TD, 'text-right')}><MenuDaNota nota={n} nome={nome} podeCancelar={podeCancelar} podeEmitir={podeEmitir} onAcao={onAcao} /></td>
                  </tr>
                );
              })}
            </tbody>
          </Tabela>
        </div>
      ))}
    </section>
  );
}

// `pendentes` são as que precisam de alguém em qualquer mês; `notas`, as do mês.
export function NotasAba({ notas, pendentes, erro = false, semNota, mes, hoje, onMes, filtro, onFiltro, leadsById, podeCancelar, podeEmitir, ocupadas = NENHUMA, baixando = null, onAcao }) {
  if (erro) return <Alerta>Não deu para ler as notas. Recarregue a página.</Alerta>;
  if (!notas) return <Aviso>Carregando as notas…</Aviso>;
  const resumo = resumoDoMes(notas, hoje);
  const nomeDe = (n) => leadsById?.get(n.leadId)?.name || n.nome || 'Cliente';
  return (
    <div className="flex flex-col gap-9">
      <OMes mes={mes} mesAtual={mesDoDia(hoje)} onMes={onMes} resumo={resumo} semNota={semNota} onXmls={() => onAcao('xmls', mes)} baixando={baixando} />
      <PrecisamDeVoce notas={precisamDeVoce(pendentes ?? notas, hoje)} mes={mes} nomeDe={nomeDe} leadsById={leadsById} podeEmitir={podeEmitir} podeCancelar={podeCancelar} ocupadas={ocupadas} onAcao={onAcao} />
      <Lista notas={notas} filtro={filtro} onFiltro={onFiltro} resumo={resumo} hoje={hoje} nomeDe={nomeDe} leadsById={leadsById} podeCancelar={podeCancelar} podeEmitir={podeEmitir} onAcao={onAcao} />
    </div>
  );
}
