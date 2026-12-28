// Os passos da janela Receber (visual da Gestão): valor, forma, bandeira, vezes,
// códigos e conferir. Só o desenho; as regras vêm do useReceber.
import { useState } from 'react';
import { flushSync } from 'react-dom';
import { Check } from 'lucide-react';
import { Checkbox } from '../gestao/checkbox.jsx';
import { fmtBRL } from '../../lib/format.js';
import { MOTIVOS_DISPENSA, MOTIVO_DISPENSA_MAX, rotuloDaMulta, rotuloDosJuros } from '../../lib/financeiro/acrescimo.js';
import { cobraAcrescimo } from '../../lib/financeiro/config.js';
import { CREDITO, ddmmaaaa, DEBITO, destinoDaParcela, DETALHE, FORMAS_PRINCIPAIS, OUTRAS_FORMAS, OUTRO_MOTIVO, PAY, somaDias } from '../../lib/financeiro/receberTela.js';
import { BANDEIRAS, CODIGO_CARTAO_MAX, cpfFinal, limparCodigoCartao, maskCpf } from '../../lib/financeiro/recebimento.js';
import { textoDaTaxa } from '../../lib/financeiro/taxa.js';
import { diasDeAtraso, tituloLegivel } from '../../lib/financeiro/titulos.js';
import { cartaoTexto, cartaoVencido } from '../../lib/pay/recorrencia.js';
import { cn } from '../../lib/utils.js';
import { CampoDaJanela, DiaDaJanela, NumeroGrande, Pilulas, Segmento } from '../../views/ficha/CamposDaJanela.jsx';
import { ACESA, Aviso, Chave, Grupo, Linha } from '../../views/ficha/JanelaDaFicha.jsx';
import { BandeiraMarca, FormaIcone } from './MarcasDePagamento.jsx';

const brl = (centavos) => fmtBRL(centavos / 100);

const DUAS = 'grid items-start gap-5 sm:grid-cols-2';
const ladrilho = (ligado) => cn('rounded-[18px] outline-none transition-colors focus-visible:anel-foco', ligado ? cn(ACESA, 'font-semibold') : 'bg-foreground/[.045] hover:bg-foreground/[.08] dark:bg-foreground/[.08] dark:hover:bg-foreground/[.12]');
const FORMA = 'flex min-h-[72px] min-w-0 items-center gap-2.5 px-3 text-left text-[15px] leading-5 sm:min-h-[112px] sm:flex-col sm:justify-center sm:gap-2.5 sm:px-2 sm:text-center sm:text-[16px]';

