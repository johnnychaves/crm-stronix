import { useId, useState } from 'react';
import { cn } from '@/lib/utils';
import { Switch } from '../../components/ui/switch.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { ganhoAoLigar, MINIMO_LIMITES, nomeDoPlano, pixAoMudar, pixDoPlano, planosDoPix, PONTOS_MAX, PRAZOS_LIMITES } from '../../lib/clube/config.js';
import { lerInteiro, lerPix, pixParaCampo, reais, valorDosPontos } from '../../lib/clube/tela.js';
import { salvarConfigDoClube } from '../../lib/clubeWrites.js';
import { hojeEmBrasilia } from '../../lib/faltosos/dias.js';
import { CARTAO, ERRO } from './estilos.js';
import { TituloDoCartao } from './partes.jsx';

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
      <span className="flex items-center gap-2 whitespace-nowrap text-[13.5px] text-muted-foreground">
        {antes}
        <input
          value={texto ?? paraTexto(valor)}
          onChange={(e) => { setTexto(e.target.value); setRecusa(false); }}
          onBlur={sair}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setTexto(null); setRecusa(false); } }}
          readOnly={trava}
          inputMode="decimal"
          autoComplete="off"
          aria-label={rotulo}
          aria-invalid={recusa || undefined}
          aria-describedby={recusa ? id : undefined}
          className={cn('h-10 rounded-xl border bg-background px-2 text-center font-display text-[17px] font-bold tabular-nums text-foreground outline-none focus-visible:anel-foco dark:bg-white/[0.03]', recusa ? 'border-rose-500' : 'border-border', largura)}
        />
        {depois}
      </span>
      {recusa && <span id={id} role="alert" className={cn(ERRO, 'text-right text-[12.5px]')}>{erro}</span>}
    </span>
  );
}

