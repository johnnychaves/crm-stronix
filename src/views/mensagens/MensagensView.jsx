// As Automações (grupo CRM, só na STRONIX Gestão e com a permissão
// mensagens.montar): as mensagens que saem sozinhas aos alunos e as réguas dos
// leads, por app, WhatsApp e e-mail, com os canais independentes (decisão do
// Johnny, 16/12/2026). Tudo nasce desligado; ligar pede confirmação, e o envio
// roda de hora em hora no servidor (api/_mensagens.js).
// No endereço: automacoes (o padrão, "Alunos"), leads (ReguasLeads.jsx) e
// enviadas. O `ajustes` abre a gaveta de quando e por onde pode sair.
import { useMemo, useRef, useState } from 'react';
import { Plus, SlidersHorizontal } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { Switch } from '../../components/gestao/switch.jsx';
import { TabsContent } from '../../components/gestao/tabs.jsx';
import { useMinuteClock } from '../../hooks/useMinuteClock.js';
import { useMensagens } from '../../hooks/useMensagens.js';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { cn } from '../../lib/utils.js';
import { hojeEmBrasilia } from '../../lib/faltosos/dias.js';
import { GRUPOS } from '../../lib/mensagens/catalogo.js';
import { automacoesPorGrupo, quandoTexto } from '../../lib/mensagens/automacoes.js';
import { janelaTexto } from '../../lib/mensagens/ajustes.js';
import { ligarAutomacao } from '../../lib/mensagens/mensagensWrites.js';
import { AbasDoCrm, Dica, Pergunta, Quadro, TelaDoCrm } from '../crm/pecas.jsx';
import { FOCO } from '../financeiro/aparencia.js';
import { Aviso, Vazio } from '../financeiro/pecas.jsx';
import { PAINEL } from '../professores/aparencia.js';
import { AjustesGaveta } from './AjustesGaveta.jsx';
import { AutomacaoEditor } from './AutomacaoEditor.jsx';
import { Enviadas } from './Enviadas.jsx';
import { Comecar, NovaDialogo } from './ModelosProntos.jsx';
import { ReguasLeads } from './ReguasLeads.jsx';
import { Canais } from './partes.jsx';

const ABAS = ['automacoes', 'leads', 'enviadas'];

function Linha({ a, onAbrir, onAlternar, gravando }) {
  const ligada = a.ligada === true;
  return (
    <li className="flex items-center gap-2 border-b border-border last:border-b-0">
      <button type="button" onClick={() => onAbrir(a)} className={cn('-mx-3 flex min-h-[60px] min-w-0 flex-1 items-center gap-3 rounded-2xl px-3 py-2 text-left transition-colors hover:bg-foreground/[.05] focus-visible:ring-inset motion-reduce:transition-none', FOCO)}>
        <span className="min-w-0 flex-1">
          <span className={cn('block text-[15px] leading-5 font-medium [overflow-wrap:anywhere]', !ligada && 'text-muted-foreground')}>{a.nome}</span>
          <span className="block text-[13px] leading-[18px] text-muted-foreground">{quandoTexto(a)}</span>
        </span>
        <Canais canais={a.canais || []} />
      </button>
      <Switch className="ml-3" checked={ligada} onCheckedChange={() => (gravando ? null : onAlternar(a))} aria-disabled={gravando || undefined}
        aria-label={`${a.nome}: ${ligada ? 'ligada' : 'desligada'}`} />
    </li>
  );
}

function ListaDeAutomacoes({ automacoes, onAbrir, onAlternar, gravando }) {
  const grupos = useMemo(() => automacoesPorGrupo(automacoes, GRUPOS), [automacoes]);
  if (!automacoes.length) return <Vazio titulo="Nenhuma automação ainda">Use &quot;Nova automação&quot; para começar por um modelo pronto ou em branco.</Vazio>;
  return (
    <div className="gap-3 @4xl:columns-2">
      {grupos.map((g) => (
        <Quadro key={g.id} aria-labelledby={`msg-grupo-${g.id}`} className="mb-3 break-inside-avoid px-5 pt-4 pb-1.5 max-sm:px-4">
          <div className="flex items-center gap-0.5">
            <h2 id={`msg-grupo-${g.id}`} className="text-[17px] leading-6 font-semibold tracking-tight">{g.nome}</h2>
            {g.dica && <Dica sobre={g.nome}>{g.dica}</Dica>}
            <span className="ml-auto text-[13px] text-muted-foreground tabular-nums">{g.itens.filter((a) => a.ligada === true).length} de {g.itens.length} {g.itens.length === 1 ? 'ligada' : 'ligadas'}</span>
          </div>
          <ul className="mt-1">{g.itens.map((a) => <Linha key={a.id} a={a} onAbrir={onAbrir} onAlternar={onAlternar} gravando={gravando === a.id} />)}</ul>
        </Quadro>
      ))}
    </div>
  );
}