export function PassoDoValor({ r, id, multiplas }) {
  const marcada = new Set(r.sel);
  const mostrar = () => {
    const primeira = r.lista.find((t) => !r.visiveis.includes(t));
    flushSync(() => r.mostrarTodas());
    document.getElementById(`tit-${primeira?.id}`)?.focus();
  };
  const voltar = () => { flushSync(() => r.voltarAoTotal()); document.getElementById(id('valor'))?.focus(); };
  const ontem = somaDias(r.hoje, -1);
  const [outroDia, setOutroDia] = useState(r.data !== r.hoje && r.data !== ontem);
  const dia = outroDia ? 'outro' : r.data === r.hoje ? 'hoje' : r.data === ontem ? 'ontem' : 'outro';
  return (
    <div className={DUAS}>
      <div className="flex min-w-0 flex-col gap-4">
        <section data-assunto="tranquilo" data-slot="valor" data-falta={r.onde === 'valor' || undefined} className="rounded-[24px] bg-tinta px-4 py-6 text-center">
          {r.noGuardado
            ? <p><span className="text-[14px] text-muted-foreground">Vai cobrar no cartão</span><span className="mt-1 block text-[40px] leading-[48px] font-bold tracking-tight tabular-nums">{brl(r.somaCentavos)}</span></p>
            : <NumeroGrande id={id('valor')} nome="Valor recebido" visivel valor={r.valorTexto} onMudar={r.digitarValor} aria-invalid={Boolean(r.problemaDoValor) || undefined} aria-describedby={r.problemaDoValor ? id('problema') : undefined} />}
          {r.problemaDoValor && <p id={id('problema')} data-assunto="grave" className="mt-0.5 text-[14px] font-medium text-assunto-texto">{r.problemaDoValor}</p>}
          {r.valorDigitado !== null && r.devidoCentavos > 0 && (
            <button type="button" onClick={voltar} className="mt-2 min-h-9 rounded-full px-3 text-[14px] font-semibold text-marca-texto outline-none hover:bg-foreground/[.05] focus-visible:anel-foco pointer-coarse:min-h-11">Voltar para {brl(r.devidoCentavos)}</button>
          )}
        </section>
        {r.parte && (
          <section data-assunto="atencao" data-falta={r.onde === 'resto' || undefined} className="flex animate-in flex-wrap items-center justify-between gap-3 rounded-[20px] bg-tinta px-4 py-3 text-[14px] duration-200 fade-in-0">
            <p>
              <span className="block text-[15px] font-semibold tabular-nums text-assunto-texto">Faltam {brl(r.parte.ficaCentavos)}</span>
              {r.marcados.length > 1 ? `da ${tituloLegivel(r.marcados.find((t) => t.id === r.parte.id)?.rotulo)}, vencem em` : 'O restante vence em'}
            </p>
            <DiaDaJanela id={id('resto')} nome="Vencimento do restante" valor={r.vencResto} onMudar={r.setVencResto} hoje={r.hoje} min={r.hoje} />
          </section>
        )}
        {!r.noGuardado && (
          <section data-falta={r.onde === 'data' || undefined}>
            <h4 className="px-1 pb-1.5 text-[14px] font-semibold">Quando foi pago?</h4>
            <Segmento
              nome="Quando foi pago?"
              valor={dia}
              itens={[['hoje', 'Hoje'], ['ontem', 'Ontem'], ['outro', 'Outro dia']]}
              onMudar={(d) => { setOutroDia(d === 'outro'); if (d !== 'outro') r.setData(d === 'hoje' ? r.hoje : ontem); }}
            />
            {dia === 'outro' && (
              <div className="mt-2.5 flex items-center justify-between gap-3 px-1 text-[15px]">
                <span>Dia do pagamento</span>
                <DiaDaJanela id={id('data')} nome="Data do recebimento" valor={r.data} onMudar={r.setData} hoje={r.hoje} max={r.hoje} />
              </div>
            )}
          </section>
        )}
        {r.temVencida && !cobraAcrescimo(r.cfg) && !r.noGuardado && <p className="animate-in px-1 text-[13px] leading-[18px] text-muted-foreground duration-200 fade-in-0">Há parcela vencida. Ela entra sem juros nem multa por atraso.</p>}
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <section data-falta={r.onde === 'parcelas' || undefined}>
          <div className="flex min-h-7 items-center justify-between gap-3 px-1 pb-1.5">
            <h4 className="text-[14px] font-semibold">{multiplas ? 'Parcelas' : 'Parcela'}</h4>
            {multiplas && !r.noGuardado && (
              <button type="button" onClick={r.marcarTodas} className="relative rounded-full px-1.5 text-[14px] font-semibold text-marca-texto outline-none after:absolute after:inset-x-0 after:-inset-y-2.5 hover:underline focus-visible:anel-foco">
                {r.todas ? 'Desmarcar todas' : 'Marcar todas'}
              </button>
            )}
          </div>
          <ul className="divide-y divide-border overflow-hidden rounded-[20px] bg-muted">
            {r.visiveis.map((t) => {
              const atraso = diasDeAtraso(t, r.hoje);
              const destino = r.marcados.length > 1 ? destinoDaParcela(r.dist?.linhas.find((l) => l.id === t.id), brl) : '';
              const corpo = (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] leading-5 font-medium">{tituloLegivel(t.rotulo)}</span>
                    <span className="block text-[13px] leading-[18px] text-muted-foreground tabular-nums">
                      {atraso > 0 ? <span data-assunto="grave" className="font-medium text-assunto-texto">Venceu em {ddmmaaaa(t.vencimento)}, há {atraso} {atraso === 1 ? 'dia' : 'dias'}</span> : `Vence em ${ddmmaaaa(t.vencimento)}`}
                      {destino && <span data-slot="destino" data-assunto="atencao" className="block font-medium text-assunto-texto">{destino}</span>}
                    </span>
                  </span>
                  <span className="text-[15px] font-semibold tabular-nums">{brl(t.valorCentavos)}</span>
                </>
              );
              return (
                <li key={t.id}>
                  {multiplas
                    ? (
                      <label htmlFor={`tit-${t.id}`} className="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-2 hover:bg-foreground/[.03]">
                        <Checkbox id={`tit-${t.id}`} checked={marcada.has(t.id)} onCheckedChange={() => r.marcar(t.id)} className="size-[22px]" />
                        {corpo}
                      </label>
                    )
                    : <div className="flex min-h-14 items-center gap-3 px-4 py-2">{corpo}</div>}
                </li>
              );
            })}
          </ul>
          {r.escondidas > 0 && <button type="button" onClick={mostrar} className="mt-1.5 min-h-9 rounded-full px-3 text-[14px] font-semibold text-marca-texto outline-none hover:bg-foreground/[.05] focus-visible:anel-foco pointer-coarse:min-h-11">Mostrar mais {r.escondidas}</button>}
        </section>
        {r.acr.totalCentavos > 0 && !r.noGuardado && <Acrescimo r={r} id={id} />}
      </div>
    </div>
  );
}

