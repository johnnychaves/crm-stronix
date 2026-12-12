import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FocoBar, SideCard, SideSection } from '../foco/FocoParts.jsx';
import { TabsContent } from '../../ui/tabs.jsx';
import { Avatar } from '../../ui/Avatar.jsx';
import { cn } from '../../../lib/utils.js';
import { hojeEmBrasilia, ddmm, diaEmBrasilia } from '../../../lib/faltosos/dias.js';
import {
  pendentesDe, pendentesDeRisco, feitosDaSemana, inicioDosFeitos, gruposDaSemana, resultadoTexto, motivoDe, motivoDeRisco, ehPendenteDeRisco,
  ultimoContatoDe,
} from '../../../lib/faltosos/metaProfessor.js';
import { AgoraFalta } from './AgoraFalta.jsx';
import { FilaFaltosos } from './FilaFaltosos.jsx';
import { AgendaDoProfessor } from './AgendaDoProfessor.jsx';
import { RegistrarContatoDialog } from './RegistrarContatoDialog.jsx';

const DIA_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const diaDaSemana = (dia) => DIA_SEMANA[new Date(`${dia}T12:00:00`).getDay()];
const COR_RESULTADO = { vai_voltar: 'text-emerald-700 dark:text-emerald-300', quer_cancelar: 'text-rose-700 dark:text-rose-300' };
const dataDe = (v) => (v?.toDate ? v.toDate() : v);

