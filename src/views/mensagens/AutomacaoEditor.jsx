// O editor de uma automação, numa gaveta: quando sai, para quem, por onde e o
// texto de cada canal, com a mensagem como ela chega ao lado, preenchida com um
// aluno de verdade quando alguém receberia hoje. Grava pelo mensagensWrites.js;
// salvar não liga nem desliga (isso é na lista). O "Mandar um teste para mim"
// manda o texto com os valores de exemplo para quem edita.
import { useMemo, useRef, useState } from 'react';
import { Plus, Send, X } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { Input } from '../../components/gestao/input.jsx';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '../../components/gestao/select.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { useDadosDaPrevia } from '../../hooks/useMensagens.js';
import { CANAIS, GATILHOS, GRUPOS, NOME_DO_CANAL, NOME_DO_TIPO, gatilhoDe, variaveisDoGatilho } from '../../lib/mensagens/catalogo.js';
import {
  DIAS_POR_AUTOMACAO, NOME_MAX, TEXTO_MAX, VENDAS, faltaTexto, problemaDaAutomacao, rascunhoDaAutomacao,
  rascunhoEmBranco, rascunhoDoModelo, trocarGatilho, trocarReferencia,
} from '../../lib/mensagens/automacoes.js';
import { preencher, VALORES_DE_EXEMPLO } from '../../lib/mensagens/texto.js';
import { contagemPorCanal, quemRecebe } from '../../lib/mensagens/publico.js';
import { apagarAutomacao, criarAutomacao, salvarAutomacao } from '../../lib/mensagens/mensagensWrites.js';
import { CANAIS_DO_TESTE, linhasDoTeste, mandarTeste } from '../../lib/mensagens/mandarTeste.js';
import { AREA, CAMPO, LINK } from '../crm/aparencia.js';
import { CampoCurto, Dica, Erro, GavetaDoCrm, LinhaDaChave, Marca, PeDaGaveta, Rotulado, Segmento } from '../crm/pecas.jsx';
import { Conversa, ICONE_DO_CANAL, Variaveis, porNoTexto } from './partes.jsx';

const ROTULO_DA_REFERENCIA = Object.freeze({ antes: 'Antes', no_dia: 'No dia', depois: 'Depois', fato: 'Na hora' });
const NOME_DA_VENDA = Object.freeze({ nova: 'Só matrícula nova', renovacao: 'Só renovação', todas: 'Matrícula e renovação' });
// Na tela o WhatsApp vem primeiro; a ordem gravada continua a do CANAIS.
const NA_TELA = ['zap', 'email', 'app'];

const pessoas = (n) => `${n} ${n === 1 ? 'aluno' : 'alunos'}`;

// O que os canais marcados alcançam hoje.
function alcanceTexto(canal, conta, pronto, semPrevia) {
  if (canal === 'app') return 'App: quem tem o app com a notificação ligada.';
  const nome = NOME_DO_CANAL[canal];
  if (semPrevia || conta[canal] == null) return null;
  if (!pronto) return `${nome}: contando…`;
  return `${nome}: hoje alcançaria ${pessoas(conta[canal])}${canal === 'email' ? ' com e-mail no cadastro' : ''}.`;
}