function Acrescimo({ r, id }) {
  return (
    <section data-slot="acrescimo" data-falta={r.onde.startsWith('motivo') || undefined} className="overflow-hidden rounded-[20px] bg-muted">
      <Chave nome="Cobrar multa e juros" nota={r.cobrar ? `Inclui ${brl(r.acr.totalCentavos)}` : 'Não serão cobrados'} ligada={r.cobrar} onMudar={r.mudarCobrar} />
      {r.cobrar ? (
        <dl className="px-4 pb-3 text-[14px] leading-6 text-muted-foreground tabular-nums">
          {r.acr.multaCentavos > 0 && <div className="flex justify-between gap-4"><dt>{rotuloDaMulta(r.cfg)}</dt><dd>{brl(r.acr.multaCentavos)}</dd></div>}
          {r.acr.jurosCentavos > 0 && <div className="flex justify-between gap-4"><dt>{rotuloDosJuros(r.cfg, r.acr)}</dt><dd>{brl(r.acr.jurosCentavos)}</dd></div>}
        </dl>
      ) : (
        <div className="px-4 pb-4">
          <p className="pb-2 text-[14px] font-semibold">Por que não cobrar?</p>
          <Pilulas nome="Motivo da dispensa" itens={[...MOTIVOS_DISPENSA, OUTRO_MOTIVO]} valor={r.motivo} onMudar={r.setMotivo} />
          {r.motivo === OUTRO_MOTIVO && (
            <input id={id('motivo-livre')} aria-label="Escreva o motivo" placeholder="Escreva o motivo" autoComplete="off" maxLength={MOTIVO_DISPENSA_MAX} value={r.motivoLivre} onChange={(e) => r.setMotivoLivre(e.target.value)} className="mt-2.5 h-11 w-full rounded-[14px] bg-background px-3.5 text-[16px] outline-none placeholder:text-muted-foreground focus-visible:anel-foco" />
          )}
        </div>
      )}
    </section>
  );
}

export function PassoDaForma({ r, onEscolher }) {
  const formas = [...FORMAS_PRINCIPAIS, ...OUTRAS_FORMAS.map((valor) => ({ valor, nome: valor }))];
  return (
    <>
      <div role="group" aria-label="Forma de pagamento" data-falta={r.onde === 'formas' || undefined} className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {r.temPay && (
          <button type="button" data-slot="cartoes-cadastrados" aria-pressed={r.noGuardado} aria-label={PAY} aria-describedby="receber-pay" onClick={() => onEscolher(PAY)} className={cn(ladrilho(r.noGuardado), 'col-span-full flex min-h-[72px] items-center gap-3.5 px-4 py-2 text-left')}>
            <FormaIcone gestao forma={PAY} />
            <span className="min-w-0 flex-1 text-[16px] leading-6 font-semibold">
              {PAY}
              <span id="receber-pay" className="block text-[14px] leading-5 font-normal text-muted-foreground">{r.guardado ? `Cobra agora no ${cartaoTexto(r.guardado)}` : 'Nenhum cartão cadastrado'}</span>
            </span>
            {r.guardado && <BandeiraMarca bandeira={r.guardado.bandeira} />}
          </button>
        )}
        {formas.map((f) => (
          <button key={f.valor} type="button" aria-pressed={r.forma === f.valor} onClick={() => onEscolher(f.valor)} className={cn(ladrilho(r.forma === f.valor), FORMA)}>
            <FormaIcone gestao forma={f.valor} />{f.nome}
          </button>
        ))}
      </div>
      {r.noGuardado && !r.guardado && <Aviso titulo="Nenhum cartão cadastrado">Mande o link para o aluno em Mais ações, Cartão.</Aviso>}
    </>
  );
}

export const PassoDaBandeira = ({ r, onEscolher }) => (
  <div role="group" aria-label="Bandeira" data-falta={r.onde === 'bandeiras' || undefined} className="grid grid-cols-3 gap-2.5">
    {BANDEIRAS.map((b) => (
      <button key={b} type="button" aria-pressed={r.bandeira === b} onClick={() => onEscolher(b)} className={cn(ladrilho(r.bandeira === b), 'flex min-h-[92px] flex-col items-center justify-center gap-3 px-1 text-center text-[14px] leading-5 sm:min-h-[112px] sm:text-[16px]')}>
        <span className="origin-bottom sm:scale-130"><BandeiraMarca bandeira={b} /></span>{b === 'American Express' ? 'Amex' : b}
      </button>
    ))}
  </div>
);

