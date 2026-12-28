// Os passos da janela de lançar contrato na STRONIX Gestão: o plano com o adicional,
// o valor (começo, desconto e responsável) e o pagamento (parcelas ou cartão, e o
// contrato para assinar). `l` é o que o useLancarContrato devolve; aqui só se desenha.
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Minus, Plus, Search } from 'lucide-react';
import { Button } from '../gestao/button.jsx';
import { useContagemAte } from '../../hooks/useContagemAte.js';
import { DISCOUNT_MODES, DISCOUNT_REASONS, searchPlans } from '../../lib/renewal.js';
import { datasPadrao, linhasDaCobranca, maskPercentual, PROBLEMA_ORDEM } from '../../lib/lancarContrato.js';
import { emailPode, mascaraDeData, pedidosDoPasso } from '../../lib/contratoModelos/assinatura.js';
import { nomeDoCampo } from '../../lib/contratoModelos/campos.js';
import { avisoDaTroca } from '../../lib/vendaResponsavel.js';
import { ddmmaaaa } from '../../lib/financeiro/receberTela.js';
import { maskReais } from '../../lib/financeiro/recebimento.js';
import { planModalityNames } from '../../lib/planos.js';
import { daysLabel, fmtDate } from '../../lib/lancarInicio.js';
import { fmtBRL, lerValorMensal } from '../../lib/format.js';
import { formatCPF } from '../../lib/masks.js';
import { cn } from '../../lib/utils.js';
import { CampoDaJanela, DiaDaJanela, NumeroGrande, Pilulas, Segmento } from '../../views/ficha/CamposDaJanela.jsx';
import { Chave, Grupo, Linha, Redondo } from '../../views/ficha/JanelaDaFicha.jsx';

const mesesTexto = (n) => (Number(n) === 1 ? '1 mês' : `${Number(n) || 0} meses`);
const centavos = (c) => fmtBRL(c / 100);
const primeiroNome = (nome) => String(nome || '').trim().split(/\s+/)[0] || 'quem cuida do lead';
const porMes = (p) => `${fmtBRL((Number(p.value) || 0) / (Number(p.durationMonths) || 1))} por mês`;

// Um aviso na cor do que diz: vermelho barra, amarelo pede atenção, azul só informa.
const Recado = ({ assunto = 'atencao', titulo, children, ...resto }) => (
  <section data-assunto={assunto} className="rounded-[20px] bg-tinta px-4 py-3.5 text-[14px] leading-5" {...resto}>
    {titulo && <p className="text-[15px] font-semibold text-assunto-texto">{titulo}</p>}
    <div>{children}</div>
  </section>
);

// Uma lista em que se escolhe uma linha só.
const Escolha = ({ nome, nota, valor, ligada, onClick }) => (
  <button
    type="button"
    aria-pressed={ligada}
    onClick={onClick}
    className="flex min-h-[60px] w-full items-center gap-3.5 px-4 py-2.5 text-left outline-none transition-colors hover:bg-foreground/[.03] focus-visible:anel-foco focus-visible:ring-inset"
  >
    <Redondo ligado={ligada} />
    <span className="min-w-0 flex-1">
      <span className={cn('block text-[15px] leading-5 [overflow-wrap:anywhere]', ligada && 'font-semibold')}>{nome}</span>
      {nota && <span className="block text-[13px] leading-[18px] text-muted-foreground">{nota}</span>}
    </span>
    {valor && <span className="shrink-0 text-right text-[15px] font-medium tabular-nums">{valor}</span>}
  </button>
);

// Um valor em reais numa linha: o R$ fica à vista, e os centavos entram enquanto se digita.
const DinheiroNaLinha = ({ nome, nota, valor, onMudar, ...resto }) => (
  <label className="flex min-h-13 items-center justify-between gap-4 px-4 py-2 text-[15px]">
    <span className="min-w-0">
      {nome}
      {nota && <span className="block text-[13px] leading-[18px] text-muted-foreground">{nota}</span>}
    </span>
    <span className="flex h-10 w-[136px] shrink-0 items-center gap-1.5 rounded-full bg-foreground/[.07] px-3.5 has-focus-visible:anel-foco dark:bg-foreground/[.12] pointer-coarse:h-11">
      <span aria-hidden="true" className="text-muted-foreground">R$</span>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="0,00"
        value={valor}
        onChange={(e) => onMudar(e.target.value)}
        className="w-0 min-w-0 flex-1 bg-transparent text-right text-[16px] font-semibold tabular-nums outline-none placeholder:font-normal placeholder:text-muted-foreground"
        {...resto}
      />
    </span>
  </label>
);

