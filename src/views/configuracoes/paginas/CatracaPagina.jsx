// Conexões → Catraca: se o programa está mandando as passagens, os computadores,
// os avisos da recepção, quem ficou sem ligação, o horário, as fotos e a chave
// do programa sem tela. Toda escrita passa pela api/zap.js (api/_catraca.js).
import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { cn } from '@/lib/utils';
import { Button } from '../../../components/gestao/button.jsx';
import { Input } from '../../../components/gestao/input.jsx';
import { Switch } from '../../../components/gestao/switch.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { useAbrir } from '../../../hooks/useAbrir.js';
import { useGravaNaHora } from '../../../hooks/useGravaNaHora.js';
import { chamarIntegracao, useIntegracao } from '../../../hooks/useIntegracao.js';
import { AVISO_DIAS_MAX, AVISO_NOME, TIPOS_DE_AVISO, avisosDe } from '../../../lib/catracaAvisos.js';
import { ESTADO_CATRACA, ESTADO_CATRACA_TEXTO, catracaEstado, contagemDoDia, funcionamentoDe } from '../../../lib/catracaIntegration.js';
import { hojeEmBrasilia } from '../../../lib/faltosos/dias.js';
import { appId, CATRACA_VINCULOS_PATH } from '../../../lib/firebase.js';
import { normalize } from '../../../lib/globalSearch.js';
import { useConfirmar } from '../confirmar.jsx';
import { CAMPO, FOCO } from '../estilos.js';
import { Bloco, CampoQueGrava, Gaveta, Linha, LinhaQueAbre } from '../pecas.jsx';
import { acoesDaChave, quando } from './conexoes.js';
import { ChaveDeConexao, EsperaDaLeitura, Situacao, Valor } from './conexoes.jsx';

const TOM = {
  [ESTADO_CATRACA.SEM_CHAVE]: 'espera',
  [ESTADO_CATRACA.REVOGADA]: 'ruim',
  [ESTADO_CATRACA.AGUARDANDO]: 'espera',
  [ESTADO_CATRACA.CONECTADA]: 'bom',
  [ESTADO_CATRACA.SEM_SINAL]: 'ruim',
  [ESTADO_CATRACA.FORMATO]: 'ruim',
};
const DIAS = [['S', 'Segunda', 1], ['T', 'Terça', 2], ['Q', 'Quarta', 3], ['Q', 'Quinta', 4], ['S', 'Sexta', 5], ['S', 'Sábado', 6], ['D', 'Domingo', 0]];
const AVISO_AJUDA = {
  vencido: 'Só depois destes dias do fim do contrato.',
  trancado: null,
  semContrato: 'Cancelado, que ainda não começou ou sem nenhum.',
  parcela: 'Só depois destes dias de atraso.',
};
const MODO = { recepcao: 'Recepção', impressao: 'Só impressão de treinos' };
const MOSTRA = 6;