function Linha({ titulo, sub, ligada, onLigar, trava, children }) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border px-6 py-3.5">
      <div className="min-w-[170px] flex-1">
        <p className="m-0 text-[14.5px] font-semibold">{titulo}</p>
        {sub && <p className="m-0 mt-0.5 text-[13px] text-muted-foreground">{sub}</p>}
      </div>
      <div className={cn('transition-opacity', ligada === false && 'opacity-50')}>{children}</div>
      {onLigar && <Switch checked={ligada} onCheckedChange={onLigar} disabled={trava} aria-label={titulo} />}
    </div>
  );
}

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
    <li className="flex min-h-16 flex-wrap items-center gap-x-5 gap-y-2 border-t border-border/70 py-2.5 first:border-t-0">
      <div className="min-w-[170px] flex-1">
        <p className={cn('m-0 text-[14.5px] font-semibold', !aberto && 'text-muted-foreground')}>{nome}</p>
        <p className="m-0 mt-0.5 text-[13px] text-muted-foreground">{[meses > 0 && duracao(meses), Number(plano.value) > 0 && reais(Number(plano.value) * 100)].filter(Boolean).join(', ')}</p>
      </div>
      {aberto && (
        <Numero
          rotulo={`Pix do ${nome}`} antes="R$" valor={pix.centavos} paraTexto={(c) => (c ? pixParaCampo(c) : '')} trava={trava} largura="w-[76px]"
          ler={lerPix} erro="Use de R$ 0,01 a R$ 1.000."
          onSalvar={async (centavos) => {
            const ok = await onMudar({ ligado: true, centavos });
            if (ok) setAbrindo(false);
            return ok;
          }}
        />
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

// O prêmio em dinheiro, plano por plano (Johnny, 24/12/2026).
function PixPorPlano({ config, planos, modalidades, trava, onSalvar }) {
  const grupos = planosDoPix(planos, modalidades);
  const de = (p) => pixDoPlano(config, p, modalidades);
  const todos = grupos.flatMap((g) => g.planos);
  const pagam = todos.filter((p) => de(p).ligado && de(p).centavos > 0).length;
  const conta = pagam ? `${pagam} de ${todos.length} ${todos.length === 1 ? 'plano' : 'planos'} ${pagam === 1 ? 'paga' : 'pagam'}.` : 'Nenhum plano paga em dinheiro.';
  return (
    <section className={CARTAO}>
      <TituloDoCartao sub={`Quando o amigo fecha um destes planos, além dos pontos. ${todos.length ? conta : ''}`}>Pix pela indicação</TituloDoCartao>
      {!todos.length && <p className="m-0 border-t border-border px-6 py-6 text-[13.5px] text-muted-foreground">Cadastre os contratos em Configurações para escolher quais pagam.</p>}
      {grupos.map((g) => (
        <div key={g.id} className="border-t border-border px-6 pb-1 pt-4">
          <h4 className="m-0 text-[13px] font-semibold text-muted-foreground">{g.nome}</h4>
          <ul className="m-0 list-none p-0">
            {g.planos.map((p) => (
              <PlanoDoPix key={p.id} plano={p} pix={de(p)} trava={trava} onMudar={(novo) => onSalvar({ pixPlanos: { [p.id]: pixAoMudar(de(p), novo, hojeEmBrasilia(new Date())) } })} />
            ))}
          </ul>
        </div>
      ))}
    </section>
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
  const pontos = (id, rotulo) => (
    <Numero
      rotulo={`Pontos: ${rotulo}`} depois="pontos" valor={ganhos[id].pontos} trava={trava}
      ler={(t) => lerInteiro(t, [1, PONTOS_MAX])} erro="Use um número a partir de 1."
      onSalvar={(n) => salvar({ ganhos: { [id]: { pontos: n } } })}
    />
  );
  const ganho = (id, titulo, sub) => <Linha titulo={titulo} sub={sub} ligada={ganhos[id].ligada} onLigar={ligar(id)} trava={trava}>{pontos(id, titulo)}</Linha>;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="flex flex-col gap-4">
        <section className={CARTAO}>
          <TituloDoCartao sub={`10 pontos valem ${valorDosPontos(10)} em prêmios. Só conta cadastro novo.`}>Por indicar</TituloDoCartao>
          {ganho('primeiraAula', 'O amigo fez a primeira aula', 'Quando a equipe marca que ele veio')}
          {ganho('fechouPlano', 'O amigo fechou um plano', 'Quando ele paga a primeira parcela')}
        </section>
        <section className={CARTAO}>
          <TituloDoCartao sub="Entra no dia 1º do mês seguinte.">Por treinar e ficar em dia</TituloDoCartao>
          {ganho('frequencia', 'Frequência mínima no mês', 'Conta um dia por vez, pela catraca')}
          <div className={cn('flex flex-wrap items-center justify-between gap-x-5 gap-y-2 px-6 pb-4', !ganhos.frequencia.ligada && 'opacity-50')}>
            <p className="m-0 text-[13.5px] text-muted-foreground">O aluno precisa vir pelo menos</p>
            <Numero
              rotulo="Dias de treino no mês" depois="dias no mês" valor={ganhos.frequencia.minimo} trava={trava}
              ler={(t) => lerInteiro(t, MINIMO_LIMITES)} erro="Use de 1 a 31."
              onSalvar={(n) => salvar({ ganhos: { frequencia: { minimo: n } } })}
            />
          </div>
          {ganho('emDia', 'Mensalidade em dia', 'Todo mês, para quem não tem parcela vencida')}
        </section>
        <section className={CARTAO}>
          <TituloDoCartao>Prazos</TituloDoCartao>
          {PRAZOS.map(({ campo, titulo, depois }) => (
            <Linha key={campo} titulo={titulo}>
              <Numero
                rotulo={titulo} depois={<span className="w-11">{depois}</span>} valor={prazos[campo]} trava={trava}
                ler={(t) => lerInteiro(t, PRAZOS_LIMITES[campo])} erro={`Use de ${PRAZOS_LIMITES[campo][0]} a ${PRAZOS_LIMITES[campo][1]}.`}
                onSalvar={(n) => salvar({ prazos: { [campo]: n } })}
              />
            </Linha>
          ))}
        </section>
      </div>
      <div className="flex flex-col gap-4">
        <PixPorPlano config={config} planos={planos} modalidades={modalidades} trava={trava} onSalvar={salvar} />
      </div>
    </div>
  );
}
