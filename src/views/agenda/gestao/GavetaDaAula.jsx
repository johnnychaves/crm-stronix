// A gaveta de uma aula da Agenda diária na STRONIX Gestão: quem está na aula, a
// busca para marcar ou pôr na fila, a presença e o cancelamento. As regras são
// as do useAulaAberta.
import { useState } from 'react';
import { Ban, CalendarClock, Ellipsis, Lock, X } from 'lucide-react';
import { Button } from '../../../components/gestao/button.jsx';
import { useAulaAberta } from '../../../hooks/useAulaAberta.js';
import { filaComSituacao } from '../../../lib/agenda/fila.js';
import { textoAntesDepois, textoDoSaldo } from '../../../lib/agenda/reposicao.js';
import { comPonto, detalheDaReserva, quandoCancelou, quandoFoi } from '../../../lib/agenda/textosDaAula.js';
import { assuntoDaModalidade } from '../../../lib/agenda/quadro.js';
import { ddmm } from '../../../lib/faltosos/dias.js';
import { horaDeBrasilia } from '../../../../api/_horarioDeBrasilia.js';
import { CampoDaJanela } from '../../ficha/CamposDaJanela.jsx';
import { Grupo, JanelaDaFicha, Opcao } from '../../ficha/JanelaDaFicha.jsx';
import { MenuDaFicha } from '../../ficha/PartesDaFicha.jsx';
import { Etiqueta } from '../../meta/PartesDaMeta.jsx';
import { Achado, Alerta, CampoDeBusca, Gaveta, Lugares, Pessoa, Rodape, TituloDaParte } from './PartesDaAgenda.jsx';
import { PresencaNaGaveta } from './PresencaNaGaveta.jsx';
import { ReagendarAula } from './ReagendarAula.jsx';

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const primeiroNome = (nome) => String(nome || 'Aluno').trim().split(/\s+/)[0];
const MOTIVO_MAX = 200;
const COMO_ENTROU = { fixo: 'Fixo', reposicao: 'Reposição' };

const Marcas = ({ r }) => (
  <>
    <Etiqueta assunto="neutro" className="h-5 px-2">{COMO_ENTROU[r.origem] || 'Avulso'}</Etiqueta>
    {r.excecao && <Etiqueta assunto="atencao" className="h-5 px-2">Exceção</Etiqueta>}
  </>
);
const Lista = ({ rotulo, children }) => <ul aria-label={rotulo} className="mt-1 divide-y">{children}</ul>;
const Vazio = ({ children }) => <p className="mt-1.5 text-[14px] text-muted-foreground">{children}</p>;

// O motivo do cancelamento, na mesma janela para uma aula e para o dia inteiro.
export function JanelaDoMotivo({ titulo, sub, texto, exemplo, manter, botao, gravando, erro, onConfirmar, onFechar }) {
  const [motivo, setMotivo] = useState('');
  return (
    <JanelaDaFicha
      titulo={titulo} sub={sub} assunto="grave" Icone={Ban} botao={botao} falta={motivo.trim() ? '' : 'Escreva o motivo.'} salvando={gravando} salvandoTexto="Cancelando…" erro={erro}
      voltar={manter} onVoltar={onFechar} onFechar={onFechar} onConfirmar={() => onConfirmar(motivo)} acima
    >
      <p className="px-1 text-[15px] leading-6">{texto}</p>
      <div data-falta={motivo.trim() ? undefined : ''}><CampoDaJanela nome="Motivo" placeholder={exemplo} maxLength={MOTIVO_MAX} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></div>
    </JanelaDaFicha>
  );
}

