import { useEffect, useRef, useState } from 'react';
import { FileSignature } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { useAssinaturasDoContrato } from '../../../hooks/useAssinaturasDoContrato.js';
import { chamarAssinatura } from '../../../hooks/useAssinatura.js';
import { appId, CONTRATO_MODELOS_PATH } from '../../../lib/firebase.js';
import { origemDosLinks } from '../../../lib/produto.js';
import { enderecoDaAcademia } from '../../../lib/tenantSlug.js';
import { stronizapHref } from '../../../lib/guardian.js';
import { shortContractId } from '../../../lib/contractsTab.js';
import {
  contratoMudouDesde, linhasDosEnvios, linkDaAssinatura, quandoAssinou, textoDoEnvio, versaoParaReenviar,
} from '../../../lib/contratoModelos/assinatura.js';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { DocumentoContrato } from '../../../views/settings/modelosContrato/DocumentoContrato.jsx';
import { Aviso, Chave, Grupo, JanelaDaFicha, Linha } from '../../../views/ficha/JanelaDaFicha.jsx';
import { Button } from '../../gestao/button.jsx';
import { FolhaDaAssinatura } from './FolhaDaAssinatura.jsx';

// A janela Assinatura das opções do contrato, no visual da Gestão. Mostra o
// registro do assinado (quem, CPF, quando, o desenho), com "Ver o contrato" e
// "Salvar em PDF"; o envio que espera (por onde foi, se abriu, até quando vale
// e a trava), e Reenviar. Quando o modelo ganhou versão nova, o Reenviar manda
// a nova, e quem assinou fica com a versão dele até assinar outra. Tudo lido
// de stronix_assinaturas, que só o servidor grava.
const fmtDia = (ms) => (ms ? new Date(ms).toLocaleDateString('pt-BR') : '');
const quando = (ms) => (ms ? quandoAssinou(new Date(ms).toISOString()) : '');
const CANAIS = [['zap', 'WhatsApp', 'Pelo Stronizap'], ['email', 'E-mail', null]];
const BOTAO = 'h-11';

function Assinado({ linha, verAberto, onVer, onImprimir }) {
  const a = linha.assinatura;
  return (
    <>
      <Grupo>
        <Linha nome="Assinou em">{quando(a.em)}</Linha>
        <Linha nome="Quem assinou" nota={a.papel === 'responsavel' ? 'Responsável' : null}>{a.nome}</Linha>
        <Linha nome="CPF">{a.cpfFinal}</Linha>
        <Linha nome="Texto">{linha.versao ? `Versão ${linha.versao}` : linha.codigo}</Linha>
        {a.aparelho && <Linha nome="Aparelho"><span className="block max-w-[220px] truncate" title={a.aparelho}>{a.aparelho}</span></Linha>}
      </Grupo>
      {a.desenho && <img src={a.desenho} alt={`Assinatura de ${a.nome}`} className="h-20 w-full rounded-2xl bg-white object-contain p-3 ring-1 ring-border" />}
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" size="lg" variant="secondary" className={BOTAO} aria-expanded={verAberto} onClick={onVer}>{verAberto ? 'Esconder' : 'Ver o contrato'}</Button>
        <Button type="button" size="lg" variant="secondary" className={BOTAO} onClick={onImprimir}>Salvar em PDF</Button>
      </div>
      {verAberto && <DocumentoContrato blocos={linha.blocos} className="px-5 py-6" />}
    </>
  );
}