function Computadores({ executar, ocupado, confirmar, agora }) {
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState(false);
  const [vez, setVez] = useState(0);
  useEffect(() => {
    let vivo = true;
    chamarIntegracao('catraca-aparelhos')
      .then((d) => { if (vivo) { setLista(d.aparelhos || []); setErro(false); } })
      .catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [vez]);

  const desligar = async (a) => {
    const sim = await confirmar({ titulo: `Desligar ${a.nome}?`, frase: 'O programa para de receber os alunos e de enviar as liberações. Para voltar, um gestor entra nele de novo.', botao: 'Desligar', grave: true });
    if (sim && await executar(() => chamarIntegracao('catraca-aparelho-desligar', { aparelhoId: a.id }), 'Computador desligado.')) setVez((v) => v + 1);
  };

  if (erro) return <p role="alert" className="mt-3 text-[15px] text-grave-texto">Não deu para ler os computadores. Recarregue a página.</p>;
  if (!lista) return <p role="status" className="mt-3 text-[15px] text-muted-foreground">Carregando…</p>;
  if (!lista.length) return <p className="mt-3 text-[15px] text-muted-foreground">Nenhum ainda. Instale o STRONIX Catraca e entre com o login de um gestor na primeira tela.</p>;
  return lista.map((a) => {
    const visto = a.vistoEm ? new Date(a.vistoEm) : null;
    const fala = a.revogado ? 'desligado' : !visto ? 'ainda não falou com o servidor' : agora - visto < 15 * 60000 ? 'ligado agora' : `visto em ${quando(visto)}`;
    return (
      <Linha key={a.id} nome={a.nome} ajuda={`${MODO[a.modo] || a.modo}, ${fala}${a.versao ? `, versão ${a.versao}` : ''}`} className={a.revogado ? 'opacity-55' : undefined}>
        {!a.revogado && <Button variant="ghost" size="lg" className="text-destructive" disabled={ocupado} aria-label={`Desligar ${a.nome}`} onClick={() => desligar(a)}>Desligar</Button>}
      </Linha>
    );
  });
}

function LigarAoAluno({ cliente, leads, ocupado, ligar }) {
  const [busca, setBusca] = useState('');
  const termo = normalize(busca).trim();
  const achados = useMemo(() => (termo.length < 2 ? [] : leads.filter((l) => normalize(l.name || '').includes(termo)).slice(0, 8)), [termo, leads]);
  return (
    <>
      <Input type="search" autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome do aluno na Gestão" aria-label={`Buscar o aluno de ${cliente.nome || `Cliente ${cliente.id}`}`} className="h-11 rounded-2xl text-[16px]" />
      <ul className="mt-3">
        {achados.map((l) => (
          <li key={l.id} className="flex min-h-[58px] items-center justify-between gap-3 border-b border-border last:border-b-0">
            <span className="min-w-0 truncate text-[16px]">{l.name}</span>
            <Button variant="secondary" size="lg" disabled={ocupado} aria-label={`Ligar a ${l.name}`} onClick={() => ligar(l.id)}>Ligar</Button>
          </li>
        ))}
      </ul>
      {termo.length >= 2 && !achados.length && <p role="status" className="mt-3 text-[15px] text-muted-foreground">Ninguém com esse nome.</p>}
    </>
  );
}

function SemLigacao({ db, ativa, leads, ocupado, executar }) {
  const [lista, setLista] = useState([]);
  const [falhou, setFalhou] = useState(false);
  const [todos, setTodos] = useState(false);
  const { aberto, abrir, fechar } = useAbrir();
  useEffect(() => {
    if (!db || !ativa) return undefined;
    return onSnapshot(
      query(collection(db, 'artifacts', appId, 'public', 'data', CATRACA_VINCULOS_PATH), where('semVinculo', '==', true)),
      (snap) => { setLista(snap.docs.map((d) => ({ id: d.id, ...d.data() }))); setFalhou(false); },
      (err) => { console.error('catraca vinculos', err); setFalhou(true); },
    );
  }, [db, ativa]);

  const nome = (c) => c.nome || `Cliente ${c.id}`;
  const ligar = async (leadId) => {
    if (await executar(() => chamarIntegracao('catraca-vincular', { idCliente: Number(aberto.id), leadId }), 'Ligado ao aluno.')) fechar();
  };
  return (
    <Bloco nome="Alunos sem ligação" ajuda="Passam na catraca e não ganham presença.">
      {falhou ? <p role="alert" className="mt-3 text-[15px] text-grave-texto">Não deu para ler a lista. Recarregue a página.</p>
        : !lista.length ? <p className="mt-3 text-[15px] text-muted-foreground">Ninguém agora.</p> : (
          <>
            <ul>
              {(todos ? lista : lista.slice(0, MOSTRA)).map((c) => (
                <LinhaQueAbre
                  key={c.id}
                  nome={nome(c)} sub={c.conflito ? 'Mais de um aluno combina' : `Código ${c.id} na Next Fit`}
                  valor="Ligar" onClick={() => abrir(c)}
                />
              ))}
            </ul>
            {!todos && lista.length > MOSTRA && <Button variant="ghost" size="lg" className="mt-2 -ml-3" onClick={() => setTodos(true)}>Mostrar os {lista.length}</Button>}
          </>
        )}
      <Gaveta aberta={Boolean(aberto?.aberta)} fechar={fechar} titulo={aberto ? nome(aberto) : ''} frase="Quem é essa pessoa aqui na Gestão?">
        {aberto && <LigarAoAluno key={aberto.vez} cliente={aberto} leads={leads} ocupado={ocupado} ligar={ligar} />}
      </Gaveta>
    </Bloco>
  );
}

function Horario({ gravado, gravar }) {
  const [horario, mudar] = useGravaNaHora(gravado, gravar);
  const trocarDia = (dia) => {
    const dias = horario.dias.includes(dia) ? horario.dias.filter((d) => d !== dia) : [...horario.dias, dia].sort((a, b) => a - b);
    if (dias.length) mudar({ ...horario, dias });
  };
  return (
    <Bloco nome="Horário da academia" ajuda="Fora dele, o programa em silêncio não vira aviso.">
      <div role="group" aria-label="Dias de funcionamento" className="mt-3 mb-2 flex flex-wrap gap-2">
        {DIAS.map(([letra, nome, dia]) => {
          const ligado = horario.dias.includes(dia);
          return (
            <button
              key={dia} type="button" aria-label={nome} aria-pressed={ligado} onClick={() => trocarDia(dia)}
              className={cn(
                'size-11 rounded-full text-[15px] font-semibold transition-colors motion-reduce:transition-none focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                FOCO, ligado ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:text-foreground',
              )}
            >
              {letra}
            </button>
          );
        })}
      </div>
      {[['de', 'Abre'], ['ate', 'Fecha']].map(([campo, nome]) => (
        <Linha key={campo} nome={nome}>
          <input
            key={horario[campo]} type="time" aria-label={nome} defaultValue={horario[campo]}
            onBlur={(e) => { if (e.target.value && e.target.value !== horario[campo]) mudar({ ...horario, [campo]: e.target.value }); }}
            className={cn(CAMPO, 'px-3 tabular-nums')}
          />
        </Linha>
      ))}
    </Bloco>
  );
}

function Avisos({ gravado, gravar }) {
  const [avisos, mudar] = useGravaNaHora(gravado, gravar);
  const [erro, setErro] = useState(null);
  const trocar = (tipo, campo, valor) => mudar({ ...avisos, [tipo]: { ...avisos[tipo], [campo]: valor } });
  const dias = (tipo, texto) => {
    const n = /^\d{1,4}$/.test(texto) ? Number(texto) : -1;
    if (n < 0 || n > AVISO_DIAS_MAX) { setErro(tipo); return false; }
    setErro(null);
    return trocar(tipo, 'dias', n);
  };
  return (
    <Bloco nome="Avisar na recepção" ajuda="Quando a pessoa passa. Quem libera a catraca ainda é a Next Fit.">
      {TIPOS_DE_AVISO.map((tipo) => {
        const a = avisos[tipo];
        const comDias = 'dias' in a && a.ligado;
        return (
          <Linha
              key={tipo}
              nome={AVISO_NOME[tipo]} ajuda={'dias' in a && !a.ligado ? null : AVISO_AJUDA[tipo]} erro={erro === tipo ? `Use um número de 0 a ${AVISO_DIAS_MAX}.` : null}>
            {comDias && <CampoQueGrava numero nome={`${AVISO_NOME[tipo]}, a partir de`} sufixo="dias" valor={String(a.dias ?? 0)} gravar={(t) => dias(tipo, t)} />}
            <Switch aria-label={AVISO_NOME[tipo]} checked={a.ligado} onCheckedChange={(v) => trocar(tipo, 'ligado', v)} />
          </Linha>
        );
      })}
    </Bloco>
  );
}

export function CatracaPagina({ db, appUser, leads = [], ativa = true }) {
  const toast = useToast();
  const { confirmar, pergunta } = useConfirmar();
  const { dados, lido, falhou, ocupado, executar } = useIntegracao({ db, tenantId: appUser?.tenantId, qual: 'catraca', ativa });
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setAgora(new Date()), 60000);
    return () => clearInterval(id);
  }, []);
  if (falhou || !lido) return <EsperaDaLeitura falhou={falhou} />;

  const estado = catracaEstado(dados, agora);
  const hoje = contagemDoDia(dados, hojeEmBrasilia(agora));
  const temChave = Boolean(dados?.keyHash) && !dados?.revokedAt;
  const facial = dados?.usarFotoFacial !== false;
  const gravar = (campo) => (valor) => executar(() => chamarIntegracao('catraca-config', { [campo]: valor }), null);

  const removerFaciais = async () => {
    if (!await confirmar({ titulo: 'Tirar as fotos do reconhecimento facial?', frase: 'Elas saem da ficha dos alunos e param de chegar. As fotos de perfil da Next Fit e as postas à mão continuam.', botao: 'Tirar as fotos', grave: true })) return;
    await executar(async () => {
      const { removidas } = await chamarIntegracao('catraca-remover-fotos-faciais');
      toast.success(removidas === 1 ? '1 foto removida.' : `${removidas} fotos removidas.`);
    }, null);
  };

  return (
    <>
      <Bloco>
        <Situacao tom={TOM[estado]} ajuda={estado === ESTADO_CATRACA.FORMATO ? `O programa leu ${dados?.unparsed ?? 0} blocos do log que não entendeu. Pode ter sido uma atualização da Next Fit.` : null}>
          {ESTADO_CATRACA_TEXTO[estado]}
        </Situacao>
        <Linha nome="Hoje" ajuda={hoje.semVinculo ? `${hoje.semVinculo} sem ligação com um aluno` : null}><Valor>{hoje.pessoas === 1 ? '1 pessoa' : `${hoje.pessoas} pessoas`}</Valor></Linha>
        <Linha nome="Última passagem"><Valor>{quando(dados?.lastPassAt, 'Nenhuma ainda')}</Valor></Linha>
        <Linha nome="Último sinal do programa" ajuda={dados?.version ? `Versão ${dados.version}` : null}><Valor>{quando(dados?.lastSeenAt)}</Valor></Linha>
      </Bloco>
      <Bloco nome="Computadores" ajuda="Cada um entra uma vez com o login de um gestor.">
        <Computadores executar={executar} ocupado={ocupado} confirmar={confirmar} agora={agora} />
      </Bloco>
      <Avisos gravado={avisosDe(dados)} gravar={gravar('avisos')} />
      <SemLigacao db={db} ativa={ativa} leads={leads} ocupado={ocupado} executar={executar} />
      <Horario gravado={funcionamentoDe(dados)} gravar={gravar('funcionamento')} />
      <Bloco nome="Fotos dos alunos" ajuda="Vêm da Next Fit. A foto posta à mão na ficha nunca é trocada.">
        <Linha nome="Fotos que chegaram hoje"><Valor>{hoje.fotosGravadas}</Valor></Linha>
        <Linha nome="Usar a do reconhecimento facial" ajuda="Só para quem não tem foto de perfil. Desligar não tira as que já entraram.">
          <Switch aria-label="Usar a foto do reconhecimento facial" checked={facial} disabled={ocupado} onCheckedChange={(v) => gravar('usarFotoFacial')(v)} />
        </Linha>
        <Button variant="ghost" size="lg" className="mt-2 -ml-3 text-destructive" disabled={ocupado} onClick={removerFaciais}>Tirar as fotos do reconhecimento facial</Button>
      </Bloco>
      <ChaveDeConexao
        nome="Programa sem tela"
        ajuda="O programa antigo usa esta chave no config.json. O STRONIX Catraca não precisa dela."
        temChave={temChave} prefixo={dados?.keyPrefix} ocupado={ocupado}
        {...acoesDaChave({
          chamar: chamarIntegracao, executar, confirmar, temChave,
          acoes: { gerar: 'catraca-generate', revogar: 'catraca-revoke' },
          aoTrocar: 'O programa antigo para de enviar até alguém colar a nova no config.json.',
          aoRevogar: 'O programa antigo para de enviar as passagens até você gerar outra.',
        })}
      />
      {pergunta}
    </>
  );
}
