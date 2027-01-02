// src/views/loja/NotaFiscalPagina.jsx
// A página da nota fiscal de serviço na Loja da STRONIX Gestão (Johnny,
// 22/12/2026: ligar, desligar e configurar num lugar só; spec
// docs/superpowers/specs/2026-12-16-nota-fiscal-design.md). Em cima, a chave da
// emissão e a situação. Embaixo, em abas (no endereço, `aba`), os dados da academia que a nota leva (CNPJ,
// inscrição, município, código do serviço), o texto da nota, se multa e juros
// entram, em que formas de pagamento a nota sai sozinha, espera alguém emitir ou
// não sai pelo sistema, se a avulsa leva nota e o repasse do cartão de crédito.
// Cada campo grava sozinho ao sair dele, com merge, como o Financeiro das
// Configurações. A chave é do gestor e passa pelo servidor (EmissaoDaNota.jsx).
import { useId, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { Input } from '../../components/gestao/input.jsx';
import { RadioGroup, RadioGroupItem } from '../../components/gestao/radio-group.jsx';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/gestao/tabs.jsx';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { useScreenParams } from '../../hooks/useScreenParams.js';
import { lerPercentual, percentualTexto } from '../../lib/financeiro/config.js';
import { hojeEmBrasilia } from '../../lib/financeiro/titulos.js';
import {
  CAMPOS_DA_DESCRICAO, cnpjTexto, codigoTributacaoTexto, DESCRICAO_MAX, DESCRICAO_PADRAO, FORMAS_DA_NOTA, lerCodigoDigitado, modoDaForma, problemaDaNota,
} from '../../lib/notaFiscal/config.js';
import { avisoDasFormas, exemploDoRepasse, exemploDoTexto } from '../../lib/notaFiscalTela.js';
import { cn } from '../../lib/utils.js';
import { CAMPO, TITULO_DO_BLOCO } from '../crm/aparencia.js';
import { Dica, Erro, LinhaDaChave, Quadro, TelaDoCrm } from '../crm/pecas.jsx';
import { ABA, ABAS as BARRA, PAINEL, VOLTAR } from '../professores/aparencia.js';
import { ChaveDaEmissao, SituacaoDaNota } from './EmissaoDaNota.jsx';

const comoEsta = (v) => v ?? '';
const lerTexto = (t) => String(t ?? '').trim();
const lerDiasInteiros = (t) => (/^\d{1,2}$/.test(String(t ?? '').trim()) ? Number(String(t).trim()) : Number.NaN);
const diasTexto = (n) => (Number.isInteger(n) ? String(n) : '');

// Um campo de texto da nota: grava ao sair dele, conferido pelo problemaDaNota.
function CampoNota({ campo, rotulo, ajuda, vazio, valor, ler, texto, onSalvar, onErro, largo = false, inputMode = 'numeric', unidade }) {
  const id = useId();
  const ajudaId = useId();
  const erroId = useId();
  const [rascunho, setRascunho] = useState(() => texto(valor));
  const [visto, setVisto] = useState(valor);
  const [erro, setErroDoCampo] = useState('');
  // A aba do campo também mostra que ele não salvou, para quem já foi a outra.
  const setErro = (texto) => { setErroDoCampo(texto); onErro(campo, texto !== ''); };
  if (!Object.is(visto, valor)) {
    setVisto(valor);
    setRascunho(texto(valor));
  }
  async function salvar() {
    const n = ler(rascunho);
    if (Object.is(n, valor)) { setErro(''); return; }
    const problema = problemaDaNota(campo, n);
    if (problema) { setErro(problema); return; }
    setErro('');
    try {
      await onSalvar(campo, n);
    } catch (e) {
      if (e?.code !== 'invalido') console.error('Erro ao salvar a configuração da nota fiscal:', e);
      setErro(e?.code === 'invalido' ? e.message : 'Não deu para salvar. Tente de novo.');
    }
  }
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-[14px] font-semibold">{rotulo}</label>
      <div className="relative">
        <Input
          id={id} inputMode={inputMode} autoComplete="off" value={rascunho} placeholder={vazio} maxLength={largo ? DESCRICAO_MAX : 24}
          aria-invalid={erro ? true : undefined} aria-describedby={erro ? `${ajudaId} ${erroId}` : ajudaId}
          onChange={(e) => { setErro(''); setRascunho(e.target.value); }} onBlur={salvar} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          className={cn(CAMPO, !largo && 'tabular-nums', unidade && 'pr-14')}
        />
        {unidade && <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-[14px] text-muted-foreground">{unidade}</span>}
      </div>
      <p id={ajudaId} className="text-[13px] leading-[18px] text-muted-foreground">{ajuda}</p>
      <Erro id={erroId}>{erro}</Erro>
    </div>
  );
}

const MODOS = [['auto', 'Automática'], ['manual', 'À mão'], ['nao', 'Não emitir']];
const TRES = 'grid gap-x-4 gap-y-5 @lg:grid-cols-2 @3xl:grid-cols-3';
// As abas (Johnny, 22/12/2026) e os campos de texto de cada uma. Todas ficam
// montadas: o campo grava ao sair dele, também quando se sai trocando de aba.
const ABAS = [
  { id: 'empresa', nome: 'Empresa', campos: ['cnpj', 'inscricaoMunicipal', 'codigoMunicipio'] },
  { id: 'servico', nome: 'Serviço', campos: ['codigoTributacao', 'codigoNbs', 'percentualSimples'] },
  { id: 'texto', nome: 'Texto e valor', campos: ['descricao'] },
  { id: 'formas', nome: 'Formas de pagamento', campos: [] },
  { id: 'cartao', nome: 'Repasse do cartão', campos: ['repasse.primeiroDias', 'repasse.intervaloDias'] },
];
const EXEMPLO = 'text-[14px] leading-5 text-muted-foreground';
const Bloco = ({ titulo, dica, className, children }) => (
  <Quadro className={cn('p-5', className)}>
    <h2 className={cn(TITULO_DO_BLOCO, 'mb-3 flex items-center gap-0.5')}>{titulo}{dica && <Dica sobre={titulo}>{dica}</Dica>}</h2>
    {children}
  </Quadro>
);

export function NotaFiscalPagina({ cfg, emissor, onSalvar, agora, gestor = false, vitrineHref, notasHref = null }) {
  const hoje = hojeEmBrasilia(agora);
  const [params, setParams] = useScreenParams('loja');
  const aba = params.abaDaNota ?? 'empresa';
  const [comErro, setComErro] = useState({});
  const marcarErro = (campo, tem) => setComErro((c) => (Boolean(c[campo]) === tem ? c : { ...c, [campo]: tem }));
  const [erroEscolha, setErroEscolha] = useState(null); // o painel que falhou
  const salvarEscolha = async (onde, campo, valor) => {
    setErroEscolha(null);
    try {
      await onSalvar(campo, valor);
    } catch (e) {
      console.error('Erro ao salvar a configuração da nota fiscal:', e);
      setErroEscolha(onde);
    }
  };
  const erroDe = (onde) => <Erro>{erroEscolha === onde && 'Não deu para salvar. Tente de novo.'}</Erro>;
  const campos = CAMPOS_DA_DESCRICAO.map((c) => `{${c}}`).join(', ');
  const aviso = avisoDasFormas(cfg);
  const grava = { onSalvar, onErro: marcarErro };
  const painel = (id) => ({ value: id, forceMount: true, hidden: aba !== id, tabIndex: -1, className: PAINEL });
  return (
    <TelaDoCrm
      titulo="Nota fiscal de serviço"
      nota={<SituacaoDaNota cfg={cfg} emissor={emissor} className="text-[15px]" />}
      voltar={<AppLink to={vitrineHref} className={cn(VOLTAR, '-mb-3')}><ChevronLeft className="size-4" aria-hidden="true" />Loja</AppLink>}
      acao={(
        <>
          {notasHref && cfg.desde && <Button asChild variant="secondary" size="lg"><AppLink to={notasHref}>Ver as notas</AppLink></Button>}
          {gestor && <span className="ml-1.5"><ChaveDaEmissao cfg={cfg} emissor={emissor} /></span>}
        </>
      )}
    >
      <Tabs value={aba} onValueChange={(v) => setParams({ abaDaNota: v === 'empresa' ? null : v })} className="gap-5">
        <TabsList aria-label="Configuração da nota fiscal" className={BARRA}>
          {ABAS.map((a) => (
            <TabsTrigger key={a.id} value={a.id} className={ABA}>
              {a.nome}
              {a.campos.some((c) => comErro[c]) && <><span className="size-1.5 rounded-full bg-grave" aria-hidden="true" /><span className="sr-only">, com um campo não salvo</span></>}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent {...painel('empresa')}>
          <Bloco titulo="Empresa que emite">
            <div className={TRES}>
              <CampoNota {...grava} campo="cnpj" rotulo="CNPJ" vazio="00.000.000/0000-00" ajuda="O CNPJ da academia que presta o serviço." valor={cfg.cnpj} ler={lerCodigoDigitado} texto={(v) => (v ? cnpjTexto(v) : '')} />
              <CampoNota {...grava} campo="inscricaoMunicipal" rotulo="Inscrição municipal" vazio="000.000.0.0" ajuda="Vai na nota. O contador passa o número." valor={cfg.inscricaoMunicipal} ler={lerCodigoDigitado} texto={comoEsta} />
              <CampoNota {...grava} campo="codigoMunicipio" rotulo="Município (IBGE)" vazio="4314902" ajuda="Porto Alegre é 4314902." valor={cfg.codigoMunicipio} ler={lerCodigoDigitado} texto={comoEsta} />
            </div>
          </Bloco>
        </TabsContent>
        <TabsContent {...painel('servico')}>
          <Bloco titulo="Serviço" dica="O contador da academia confirma os três números.">
            <div className={TRES}>
              <CampoNota {...grava} campo="codigoTributacao" rotulo="Código do serviço" vazio="06.04.01" ajuda="Tributação nacional. Academia costuma ser 06.04.01." valor={cfg.codigoTributacao} ler={lerCodigoDigitado} texto={(v) => (v ? codigoTributacaoTexto(v) : '')} />
              <CampoNota {...grava} campo="codigoNbs" rotulo="Código NBS" vazio="1.2602.30.00" ajuda="Pedido pela reforma tributária. Academia costuma ser 1.2602.30.00." valor={cfg.codigoNbs} ler={lerCodigoDigitado} texto={comoEsta} />
              <CampoNota {...grava} campo="percentualSimples" rotulo="Imposto no Simples" unidade="%" inputMode="decimal" vazio="opcional" ajuda="O total do Simples, com todos os impostos, e não só o ISS. Aparece na nota." valor={cfg.percentualSimples} ler={lerPercentual} texto={percentualTexto} />
            </div>
          </Bloco>
        </TabsContent>
        <TabsContent {...painel('texto')}>
          <div className="grid items-start gap-3 @3xl:grid-cols-2">
            <Bloco titulo="Texto da nota">
              <CampoNota {...grava} largo inputMode="text" campo="descricao" rotulo="Descrição do serviço" vazio={DESCRICAO_PADRAO} ajuda={`Cada campo entre chaves é trocado pelo valor do recebimento: ${campos}.`} valor={cfg.descricao} ler={lerTexto} texto={comoEsta} />
              <p data-slot="exemplo-texto" className={cn('mt-3', EXEMPLO)}>Exemplo: {exemploDoTexto(cfg.descricao)}</p>
            </Bloco>
            <Bloco titulo="Valor da nota" dica="O padrão é só a parcela. O contador da academia confirma.">
              <RadioGroup value={cfg.comAcrescimo ? 'com' : 'sem'} onValueChange={(v) => salvarEscolha('valor', 'comAcrescimo', v === 'com')} aria-label="Valor da nota" className="gap-0">
                <label className="flex min-h-11 items-center gap-3 text-[15px]"><RadioGroupItem value="sem" />Só a parcela, sem multa nem juros</label>
                <label className="flex min-h-11 items-center gap-3 text-[15px]"><RadioGroupItem value="com" />Tudo o que entrou, com multa e juros</label>
              </RadioGroup>
              {erroDe('valor')}
            </Bloco>
          </div>
        </TabsContent>
        <TabsContent {...painel('formas')}>
          <Bloco titulo="Em quais formas a nota sai" dica="Automática: sai sozinha. À mão: espera alguém clicar em Emitir. Não emitir: o sistema não emite nessa forma; o recebimento continua no Caixa e nos relatórios.">
            <ul data-slot="formas-nota">
              {FORMAS_DA_NOTA.map((f) => (
                <li key={f} className="flex min-h-[52px] flex-wrap items-center gap-x-5 gap-y-1.5 border-b border-border py-2 text-[15px]">
                  <span className="min-w-[130px] flex-1">{f}</span>
                  <RadioGroup value={modoDaForma(cfg, f)} onValueChange={(v) => salvarEscolha('formas', `formas.${f}`, v)} aria-label={`Nota no ${f}`} className="flex flex-wrap gap-x-5 gap-y-1">
                    {MODOS.map(([v, t]) => <label key={v} className="flex min-h-9 items-center gap-2 text-[14px]"><RadioGroupItem value={v} />{t}</label>)}
                  </RadioGroup>
                </li>
              ))}
            </ul>
            <LinhaDaChave
              nome="Cobrança avulsa, sem contrato" ligada={cfg.avulsas} onMudar={(v) => salvarEscolha('avulsas', 'avulsas', v)}
              dica="Emitir nota também na cobrança avulsa. Produto (água, suplemento) não é serviço: fica fora desta nota mesmo quando vem junto com a mensalidade, e leva a nota de mercadoria, que é outra."
            />
            {aviso && <p data-slot="aviso-formas" className="mt-2 text-[14px] leading-5 text-atencao-texto">{aviso}</p>}
            {erroDe('formas')}{erroDe('avulsas')}
          </Bloco>
        </TabsContent>
        <TabsContent {...painel('cartao')}>
          <Bloco titulo="Repasse do cartão de crédito" dica="Quando a maquininha passa cada parte do cartão parcelado. Cada nota sai no dia do repasse dela.">
            <div className="grid max-w-[640px] gap-x-4 gap-y-5 @lg:grid-cols-2">
              <CampoNota {...grava} campo="repasse.primeiroDias" rotulo="Primeiro repasse" unidade="dias" vazio="30" ajuda="Dias depois do recebimento. De 0 a 60." valor={cfg.repasse.primeiroDias} ler={lerDiasInteiros} texto={diasTexto} />
              <CampoNota {...grava} campo="repasse.intervaloDias" rotulo="Os outros, a cada" unidade="dias" vazio="30" ajuda="Dias entre um repasse e o seguinte. De 1 a 60." valor={cfg.repasse.intervaloDias} ler={lerDiasInteiros} texto={diasTexto} />
            </div>
            <p data-slot="exemplo-repasse" className={cn('mt-4 max-w-[640px]', EXEMPLO)}>{exemploDoRepasse(cfg.repasse, hoje)}</p>
          </Bloco>
        </TabsContent>
      </Tabs>
    </TelaDoCrm>
  );
}