// ---------------------------------------------------------------- 1. Plano

const A_VISTA = 6;

export function PassoDoPlano({ l }) {
  const [busca, setBusca] = useState('');
  const [todos, setTodos] = useState(false);
  const q = busca.trim();
  const ordenados = [...l.top, ...l.ativos.filter((p) => !l.top.some((t) => t.id === p.id))];
  const achados = q ? searchPlans(l.ativos, q) : ordenados;
  const curtos = q || todos || achados.length <= A_VISTA + 1 ? achados : achados.filter((p, i) => i < A_VISTA || p.id === l.plano?.id);
  const buscaRef = useRef(null);
  useEffect(() => { buscaRef.current?.focus({ preventScroll: true }); }, []);
  const { valores, est } = l;
  return (
    <>
      <label className="flex h-12 items-center gap-2.5 rounded-[20px] bg-muted px-4 has-focus-visible:anel-foco">
        <Search className="size-[18px] text-muted-foreground" aria-hidden="true" />
        <input
          ref={buscaRef}
          type="search"
          aria-label="Buscar plano"
          placeholder="Buscar plano"
          autoComplete="off"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && q && achados[0]) { e.preventDefault(); l.escolherPlano(achados[0].id); } }}
          className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
        />
      </label>
      {achados.length ? (
        <Grupo titulo={q ? 'Planos' : l.top.length ? 'Mais vendidos primeiro' : 'Planos'} falta={!l.plano}>
          {curtos.map((p) => (
            <Escolha
              key={p.id}
              nome={p.name}
              nota={[mesesTexto(p.durationMonths), planModalityNames(p, l.modalities).join(', ')].filter(Boolean).join(', ')}
              valor={porMes(p)}
              ligada={p.id === l.plano?.id}
              onClick={() => l.escolherPlano(p.id)}
            />
          ))}
          {curtos.length < achados.length && (
            <button type="button" onClick={() => setTodos(true)} className="flex min-h-12 w-full items-center px-4 text-left text-[15px] font-semibold text-marca-texto outline-none focus-visible:anel-foco focus-visible:ring-inset">
              Ver os {achados.length} planos
            </button>
          )}
        </Grupo>
      ) : (
        <p role="status" className="px-1 text-[15px] text-muted-foreground">{l.ativos.length ? 'Nenhum plano com esse nome.' : 'Nenhum plano à venda. Cadastre em Configurações, Vendas, Planos.'}</p>
      )}
      {l.plano && valores.oferecidos.length > 0 && (
        <Grupo titulo={valores.oferecidos.length === 1 ? 'Adicional' : 'Adicionais'} falta={valores.adicionalInvalido} data-slot="adicionais">
          {valores.oferecidos.map((a) => {
            const texto = est.adicionais[a.id];
            const ligado = texto !== undefined;
            const mensal = ligado ? lerValorMensal(texto) : null;
            return (
              <div key={a.id}>
                <Chave
                  nome={`Incluir ${a.name}`}
                  nota={`Mais ${fmtBRL(a.valorMensal)} por mês`}
                  ligada={ligado}
                  onMudar={(v) => (v ? l.incluirAdicional(a.id) : l.tirarAdicional(a.id))}
                />
                {ligado && (
                  <DinheiroNaLinha
                    nome="Valor por mês"
                    nota={mensal == null ? 'Informe o valor por mês do adicional.' : `${fmtBRL(mensal)} × ${mesesTexto(valores.meses)} = ${fmtBRL(Math.round(mensal * valores.meses * 100) / 100)}`}
                    valor={texto}
                    onMudar={(v) => l.mudarAdicional(a.id, v)}
                    aria-label={`Valor por mês, ${a.name}`}
                    aria-invalid={mensal == null || undefined}
                  />
                )}
              </div>
            );
          })}
        </Grupo>
      )}
      {l.plano && valores.jaIncluidos.map((nome) => <p key={nome} className="px-1 text-[14px] text-muted-foreground">{nome} já está incluída neste plano.</p>)}
    </>
  );
}