export const PassoDasVezes = ({ r, onEscolher }) => (
  <div role="group" aria-label="Vezes no cartão" className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
    {Array.from({ length: r.limite }, (_, i) => i + 1).map((n) => {
      const cada = brl(Math.round(r.baseParcela / n));
      return (
        <button key={n} type="button" aria-pressed={r.vezes === n} aria-label={n === 1 ? `À vista, ${cada}` : `${n} vezes de ${cada}`} onClick={() => onEscolher(n)} className={cn(ladrilho(r.vezes === n), 'flex min-h-[68px] flex-col items-center justify-center px-1 text-center tabular-nums sm:min-h-[76px]')}>
          <span className="text-[19px] leading-6 font-semibold">{n}x</span>
          <span className={cn('text-[14px] leading-5 font-normal', r.vezes !== n && 'text-muted-foreground')}>{cada}</span>
        </button>
      );
    })}
  </div>
);

const Codigo = ({ id, nome, valor, onMudar }) => (
  <div>
    <div className="flex items-center justify-between gap-3 px-1 pb-1.5 text-[14px]">
      <label htmlFor={id} className="font-semibold">{nome}</label>
      {valor
        ? <span data-assunto="tranquilo" className="text-assunto-texto"><Check className="size-[18px]" strokeWidth={2.8} role="img" aria-label="Preenchido" /></span>
        : <span className="font-semibold text-atencao-texto">Falta</span>}
    </div>
    <input id={id} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={CODIGO_CARTAO_MAX} placeholder="Digite aqui" value={valor} onChange={(e) => onMudar(limparCodigoCartao(e.target.value))} data-slot="papel-codigo" className="h-[54px] w-full rounded-[14px] px-4 text-[22px] font-semibold tracking-[.06em] tabular-nums outline-none placeholder:text-[17px] placeholder:font-normal placeholder:tracking-normal placeholder:text-muted-foreground" />
  </div>
);

export function PassoDosCodigos({ r, id }) {
  return (
    <div className="grid items-start gap-4 sm:grid-cols-2 sm:gap-5">
      <section data-slot="codigos-cartao" aria-label="Papel da maquininha" className="rounded-[24px] bg-foreground/[.055] px-4 pt-4 pb-5 dark:bg-foreground/[.09]">
        <div aria-hidden="true" className="relative z-10 h-2.5 rounded-full bg-black/80 shadow-inner dark:bg-black" />
        <div data-slot="papel-sombra" className="-mt-1 mx-2.5">
          <div data-slot="papel" className="px-4 pt-5 pb-7">
            <div className="flex items-center gap-3 pb-4">
              <BandeiraMarca bandeira={r.bandeira || 'Outra'} />
              <span className="min-w-0 flex-1 text-[14px] leading-5 text-muted-foreground">{r.forma === CREDITO ? `Crédito, ${r.vezes}x` : 'Débito'}</span>
              <span className="text-[17px] font-semibold tabular-nums">{brl(r.recebidoCentavos)}</span>
            </div>
            <div aria-hidden="true" className="border-t-2 border-dashed border-foreground/12" />
            <div className="grid gap-4 pt-4">
              <Codigo id={id('aut')} nome="Autorização" valor={r.aut} onMudar={r.setAut} />
              <Codigo id={id('nsu')} nome="NSU" valor={r.nsu} onMudar={r.setNsu} />
            </div>
          </div>
        </div>
      </section>
      <section className="overflow-hidden rounded-[20px] bg-muted">
        <Chave nome="O cartão é de outra pessoa" nota={r.terceiro ? null : 'Pede o nome e o CPF do titular.'} ligada={r.terceiro} onMudar={r.mudarTerceiro} />
        {r.terceiro && (
          <div className="flex flex-col gap-3.5 px-4 pb-4 [&_input]:bg-background">
            <div data-falta={r.onde === 'nome' || undefined}><CampoDaJanela id={id('nome')} nome="Nome do titular" maxLength={80} value={r.tNome} onChange={(e) => r.setTNome(e.target.value)} /></div>
            <div data-falta={r.onde === 'cpf' || undefined}><CampoDaJanela id={id('cpf')} nome="CPF do titular" inputMode="numeric" placeholder="000.000.000-00" value={r.tCpf} aria-invalid={r.cpfRuim || undefined} nota={r.cpfRuim ? 'CPF inválido.' : null} notaCor="grave" onChange={(e) => r.setTCpf(maskCpf(e.target.value))} /></div>
            <p className="text-[13px] leading-[18px] text-muted-foreground">O contrato trata de cartão de terceiro. Confira a cláusula antes de aceitar.</p>
          </div>
        )}
      </section>
    </div>
  );
}