export function GavetaDaAula({ onFechar, ...props }) {
  const { aula, db, contratos, planos, aulas, modalities } = props;
  const g = useAulaAberta(props);
  const {
    tituloRef, corpoRef, tela, busca, escolhido, como, setComo, confirmando, setConfirmando, gravando, msg, setMsg, excecaoAberta, setExcecaoAberta, motivoExc, setMotivoExc, cancelandoAula,
    setCancelandoAula, setPresencaAberta, buscando, loading, modalidade, diaNome, quando, toda, reservas, marcados, naoOcupam, cancelados, fila, fixas, vagas, livres, passou,
    cancelada, fechada, podeMarcar, podeFila, podeReagendar, deOutro, reagendando, setReagendando, reagendou, podeExcecao, podeCancelarAula, podeConfirmar, confirmada, listaDePresenca, filaAbre, filaFecha, mostraBusca, naFila, desdeNaTela, aulaComecou, textoDaSituacao,
    resultados, saldoEsc, sitEsc, reposicao, barradoNoLimite, comExcecao, fixoMotivo, avisoMarcar, avisoCancelar, nomeEsc, alunoPode, prontoParaGravar, voltarParaAula, digitarBusca, escolher,
    marcar, porNaFila, cancelar, tirarDaFila, cancelarEstaAula, manter, venceuEm, textoFora, status, depois,
  } = g;
  const assunto = cancelada ? 'neutro' : assuntoDaModalidade(aula.modalidadeId, modalities);
  const deQuem = [aula.professorName && `com ${aula.professorName}`, aula.gradeName && aula.gradeName !== modalidade && aula.gradeName].filter(Boolean).join(', ');
  const ganharam = reservas.filter((r) => r?.creditoDaAcademia && r.origem !== 'reposicao');
  const naAula = tela === 'aula';

  return (
    <Gaveta
      titulo={modalidade} assunto={assunto} tituloRef={tituloRef} onFechar={onFechar}
      sub={`${quando}${deQuem ? `, ${deQuem}` : ''}. ${plural(Number(aula.duracaoMin) || 60, 'minuto', 'minutos')}.`}
      rodape={(
        <Rodape status={status} erro={msg?.erro}>
          {buscando ? (
            <>
              <Button size="lg" variant="secondary" onClick={() => voltarParaAula()}>Cancelar</Button>
              {tela === 'fila' ? (
                <Button size="lg" aria-disabled={gravando || !alunoPode || undefined} onClick={porNaFila}>{gravando ? 'Gravando…' : escolhido ? `Pôr ${nomeEsc} na fila` : 'Pôr na fila'}</Button>
              ) : comExcecao ? (
                <Button size="lg" data-exc="gravar" aria-disabled={gravando || undefined} onClick={marcar}>{gravando ? 'Marcando…' : 'Marcar com exceção'}</Button>
              ) : (
                <Button size="lg" aria-disabled={gravando || !prontoParaGravar || undefined} onClick={marcar}>{gravando ? 'Marcando…' : escolhido ? `Marcar ${nomeEsc}` : 'Marcar'}</Button>
              )}
            </>
          ) : podeCancelarAula && <Button size="lg" variant="ghost" className="text-grave-texto" onClick={() => { setMsg(null); setConfirmando(null); setCancelandoAula(true); }}>Cancelar esta aula</Button>}
        </Rodape>
      )}
    >
      <div ref={corpoRef} className="flex flex-col gap-6">
        {!cancelada && (
          <div>
            <Lugares vagas={vagas} cheios={fixas} claros={marcados.length - fixas} texto={<><b className="font-semibold">{marcados.length}</b> <span className="text-muted-foreground">de {plural(vagas, 'vaga', 'vagas')}</span></>} />
            {fixas > 0 && fixas < marcados.length && <p className="mt-2 text-[13px] text-muted-foreground">Cor cheia é horário fixo, e a clara, aula avulsa ou reposição.</p>}
            {fechada ? <Vazio>Esta aula foi fechada.</Vazio> : passou && !confirmada && !podeConfirmar && <Vazio>Ninguém confirmou a presença desta aula.</Vazio>}
            {podeConfirmar && !confirmada && !listaDePresenca && marcados.length > 0 && <Button size="lg" className="mt-4" onClick={() => { setMsg(null); setConfirmando(null); setPresencaAberta(true); }}>Fazer a chamada</Button>}
          </div>
        )}

        {deOutro && !cancelada && <Alerta assunto="neutro">{`Esta turma é ${aula.professorName ? `de ${aula.professorName}` : 'de outra pessoa'}. Você vê quem está marcado, mas só mexe nas suas.`}</Alerta>}

        {mostraBusca && (
          <div>
            <CampoDeBusca
              id="agenda-busca-aluno" rotulo={naFila ? 'Pôr na fila' : 'Marcar aluno'} valor={busca} onMudar={digitarBusca}
              dica={naFila ? 'Entrar na fila pede o mesmo que marcar, menos a vaga, e não conta nas aulas da semana.' : buscando ? 'Só aparecem clientes. Digite ao menos duas letras do nome.' : null}
            />
            {resultados.length > 0 ? (
              <ul aria-label="Resultados" className="mt-2 rounded-[20px] bg-muted p-1.5">
                {resultados.map(({ lead, sit }) => {
                  const pode = sit.pode || sit.motivo === 'limite';
                  return <Achado key={lead.id} nome={lead.name || 'Sem nome'} nota={textoDaSituacao(sit, escolhido?.id === lead.id)} ligado={escolhido?.id === lead.id} desligado={!pode} onClick={() => escolher(lead, sit)} />;
                })}
              </ul>
            ) : busca.trim().length >= 2 && !loading && <Vazio>Nenhum cliente encontrado.</Vazio>}
          </div>
        )}

        {tela === 'marcar' && alunoPode && (
          <div className="flex flex-col gap-3">
            <Grupo titulo={`Como ${nomeEsc} entra`}>
              <Opcao
                fica ligada={como === 'uma'} onClick={() => setComo('uma')} nome={reposicao ? 'Só nesta aula, como reposição' : 'Só nesta aula'}
                nota={reposicao ? `Usa 1 crédito: fica com ${textoDoSaldo(depois)}.` : `Fica com ${sitEsc.uso + 1} de ${sitEsc.limite} aulas de ${modalidade} nesta semana.`}
              />
              <Opcao
                fica ligada={como === 'fixo'} desligada={Boolean(fixoMotivo) && como !== 'fixo'} onClick={() => setComo('fixo')} nome={aulaComecou ? `${toda}, a partir de ${ddmm(desdeNaTela)}` : toda}
                nota={fixoMotivo ?? `Vira horário fixo a partir de ${ddmm(desdeNaTela)}, sem precisar marcar toda semana.`}
              />
            </Grupo>
            {reposicao && saldoEsc && <p className="px-1 text-[14px] leading-5 text-muted-foreground"><b className="font-semibold text-foreground">{textoDoSaldo(saldoEsc)}.</b> {textoAntesDepois(saldoEsc)}</p>}
            {avisoMarcar && <Alerta>{avisoMarcar}</Alerta>}
          </div>
        )}

        {barradoNoLimite && (
          <div className="flex flex-col gap-3">
            <TituloDaParte>{`${nomeEsc} não cabe nesta semana`}</TituloDaParte>
            <Alerta assunto="grave">{sitEsc.texto}</Alerta>
            {sitEsc.podeExcecao && (!podeExcecao ? <p className="text-[14px] text-muted-foreground">A exceção é de quem tem a permissão.</p> : excecaoAberta ? (
              <CampoDaJanela
                Como="textarea" id="agenda-motivo-excecao" autoFocus nome="Motivo" maxLength={MOTIVO_MAX} value={motivoExc} onChange={(e) => { setMotivoExc(e.target.value); setMsg(null); }}
                nota={`Fica na linha do tempo da ficha de ${nomeEsc}, com o seu nome e o motivo. Não gasta crédito de reposição.`}
              />
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[14px] text-muted-foreground">Dá para marcar com exceção.</p>
                <Button size="lg" variant="secondary" onClick={() => { setExcecaoAberta(true); setMsg(null); }}>Marcar com exceção</Button>
              </div>
            ))}
            {avisoMarcar && excecaoAberta && <Alerta>{avisoMarcar}</Alerta>}
          </div>
        )}

        {tela === 'fila' && alunoPode && sitEsc.comoReposicao && saldoEsc && (
          <p className="px-1 text-[14px] leading-5 text-muted-foreground"><b className="font-semibold text-foreground">{textoDoSaldo(saldoEsc)}.</b> Entra na fila como reposição. O crédito só é gasto se a vaga abrir.</p>
        )}

        {naAula && cancelada && (
          <>
            <Alerta assunto="grave">
              {`${aula.canceladaPor?.nome || 'A equipe'} cancelou${quandoFoi(aula.atualizadoEm) ? ` em ${quandoFoi(aula.atualizadoEm)}` : ''}.${aula.canceladaMotivo ? ` Motivo: ${comPonto(aula.canceladaMotivo)}` : ''}`}
            </Alerta>
            <section aria-label="Estavam marcados">
              <TituloDaParte conta={ganharam.length}>Estavam marcados</TituloDaParte>
              {/* A regra do saldoDeReposicao: o crédito cai se a semana fica completa com outras aulas. */}
              <p className="mt-1 text-[14px] leading-5 text-muted-foreground">Cada um ganha 1 crédito da academia, que só fica se as outras aulas da semana não completarem as aulas do contrato. Ele não conta nas reposições do período.</p>
              {ganharam.length ? <Lista>{ganharam.map((r) => <Pessoa key={r.leadId} leadId={r.leadId} nome={r.nome || 'Aluno'} etiquetas={<Marcas r={r} />} />)}</Lista> : <Vazio>Ninguém estava marcado.</Vazio>}
            </section>
          </>
        )}

        {naAula && !cancelada && (
          <>
            {(listaDePresenca || confirmada) ? (
              <PresencaNaGaveta aula={aula} db={db} podeConfirmar={podeConfirmar} editando={listaDePresenca} onEditar={() => setPresencaAberta(true)} onFechar={passou && !confirmada ? null : () => setPresencaAberta(false)} />
            ) : (
              <section aria-label="Marcados">
                <TituloDaParte conta={marcados.length}>Na aula</TituloDaParte>
                {marcados.length ? (
                  <Lista>
                    {marcados.map((r) => {
                      const pergunta = podeMarcar && confirmando === r.leadId;
                      return (
                        <Pessoa
                          key={r.leadId} leadId={r.leadId} nome={r.nome || 'Aluno'} etiquetas={<Marcas r={r} />} nota={detalheDaReserva(r)}
                          ao={podeMarcar && !pergunta && (
                            <MenuDaFicha
                              gatilho={<Button size="icon-lg" variant="ghost" data-cancelar={r.leadId} aria-label={`Opções de ${r.nome || 'Aluno'}`}><Ellipsis /></Button>}
                              grupos={[{
                                itens: [
                                  podeReagendar && { id: 'reagendar', nome: 'Reagendar', Icone: CalendarClock, acao: () => { setMsg(null); setConfirmando(null); setReagendando(r); } },
                                  { id: 'cancelar', nome: 'Cancelar a aula', Icone: X, perigo: true, acao: () => { setMsg(null); setConfirmando(r.leadId); } },
                                ],
                              }]}
                            />
                          )}
                        >
                          {pergunta && (
                            <div role="group" aria-label={`Cancelar a aula de ${primeiroNome(r.nome)}`} className="flex flex-col gap-2">
                              <p className="text-[14px] leading-5"><b className="font-semibold">{`Cancelar a aula de ${primeiroNome(r.nome)}?`}</b>{r.origem === 'fixo' && ' O horário fixo continua nas outras semanas.'}</p>
                              {!avisoCancelar.noPrazo && <Alerta>{avisoCancelar.texto}</Alerta>}
                              <span className="flex gap-2">
                                <Button autoFocus variant="secondary" className="pointer-coarse:h-11" onClick={() => manter(r.leadId)}>Manter</Button>
                                <Button variant="destructive" className="pointer-coarse:h-11" aria-disabled={gravando || undefined} onClick={() => cancelar(r)}>{gravando ? 'Cancelando…' : 'Cancelar a aula'}</Button>
                              </span>
                            </div>
                          )}
                        </Pessoa>
                      );
                    })}
                  </Lista>
                ) : <Vazio>Ninguém marcado nesta aula.</Vazio>}
              </section>
            )}

            {(fila.length > 0 || (livres === 0 && !passou && !fechada)) && (
              <section aria-label="Fila de espera">
                <TituloDaParte conta={fila.length}>Na fila</TituloDaParte>
                {!passou && filaFecha && (
                  <p className="mt-1 text-[14px] leading-5 text-muted-foreground">
                    {filaAbre ? `Se uma vaga abrir até as ${horaDeBrasilia(filaFecha)}, o primeiro da fila que ainda couber entra sozinho.` : `A fila fechou às ${horaDeBrasilia(filaFecha)}. A vaga que abrir fica para quem marcar.`}
                  </p>
                )}
                {fila.length ? (
                  <Lista>
                    {filaComSituacao({ aula, contratos, planos, aulas, modalities }).map((e, i) => (
                      <Pessoa
                        key={e.leadId} leadId={e.leadId} nome={e.nome || 'Aluno'} apagada={e.cabe === false} antes={<span className="w-4 shrink-0 text-center text-[14px] font-semibold text-muted-foreground tabular-nums">{i + 1}</span>}
                        nota={e.cabe === true && quandoFoi(e.entrouEm) ? `Entrou em ${quandoFoi(e.entrouEm)}. ${e.texto}` : e.texto} corDaNota={e.cabe === true ? null : 'text-atencao-texto'}
                        ao={podeFila && <Button size="sm" variant="ghost" className="text-muted-foreground pointer-coarse:h-11" aria-label={`Tirar ${e.nome || 'Aluno'} da fila`} aria-disabled={gravando || undefined} onClick={() => tirarDaFila(e)}>Tirar</Button>}
                      />
                    ))}
                  </Lista>
                ) : <Vazio>Ninguém na fila.</Vazio>}
              </section>
            )}

            {naoOcupam.length > 0 && (
              <section aria-label="Não ocupam vaga">
                <TituloDaParte conta={naoOcupam.length}>Não ocupam vaga</TituloDaParte>
                <Lista>
                  {naoOcupam.map((r) => (
                    <Pessoa
                      key={r.leadId} leadId={r.leadId} nome={r.nome || 'Aluno'} nota={textoFora(r)}
                      etiquetas={<><Marcas r={r} /><Etiqueta assunto={r.fora === 'trancado' ? 'atencao' : 'grave'} className="h-5 gap-1 px-2">{r.fora === 'trancado' ? <><Lock aria-hidden="true" className="size-3" />Trancado</> : venceuEm(r.leadId) ? 'Contrato vencido' : 'Sem contrato'}</Etiqueta></>}
                    />
                  ))}
                </Lista>
              </section>
            )}

            {cancelados.length > 0 && (
              <section aria-label="Cancelados">
                <TituloDaParte conta={cancelados.length}>Cancelados</TituloDaParte>
                <Lista>{cancelados.map((r, i) => <Pessoa key={`${r.leadId}_${i}`} leadId={r.leadId} nome={r.nome || 'Aluno'} etiquetas={<Marcas r={r} />} nota={quandoCancelou(r)} />)}</Lista>
              </section>
            )}
          </>
        )}
      </div>

      {reagendando && (
        <ReagendarAula
          aula={aula} pessoa={reagendando} modalidade={modalidade} assunto={assunto} nomeNaFila={(id) => fila.find((e) => e.leadId === id)?.nome}
          onFeito={reagendou} onFechar={() => setReagendando(null)}
        />
      )}

      {cancelandoAula && (
        <JanelaDoMotivo
          titulo="Cancelar esta aula?" sub={`${modalidade}, ${diaNome.toLowerCase()}, ${ddmm(aula.dia)} às ${aula.inicio}`} exemplo="Por exemplo: professora doente" manter="Manter a aula" botao="Cancelar a aula"
          texto={[
            'Vale para toda a turma.',
            marcados.length === 0 ? 'Ninguém está marcado.' : `${marcados.length === 1 ? 'O aluno marcado ganha' : `Os ${marcados.length} marcados ganham`} 1 crédito da academia, que não conta nas reposições do período.`,
            fila.length > 0 && (fila.length === 1 ? 'O 1 da fila sai dela.' : `Os ${fila.length} da fila saem dela.`),
          ].filter(Boolean).join(' ')}
          gravando={gravando} erro={msg?.erro ? msg.texto : ''} onConfirmar={cancelarEstaAula} onFechar={() => { setCancelandoAula(false); setMsg(null); }}
        />
      )}
    </Gaveta>
  );
}
