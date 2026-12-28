import { useMemo, useState } from 'react';
import { Banknote, Gift, Handshake, Plus, Star } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { TabsContent } from '../../components/gestao/tabs.jsx';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useClube, useResumoDoClube } from '../../hooks/useClube.js';
import { useLeadsPorId } from '../../hooks/useLeadsPorId.js';
import { useMinuteClock } from '../../hooks/useMinuteClock.js';
import { ACTIONS, can, isGestor } from '../../lib/acesso.js';
import { configDoClube } from '../../lib/clube/config.js';
import { nomeDoMes } from '../../lib/clube/pontos.js';
import { milhar, paraEntregar, reais, valorDosPontos } from '../../lib/clube/tela.js';
import { hojeEmBrasilia } from '../../lib/faltosos/dias.js';
import { AbasDoCrm, Quadro, TelaDoCrm } from '../crm/pecas.jsx';
import { Aviso, Icone } from '../financeiro/pecas.jsx';
import { ChaveDoClube } from '../loja/ChaveDoClube.jsx';
import { PAINEL } from '../professores/aparencia.js';
import { ComoGanha } from './ComoGanha.jsx';
import { PremioGaveta } from './PremioGaveta.jsx';
import { Premios } from './Premios.jsx';
import { Resgates } from './Resgates.jsx';

// O Clube de recompensas (Johnny, 23/12/2026): a recepção entrega os prêmios, e
// quem cuida do clube mexe nos prêmios e em como o aluno ganha pontos. A tela
// abre com o clube desligado, para montar tudo antes de ligar.
export function ClubeView({ db, appUser, aba, onAba, listenersActive }) {
  const { clube, modalities, planos } = useGeneralConfig() ?? {};
  const config = clube ?? configDoClube(null);
  const hojeDia = hojeEmBrasilia(useMinuteClock());
  const monta = can(appUser, ACTIONS.CLUBE_MONTAR);
  const { abertos, entregues, pix, premios, erro } = useClube({ db, hojeDia, listenersActive });
  const resumo = useResumoDoClube();
  const [editando, setEditando] = useState(null); // { premio } com premio null no novo
  const ids = useMemo(() => (pix ?? []).map((p) => p.leadId), [pix]);
  const leads = useLeadsPorId({ db, ids, enabled: listenersActive });

  const atual = monta && ['premios', 'ganhos'].includes(aba) ? aba : 'resgates';
  const pronta = Boolean(clube?.pronta) && !clube.erro;
  const fila = abertos ? paraEntregar(abertos, hojeDia).length : 0;
  // Quem monta sem ser gestor só grava depois da primeira ligada: o documento
  // nasce com a chave, que é do gestor.
  const trava = !isGestor(appUser) && !config.desde;

  const resgates = (
    <>
      <Numeros resumo={resumo} hojeDia={hojeDia} pix={pix ?? []} />
      <Resgates abertos={abertos ?? []} entregues={entregues} pix={pix ?? []} leads={leads} hojeDia={hojeDia} podePagar={monta} appUser={appUser} onMudou={resumo.reler} />
    </>
  );
  let corpo;
  if (erro || clube?.erro) corpo = <Aviso erro>Não deu para carregar o Clube. Recarregue a página.</Aviso>;
  else if (!pronta || !abertos || !pix || !premios) corpo = <Aviso>Carregando o Clube…</Aviso>;
  else if (!monta) corpo = <div className={PAINEL}>{resgates}</div>;
  else {
    corpo = (
      <AbasDoCrm rotulo="Clube de recompensas" valor={atual} onValor={onAba} itens={[{ id: 'resgates', nome: 'Resgates', n: fila }, { id: 'premios', nome: 'Prêmios' }, { id: 'ganhos', nome: 'Como ganha' }]}>
        <TabsContent value="resgates" tabIndex={-1} className={PAINEL}>{resgates}</TabsContent>
        <TabsContent value="premios" tabIndex={-1} className={PAINEL}><Premios db={db} appUser={appUser} premios={premios} trocas={resumo.dados?.porPremio ?? null} onEditar={(premio) => setEditando({ premio })} /></TabsContent>
        <TabsContent value="ganhos" tabIndex={-1} className={PAINEL}>
          {trava && <p className="text-[15px] text-muted-foreground">O gestor precisa ligar o Clube na Loja antes da primeira mudança aqui.</p>}
          <ComoGanha db={db} appUser={appUser} config={config} planos={planos ?? []} modalidades={modalities ?? []} trava={trava} />
        </TabsContent>
      </AbasDoCrm>
    );
  }

  return (
    <TelaDoCrm
      titulo="Clube de recompensas"
      acao={atual === 'premios' && premios && <Button type="button" size="lg" onClick={() => setEditando({ premio: null })}><Plus data-icon="inline-start" aria-hidden="true" />Novo prêmio</Button>}
    >
      {pronta && !config.ligada && (
        <Quadro className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
          <div className="min-w-0 flex-1 basis-[300px]">
            <p className="text-[16px] font-semibold">O clube está desligado</p>
            <p className="text-[14px] leading-5 text-muted-foreground">Nenhum aluno vê nada e ninguém ganha pontos. Dá para montar os prêmios antes de ligar.{isGestor(appUser) ? '' : ' Quem liga é o gestor.'}</p>
          </div>
          {isGestor(appUser) && <ChaveDoClube db={db} appUser={appUser} ligada={false} />}
        </Quadro>
      )}
      {corpo}
      {editando && premios && <PremioGaveta db={db} appUser={appUser} premio={editando.premio} premios={premios} onClose={() => setEditando(null)} />}
    </TelaDoCrm>
  );
}

function Numeros({ resumo, hojeDia, pix }) {
  const d = resumo.dados;
  const mes = nomeDoMes(hojeDia.slice(0, 7));
  const vazio = resumo.erro ? 'Não deu para ler' : 'Lendo…';
  const aPagar = pix.reduce((s, p) => s + (p.teste ? 0 : p.valorCentavos), 0);
  const itens = [
    [Handshake, `Amigos que fecharam em ${mes}`, d && milhar(d.fecharam), d && `de ${milhar(d.indicados)} ${d.indicados === 1 ? 'indicado' : 'indicados'}`],
    [Banknote, `Pix pago em ${mes}`, d && reais(d.pix.centavos), aPagar ? `mais ${reais(aPagar)} a pagar` : 'nada a pagar'],
    [Gift, `Prêmios entregues em ${mes}`, d && milhar(d.premios.entregues), d && `${milhar(d.premios.pontos)} pontos trocados`],
    [Star, 'Pontos com os alunos', d && (d.comAlunos.pontos == null ? '—' : milhar(d.comAlunos.pontos)), d && (d.comAlunos.pontos == null ? 'A primeira conta sai amanhã cedo' : `valem ${valorDosPontos(d.comAlunos.pontos)} em prêmios`)],
  ];
  return (
    <section aria-label="Números do mês" className="grid grid-cols-2 gap-2.5 @4xl:grid-cols-4">
      {itens.map(([Desenho, rotulo, valor, sub]) => (
        <Quadro as="div" key={rotulo} className="px-4 py-3.5">
          <Icone de={Desenho} assunto="laranja" />
          <p className="mt-2.5 text-[24px] leading-7 font-semibold tracking-tight tabular-nums">{valor ?? '—'}</p>
          <p className="mt-0.5 text-[14px] leading-[18px] font-medium">{rotulo}</p>
          <p className="text-[13px] leading-[18px] text-muted-foreground">{d ? sub : vazio}</p>
        </Quadro>
      ))}
    </section>
  );
}