export function PassoDeConferir({ r, id }) {
  const vez = r.forma === CREDITO && r.vezes > 1 ? `, ${r.vezes}x de ${brl(Math.round(r.recebidoCentavos / r.vezes))}` : '';
  const curta = r.forma === CREDITO ? 'Crédito' : r.forma === DEBITO ? 'Débito' : r.forma;
  const falta = <span className="text-atencao-texto">Falta</span>;
  return (
    <div className="grid items-start gap-4 sm:grid-cols-2 sm:gap-5">
      <div className="flex min-w-0 flex-col gap-4">
        <section data-assunto="tranquilo" className="rounded-[24px] bg-tinta px-4 py-6 text-center">
          <p className="text-[14px] text-muted-foreground">{r.noGuardado ? 'Vai cobrar agora' : 'Vai receber'}</p>
          <p className="mt-1 text-[36px] leading-[44px] font-bold tracking-tight tabular-nums">{brl(r.noGuardado ? r.somaCentavos : r.recebidoCentavos)}</p>
          {r.taxaCentavos > 0 && !r.noGuardado && <p data-slot="taxa" className="mt-1 text-[13px] leading-[18px] text-muted-foreground tabular-nums">{textoDaTaxa(r.taxaCentavos, r.pctTaxa)}</p>}
        </section>
        {r.noGuardado ? (
          <>
            <Aviso titulo="A resposta do banco sai na hora">Se o banco recusar, nada é recebido, e dá para escolher outra forma.</Aviso>
            <p className="px-1 text-[13px] leading-[18px] text-muted-foreground">{r.temVencida && cobraAcrescimo(r.cfg) ? 'No cartão cadastrado a parcela vai sem multa nem juros.' : 'Uma parcela por vez. O valor cai na conta da Stripe.'}</p>
          </>
        ) : (
          <>
            {DETALHE[r.forma] && <CampoDaJanela id={id('detalhe')} nome={DETALHE[r.forma]} placeholder="Opcional" maxLength={40} value={r.detalhe} onChange={(e) => r.setDetalhe(e.target.value)} />}
            <CampoDaJanela Como="textarea" id={id('obs')} nome="Observação" placeholder="Opcional" maxLength={300} value={r.obs} onChange={(e) => r.setObs(e.target.value)} />
          </>
        )}
      </div>
      <Grupo aria-label="Resumo do recebimento">
        <Linha nome="Pagamento de">{r.marcados.map((t) => tituloLegivel(t.rotulo)).join(', ')}</Linha>
        {!r.noGuardado && <Linha nome="Dia">{r.data === r.hoje ? 'Hoje' : ddmmaaaa(r.data)}</Linha>}
        <Linha nome="Forma">
          <span className="flex flex-wrap items-center justify-end gap-2">
            {(r.cartao || (r.noGuardado && r.guardado)) && <BandeiraMarca bandeira={r.noGuardado ? r.guardado.bandeira : r.bandeira} />}
            {r.noGuardado ? PAY : `${curta}${r.bandeira ? ` ${r.bandeira}` : ''}${vez}`}
          </span>
        </Linha>
        {r.noGuardado && r.guardado && <Linha nome="Cartão" nota={r.guardado.venceEm ? `${cartaoVencido(r.guardado, r.hoje) ? 'Venceu em' : 'Vale até'} ${r.guardado.venceEm.split('-').reverse().join('/')}` : null}>{cartaoTexto(r.guardado)}</Linha>}
        {r.cartao && <Linha nome="Autorização">{r.aut || falta}</Linha>}
        {r.cartao && <Linha nome="NSU">{r.nsu || falta}</Linha>}
        {r.cartao && r.terceiro && <Linha nome="Cartão de" nota={`CPF ${cpfFinal(r.tCpf)}`}>{r.tNome}</Linha>}
        {r.cobrar && r.acr.totalCentavos > 0 && !r.noGuardado && <Linha nome="Multa e juros">{brl(r.acr.totalCentavos)}</Linha>}
        {r.parte && <Linha nome="Ainda falta" nota={`Vence em ${ddmmaaaa(r.vencResto)}`}>{brl(r.parte.ficaCentavos)}</Linha>}
      </Grupo>
    </div>
  );
}