function ComoChega({ canal, texto, assunto, academia }) {
  if (canal === 'zap') return <Conversa texto={texto} academia={academia} hora="09:00" />;
  if (canal === 'app') {
    return (
      <div className="rounded-[26px] bg-muted p-3">
        <div className="rounded-2xl bg-background p-3 shadow-sm">
          <p className="flex items-center justify-between text-[13px] font-medium text-muted-foreground"><span>STRONIX Coach</span><span>agora</span></p>
          <p className="mt-1 text-[14px] font-semibold">{academia || 'Academia'}</p>
          <p className="mt-0.5 text-[14px] leading-5 whitespace-pre-line [overflow-wrap:anywhere]">{texto || <span className="italic opacity-70">Sem texto</span>}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="overflow-hidden rounded-[22px] bg-muted">
      <div className="border-b border-border px-4 py-3 text-[14px] leading-5">
        <p className="text-muted-foreground">{academia || 'Academia'}</p>
        <p className="font-semibold">{assunto || <span className="font-normal italic opacity-70">Sem assunto</span>}</p>
      </div>
      <p className="px-4 py-3 text-[14px] leading-[21px] whitespace-pre-line [overflow-wrap:anywhere]">{texto || <span className="italic opacity-70">Sem texto</span>}</p>
    </div>
  );
}

function rascunhoInicial(automacao, modelo) {
  if (automacao) return rascunhoDaAutomacao(automacao);
  if (modelo) return rascunhoDoModelo(modelo);
  return rascunhoEmBranco();
}

export function AutomacaoEditor({ onClose, db, appUser, automacao = null, modelo = null, ajustes, contratos, academia, hoje }) {
  const toast = useToast();
  const [r, setR] = useState(() => rascunhoInicial(automacao, modelo));
  const [abaTexto, setAbaTexto] = useState(() => rascunhoInicial(automacao, modelo).canais[0] || 'zap');
  const [quem, setQuem] = useState(0);
  const [gravando, setGravando] = useState(false);
  const [tentou, setTentou] = useState(false);
  const [confirmaApagar, setConfirmaApagar] = useState(false);
  const textoRef = useRef(null);
  const nomeRef = useRef(null);

  const gt = gatilhoDe(r.gatilho);
  const dados = useDadosDaPrevia({ db, hoje, ativo: Boolean(gt?.previa) });
  const previa = useMemo(
    () => (gt ? quemRecebe(r, { leads: dados.leads, titulos: dados.titulos, contratos, academia }, hoje) : { linhas: [], semPrevia: false }),
    [gt, r, dados.leads, dados.titulos, contratos, academia, hoje],
  );
  const conta = useMemo(() => contagemPorCanal(previa.linhas, r.canais), [previa.linhas, r.canais]);
  const linha = previa.linhas.length ? previa.linhas[quem % previa.linhas.length] : null;
  const valores = linha ? { ...linha.valores } : { ...VALORES_DE_EXEMPLO, academia: academia || VALORES_DE_EXEMPLO.academia };

  const problema = problemaDaAutomacao(r, ajustes);
  const falta = faltaTexto(r);
  const canalDoTexto = r.canais.includes(abaTexto) ? abaTexto : r.canais[0] || null;

  const muda = (patch) => setR((x) => ({ ...x, ...patch }));
  const mudaQuando = (patch) => setR((x) => ({ ...x, quando: { ...x.quando, ...patch } }));
  const mudaTexto = (canal, valor) => setR((x) => ({ ...x, textos: { ...x.textos, [canal]: valor } }));
  const alternaCanal = (c, ligado) => {
    setR((x) => ({ ...x, canais: CANAIS.filter((k) => (k === c ? ligado : x.canais.includes(k))) }));
    if (ligado) setAbaTexto(c);
  };
  const porVariavel = (id) => {
    if (canalDoTexto) porNoTexto(textoRef.current, r.textos[canalDoTexto] || '', id, (t) => mudaTexto(canalDoTexto, t));
  };

  const salvar = async () => {
    setTentou(true);
    if (problema || gravando) return;
    setGravando(true);
    try {
      if (automacao) await salvarAutomacao({ db, appUser, id: automacao.id, rascunho: r, ajustes });
      else await criarAutomacao({ db, appUser, rascunho: r, ajustes });
      toast.success(automacao ? `Automação salva. Ela continua ${automacao.ligada === true ? 'ligada' : 'desligada'}.` : 'Automação criada, desligada.');
      onClose();
    } catch (e) {
      console.error('mensagens: gravar automação', e);
      toast.error(e?.code === 'sumiu' || e?.code === 'invalido' ? e.message : 'Não deu para salvar. Tente de novo.');
    } finally {
      setGravando(false);
    }
  };

  const [teste, setTeste] = useState(null);
  const canaisDoTeste = CANAIS_DO_TESTE.filter((c) => r.canais.includes(c));
  const testar = async () => {
    if (teste?.estado === 'mandando' || !canaisDoTeste.length) return;
    const semTexto = canaisDoTeste.find((c) => !String(r.textos[c] || '').trim());
    if (semTexto) { setTeste({ estado: 'erro', texto: `Escreva o texto do ${NOME_DO_CANAL[semTexto]} antes do teste.` }); return; }
    setTeste({ estado: 'mandando' });
    try {
      const { resultado } = await mandarTeste({ rascunho: r, tipo: gt?.tipo ?? null });
      setTeste({ estado: 'feito', linhas: linhasDoTeste(resultado) });
    } catch (e) {
      setTeste({ estado: 'erro', texto: e?.message || 'Não deu para mandar o teste agora.' });
    }
  };

  const apagar = async () => {
    if (!automacao || gravando) return;
    setGravando(true);
    try {
      await apagarAutomacao({ db, id: automacao.id });
      toast.success('Automação apagada.');
      onClose();
    } catch (e) {
      console.error('mensagens: apagar automação', e);
      toast.error('Não deu para apagar. Tente de novo.');
    } finally {
      setGravando(false);
    }
  };

  const texto = canalDoTexto ? preencher(r.textos[canalDoTexto], valores) : { texto: '', faltam: [] };
  const assunto = preencher(r.textos.assunto, valores).texto;
  const erroDoCampo = (campo) => (tentou && problema?.campo === campo ? problema.texto : null);
  const dias = r.quando.dias.filter((d) => d > 0);
  const ref = r.quando.referencia;
  const semPrevia = previa.semPrevia || !gt;

  const lado = (
    <div className="flex flex-col gap-3">
      {canalDoTexto
        ? <ComoChega canal={canalDoTexto} texto={texto.texto} assunto={assunto} academia={academia} />
        : <p className="rounded-[22px] bg-muted p-5 text-[14px] text-muted-foreground">Marque um canal e escreva o texto para ver como chega.</p>}
      {canalDoTexto && (
        <p className="text-[13px] leading-[18px] text-muted-foreground">
          {linha ? <>Com os dados de {linha.nome}{linha.viaResponsavel ? ', pelo responsável' : ''}.</> : 'Com dados de exemplo.'}
          {previa.linhas.length > 1 && <> <button type="button" onClick={() => setQuem((n) => n + 1)} className={LINK}>Trocar</button></>}
        </p>
      )}
      {texto.faltam.length > 0 && <p className="text-[13px] leading-[18px] text-atencao-texto">Para esse aluno falta {texto.faltam.map((x) => `[${x}]`).join(', ')}: a mensagem dele não sairia.</p>}
      {canaisDoTeste.length > 0 && (
        <>
          <Button type="button" variant="secondary" size="lg" className="w-full" aria-disabled={teste?.estado === 'mandando' || undefined} onClick={testar}>
            <Send data-icon="inline-start" aria-hidden="true" />{teste?.estado === 'mandando' ? 'Mandando…' : 'Mandar um teste para mim'}
          </Button>
          <div role="status" className="flex flex-col gap-1 text-[13px] leading-[18px]">
            {!teste && <p className="text-muted-foreground">Vai com os dados de exemplo para o seu e-mail de login e o celular da sua ficha.</p>}
            {teste?.estado === 'erro' && <p className="text-grave-texto">{teste.texto}</p>}
            {teste?.estado === 'feito' && teste.linhas.map((l) => <p key={l.canal} className={l.ok ? 'text-tranquilo-texto' : 'text-atencao-texto'}>{l.texto}</p>)}
          </div>
        </>
      )}
    </div>
  );

  return (
    <GavetaDoCrm
      larga rascunho gravando={gravando} onFechar={onClose} aoAbrir={automacao ? undefined : () => nomeRef.current?.focus()}
      titulo={automacao ? automacao.nome : 'Nova automação'}
      sub={`${gt ? `${GRUPOS.find((g) => g.id === gt.grupo)?.nome}, ${NOME_DO_TIPO[gt.tipo].toLowerCase()}. ` : ''}${automacao?.ligada === true ? 'Ligada' : 'Desligada'}.`}
      aoLado={lado}
      pe={(
        <PeDaGaveta
          aviso={tentou && problema ? problema.texto : falta || ''} erro={Boolean(tentou && problema)} botao="Salvar" gravando={gravando} onCancelar={onClose} onSalvar={salvar}
          apagar={automacao && { texto: 'Apagar', pergunta: 'Apagar esta automação?', pedindo: confirmaApagar, setPedindo: setConfirmaApagar, onApagar: apagar }}
        />
      )}
    >
      <Rotulado rotulo="Nome" htmlFor="msg-nome" erro={erroDoCampo('nome')}>
        <Input id="msg-nome" ref={nomeRef} value={r.nome} maxLength={NOME_MAX} onChange={(e) => muda({ nome: e.target.value })} placeholder="Ex.: Parcela vence em 3 dias" aria-invalid={Boolean(erroDoCampo('nome')) || undefined} className={CAMPO} />
      </Rotulado>

      <Rotulado rotulo="Quando sai" dica={gt ? `${gt.descricao}. Entre ${ajustes.horaInicio} e ${ajustes.horaFim}. Caiu num dia sem envio, sai no próximo dia permitido.` : null} erro={erroDoCampo('quando') || erroDoCampo('gatilho')}>
        <div className="flex flex-col items-start gap-3">
          <Select value={r.gatilho || ''} onValueChange={(v) => setR((x) => trocarGatilho(x, v))}>
            <SelectTrigger aria-label="O que dispara a mensagem" className="w-full rounded-xl text-[15px] data-[size=default]:h-10"><SelectValue placeholder="Escolha o que dispara" /></SelectTrigger>
            <SelectContent>
              {GRUPOS.map((g) => (
                <SelectGroup key={g.id}>
                  <SelectLabel>{g.nome}</SelectLabel>
                  {Object.values(GATILHOS).filter((x) => x.grupo === g.id).map((x) => <SelectItem key={x.id} value={x.id}>{x.nome}</SelectItem>)}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
          {gt && gt.referencias.length > 1 && <Segmento rotulo="Quando" valor={ref} onValor={(x) => setR((y) => trocarReferencia(y, x))} opcoes={gt.referencias.map((x) => [x, ROTULO_DA_REFERENCIA[x]])} />}
          {gt && ref && ref !== 'fato' && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-2.5 text-[15px]">
              {(ref === 'antes' || ref === 'depois') && (
                <>
                  {dias.map((d, i) => (
                    <span key={i} className="inline-flex items-center">
                      <CampoCurto type="number" min={1} max={gt.diasMax} value={d} aria-label={`Dias ${ref === 'antes' ? 'antes' : 'depois'}, ${i + 1}º`}
                        onChange={(e) => { const n = Number(e.target.value); mudaQuando({ dias: dias.map((x, j) => (j === i ? n : x)) }); }} />
                      {dias.length > 1 && <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Tirar este dia" onClick={() => mudaQuando({ dias: dias.filter((_, j) => j !== i) })}><X /></Button>}
                    </span>
                  ))}
                  {dias.length < DIAS_POR_AUTOMACAO && (
                    <Button type="button" variant="ghost" size="icon-sm" className="-ml-1 text-muted-foreground" aria-label="Pôr outro dia" title="Pôr outro dia" onClick={() => mudaQuando({ dias: [...dias, Math.min(gt.diasMax, (dias[dias.length - 1] || 0) + 1)] })}><Plus /></Button>
                  )}
                  <span>{dias.length === 1 && dias[0] === 1 ? 'dia' : 'dias'} {ref === 'antes' ? 'antes' : 'depois'} {gt.base}, às</span>
                </>
              )}
              {ref === 'no_dia' && <span>Às</span>}
              <Input type="time" step={300} aria-label="Horário" value={r.quando.hora || ''} onChange={(e) => mudaQuando({ hora: e.target.value })} className="h-9 w-[138px] rounded-xl px-3 text-[15px] tabular-nums pointer-coarse:h-11 md:text-[15px] dark:scheme-dark" />
            </div>
          )}
          {gt && ref === 'fato' && <p className="text-[14px] leading-5 text-muted-foreground">Sai na hora. Fora do horário permitido, sai no começo do próximo horário.</p>}
        </div>
      </Rotulado>

      <Rotulado rotulo="Para quem" dica="Menor de idade recebe pelo responsável. Cliente de teste fica de fora." erro={erroDoCampo('publico')}>
        <p className="text-[15px] leading-[22px]">{gt?.paraQuem || 'Escolha o que dispara primeiro.'}</p>
        {r.gatilho === 'parcela_vencimento' && (
          <LinhaDaChave nome="Só parcelas de contrato" nota="As cobranças avulsas ficam de fora." ligada={r.publico?.soDeContrato === true} onMudar={(v) => muda({ publico: { ...r.publico, soDeContrato: v } })} />
        )}
        {r.gatilho === 'contrato_venda' && <Segmento rotulo="Quais vendas" valor={r.publico?.venda} onValor={(x) => muda({ publico: { venda: x } })} opcoes={VENDAS.map((x) => [x, NOME_DA_VENDA[x]])} />}
        {gt && (
          <p role="status" className="text-[14px] leading-5 text-muted-foreground">
            {previa.semPrevia ? 'Essa ainda não tem como contar antes de ligar.'
              : dados.erro ? 'Não deu para contar quem receberia hoje.'
                : !dados.pronto ? 'Contando quem receberia hoje…'
                  : previa.linhas.length ? <>Se estivesse ligada, hoje sairia para <b className="font-semibold text-foreground">{pessoas(conta.pessoas)}</b>.</> : 'Se estivesse ligada, hoje ninguém receberia.'}
          </p>
        )}
      </Rotulado>

      <Rotulado
        rotulo="Por onde" erro={erroDoCampo('canais')}
        dica={(
          <>
            <p>A mensagem sai por todos os canais marcados, e cada um é independente: o canal que não alcança o aluno não passa a mensagem para outro.</p>
            <p>No WhatsApp o envio vai um a um, com intervalo. O mesmo texto para muita gente de uma vez é o que mais faz o WhatsApp bloquear o número.</p>
            <p>O app ainda não foi liberado aos alunos: até lá, só os testadores recebem por ele.</p>
          </>
        )}
      >
        <div role="group" aria-label="Canais" className="flex flex-wrap gap-2">
          {NA_TELA.map((c) => <Marca key={c} on={r.canais.includes(c)} icone={ICONE_DO_CANAL[c]} onClick={() => alternaCanal(c, !r.canais.includes(c))}>{NOME_DO_CANAL[c]}</Marca>)}
        </div>
        <p className="text-[13px] leading-[18px] text-muted-foreground">{NA_TELA.filter((c) => r.canais.includes(c)).map((c) => alcanceTexto(c, conta, dados.pronto, semPrevia)).filter(Boolean).join(' ')}</p>
      </Rotulado>

      <Rotulado rotulo="Mensagem" dica="Um texto por canal. Toque numa variável para pôr no texto, onde está o cursor.">
        {!canalDoTexto && <p className="text-[14px] text-muted-foreground">Marque um canal para escrever o texto dele.</p>}
        {canalDoTexto && (
          <div className="flex flex-col gap-2.5">
            {r.canais.length > 1 && <Segmento rotulo="Texto do canal" valor={canalDoTexto} onValor={setAbaTexto} opcoes={NA_TELA.filter((c) => r.canais.includes(c)).map((c) => [c, NOME_DO_CANAL[c]])} />}
            {canalDoTexto === 'email' && <Input value={r.textos.assunto} maxLength={TEXTO_MAX.assunto} onChange={(e) => mudaTexto('assunto', e.target.value)} placeholder="Assunto do e-mail" aria-label="Assunto do e-mail" className={CAMPO} />}
            <textarea
              ref={textoRef} value={r.textos[canalDoTexto]} maxLength={TEXTO_MAX[canalDoTexto]} rows={canalDoTexto === 'app' ? 3 : 8}
              onChange={(e) => mudaTexto(canalDoTexto, e.target.value)}
              aria-label={`Texto do ${NOME_DO_CANAL[canalDoTexto]}`} aria-invalid={Boolean(erroDoCampo(`texto-${canalDoTexto}`)) || undefined} className={AREA}
            />
            <div className="flex items-start justify-between gap-4">
              <Variaveis itens={variaveisDoGatilho(r.gatilho)} onPor={porVariavel} />
              <span className="shrink-0 text-[13px] leading-6 text-muted-foreground tabular-nums">{(r.textos[canalDoTexto] || '').length} de {TEXTO_MAX[canalDoTexto]}</span>
            </div>
            {(r.textos[canalDoTexto] || '').includes('[link_pagamento]') && (
              <p className="text-[13px] text-muted-foreground">Sem o link de pagamento, a linha dele sai da mensagem.<Dica sobre="link de pagamento">O [link_pagamento] vem do STRONIX Pay. Enquanto a parcela não tiver link, a linha dele sai da mensagem.</Dica></p>
            )}
            {CANAIS.map((c) => <Erro key={c}>{erroDoCampo(`texto-${c}`)}</Erro>)}
          </div>
        )}
      </Rotulado>
    </GavetaDoCrm>
  );
}
