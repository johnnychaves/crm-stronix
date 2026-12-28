import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Switch } from '../../components/gestao/switch.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { ganhoAoLigar, MINIMO_LIMITES, nomeDoPlano, pixAoMudar, pixDoPlano, planosDoPix, PONTOS_MAX, PRAZOS_LIMITES } from '../../lib/clube/config.js';
import { lerInteiro, lerPix, pixParaCampo, reais, valorDosPontos } from '../../lib/clube/tela.js';
import { salvarConfigDoClube } from '../../lib/clubeWrites.js';
import { hojeEmBrasilia } from '../../lib/faltosos/dias.js';
import { TITULO_DO_BLOCO } from '../crm/aparencia.js';
import { CampoCurto, Dica, Erro, Quadro } from '../crm/pecas.jsx';
import { FOCO } from '../financeiro/aparencia.js';

// Um número que grava ao sair do campo ou no Enter. O texto que não serve fica
// na tela com o motivo, e o valor de antes continua valendo.
function Numero({ rotulo, antes, depois, valor, paraTexto = String, ler, erro, onSalvar, trava, largura = 'w-16' }) {
  const [texto, setTexto] = useState(null);
  const [recusa, setRecusa] = useState(false);
  const id = useId();
  async function sair() {
    if (texto == null) return;
    const n = ler(texto);
    if (n == null) { setRecusa(true); return; }
    setRecusa(false);
    if (n !== valor && !(await onSalvar(n))) return;
    setTexto(null);
  }
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <span className="flex items-center gap-2 text-[14px] whitespace-nowrap text-muted-foreground">
        {antes}
        <CampoCurto
          value={texto ?? paraTexto(valor)} onChange={(e) => { setTexto(e.target.value); setRecusa(false); }} onBlur={sair}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setTexto(null); setRecusa(false); } }}
          readOnly={trava} inputMode="decimal" aria-label={rotulo} aria-invalid={recusa || undefined} aria-describedby={recusa ? id : undefined}
          className={cn('text-foreground', largura)}
        />
        {depois}
      </span>
      {recusa && <Erro id={id}>{erro}</Erro>}
    </span>
  );
}

// Uma linha: o nome (com a explicação no "i"), o número e a chave.
function Linha({ titulo, dica, sub, ligada, onLigar, trava, children }) {
  return (
    <div className="flex min-h-[58px] flex-wrap items-center gap-x-5 gap-y-2 border-b border-border py-2.5 last:border-b-0">
      <div className="min-w-[150px] flex-1">
        <p className={cn('flex items-center gap-0.5 text-[15px] leading-5', ligada === false && 'text-muted-foreground')}>{titulo}{dica && <Dica sobre={titulo}>{dica}</Dica>}</p>
        {sub && <p className="text-[13px] leading-[18px] text-muted-foreground">{sub}</p>}
      </div>
      <div className={cn(onLigar && 'max-sm:order-last max-sm:basis-full', ligada === false && 'opacity-50')}>{children}</div>
      {onLigar && <Switch checked={ligada} onCheckedChange={onLigar} disabled={trava} aria-label={titulo} />}
    </div>
  );
}

const Bloco = ({ titulo, dica, nota, children }) => (
  <Quadro className="px-5 pt-4 pb-1.5 max-sm:px-4">
    <div className="flex min-h-7 items-center gap-0.5">
      <h2 className={TITULO_DO_BLOCO}>{titulo}</h2>
      {dica && <Dica sobre={titulo}>{dica}</Dica>}
      {nota && <span className="ml-auto text-right text-[13px] leading-[18px] text-muted-foreground tabular-nums">{nota}</span>}
    </div>
    {children}
  </Quadro>
);

const duracao = (n) => (n === 1 ? '1 mês' : `${n} meses`);

