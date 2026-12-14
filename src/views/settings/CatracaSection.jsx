import { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { BellRing, Camera, Copy, DoorOpen, KeyRound, Monitor } from 'lucide-react';
import { appId, auth, CATRACA_VINCULOS_PATH } from '../../lib/firebase.js';
import { cn } from '../../lib/utils.js';
import { normalize } from '../../lib/globalSearch.js';
import { hojeEmBrasilia } from '../../lib/faltosos/dias.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import { SettingsPanel, SettingsSectionHeader } from '../../components/ui/SettingsCard.jsx';
import { Switch } from '../../components/ui/switch.jsx';
import { PanelNote, SettingsBtn } from './settingsBits.jsx';
import { ESTADO_CATRACA, ESTADO_CATRACA_TEXTO, catracaEstado, contagemDoDia, funcionamentoDe } from '../../lib/catracaIntegration.js';
import { AVISO_DIAS_MAX, AVISO_NOME, TIPOS_DE_AVISO, avisosDe } from '../../lib/catracaAvisos.js';

// A integração com a catraca da Next Fit (spec
// docs/superpowers/specs/2026-11-30-catraca-presencas-e-fotos-design.md): o
// gestor gera aqui a chave do programa que lê o log da catraca, vê se ele está
// mandando as passagens, ajusta o horário de funcionamento e liga à mão quem
// ficou sem vínculo. O estado vem de tenants/{id} e da lista de vínculos; toda
// escrita passa pelo /api/zap, com o Admin SDK do outro lado.
//
// A chave em claro só existe no navegador entre o "Gerar" e o gestor sair da
// tela. O servidor guarda só o hash.

const TOM = {
  [ESTADO_CATRACA.SEM_CHAVE]: 'bg-amber-500',
  [ESTADO_CATRACA.REVOGADA]: 'bg-rose-500',
  [ESTADO_CATRACA.AGUARDANDO]: 'bg-amber-500',
  [ESTADO_CATRACA.CONECTADA]: 'bg-emerald-500',
  [ESTADO_CATRACA.SEM_SINAL]: 'bg-rose-500',
  [ESTADO_CATRACA.FORMATO]: 'bg-rose-500',
};
const TOM_TEXTO = {
  [ESTADO_CATRACA.SEM_CHAVE]: 'text-amber-600 dark:text-amber-400',
  [ESTADO_CATRACA.REVOGADA]: 'text-rose-600 dark:text-rose-400',
  [ESTADO_CATRACA.AGUARDANDO]: 'text-amber-600 dark:text-amber-400',
  [ESTADO_CATRACA.CONECTADA]: 'text-emerald-600 dark:text-emerald-400',
  [ESTADO_CATRACA.SEM_SINAL]: 'text-rose-600 dark:text-rose-400',
  [ESTADO_CATRACA.FORMATO]: 'text-rose-600 dark:text-rose-400',
};
const DIAS = [['Seg', 1], ['Ter', 2], ['Qua', 3], ['Qui', 4], ['Sex', 5], ['Sáb', 6], ['Dom', 0]];

const paraData = (v) => (v?.toDate ? v.toDate() : v instanceof Date ? v : null);
const quando = (v) => {
  const d = paraData(v);
  return d ? d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Nenhuma ainda';
};

function LinhaSemVinculo({ cliente, leads, ocupado, onLigar }) {
  const [busca, setBusca] = useState('');
  const termo = normalize(busca).trim();
  const achados = useMemo(
    () => (termo.length < 2 ? [] : leads.filter((l) => normalize(l.name || '').includes(termo)).slice(0, 5)),
    [termo, leads],
  );
  const nome = cliente.nome || `Cliente ${cliente.id}`;
  return (
    <li className="flex flex-col gap-2 px-5 py-3 border-t border-border first:border-t-0">
      <div className="min-w-0">
        <p className="text-[13px] font-semibold truncate">{nome}</p>
        <p className="text-[11.5px] text-muted-foreground num">
          Código {cliente.id}.{cliente.conflito ? ' Mais de um aluno combina.' : ''}
        </p>
      </div>
      <input
        type="search"
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        placeholder="Buscar o aluno pelo nome"
        aria-label={`Buscar o aluno de ${nome}`}
        className="h-9 rounded-[10px] border border-border bg-background px-3 text-[13px] focus-visible:outline-none focus-visible:anel-foco"
      />
      {achados.length > 0 && (
        <ul className="flex flex-col gap-1">
          {achados.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] truncate">{l.name}</span>
              <SettingsBtn size={34} aria-label={`Ligar a ${l.name}`} disabled={ocupado} onClick={() => onLigar(Number(cliente.id), l.id)}>Ligar</SettingsBtn>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

// O que cada aviso faz, dito na tela. O dos dias só existe no vencido e na parcela.
const AVISO_AJUDA = {
  vencido: 'Avisa quando o contrato passou do fim.',
  trancado: 'Avisa quando o contrato está trancado.',
  semContrato: 'Avisa quem não tem contrato valendo: cancelado, que ainda não começou ou sem nenhum.',
  parcela: 'Avisa quando tem parcela em aberto vencida.',
};
const AVISO_DIAS_TEXTO = { vencido: 'dias depois do fim', parcela: 'dias de atraso' };
const MODO_TEXTO = { recepcao: 'Recepção, com a catraca', impressao: 'Só impressão de treinos' };

function Aparelhos({ chamar, executar, ocupado, agora }) {
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState(false);
  const [vez, setVez] = useState(0);
  useEffect(() => {
    let vivo = true;
    chamar('catraca-aparelhos')
      .then((d) => { if (vivo) { setLista(d.aparelhos || []); setErro(false); } })
      .catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
    // chamar muda a cada render; a lista só precisa ser relida quando `vez` anda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vez]);

  const desligar = (a) => {
    if (!window.confirm(`Desligar "${a.nome}"?\n\nO programa desse computador para de receber os alunos e de enviar as liberações até ser ligado de novo com o login de um gestor.`)) return undefined;
    return executar(async () => {
      await chamar('catraca-aparelho-desligar', { aparelhoId: a.id });
      setVez((v) => v + 1);
    }, 'Computador desligado.', 'Não foi possível desligar o computador.');
  };

  if (erro) return <p role="alert" className="px-5 pb-5 text-[12.5px] text-rose-600 dark:text-rose-400">Não deu para ler os computadores. Recarregue a página.</p>;
  if (!lista) return <p className="px-5 pb-5 text-[12.5px] text-muted-foreground">Carregando os computadores…</p>;
  if (!lista.length) {
    return (
      <p className="px-5 pb-5 text-[12.5px] text-muted-foreground">
        Nenhum ainda. Instale o STRONIX Catraca no computador e entre com o login de um gestor na primeira tela.
      </p>
    );
  }
  return (
    <ul className="pb-2">
      {lista.map((a) => {
        const visto = a.vistoEm ? new Date(a.vistoEm) : null;
        const recente = visto && agora - visto < 15 * 60000;
        return (
          <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-3 border-t border-border first:border-t-0">
            <div className="min-w-0">
              <p className={cn('text-[13px] font-semibold truncate', a.revogado && 'text-muted-foreground line-through')}>{a.nome}</p>
              <p className="text-[11.5px] text-muted-foreground">
                {MODO_TEXTO[a.modo] || a.modo}
                {' · '}
                {a.revogado ? 'Desligado' : visto ? `${recente ? 'Ligado agora' : 'Visto em'} ${recente ? '' : quando(visto)}`.trim() : 'Ainda não falou com o servidor'}
                {a.versao ? ` · versão ${a.versao}` : ''}
              </p>
            </div>
            {!a.revogado && (
              <SettingsBtn kind="danger" size={34} disabled={ocupado} onClick={() => desligar(a)} aria-label={`Desligar ${a.nome}`}>Desligar</SettingsBtn>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function CatracaSection({ db, appUser, leads = [], listenersActive = true }) {
  const toast = useToast();
  const tenantId = appUser?.tenantId;

  const [integracao, setIntegracao] = useState(null);
  const [lido, setLido] = useState(false);
  // A leitura falhou: o estado da chave é desconhecido. Sem isso a tela diria
  // "Sem chave" e ofereceria gerar uma, derrubando a que o programa usa.
  const [falhou, setFalhou] = useState(false);
  const [semVinculo, setSemVinculo] = useState([]);
  // A leitura da lista falhou: sem isso a tela diria que ninguém ficou sem vínculo.
  const [falhouLista, setFalhouLista] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [novaChave, setNovaChave] = useState('');
  const [agora, setAgora] = useState(() => new Date());
  const [rascunho, setRascunho] = useState(null);
  const [rascunhoAvisos, setRascunhoAvisos] = useState(null);

  useEffect(() => {
    const id = setInterval(() => setAgora(new Date()), 60000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!db || !tenantId || !listenersActive) return undefined;
    return onSnapshot(
      doc(db, 'tenants', tenantId),
      (snap) => {
        setIntegracao(snap.exists() ? snap.data()?.integrations?.catraca || null : null);
        setFalhou(false);
        setLido(true);
      },
      (err) => { console.error('catraca integration', err); setFalhou(true); setLido(true); },
    );
  }, [db, tenantId, listenersActive]);

  useEffect(() => {
    if (!db || !listenersActive) return undefined;
    return onSnapshot(
      query(collection(db, 'artifacts', appId, 'public', 'data', CATRACA_VINCULOS_PATH), where('semVinculo', '==', true)),
      (snap) => { setSemVinculo(snap.docs.map((d) => ({ id: d.id, ...d.data() }))); setFalhouLista(false); },
      (err) => { console.error('catraca vinculos', err); setFalhouLista(true); },
    );
  }, [db, listenersActive]);

  const estado = catracaEstado(integracao, agora);
  const contagem = contagemDoDia(integracao, hojeEmBrasilia(agora));
  const funcionamento = rascunho ?? funcionamentoDe(integracao);
  const avisos = rascunhoAvisos ?? avisosDe(integracao);

  const chamar = async (acao, corpo = {}) => {
    const res = await fetch('/api/zap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await auth.currentUser.getIdToken()}` },
      body: JSON.stringify({ action: acao, ...corpo }),
    });
    const dados = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(dados?.message || dados?.error || 'Não foi possível falar com a integração.');
    return dados;
  };

  const executar = async (fazer, sucesso, falha) => {
    setOcupado(true);
    try {
      await fazer();
      if (sucesso) toast.success(sucesso);
    } catch (err) {
      console.error(err);
      toast.error(err.message || falha);
    } finally {
      setOcupado(false);
    }
  };

  const gerar = () => {
    // Gerar a primeira chave é inofensivo. Gerar quando já existe uma derruba a
    // que o programa usa, então a segunda vez em diante pede confirmação.
    if (integracao?.keyHash && !window.confirm(
      'Gerar uma chave nova?\n\nA chave atual para de funcionar na hora, e o programa da catraca para de enviar até alguém colar a nova no config.json.',
    )) return undefined;
    return executar(async () => {
      const dados = await chamar('catraca-generate');
      setNovaChave(dados.key);
    }, 'Chave gerada. Copie agora, porque ela não aparece de novo.', 'Não foi possível gerar a chave.');
  };

  const revogar = () => {
    if (!window.confirm('Revogar a chave da catraca?\n\nO programa para de enviar as passagens até você gerar uma chave nova.')) return undefined;
    return executar(async () => {
      await chamar('catraca-revoke');
      setNovaChave('');
    }, 'Chave revogada.', 'Não foi possível revogar a chave.');
  };

  const salvarHorario = () => executar(async () => {
    await chamar('catraca-config', { funcionamento });
    setRascunho(null);
  }, 'Horário salvo.', 'Não foi possível salvar o horário.');

  const salvarAvisos = () => executar(async () => {
    await chamar('catraca-config', { avisos });
    setRascunhoAvisos(null);
  }, 'Avisos salvos.', 'Não foi possível salvar os avisos.');

  const mudarAviso = (tipo, campo, valor) => setRascunhoAvisos({ ...avisos, [tipo]: { ...avisos[tipo], [campo]: valor } });

  const ligar = (idCliente, leadId) => executar(
    () => chamar('catraca-vincular', { idCliente, leadId }),
    'Cliente ligado ao aluno.',
    'Não foi possível ligar o cliente.',
  );

  const usarFotoFacial = integracao?.usarFotoFacial !== false;

  const alternarFotoFacial = (ligado) => executar(
    () => chamar('catraca-config', { usarFotoFacial: ligado }),
    ligado ? 'Foto do cadastro facial ligada.' : 'Foto do cadastro facial desligada.',
    'Não foi possível mudar a foto do cadastro facial.',
  );

  const removerFaciais = () => {
    if (!window.confirm(
      'Remover as fotos que vieram do cadastro facial?\n\nElas saem da ficha dos alunos, e a foto do cadastro facial fica desligada. As fotos de perfil da Next Fit e as postas à mão continuam.',
    )) return undefined;
    return executar(async () => {
      const { removidas } = await chamar('catraca-remover-fotos-faciais');
      toast.success(removidas === 1 ? '1 foto removida.' : `${removidas} fotos removidas.`);
    }, null, 'Não foi possível remover as fotos.');
  };

  const copiar = async (texto, mensagem) => {
    try { await navigator.clipboard.writeText(texto); toast.success(mensagem); } catch { toast.info('Copie manualmente.'); }
  };

  const alternarDia = (dia) => {
    const dias = funcionamento.dias.includes(dia) ? funcionamento.dias.filter((d) => d !== dia) : [...funcionamento.dias, dia];
    setRascunho({ ...funcionamento, dias: dias.sort((a, b) => a - b) });
  };

  if (!lido) return <div className="text-center text-[13px] text-muted-foreground py-12">Carregando a catraca…</div>;
  if (falhou) {
    return (
      <div className="flex flex-col gap-5">
        <SettingsSectionHeader title="Catraca" hint="Não deu para ler o estado da integração." />
        <p role="alert" className="text-[13px] text-muted-foreground">
          Recarregue a página para ver a chave. Enquanto isso, nada foi mudado na integração.
        </p>
      </div>
    );
  }

  const temChave = Boolean(integracao?.keyHash) && !integracao?.revokedAt;
  const mudouHorario = rascunho !== null;
  const horarioValido = funcionamento.dias.length > 0;
  const mudouAvisos = rascunhoAvisos !== null;
  const avisosValidos = TIPOS_DE_AVISO.every((t) => !('dias' in avisos[t]) || (Number.isInteger(avisos[t].dias) && avisos[t].dias >= 0 && avisos[t].dias <= AVISO_DIAS_MAX));

  return (
    <div className="flex flex-col gap-5">
      <SettingsSectionHeader
        title="Catraca"
        hint="O programa que roda no computador da catraca lê o log do Controle de acesso da Next Fit e manda as passagens para cá. A presença do aluno entra na hora."
      />

      <SettingsPanel icon={<DoorOpen size={16} />} title="Situação" hint="O programa avisa a cada 5 minutos que está funcionando.">
        <div className="px-5 pb-5 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <span className={cn('size-[7px] rounded-full shrink-0', TOM[estado])} />
            <span className={cn('text-[12.5px] font-semibold', TOM_TEXTO[estado])}>{ESTADO_CATRACA_TEXTO[estado]}</span>
          </div>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-[12.5px]">
            <div><dt className="text-muted-foreground">Último sinal do programa</dt><dd className="font-semibold">{quando(integracao?.lastSeenAt)}</dd></div>
            <div><dt className="text-muted-foreground">Última passagem recebida</dt><dd className="font-semibold">{quando(integracao?.lastPassAt)}</dd></div>
            <div><dt className="text-muted-foreground">Versão do programa</dt><dd className="font-semibold">{integracao?.version || 'Nenhuma ainda'}</dd></div>
            <div>
              <dt className="text-muted-foreground">Hoje</dt>
              <dd className="font-semibold">{contagem.pessoas} pessoas, {contagem.semVinculo} sem vínculo</dd>
            </div>
          </dl>
          {estado === ESTADO_CATRACA.FORMATO && (
            <p role="alert" className="text-[12.5px] text-rose-600 dark:text-rose-400">
              O programa leu {integracao?.unparsed ?? 0} blocos do log que não entendeu. Pode ter sido uma atualização da Next Fit.
            </p>
          )}
        </div>
      </SettingsPanel>

      <SettingsPanel
        icon={<KeyRound size={16} />}
        title="Chave do programa"
        hint="O programa guarda esta chave no config.json e a manda em cada pedido."
        action={temChave ? <SettingsBtn kind="danger" size={36} onClick={revogar} disabled={ocupado}>Revogar</SettingsBtn> : null}
      >
        <div className="px-5 pb-5 flex flex-col gap-4">
          {temChave && integracao?.keyPrefix && (
            <span className="text-[12px] text-muted-foreground num">Chave atual: {integracao.keyPrefix}…</span>
          )}
          {!novaChave && (
            <div>
              <SettingsBtn kind="primary" size={38} icon={<KeyRound size={14} />} onClick={gerar} disabled={ocupado}>
                {temChave ? 'Gerar nova chave' : 'Gerar chave'}
              </SettingsBtn>
            </div>
          )}
          {novaChave && (
            <div className="flex flex-col gap-2.5 p-3.5 rounded-[12px] bg-muted/60 border border-border">
              <div className="flex items-center gap-2">
                <code className="flex-1 text-[12.5px] num truncate select-all">{novaChave}</code>
                <SettingsBtn size={34} icon={<Copy size={13} />} onClick={() => copiar(novaChave, 'Chave copiada!')}>Copiar</SettingsBtn>
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11.5px] font-semibold text-amber-600 dark:text-amber-400">Copie agora. Ela não será mostrada de novo.</p>
                <button type="button" onClick={() => setNovaChave('')} className="text-[11.5px] font-semibold text-muted-foreground hover:text-foreground shrink-0 rounded focus-visible:outline-none focus-visible:anel-foco">
                  Já copiei
                </button>
              </div>
            </div>
          )}
        </div>
        <PanelNote>
          A chave nunca fica salva aqui em texto puro, só um hash. Se você revogar ou perder a chave, gere uma nova e cole no config.json do programa.
        </PanelNote>
      </SettingsPanel>

      <SettingsPanel
        title="Horário de funcionamento"
        hint="O aviso de sem sinal só vale dentro deste horário, nos dias marcados. Fora dele, o silêncio do programa não é problema."
      >
        <div className="px-5 pb-5 flex flex-col gap-4">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Dias de funcionamento">
            {DIAS.map(([rotulo, dia]) => {
              const ligado = funcionamento.dias.includes(dia);
              return (
                <button
                  key={dia}
                  type="button"
                  aria-pressed={ligado}
                  onClick={() => alternarDia(dia)}
                  className={cn(
                    'h-8 px-3 rounded-full text-[12.5px] font-semibold border transition focus-visible:outline-none focus-visible:anel-foco focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                    ligado ? 'bg-brand-600 text-white border-brand-600' : 'border-border text-muted-foreground hover:bg-muted',
                  )}
                >
                  {rotulo}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-3 text-[12.5px]">
            <label className="flex items-center gap-2">
              Das
              <input type="time" value={funcionamento.de} onChange={(e) => setRascunho({ ...funcionamento, de: e.target.value })} className="h-9 rounded-[10px] border border-border bg-background px-2 focus-visible:outline-none focus-visible:anel-foco" />
            </label>
            <label className="flex items-center gap-2">
              às
              <input type="time" value={funcionamento.ate} onChange={(e) => setRascunho({ ...funcionamento, ate: e.target.value })} className="h-9 rounded-[10px] border border-border bg-background px-2 focus-visible:outline-none focus-visible:anel-foco" />
            </label>
          </div>
          <div>
            <SettingsBtn kind="primary" size={36} onClick={salvarHorario} disabled={ocupado || !mudouHorario || !horarioValido}>Salvar horário</SettingsBtn>
          </div>
        </div>
      </SettingsPanel>

      <SettingsPanel
        icon={<Monitor size={16} />}
        title="Computadores com o STRONIX Catraca"
        hint="Cada computador entra uma vez com o login de um gestor e ganha a própria chave, que nunca aparece. O da recepção mostra quem passa e libera à mão; o dos professores só imprime treinos."
      >
        <Aparelhos chamar={chamar} executar={executar} ocupado={ocupado} agora={agora} />
      </SettingsPanel>

      <SettingsPanel
        icon={<BellRing size={16} />}
        title="Avisos na recepção"
        hint="Quando um aluno com um destes casos passa, a tela da recepção mostra o aviso. Por enquanto quem barra ou libera a entrada continua sendo a Next Fit."
      >
        <div className="px-5 pb-5 flex flex-col gap-3">
          {TIPOS_DE_AVISO.map((tipo) => {
            const a = avisos[tipo];
            const id = `catraca-aviso-${tipo}`;
            return (
              <div key={tipo} className="flex items-start gap-3 text-[12.5px]">
                <Switch id={id} checked={a.ligado} onCheckedChange={(v) => mudarAviso(tipo, 'ligado', v)} disabled={ocupado} aria-describedby={`${id}-ajuda`} className="mt-0.5" />
                <span className="flex flex-col gap-1 min-w-0">
                  <label htmlFor={id} className="font-semibold">{AVISO_NOME[tipo]}</label>
                  <span id={`${id}-ajuda`} className="text-muted-foreground">{AVISO_AJUDA[tipo]}</span>
                  {'dias' in a && a.ligado && (
                    <label className="flex items-center gap-2 mt-1">
                      Só depois de
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={AVISO_DIAS_MAX}
                        value={Number.isInteger(a.dias) ? a.dias : ''}
                        onChange={(e) => mudarAviso(tipo, 'dias', e.target.value === '' ? null : Number(e.target.value))}
                        className="h-8 w-16 rounded-[10px] border border-border bg-background px-2 num focus-visible:outline-none focus-visible:anel-foco"
                      />
                      {AVISO_DIAS_TEXTO[tipo]}
                    </label>
                  )}
                </span>
              </div>
            );
          })}
          {!avisosValidos && (
            <p role="alert" className="text-[12px] text-rose-600 dark:text-rose-400">Os dias vão de 0 a {AVISO_DIAS_MAX}.</p>
          )}
          <div>
            <SettingsBtn kind="primary" size={36} onClick={salvarAvisos} disabled={ocupado || !mudouAvisos || !avisosValidos}>Salvar avisos</SettingsBtn>
          </div>
        </div>
      </SettingsPanel>

      <SettingsPanel
        icon={<Camera size={16} />}
        title="Fotos dos alunos"
        hint="O programa manda a foto de perfil que a Next Fit tem de cada aluno ligado. A foto posta à mão na ficha nunca é trocada."
      >
        <div className="px-5 pb-5 flex flex-col gap-4">
          <p className="text-[12.5px]">
            <span className="text-muted-foreground">Hoje: </span>
            <span className="font-semibold">{contagem.fotosGravadas} fotos gravadas, {contagem.fotosPuladas} puladas</span>
          </p>
          <div className="flex items-start gap-3 text-[12.5px]">
            <Switch
              id="catraca-foto-facial"
              checked={usarFotoFacial}
              onCheckedChange={alternarFotoFacial}
              disabled={ocupado}
              aria-describedby="catraca-foto-facial-ajuda"
              className="mt-0.5"
            />
            <span className="flex flex-col gap-1">
              <label htmlFor="catraca-foto-facial" className="font-semibold">Usar a foto do cadastro facial quando o aluno não tiver foto de perfil</label>
              <span id="catraca-foto-facial-ajuda" className="text-muted-foreground">
                É a mesma foto do reconhecimento na catraca. Desligar faz o programa parar de mandar essas fotos, mas não tira as que já entraram.
              </span>
            </span>
          </div>
          <div>
            <SettingsBtn kind="danger" size={36} onClick={removerFaciais} disabled={ocupado}>Remover as fotos do cadastro facial</SettingsBtn>
          </div>
        </div>
      </SettingsPanel>

      <SettingsPanel
        title="Clientes sem vínculo"
        hint="Clientes da Next Fit com contrato valendo que o Stronilead não conseguiu ligar a um aluno pelo CPF nem pelo nome. Ligue à mão."
      >
        {falhouLista ? (
          <p role="alert" className="px-5 pb-5 text-[12.5px] text-rose-600 dark:text-rose-400">
            Não deu para ler a lista de clientes sem vínculo. Recarregue a página.
          </p>
        ) : semVinculo.length === 0 ? (
          <p className="px-5 pb-5 text-[12.5px] text-muted-foreground">
            Quem estiver com contrato valendo e não tiver aluno aparece aqui depois que o programa enviar a lista de clientes.
          </p>
        ) : (
          <ul className="pb-2">
            {semVinculo.map((c) => <LinhaSemVinculo key={c.id} cliente={c} leads={leads} ocupado={ocupado} onLigar={ligar} />)}
          </ul>
        )}
      </SettingsPanel>
    </div>
  );
}

export { CatracaSection };