export function ProfessorMetaScreen({
  now, live, saudacao, nomeVisto, gestorVendo, professorLigado, ultimaImportacao, ultimaContaCatraca = null, marcos,
  estados, leadsById, aulas, onRegistrar, onJaVoltou, zapOn = false, seletor = null, idDoProfessor = null,
  carregando = false, erroLeitura = false, erroLeads = false,
}) {
  const hojeDia = hojeEmBrasilia(now);
  const [pulados, setPulados] = useState([]);
  const [agoraId, setAgoraId] = useState(null);
  const [troca, setTroca] = useState(null);
  const [registrando, setRegistrando] = useState(null);
  // A aba da barra "Foco em": Faltosos ou Em risco. Sem escolha, abre em
  // Faltosos, ou em Em risco quando não há faltoso pendente.
  const [aba, setAba] = useState(null);
  const agoraRef = useRef(null);
  const nomeDe = (id) => leadsById.get(id)?.name || '';

  const faltosos = useMemo(() => pendentesDe(estados, hojeDia, (id) => leadsById.get(id)?.name || ''), [estados, hojeDia, leadsById]);
  const emRisco = useMemo(() => pendentesDeRisco(estados, (id) => leadsById.get(id)?.name || ''), [estados, leadsById]);
  const foco = aba ?? (faltosos.length || !emRisco.length ? 'faltosos' : 'risco');
  const pendentes = useMemo(() => {
    const ordem = foco === 'risco' ? emRisco : faltosos;
    return [...ordem.filter((d) => !pulados.includes(d.id)), ...ordem.filter((d) => pulados.includes(d.id))];
  }, [foco, faltosos, emRisco, pulados]);
  const feitos = useMemo(
    () => feitosDaSemana(estados, inicioDosFeitos({ ultimaImportacao, ultimaContaCatraca }, hojeDia)),
    [estados, ultimaImportacao, ultimaContaCatraca, hojeDia],
  );
  // O Agora só muda por ação da pessoa: sem escolha (ou com o aluno já feito), fixa o primeiro da ordem.
  // Ajuste de estado no render, para a ordem mudar depois (nomes que chegam, nova leitura) sem trocar o Agora.
  if (pendentes[0] && !pendentes.some((d) => d.id === agoraId)) setAgoraId(pendentes[0].id);
  const agora = pendentes.find((d) => d.id === agoraId) || pendentes[0] || null;
  const fila = pendentes.filter((d) => d !== agora);

  useLayoutEffect(() => { if (troca) agoraRef.current?.focus(); }, [troca]);

  const trocar = (id, pulando = false) => {
    if (!agora || !id) return;
    if (pulando) setPulados((p) => [...p.filter((x) => x !== agora.id), agora.id]);
    setTroca((t) => ({ saiu: agora.id, n: (t?.n || 0) + 1 }));
    setAgoraId(id);
  };

  const trocarAba = (v) => { setAba(v); setTroca(null); };

  const total = faltosos.length + emRisco.length + feitos.length;
  const titulo = gestorVendo ? `Meta diária de ${nomeVisto}` : `${saudacao}, ${nomeVisto}`;
  const linhaImport = ultimaContaCatraca
    ? 'Faltosos pela catraca, contados todo dia de manhã.'
    : ultimaImportacao?.dataFaltantes
    ? `Faltosos da semana, da importação de ${diaDaSemana(ultimaImportacao.dataFaltantes)}, ${ddmm(ultimaImportacao.dataFaltantes)}.`
    : 'Sua lista de faltosos aparece aqui depois da primeira importação.';
  const ultimoContato = (d) => {
    const t = ultimoContatoDe(d);
    return t ? { canal: t.canal, resultado: t.resultado, por: t.feitaPorNome, dia: ddmm(diaEmBrasilia(dataDe(t.feitaEm))) } : null;
  };
  // O vazio da aba Faltosos diz de onde vem a próxima lista.
  const vazio = ultimaContaCatraca
    ? { titulo: 'Ninguém para chamar agora', texto: 'A catraca conta os faltosos todo dia de manhã.' }
    : ultimaImportacao?.dataFaltantes
    ? { titulo: 'Tudo feito nesta semana', texto: 'A próxima lista chega com a importação de segunda.' }
    : { titulo: 'Nenhum faltoso ainda', texto: 'A lista aparece depois da primeira importação.' };

  return (
    <div className="flex flex-col gap-4">
      {/* mt-3: a mesma altura da faixa da Meta do consultor (DiaStrip), que desce
          12 px da borda da área. Assim, trocar de Meta pelo seletor não pula. */}
      <header className="mt-3 flex min-h-[76px] flex-wrap items-center justify-between gap-4 rounded-[18px] border border-border bg-card px-6 py-3.5">
        <div>
          <h1 className="font-display text-[21px] font-bold leading-tight tracking-[-0.02em]">{titulo}</h1>
          <p className="text-[12.5px] text-muted-foreground">
            {professorLigado ? linhaImport : 'Seu acesso ainda não está ligado a um professor. Fale com o gestor.'}
            {professorLigado && (live
              ? <span className="ml-2 inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300"><i aria-hidden="true" className="size-[7px] rounded-full bg-emerald-500" />Ao vivo</span>
              : <span className="ml-2">Atualizado às {now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>)}
          </p>
        </div>
        {/* O seletor "Ver a Meta de" do gestor fica no canto direito, depois do
            progresso, como na faixa da Meta do consultor (DiaStrip). */}
        <div className="ml-auto flex flex-wrap items-center gap-[22px]">
          {professorLigado && total > 0 && (
            <div className="grid min-w-[200px] grid-cols-[auto_auto] items-baseline gap-x-2.5 gap-y-0.5">
              <b className="num font-display text-[22px] font-bold">{feitos.length} de {total}</b>
              <span className="text-[13px] text-muted-foreground">contatos feitos</span>
              <span className="col-span-2 h-1.5 overflow-hidden rounded-full bg-muted"><i className="block h-full rounded-full bg-emerald-500 transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${(feitos.length / total) * 100}%` }} /></span>
            </div>
          )}
          {seletor && <div className="flex-none">{seletor}</div>}
        </div>
      </header>
      {gestorVendo && <p className="rounded-xl bg-amber-50 px-4 py-2.5 text-[13px] text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">Você está vendo a Meta de {nomeVisto}. O que você registrar aqui fica no seu nome.</p>}
      {professorLigado && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
          <FocoBar
            tabs={[{ id: 'faltosos', label: 'Faltosos', pending: faltosos.length }, { id: 'risco', label: 'Em risco', pending: emRisco.length }]}
            value={foco}
            onChange={trocarAba}
          >
            <TabsContent value={foco} tabIndex={-1} className="mt-4">
              {erroLeads && (
                <p role="alert" className="mb-3 rounded-xl bg-rose-50 px-4 py-2.5 text-[13px] text-rose-800 dark:bg-rose-950/40 dark:text-rose-200">Não deu para ler o cadastro dos alunos. Recarregue a página.</p>
              )}
              {erroLeitura ? (
                <section role="alert" className="rounded-[18px] bg-card px-6 py-8">
                  <h2 className="font-display text-[20px] font-bold">Não deu para ler os faltosos</h2>
                  <p className="text-[13px] text-muted-foreground">Recarregue a página. Se continuar, fale com o gestor.</p>
                </section>
              ) : carregando ? (
                <section aria-busy="true" className="rounded-[18px] bg-card px-6 py-8">
                  <p className="text-[13px] text-muted-foreground">Carregando os faltosos…</p>
                </section>
              ) : agora ? (
                <AgoraFalta
                  key={troca?.n || 0}
                  ref={agoraRef}
                  estado={agora}
                  lead={leadsById.get(agora.id)}
                  hojeDia={hojeDia}
                  now={now}
                  entrando={Boolean(troca)}
                  ultimo={ultimoContato(agora)}
                  onRegistrar={() => setRegistrando(agora)}
                  onJaVoltou={() => onJaVoltou(agora)}
                  zapOn={zapOn}
                  onPular={fila.length ? () => trocar(fila[0].id, true) : null}
                />
              ) : foco === 'risco' ? (
                <section className="rounded-[18px] bg-card px-6 py-8">
                  <h2 className="font-display text-[20px] font-bold">Ninguém em risco agora</h2>
                  <p className="text-[13px] text-muted-foreground">A catraca mede o risco de abandono todo dia de manhã.</p>
                </section>
              ) : (
                <section className="rounded-[18px] bg-card px-6 py-8">
                  <h2 className="font-display text-[20px] font-bold">{vazio.titulo}</h2>
                  <p className="text-[13px] text-muted-foreground">{vazio.texto}</p>
                </section>
              )}
              <FilaFaltosos key={foco} itens={fila} leadsById={leadsById} hojeDia={hojeDia} onPick={(id) => trocar(id)} voltouId={troca?.saiu} />
            </TabsContent>
          </FocoBar>
          <aside aria-label="Painel do dia" className="flex flex-col gap-4">
            <AgendaDoProfessor aulas={aulas} now={now} nomeVisto={nomeVisto} gestorVendo={gestorVendo} idDoProfessor={idDoProfessor} />
            <SideCard>
              <SideSection
                title="Faltosos na semana"
                items={gruposDaSemana(faltosos, marcos)}
                empty="Ninguém."
                renderItem={(g) => (
                  <div key={g.id} className="flex justify-between text-[13px]">
                    <span className={cn(g.id === 'urgentes' && g.total > 0 && 'font-semibold text-rose-700 dark:text-rose-300')}>{g.nome}</span>
                    <b className="num">{g.total}</b>
                  </div>
                )}
              />
              <SideSection
                title="Feitos nesta semana"
                count={feitos.length}
                items={feitos}
                empty="Nenhum ainda."
                renderItem={(d) => (
                  <div key={d.chaveFeito} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 text-[13px]">
                    <Avatar name={nomeDe(d.id)} size={26} photoUrl={leadsById.get(d.id)?.photoUrl} />
                    <span className="truncate">{nomeDe(d.id)}</span>
                    <span className={cn('text-[12px] font-semibold', COR_RESULTADO[d.tarefa.resultado] || 'text-muted-foreground')}>{d.tarefa.status === 'voltou' ? 'Já voltou' : resultadoTexto(d.tarefa.resultado)}</span>
                  </div>
                )}
              />
            </SideCard>
          </aside>
        </div>
      )}
      {registrando && (
        <RegistrarContatoDialog
          lead={leadsById.get(registrando.id) || { id: registrando.id, name: '' }}
          contexto={ehPendenteDeRisco(registrando) ? motivoDeRisco(leadsById.get(registrando.id)?.risco) : motivoDe(registrando)}
          onConfirm={(r) => onRegistrar(registrando, r)}
          onClose={() => setRegistrando(null)}
        />
      )}
    </div>
  );
}