function Esperando({ linha, link }) {
  const toast = useToast();
  const copiar = async () => {
    try { await navigator.clipboard.writeText(link); toast.success('Link copiado.'); } catch { toast.error('Não deu para copiar o link.'); }
  };
  const zap = linha.canais.find((c) => c.canal === 'zap');
  const href = zap?.para ? stronizapHref(zap.para, linha.mensagem || link) : null;
  const venceu = linha.situacao === 'vencido';
  return (
    <>
      <Grupo titulo="Envio">
        <Linha nome="Mandado em" nota={linha.enviadoPorNome ? `Por ${linha.enviadoPorNome}` : null}>{quando(linha.enviadoEm) || 'Agora'}</Linha>
        {linha.canais.map((c) => <Linha key={c.canal} nome={c.nome} nota={c.para}>{c.situacao}</Linha>)}
        <Linha nome="Link" nota={linha.abertoEm ? `Aberto em ${quando(linha.abertoEm)}` : 'Ainda não foi aberto'}>
          <span className={venceu ? 'font-semibold text-atencao-texto' : ''}>{venceu ? 'Venceu' : 'Vale até'} {venceu ? 'em ' : ''}{fmtDia(linha.expiraEm)}</span>
        </Linha>
        {linha.versao ? <Linha nome="Texto">Versão {linha.versao}</Linha> : null}
      </Grupo>
      {linha.bloqueiaEm && (
        <Aviso assunto={linha.bloqueado ? 'grave' : undefined} titulo={linha.bloqueado ? `Em Clientes bloqueados desde ${fmtDia(linha.bloqueiaEm)}` : `Sem assinar, bloqueia em ${fmtDia(linha.bloqueiaEm)}`}>
          {linha.bloqueado ? 'Sai da lista quando o contrato for assinado.' : 'O cliente entra em Clientes bloqueados nesse dia.'}
        </Aviso>
      )}
      {linha.situacao === 'aguardando' && (
        <div className="flex flex-wrap gap-2 *:flex-1">
          <Button type="button" size="lg" variant="secondary" className={BOTAO} onClick={copiar}>Copiar o link</Button>
          {href && <Button asChild size="lg" variant="secondary" className={BOTAO}><a href={href} target="_blank" rel="noopener noreferrer">Abrir no Stronizap</a></Button>}
        </div>
      )}
    </>
  );
}

// A versão publicada do modelo de agora, lida uma vez com a janela aberta.
function useVersaoDoModelo(db, modeloId) {
  const [lido, setLido] = useState({ id: null, versao: null });
  useEffect(() => {
    if (!db || !modeloId) return undefined;
    let cancelado = false;
    getDoc(doc(db, 'artifacts', appId, 'public', 'data', CONTRATO_MODELOS_PATH, modeloId))
      .then((snap) => { if (!cancelado) setLido({ id: modeloId, versao: snap.exists() && snap.data()?.arquivado !== true ? Number(snap.data()?.versao) || null : null }); })
      .catch(() => { if (!cancelado) setLido({ id: modeloId, versao: null }); });
    return () => { cancelado = true; };
  }, [db, modeloId]);
  return lido.id === modeloId ? lido.versao : null;
}