// Um plano na lista do Pix. O valor só aparece no que paga. Ligar um plano que
// ainda não tem valor abre o campo, e ele passa a pagar quando o valor chega.
function PlanoDoPix({ plano, pix, trava, onMudar }) {
  const [abrindo, setAbrindo] = useState(false);
  const paga = pix.ligado && pix.centavos > 0;
  const nome = nomeDoPlano(plano);
  const aberto = paga || abrindo;
  const meses = Number(plano.durationMonths) || 0;
  return (
    <li className="flex min-h-[58px] flex-wrap items-center gap-x-4 gap-y-2 border-t border-border py-2.5">
      <div className="min-w-[150px] flex-1">
        <p className={cn('text-[15px] leading-5', !aberto && 'text-muted-foreground')}>{nome}</p>
        <p className="text-[13px] leading-[18px] text-muted-foreground tabular-nums">{[meses > 0 && duracao(meses), Number(plano.value) > 0 && reais(Number(plano.value) * 100)].filter(Boolean).join(', ')}</p>
      </div>
      {aberto && (
        <div className="max-sm:order-last max-sm:basis-full"><Numero
          rotulo={`Pix do ${nome}`} antes="R$" valor={pix.centavos} paraTexto={(c) => (c ? pixParaCampo(c) : '')} trava={trava} largura="w-[76px]"
          ler={lerPix} erro="Use de R$ 0,01 a R$ 1.000."
          onSalvar={async (centavos) => {
            const ok = await onMudar({ ligado: true, centavos });
            if (ok) setAbrindo(false);
            return ok;
          }}
        /></div>
      )}
      <Switch
        checked={aberto} disabled={trava} aria-label={nome}
        onCheckedChange={(ligado) => {
          if (ligado && !pix.centavos) setAbrindo(true);
          else if (!ligado && !paga) setAbrindo(false);
          else onMudar({ ligado, centavos: pix.centavos });
        }}
      />
    </li>
  );
}

// Os planos de uma modalidade: a linha diz quantos pagam, e o toque abre a lista.
const CABEM_ABERTOS = 6;
function ModalidadeDoPix({ grupo, abertaNoComeco, de, trava, onSalvar }) {
  const [aberta, setAberta] = useState(abertaNoComeco);
  const pagam = grupo.planos.filter((p) => de(p).ligado && de(p).centavos > 0).length;
  return (
    <div className="border-b border-border last:border-b-0">
      <button type="button" aria-expanded={aberta} onClick={() => setAberta((v) => !v)} className={cn('flex min-h-[52px] w-full items-center gap-3 rounded-xl text-left', FOCO)}>
        <span className="min-w-0 flex-1 text-[15px] font-medium">{grupo.nome}</span>
        <span className="text-[14px] text-muted-foreground tabular-nums">{pagam ? `${pagam} de ${grupo.planos.length}` : 'Nenhum'}</span>
        <ChevronDown className={cn('size-4 text-muted-foreground transition-transform motion-reduce:transition-none', aberta && 'rotate-180')} aria-hidden="true" />
      </button>
      {aberta && (
        <ul className="pb-1 pl-4">
          {grupo.planos.map((p) => (
            <PlanoDoPix key={p.id} plano={p} pix={de(p)} trava={trava} onMudar={(novo) => onSalvar({ pixPlanos: { [p.id]: pixAoMudar(de(p), novo, hojeEmBrasilia(new Date())) } })} />
          ))}
        </ul>
      )}
    </div>
  );
}

// O prêmio em dinheiro, plano por plano (Johnny, 24/12/2026).
function PixPorPlano({ config, planos, modalidades, trava, onSalvar }) {
  const grupos = planosDoPix(planos, modalidades);
  const de = (p) => pixDoPlano(config, p, modalidades);
  const todos = grupos.flatMap((g) => g.planos);
  const pagam = todos.filter((p) => de(p).ligado && de(p).centavos > 0).length;
  const conta = pagam ? `${pagam} de ${todos.length} ${todos.length === 1 ? 'plano' : 'planos'} ${pagam === 1 ? 'paga' : 'pagam'}.` : 'Nenhum plano paga em dinheiro.';
  return (
    <Bloco titulo="Pix pela indicação" dica="Quando o amigo fecha um destes planos, além dos pontos." nota={todos.length ? conta : null}>
      {!todos.length && <p className="py-4 text-[14px] leading-5 text-muted-foreground">Cadastre os contratos em Configurações para escolher quais pagam.</p>}
      {grupos.map((g) => <ModalidadeDoPix key={g.id} grupo={g} abertaNoComeco={todos.length <= CABEM_ABERTOS} de={de} trava={trava} onSalvar={onSalvar} />)}
    </Bloco>
  );
}