export function MensagensView({ db, appUser, tenantName = '', funnels = [], listenersActive = true, aba = null, onAba }) {
  const relogio = useMinuteClock();
  const hoje = hojeEmBrasilia(relogio);
  const abaAtual = ABAS.includes(aba) ? aba : 'automacoes';
  const { contratos } = useGeneralConfig();
  const { automacoes, ajustes, pronto, erro } = useMensagens({ db, active: listenersActive });
  const [nova, setNova] = useState(false);
  const [ajustando, setAjustando] = useState(false);
  // { n, automacao, modelo }: o editor aberto, remontado a cada abertura.
  const [editor, setEditor] = useState(null);
  const contador = useRef(0);
  const toast = useToast();
  const [ligar, setLigar] = useState(null);
  const [gravando, setGravando] = useState(null);
  const emUso = useMemo(() => new Set(automacoes.map((a) => a.modeloId).filter(Boolean)), [automacoes]);
  const primeiraVez = pronto && !ajustes.comecou && automacoes.length === 0;
  // O formulário dos Ajustes remonta quando o gravado muda (outra aba salvou).
  const versaoDosAjustes = [ajustes.horaInicio, ajustes.horaFim, ajustes.dias.join(), ajustes.maxPorAluno].join('|');

  const abrir = (automacao, modelo = null) => {
    contador.current += 1;
    setEditor({ n: contador.current, automacao, modelo });
  };
  const fecharAjustes = () => {
    setAjustando(false);
    if (aba === 'ajustes') onAba?.(null);
  };

  const gravarLigada = async (a, ligada) => {
    if (gravando) return;
    setGravando(a.id);
    try {
      await ligarAutomacao({ db, appUser, id: a.id, ligada, ajustes });
      toast.success(ligada ? `“${a.nome}” ligada.` : `“${a.nome}” desligada.`);
      setLigar(null);
    } catch (e) {
      console.error('mensagens: ligar', e);
      toast.error(e?.code === 'invalido' || e?.code === 'sumiu' ? e.message : 'Não deu para gravar. Tente de novo.');
    } finally {
      setGravando(null);
    }
  };
  const alternar = (a) => (a.ligada === true ? gravarLigada(a, false) : setLigar(a));

  return (
    <TelaDoCrm
      titulo="Automações"
      nota={pronto && !erro ? `Saem sozinhas, ${janelaTexto(ajustes)}.` : null}
      acao={pronto && !erro && (
        <>
          <Button type="button" variant="secondary" size="lg" onClick={() => setAjustando(true)}><SlidersHorizontal data-icon="inline-start" aria-hidden="true" />Ajustes</Button>
          {!primeiraVez && abaAtual === 'automacoes' && <Button type="button" size="lg" onClick={() => setNova(true)}><Plus data-icon="inline-start" aria-hidden="true" />Nova automação</Button>}
        </>
      )}
    >
      {erro && <Aviso erro>Não deu para ler as mensagens automáticas. Recarregue a página.</Aviso>}
      {!erro && !pronto && <Aviso>Carregando as mensagens…</Aviso>}
      {!erro && pronto && (
        <AbasDoCrm
          rotulo="Automações" valor={abaAtual} onValor={(id) => onAba?.(id === 'automacoes' ? null : id)}
          itens={[{ id: 'automacoes', nome: 'Alunos', n: automacoes.length }, { id: 'leads', nome: 'Leads' }, { id: 'enviadas', nome: 'Enviadas' }]}
        >
          <TabsContent value="automacoes" tabIndex={-1} className={PAINEL}>
            {primeiraVez
              ? <Comecar db={db} appUser={appUser} ajustes={ajustes} />
              : <ListaDeAutomacoes automacoes={automacoes} onAbrir={(a) => abrir(a)} onAlternar={alternar} gravando={gravando} />}
          </TabsContent>
          <TabsContent value="leads" tabIndex={-1} className={PAINEL}>
            {abaAtual === 'leads' && <ReguasLeads db={db} appUser={appUser} ajustes={ajustes} funnels={funnels} academia={tenantName} hoje={hoje} ativo={listenersActive} />}
          </TabsContent>
          <TabsContent value="enviadas" tabIndex={-1} className={PAINEL}>
            {abaAtual === 'enviadas' && <Enviadas db={db} hoje={hoje} ativo={listenersActive} />}
          </TabsContent>
        </AbasDoCrm>
      )}

      {pronto && !erro && (ajustando || aba === 'ajustes') && (
        <AjustesGaveta key={versaoDosAjustes} db={db} appUser={appUser} ajustes={ajustes} onFechar={fecharAjustes} />
      )}
      <Pergunta
        aberta={Boolean(ligar)}
        titulo={`Ligar “${ligar?.nome}”?`}
        frase={ligar ? `A partir de agora ela manda mensagem de verdade aos alunos. ${quandoTexto(ligar)}, sempre dentro do horário dos Ajustes.` : ''}
        pontos={[
          ligar?.canais?.includes('zap') && 'No WhatsApp sai uma por vez, pelo Stronizap da academia.',
          ligar?.canais?.includes('email') && 'No e-mail sai do e-mail da academia.',
          ligar?.canais?.includes('app') && 'No app chega como aviso no celular, só a quem tem o app com a notificação ligada. Enquanto o app não for liberado aos alunos, só os testadores recebem.',
          'Dá para ver cada mensagem em Enviadas e desligar quando quiser.',
        ]}
        botao="Ligar" fazendo="Ligando…" gravando={Boolean(gravando)}
        onConfirmar={() => gravarLigada(ligar, true)} onFechar={() => setLigar(null)}
      />
      <NovaDialogo open={nova} onClose={() => setNova(false)} emUso={emUso} onEscolher={(modelo) => { setNova(false); abrir(null, modelo); }} />
      {editor && (
        <AutomacaoEditor
          key={editor.n} onClose={() => setEditor(null)} db={db} appUser={appUser} automacao={editor.automacao} modelo={editor.modelo}
          ajustes={ajustes} contratos={contratos} academia={tenantName} hoje={hoje}
        />
      )}
    </TelaDoCrm>
  );
}