export function AssinaturaDialog({ db, appUser, contrato, modeloId = null, temModelo = false, podeMandar = false, onClose }) {
  const versaoDoModelo = useVersaoDoModelo(db, modeloId);
  const toast = useToast();
  const { docs, erro } = useAssinaturasDoContrato({ db, contratoId: contrato?.id });
  const [verAberto, setVerAberto] = useState(false);
  const [imprimindo, setImprimindo] = useState(null);
  const [enviando, setEnviando] = useState(false);
  // Dois cliques antes de a tela redesenhar mandariam dois links, e o
  // primeiro morreria na hora: a trava é uma ref, que muda no mesmo clique.
  const enviandoRef = useRef(false);
  const [falha, setFalha] = useState('');
  const [manual, setManual] = useState(null);
  const linhas = docs ? linhasDosEnvios(docs, Date.now()) : null;
  const resumo = contrato?.assinatura || {};
  const assinada = linhas?.find((l) => l.id === resumo.assinadoId && l.assinatura) || linhas?.find((l) => l.assinatura) || null;
  const ultima = linhas?.find((l) => l.id === resumo.ultimoId) || linhas?.[0] || null;
  const esperando = ultima && ultima.id !== assinada?.id && (ultima.situacao === 'aguardando' || ultima.situacao === 'vencido') ? ultima : null;
  const anteriores = (linhas || []).filter((l) => l.id !== assinada?.id && l.id !== esperando?.id);
  // O Corrigir mudou plano, valor, início ou adicionais depois do envio: o
  // link que espera não abre mais, e a assinatura que vale é do texto antigo.
  const mudou = contratoMudouDesde(resumo, contrato);
  const novaVersao = versaoParaReenviar({ versaoDoModelo, assinadaVersao: resumo.assinadaVersao, ultimaVersao: resumo.ultimaVersao });
  const padrao = { email: true, zap: true };
  if (ultima?.canais?.length) { padrao.email = ultima.canais.some((c) => c.canal === 'email'); padrao.zap = ultima.canais.some((c) => c.canal === 'zap'); }
  const [canais, setCanais] = useState(null);
  const canaisAgora = canais ?? padrao;
  const link = (l) => linkDaAssinatura(origemDosLinks(appUser?.tenantModules, window.location.origin), enderecoDaAcademia(appId), l.id);

  const mandar = async () => {
    if (enviandoRef.current) return;
    enviandoRef.current = true;
    setEnviando(true);
    setFalha('');
    setManual(null);
    try {
      const r = await chamarAssinatura('assinatura-enviar', { contratoId: contrato.id, canais: canaisAgora });
      const aviso = textoDoEnvio(r);
      if (aviso.tom === 'ok') toast.success(aviso.texto); else toast.warning(aviso.texto);
      if (r.zapManual) setManual(r.zapManual);
    } catch (e) {
      setFalha(e.code === 'faltam_dados' ? `${e.message} Complete na aba Cadastro e mande de novo.` : e.message);
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  const podeReenviar = podeMandar && temModelo && contrato?.status !== 'cancelado' && Boolean(linhas);
  const jaFoi = Boolean(esperando || assinada);
  const titulo = esperando ? 'Esperando a assinatura' : assinada ? 'Contrato assinado' : 'Assinatura do contrato';

  return (
    <JanelaDaFicha
      titulo={titulo}
      sub={`${contrato?.planName || 'Contrato'}, ${shortContractId(contrato?.id || '')}`}
      assunto={esperando || mudou ? 'atencao' : assinada ? 'tranquilo' : 'azul'}
      Icone={FileSignature}
      botao={podeReenviar ? (jaFoi ? 'Reenviar' : 'Mandar para assinar') : null}
      falta={podeReenviar && !canaisAgora.email && !canaisAgora.zap ? 'Escolha por onde mandar.' : ''}
      salvando={enviando}
      salvandoTexto="Mandando…"
      voltar="Fechar"
      erro={falha || (erro ? 'Não deu para ler as assinaturas. Recarregue a página.' : '')}
      acima
      onConfirmar={mandar}
      onFechar={onClose}
    >
      {!erro && !linhas && <p role="status" className="text-[15px] text-muted-foreground">Lendo…</p>}
      {linhas && !linhas.length && (
        <p className="text-[15px] leading-6 text-muted-foreground">
          {temModelo ? 'Este contrato ainda não foi mandado para assinar.' : 'O contrato vendido não tem texto para assinar. Escolha um em Configurações, em Planos.'}
        </p>
      )}
      {mudou && (
        <Aviso titulo="O contrato mudou depois do envio">
          {esperando ? 'O link mandado tem o texto antigo e não abre mais.' : 'A assinatura que existe é do texto antigo.'} Reenvie para assinar o texto novo.
        </Aviso>
      )}
      {novaVersao && jaFoi && (
        <Aviso assunto="azul" titulo={`O texto tem a versão ${novaVersao}`}>
          {assinada ? `Vale a versão ${assinada.versao}, assinada, até o aluno assinar a nova.` : 'O envio que espera é de uma versão anterior.'} O Reenviar já manda a nova.
        </Aviso>
      )}
      {manual && (
        <Aviso titulo="O WhatsApp não foi sozinho">
          Mande pela conversa.{' '}
          <Button asChild variant="link" className="h-auto p-0 pointer-coarse:min-h-11"><a href={stronizapHref(manual.telefone, manual.texto)} target="_blank" rel="noopener noreferrer">Abrir no Stronizap</a></Button>
        </Aviso>
      )}
      {esperando && <Esperando linha={esperando} link={link(esperando)} />}
      {assinada && <Assinado linha={assinada} verAberto={verAberto} onVer={() => setVerAberto((v) => !v)} onImprimir={() => setImprimindo(assinada)} />}
      {podeReenviar && (
        <Grupo titulo={jaFoi ? 'Reenviar por' : 'Mandar por'} falta={!canaisAgora.email && !canaisAgora.zap}>
          {CANAIS.map(([id, nome, nota]) => <Chave key={id} nome={nome} nota={nota} ligada={canaisAgora[id]} onMudar={(v) => { setFalha(''); setCanais({ ...canaisAgora, [id]: v }); }} />)}
        </Grupo>
      )}
      {anteriores.length > 0 && (
        <Grupo titulo="Envios anteriores">
          {anteriores.map((l) => <Linha key={l.id} nome={fmtDia(l.enviadoEm)} nota={l.versao ? `Versão ${l.versao}` : l.codigo}>{l.rotulo}</Linha>)}
        </Grupo>
      )}
      {imprimindo && <FolhaDaAssinatura linha={imprimindo} onFim={() => setImprimindo(null)} />}
    </JanelaDaFicha>
  );
}