// ---------------------------------------------------------------- 2. Valor

const TIPOS = [[DISCOUNT_MODES.PERCENT, 'Porcentagem'], [DISCOUNT_MODES.REAIS, 'Em reais'], [DISCOUNT_MODES.FINAL, 'Valor final']];
const NOMES_DO_DESCONTO = {
  [DISCOUNT_MODES.PERCENT]: 'Porcentagem de desconto', [DISCOUNT_MODES.REAIS]: 'Desconto em reais', [DISCOUNT_MODES.FINAL]: 'Valor final do plano',
};
const porcentoDoDesconto = (v) => (v.listValue > 0 ? (v.discountValue / v.listValue * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '0');

export function PassoDoValor({ l }) {
  const { inicio, valores, est } = l;
  const { emendaDate, modo, todayOverlap, todayShortens, startStatus } = inicio;
  const tipo = est.descontoModo || DISCOUNT_MODES.PERCENT;
  const digitar = (texto) => l.atualizarValor({ descontoValor: tipo === DISCOUNT_MODES.PERCENT ? maskPercentual(texto, est.descontoValor) : maskReais(texto) });
  const hoje = todayOverlap
    ? `${fmtDate(l.agora)}. ${todayShortens ? `Encerra o de agora ${daysLabel(todayOverlap)} antes` : `Os dois valem juntos por ${daysLabel(todayOverlap)}`}`
    : fmtDate(l.agora);
  return (
    <>
      <Grupo titulo="Começa quando?" falta={Boolean(inicio.startProblem) || !inicio.startsAt} data-slot="inicio">
        {emendaDate && <Escolha nome="Quando o de agora terminar" nota={`Em ${fmtDate(emendaDate)}, sem nenhum dia parado`} ligada={modo === 'emendar'} onClick={() => l.mudarInicio({ inicioModo: 'emendar' })} />}
        <Escolha nome="Hoje" nota={hoje} ligada={modo === 'hoje'} onClick={() => l.mudarInicio({ inicioModo: 'hoje' })} />
        <Escolha nome="Em outro dia" nota={modo === 'outra' ? null : 'Escolher a data'} ligada={modo === 'outra'} onClick={() => l.mudarInicio({ inicioModo: 'outra' })} />
        {modo === 'outra' && (
          <Linha nome="Começa em">
            <DiaDaJanela nome="Data de início" valor={inicio.dataCustom} hoje={l.hojeIso} onMudar={(inicioData) => l.mudarInicio({ inicioData, inicioModo: 'outra' })} />
          </Linha>
        )}
      </Grupo>
      {startStatus.tone !== 'ok' && <Recado assunto={startStatus.tone === 'bad' ? 'grave' : 'atencao'} data-slot="vigencia-aviso">{startStatus.text}</Recado>}

      <Grupo titulo="Desconto" falta={est.descontoLigado && !valores.hasDiscount}>
        <Chave
          nome="Dar desconto"
          nota={valores.linhas.length ? 'Vale só no plano, não no adicional' : null}
          ligada={est.descontoLigado}
          onMudar={(v) => l.atualizarValor({ descontoLigado: v, descontoModo: v ? DISCOUNT_MODES.PERCENT : null, descontoValor: '', motivo: null })}
        />
        {est.descontoLigado && (
          <div className="flex flex-col gap-3 px-3 pt-3 pb-4">
            <Segmento nome="Tipo de desconto" itens={TIPOS} valor={tipo} onMudar={l.mudarTipoDeDesconto} />
            <NumeroGrande key={tipo} nome={NOMES_DO_DESCONTO[tipo]} porcento={tipo === DISCOUNT_MODES.PERCENT} valor={est.descontoValor} onMudar={digitar} />
            {tipo === DISCOUNT_MODES.PERCENT && (
              <Pilulas nome="Porcentagens mais usadas" className="justify-center" itens={['5', '10', '15', '20'].map((n) => [n, `${n}%`])} valor={est.descontoValor} onMudar={digitar} />
            )}
            <p aria-live="polite" data-slot="conta-do-desconto" className="min-h-5 text-center text-[14px] leading-5 text-balance text-muted-foreground tabular-nums">
              {valores.acima ? <span data-assunto="grave" className="font-medium text-assunto-texto">O valor final não pode passar da tabela, que é {fmtBRL(valores.listValue)}.</span>
                : valores.hasDiscount ? <>De {fmtBRL(valores.listValue)} por <strong className="font-semibold text-foreground">{fmtBRL(valores.finalValue)}</strong>, {tipo === DISCOUNT_MODES.PERCENT ? `${fmtBRL(valores.discountValue)} a menos` : `${porcentoDoDesconto(valores)}% de desconto`}</>
                  : `O plano custa ${fmtBRL(valores.listValue)}`}
            </p>
          </div>
        )}
      </Grupo>
      {valores.pedeMotivo && (
        <section data-falta={!est.motivo || undefined}>
          <h4 className="px-1 pb-1.5 text-[14px] font-semibold">{valores.motivoDe === 'adicional' ? 'Por que o preço do adicional mudou?' : 'Por que o desconto?'}</h4>
          <Pilulas nome="Motivo do desconto ou do preço" itens={DISCOUNT_REASONS} valor={est.motivo} onMudar={(motivo) => l.set({ motivo })} />
        </section>
      )}

      {l.gestor ? <Responsavel l={l} /> : l.avisoDoDono && <Recado assunto="azul">{l.avisoDoDono}</Recado>}
    </>
  );
}

function Responsavel({ l }) {
  const { est, dono, venda, opcoesResponsavel } = l;
  const escolhido = est.responsavelId ?? dono.id ?? '';
  const nome = opcoesResponsavel.find((u) => u.id === escolhido)?.name || '';
  return (
    <section data-falta={(venda.troca && !est.motivoTroca.trim()) || undefined} className="flex flex-col gap-3">
      <div>
        <h4 className="px-1 pb-1.5 text-[14px] font-semibold">A venda é de quem?</h4>
        <Pilulas nome="Responsável pela venda" itens={opcoesResponsavel.map((u) => [u.id, u.name])} valor={escolhido} onMudar={(responsavelId) => l.set({ responsavelId })} />
      </div>
      {venda.troca ? (
        <CampoDaJanela
          nome={dono.name ? `Por que não é de ${primeiroNome(dono.name)}?` : 'Motivo da troca'}
          nota={avisoDaTroca(dono.name, nome)}
          value={est.motivoTroca}
          onChange={(e) => l.set({ motivoTroca: e.target.value })}
          aria-required="true"
          maxLength={200}
        />
      ) : l.avisoDoDono && escolhido !== l.appUser?.id && <p className="px-1 text-[13px] leading-[18px] text-muted-foreground">{l.avisoDoDono}</p>}
    </section>
  );
}

// ---------------------------------------------------------------- 3. Pagamento

export function PassoDoPagamento({ l }) {
  return (
    <>
      {l.recorrente ? <NoCartao l={l} /> : <Parcelas l={l} />}
      {l.temModelo && <ParaAssinar l={l} />}
    </>
  );
}

const JEITOS = [['avista', 'À vista'], ['entrada', 'Entrada e parcelas'], ['parcelado', 'Parcelado']];

function Parcelas({ l }) {
  const { parc, jeito, vezes, minVezes, limite, est } = l;
  const lista = parc.parcelas;
  const foraDaOrdem = parc.problema === PROBLEMA_ORDEM;
  const [pediu, setPediu] = useState(false);
  if (!(l.totalCentavos > 0)) return <Recado assunto="tranquilo" titulo="Nada a receber">O contrato sai sem valor, então não há parcelas.</Recado>;
  const primeira = lista[0]?.vencimento || '';
  const regular = primeira && datasPadrao(primeira, lista.length).every((d, i) => d === lista[i].vencimento);
  const abertas = pediu || foraDaOrdem || (lista.length > 1 && !regular);
  const cada = lista[lista.length - 1]?.valorCentavos;
  return (
    <div data-slot="parcelas-passo" className="flex flex-col gap-5">
      {limite > 1 && <Segmento nome="Como vai pagar" itens={JEITOS} valor={jeito} onMudar={(novo) => l.mudarParcelas({ jeito: novo })} />}
      <div>
        <Grupo falta={Boolean(parc.problema)}>
          {jeito === 'entrada' && (
            <DinheiroNaLinha nome="Entrada" valor={est.parcelas.entradaTexto} onMudar={(v) => l.mudarParcelas({ entradaTexto: maskReais(v) })} aria-label="Valor da entrada" data-slot="entrada-campo" />
          )}
          {jeito !== 'avista' && (
            <div role="group" aria-label="Número de parcelas" className="flex min-h-14 items-center justify-between gap-4 px-4 py-2 text-[15px]">
              <span>
                Parcelas
                <span className="block text-[13px] leading-[18px] text-muted-foreground tabular-nums">{cada ? `${centavos(cada)} cada, até ${limite}x neste plano` : `Até ${limite}x neste plano`}</span>
              </span>
              <span className="flex items-center gap-1">
                <Button type="button" variant="secondary" size="icon-lg" aria-label="Menos uma parcela" disabled={vezes <= minVezes} onClick={() => l.mudarParcelas({ vezes: vezes - 1 })}><Minus /></Button>
                <span aria-live="polite" className="min-w-10 text-center text-[20px] font-semibold tabular-nums">{vezes}</span>
                <Button type="button" variant="secondary" size="icon-lg" aria-label="Mais uma parcela" disabled={vezes >= limite} onClick={() => l.mudarParcelas({ vezes: vezes + 1 })}><Plus /></Button>
              </span>
            </div>
          )}
          {lista.length > 0 && (
            <Linha nome={lista.length > 1 ? 'Primeiro vencimento' : 'Vence em'}>
              <DiaDaJanela nome={lista.length > 1 ? 'Primeiro vencimento' : `Vencimento de ${lista[0].rotulo}`} valor={primeira} hoje={l.hojeIso} onMudar={l.mudarPrimeira} />
            </Linha>
          )}
          {lista.length > 1 && (
            <button type="button" aria-expanded={abertas} onClick={() => setPediu(!abertas)} className="flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left text-[15px] font-medium outline-none focus-visible:anel-foco focus-visible:ring-inset">
              Ver as {lista.length} parcelas
              <ChevronDown aria-hidden="true" className={cn('size-5 text-muted-foreground transition-transform', abertas && 'rotate-180')} />
            </button>
          )}
          {lista.length > 1 && abertas && lista.map((p, i) => (
            <div key={`${p.rotulo}-${i}`} data-slot="parcela-linha" data-editada={p.editada || undefined} className="flex min-h-13 items-center gap-3 px-4 py-2 text-[15px]">
              <span className="min-w-0 flex-1">
                <span data-slot="parcela-rotulo" className="block leading-5">{p.rotulo}</span>
                <span data-slot="parcela-valor" className="block text-[13px] leading-[18px] text-muted-foreground tabular-nums">{centavos(p.valorCentavos)}</span>
              </span>
              <DiaDaJanela nome={`Vencimento de ${p.rotulo}`} valor={p.vencimento} hoje={l.hojeIso} min={lista[i - 1]?.vencimento} onMudar={(v) => l.mudarData(i, v)} />
            </div>
          ))}
        </Grupo>
        {foraDaOrdem && <p data-assunto="grave" className="px-1 pt-1.5 text-[13px] leading-[18px] font-medium text-assunto-texto">{PROBLEMA_ORDEM}</p>}
        {lista.length > 1 && regular && <p className="px-1 pt-1.5 text-[13px] leading-[18px] text-muted-foreground">Os próximos vencem todo dia {Number(primeira.slice(8))}.</p>}
        {l.algumaEditada && (
          <p className="px-1 pt-1.5 text-[13px] leading-[18px] text-muted-foreground">
            Datas mudadas à mão. <button type="button" onClick={l.voltarDatas} className="font-semibold text-marca-texto underline-offset-2 outline-none hover:underline focus-visible:anel-foco pointer-coarse:min-h-11">Voltar às datas do contrato</button>
          </p>
        )}
      </div>
    </div>
  );
}

function NoCartao({ l }) {
  if (!(l.totalCentavos > 0)) return <Recado assunto="tranquilo" titulo="Nada a receber">Sem valor a cobrar, o aluno não precisa de cartão.</Recado>;
  const linhas = linhasDaCobranca({ parcelas: l.parc.parcelas, hoje: l.hojeIso, meses: l.valores.meses, renova: l.regraRec?.renova });
  return (
    <>
      <Recado assunto="azul" titulo="Cobrança no cartão, todo mês">{primeiroNome(l.lead?.name)} cadastra o cartão pelo celular e já paga o primeiro mês. Os outros saem sozinhos.</Recado>
      <Grupo data-slot="cobranca-linhas">{linhas.map((x) => <Linha key={x.rotulo} nome={x.rotulo}>{x.valor}</Linha>)}</Grupo>
    </>
  );
}

const MASCARA = { 'aluno.cpf': formatCPF, 'responsavel.cpf': formatCPF, 'aluno.nascimento': mascaraDeData };
const DICA = { 'aluno.cpf': '000.000.000-00', 'responsavel.cpf': '000.000.000-00', 'aluno.nascimento': 'dd/mm/aaaa', 'aluno.email': 'nome@email.com' };

function telefoneLegivel(d) {
  const s = String(d || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  if (s.length === 11) return `(${s.slice(0, 2)}) ${s.slice(2, 7)}-${s.slice(7)}`;
  if (s.length === 10) return `(${s.slice(0, 2)}) ${s.slice(2, 6)}-${s.slice(6)}`;
  return s;
}

function ParaAssinar({ l }) {
  const { previa, mandarAssin: mandar, canaisAssin: canais, est, mudarAssinatura } = l;
  const { dados } = est.assinatura;
  if (!previa) return <Grupo titulo="Contrato para assinar"><p role="status" className="px-4 py-3.5 text-[15px] text-muted-foreground">Lendo o modelo do contrato…</p></Grupo>;
  if (previa.erro || !previa.modelo) {
    return <Recado titulo="Contrato para assinar">{previa.erro || previa.problema || 'Este contrato não tem modelo para assinar.'} O contrato é lançado mesmo assim, e dá para mandar depois pela ficha.</Recado>;
  }
  const { pedidos, naFicha } = pedidosDoPasso(previa);
  const academia = previa.faltam?.academia || [];
  const { email, zap } = previa.canais || {};
  const podeEmail = emailPode(previa, dados);
  const opcoes = [zap?.pode && ['zap', 'WhatsApp'], podeEmail && ['email', 'E-mail']].filter(Boolean);
  const marcados = opcoes.map(([id]) => id).filter((id) => canais[id]);
  const vaiPara = [
    !zap?.pode ? zap?.motivo || 'Sem WhatsApp.' : canais.zap && telefoneLegivel(zap.para),
    !podeEmail ? email?.motivo || 'Sem e-mail no cadastro.' : canais.email && (email?.pode ? email.para : String(dados['aluno.email'] || '').trim()),
  ].filter(Boolean);
  return (
    <div data-slot="assinatura-passo" className="flex flex-col gap-3">
      <Grupo titulo="Contrato para assinar" falta={mandar && marcados.length === 0}>
        <Linha nome={previa.modelo.nome} nota={`Quem assina: ${previa.quem?.nome || l.lead?.name || 'o aluno'}${previa.quem?.papel === 'responsavel' ? ', responsável pelo aluno' : ''}`}>versão {previa.modelo.versao}</Linha>
        <Chave nome="Mandar para assinar agora" ligada={mandar} onMudar={(v) => mudarAssinatura({ mandar: v })} />
        {mandar && (
          <div className="px-4 py-3">
            {opcoes.length > 0 && <Pilulas nome="Por onde mandar" itens={opcoes} valor={marcados} onMudar={(id) => mudarAssinatura({ canais: { ...canais, [id]: !canais[id] } })} />}
            {vaiPara.length > 0 && <p className={cn('text-[13px] leading-[18px] text-muted-foreground', opcoes.length > 0 && 'pt-2')}>{vaiPara.join(' · ')}</p>}
          </div>
        )}
      </Grupo>
      <p className="px-1 text-[13px] leading-[18px] text-muted-foreground">
        {mandar ? 'O link vale 7 dias. A assinatura é pelo celular.' : 'Dá para mandar depois, pela ficha.'}
        {previa.regra?.bloquear && ` Sem assinar em ${previa.regra.prazoDias} dias, entra em Clientes bloqueados.`}
      </p>
      {mandar && academia.length > 0 && <Recado>Falta nos dados da academia: {academia.map(nomeDoCampo).join(', ')}. Quem cuida é o gestor, em Configurações.</Recado>}
      {mandar && naFicha.length > 0 && <Recado>Falta no cadastro: {naFicha.map(nomeDoCampo).join(', ')}. Complete em Editar cadastro, na ficha.</Recado>}
      {mandar && pedidos.length > 0 && (
        <fieldset data-falta={pedidos.some((k) => !dados[k]) || undefined} className="flex flex-col gap-3">
          <legend className="px-1 pb-2 text-[14px] text-muted-foreground">O contrato pede, e o cadastro ainda não tem. Fica gravado no cadastro do aluno.</legend>
          {pedidos.map((k) => (
            <CampoDaJanela
              key={k}
              nome={nomeDoCampo(k)}
              value={dados[k] || ''}
              onChange={(e) => mudarAssinatura({ dados: { ...dados, [k]: MASCARA[k] ? MASCARA[k](e.target.value) : e.target.value } })}
              inputMode={k === 'aluno.email' ? 'email' : k === 'aluno.rg' ? 'text' : 'numeric'}
              type={k === 'aluno.email' ? 'email' : 'text'}
              placeholder={DICA[k] || ''}
              maxLength={k === 'aluno.email' ? 120 : 30}
            />
          ))}
        </fieldset>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- o resumo, ao lado

// O número conta até o total novo; o leitor de tela recebe só o valor final.
export function TotalQueConta({ total }) {
  const contando = useContagemAte(total);
  return (
    <p data-slot="resumo-total" className="text-[28px] leading-8 font-bold tracking-tight tabular-nums">
      <span aria-hidden="true">{fmtBRL(contando)}</span>
      <span className="sr-only">{fmtBRL(total)}</span>
    </p>
  );
}

export function ResumoDoLancamento({ l, pagamento, className }) {
  const { plano, inicio, valores, total, totalCentavos, parc, jeito, recorrente } = l;
  const lista = parc.parcelas;
  const cada = lista[lista.length - 1]?.valorCentavos;
  const comoPaga = () => {
    if (!lista.length) return totalCentavos > 0 ? `${fmtBRL(total / (valores.meses || 1))} por mês` : 'Nada a receber';
    if (recorrente) return lista.length === 1 ? `1 vez de ${centavos(cada)} no cartão` : `${lista.length} vezes de ${centavos(cada)} no cartão`;
    if (lista.length === 1) return `À vista, vence em ${ddmmaaaa(lista[0].vencimento)}`;
    return jeito === 'entrada' ? `${centavos(lista[0].valorCentavos)} + ${lista.length - 1} de ${centavos(cada)}` : `${lista.length} de ${centavos(cada)}`;
  };
  const linhas = plano ? [
    ['Plano', fmtBRL(valores.listValue)],
    ...valores.linhas.map((a) => [a.nome, fmtBRL(a.total)]),
    valores.hasDiscount && [`Desconto, ${porcentoDoDesconto(valores)}%`, `− ${fmtBRL(valores.discountValue)}`],
  ].filter(Boolean) : [];
  return (
    <aside data-slot="resumo" className={cn('flex h-fit flex-col gap-3 rounded-[22px] bg-tinta p-5 md:sticky md:top-0', className)}>
      <h3 className="text-[13px] font-semibold text-assunto-texto">Resumo</h3>
      {!plano ? <p className="text-[15px] text-muted-foreground">Escolha o plano para ver as datas e o valor.</p> : (
        <>
          <div>
            <p className="text-[17px] leading-6 font-semibold [overflow-wrap:anywhere]">{plano.name}</p>
            <p className="text-[14px] text-muted-foreground tabular-nums">{inicio.startsAt && inicio.endsAt ? `${fmtDate(inicio.startsAt)} a ${fmtDate(inicio.endsAt)}` : 'Escolha a data de início'}</p>
          </div>
          <dl className="flex flex-col gap-1.5 border-t border-foreground/10 pt-3 text-[14px]">
            {linhas.map(([a, b]) => <div key={a} className="flex justify-between gap-3"><dt className="min-w-0 text-muted-foreground">{a}</dt><dd className="whitespace-nowrap tabular-nums">{b}</dd></div>)}
          </dl>
          <div className="border-t border-foreground/10 pt-3">
            <TotalQueConta total={total} />
            <p className="mt-0.5 text-[14px] text-muted-foreground tabular-nums">{pagamento ? comoPaga() : `${fmtBRL(total / (valores.meses || 1))} por mês`}</p>
          </div>
        </>
      )}
    </aside>
  );
}