const PRAZOS = [
  { campo: 'meses', titulo: 'Os pontos vencem em', depois: 'meses' },
  { campo: 'diasCodigo', titulo: 'O código do prêmio vale por', depois: 'dias' },
  { campo: 'diasPix', titulo: 'O Pix libera depois de', depois: 'dias' },
];

// Como o aluno ganha pontos, o Pix da indicação e os prazos. Cada mudança grava
// na hora e vale dali para a frente: o que o aluno já ganhou não muda.
export function ComoGanha({ db, appUser, config, planos, modalidades, trava }) {
  const toast = useToast();
  async function salvar(patch) {
    if (trava) return false;
    try {
      await salvarConfigDoClube({ db, patch, appUser });
      toast.success('Salvo.');
      return true;
    } catch (e) {
      console.error('salvarConfigDoClube', e?.code);
      toast.error('Não deu para salvar. Tente de novo.');
      return false;
    }
  }
  const { ganhos, prazos } = config;
  const ligar = (id) => (ligada) => salvar({ ganhos: { [id]: ganhoAoLigar(ganhos[id], ligada, hojeEmBrasilia(new Date())) } });
  const ganho = (id, titulo, dica, sub) => (
    <Linha titulo={titulo} dica={dica} sub={sub} ligada={ganhos[id].ligada} onLigar={ligar(id)} trava={trava}>
      <Numero
        rotulo={`Pontos: ${titulo}`} depois="pontos" valor={ganhos[id].pontos} trava={trava} ler={(t) => lerInteiro(t, [1, PONTOS_MAX])} erro="Use um número a partir de 1."
        onSalvar={(n) => salvar({ ganhos: { [id]: { pontos: n } } })}
      />
    </Linha>
  );

  return (
    <div className="grid items-start gap-3 @4xl:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-3">
        <Bloco titulo="Pontos" nota={`10 pontos valem ${valorDosPontos(10)}`}>
          {ganho('primeiraAula', 'O amigo fez a primeira aula', 'Quando a equipe marca que ele veio. Só conta cadastro novo.')}
          {ganho('fechouPlano', 'O amigo fechou um plano', 'Quando ele paga a primeira parcela. Só conta cadastro novo.')}
          {ganho('frequencia', 'Frequência mínima no mês', 'Conta um dia por vez, pela catraca. Entra no dia 1º do mês seguinte.')}
          {ganhos.frequencia.ligada && (
            <div className="-mt-2 flex flex-wrap items-center justify-end gap-x-3 gap-y-2 border-b border-border pb-3 text-[14px] text-muted-foreground">
              Vindo pelo menos
              <Numero
                rotulo="Dias de treino no mês" depois="dias no mês" valor={ganhos.frequencia.minimo} trava={trava} ler={(t) => lerInteiro(t, MINIMO_LIMITES)} erro="Use de 1 a 31."
                onSalvar={(n) => salvar({ ganhos: { frequencia: { minimo: n } } })}
              />
            </div>
          )}
          {ganho('emDia', 'Mensalidade em dia', 'Todo mês, para quem não tem parcela vencida. Entra no dia 1º do mês seguinte.')}
        </Bloco>
        <Bloco titulo="Prazos">
          {PRAZOS.map(({ campo, titulo, depois }) => (
            <Linha key={campo} titulo={titulo}>
              <Numero
                rotulo={titulo} depois={<span className="w-11">{depois}</span>} valor={prazos[campo]} trava={trava} ler={(t) => lerInteiro(t, PRAZOS_LIMITES[campo])}
                erro={`Use de ${PRAZOS_LIMITES[campo][0]} a ${PRAZOS_LIMITES[campo][1]}.`} onSalvar={(n) => salvar({ prazos: { [campo]: n } })}
              />
            </Linha>
          ))}
        </Bloco>
      </div>
      <PixPorPlano config={config} planos={planos} modalidades={modalidades} trava={trava} onSalvar={salvar} />
    </div>
  );
}
