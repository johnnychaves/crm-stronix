// O editor de um perfil de acesso (perfis livres, PR 2; visual novo da Gestão,
// 27/12/2026): o nome, no perfil novo de onde começar, as áreas em linhas (cada
// uma abre a gaveta com o detalhe), o que a pessoa vê no menu, quem está no
// perfil e a barra de salvar, que diz quais áreas mudaram. Quem grava é o
// servidor (perfisApi.js); o editor só guarda o rascunho.
import { useState } from 'react';
import { Copy, RotateCcw, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PERFIS_FABRICA, daAula, problemaDoPerfil } from '../../../lib/acesso.js';
import { rascunhoDe, perfilDoRascunho, mudouORascunho, nomesUsadosPor } from '../../../lib/perfis.js';
import {
  MODELOS_DE_PERFIL, SOBRE_A_AREA, areaDoMapa, areasMudadas, fraseDoPerfil, menuDoPerfil, pessoasTexto,
} from '../../../lib/perfisTela.js';
import { salvarPerfil, apagarPerfil, atribuirPerfil } from '../../../lib/perfisApi.js';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { useAbrir } from '../../../hooks/useAbrir.js';
import { Button } from '../../../components/gestao/button.jsx';
import { Bloco, Escolha, Gaveta, Linha, MenuDaLinha, Pilulas } from '../../configuracoes/pecas.jsx';
import { useConfirmar } from '../../configuracoes/confirmar.jsx';
import { FOCO, TITULO } from '../../configuracoes/estilos.js';
import { DetalheDaArea, ListaDasAreas } from './MapaDoPerfil.jsx';

const BRANCO = { id: 'branco', nome: 'Em branco', atende: false, coach: 'off', permissoes: [], alcance: {} };

export function PerfilEditor({ perfil, pessoas, perfis, onSalvo, onSair, onDuplicar }) {
  const toast = useToast();
  const [rascunho, setRascunho] = useState(() => rascunhoDe(perfil));
  const area = useAbrir();
  const { confirmar, pergunta } = useConfirmar();
  const [cmpId, setCmpId] = useState('');
  const [modelo, setModelo] = useState('branco');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const novo = rascunho.id === null;
  const mudou = novo || mudouORascunho(rascunho, perfil);
  const problema = problemaDoPerfil(perfilDoRascunho(rascunho), { nomesUsados: nomesUsadosPor(perfis, rascunho.id), comModulo: true });
  const salvo = rascunhoDe(perfil);
  const mudadas = novo ? [] : areasMudadas(rascunho, salvo);
  const cmp = (perfis || []).find((p) => p.id === cmpId && p.id !== rascunho.id) || null;
  let atendeTravado = null;
  if (perfil.fabrica) atendeTravado = 'Nos perfis Consultor e Professor, isso não muda.';
  else if (!novo && pessoas.length > 0) atendeTravado = 'Passe as pessoas para outro perfil antes de mudar isso.';
  const editar = (r) => { setRascunho(r); setErro(''); };

  const comecarDe = (id) => {
    setModelo(id);
    const base = MODELOS_DE_PERFIL.find((m) => m.id === id) || BRANCO;
    editar({ ...rascunho, atende: base.atende, coach: base.coach, permissoes: [...base.permissoes], alcance: { ...base.alcance } });
  };

  const salvar = async () => {
    if (problema || salvando) return;
    setSalvando(true);
    setErro('');
    const r = await salvarPerfil(perfilDoRascunho(rascunho));
    setSalvando(false);
    if (r.erro) { setErro(r.erro); return; }
    toast.success(r.sessoesEncerradas > 0 ? `Perfil salvo. ${pessoasTexto(r.sessoesEncerradas)} vão precisar entrar de novo.` : 'Perfil salvo.');
    onSalvo(r.perfilId);
  };

  const apagar = async () => {
    if (pessoas.length > 0 || novo) return;
    if (!await confirmar({ titulo: `Apagar o perfil ${perfil.nome}?`, frase: 'Ninguém está nele. Não dá para desfazer.', botao: 'Apagar', grave: true })) return;
    const r = await apagarPerfil(perfil.id);
    if (r.erro) { setErro(r.erro); return; }
    toast.success('Perfil apagado.');
    onSair();
  };

  const trocar = async (pessoa, perfilId, allowExtra = false) => {
    const nome = perfis.find((p) => p.id === perfilId)?.nome || '';
    if (!allowExtra && !await confirmar({ titulo: `Passar ${pessoa.name || 'essa pessoa'} para ${nome}?`, frase: 'A pessoa vai precisar entrar de novo.', botao: 'Trocar o perfil' })) return;
    const r = await atribuirPerfil({ userDocId: pessoa.id, perfilId, daAula: daAula(pessoa), allowExtra });
    if (r.extra != null) {
      if (await confirmar({ titulo: 'Entra como consultor extra', frase: `Os consultores inclusos no seu plano já foram usados. Esta pessoa entra como extra: +R$ ${Number(r.extra).toLocaleString('pt-BR')}/mês na mensalidade.`, botao: 'Confirmar' })) await trocar(pessoa, perfilId, true);
      return;
    }
    if (r.erro) { toast.error(r.erro); return; }
    toast.success(`O perfil de ${pessoa.name || 'Essa pessoa'} agora é ${nome}. O acesso novo vale quando a pessoa entrar de novo.`);
  };

  // Troca de perfil só entre perfis com o mesmo Atende leads: atender ou não
  // muda a vaga e o papel da pessoa, e isso passa por Equipe & acessos.
  const mesmoAtende = (perfis || []).filter((p) => (p.atende !== false) === (perfil.atende !== false));
  const voltarAoPadrao = () => {
    const fab = PERFIS_FABRICA[perfil.id];
    editar({ ...rascunho, coach: fab.coach, permissoes: [...fab.permissoes], alcance: {} });
  };

  let rodape;
  if (problema) rodape = <span className="text-atencao-texto">{problema}</span>;
  else if (novo) rodape = <span className="text-muted-foreground">Ninguém está neste perfil ainda.</span>;
  else {
    rodape = (
      <>
        {mudadas.length > 0 && (
          <>
            <span className="font-semibold">{mudadas.length === 1 ? '1 área mudou' : `${mudadas.length} áreas mudaram`}:</span>{' '}
            <span className="text-muted-foreground">{mudadas.map((id) => areaDoMapa(id).nome).join(', ')}.</span>{' '}
          </>
        )}
        <span className="text-muted-foreground">
          {pessoas.length > 0 ? `Vale para ${pessoasTexto(pessoas.length)}, que vão precisar entrar de novo.` : 'Ninguém está neste perfil ainda.'}
        </span>
      </>
    );
  }

  const sobre = novo
    ? 'Ainda não foi salvo'
    : `${perfil.fabrica ? 'Perfil de fábrica' : 'Criado pela academia'}, ${pessoasTexto(pessoas.length)}`;

  return (
    <section aria-label={`Perfil ${perfil.nome || 'novo'}`}>
      <header className="mt-2 flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="sr-only">{rascunho.nome.trim() || 'Perfil novo'}</h1>
          <input
            value={rascunho.nome}
            maxLength={40}
            onChange={(e) => editar({ ...rascunho, nome: e.target.value })}
            placeholder="Nome do perfil"
            aria-label="Nome do perfil"
            autoFocus={novo && !rascunho.nome}
            className={cn(TITULO, '-mx-2 w-[calc(100%+1rem)] rounded-2xl bg-transparent px-2 text-[34px] placeholder:text-muted-foreground/60 hover:bg-muted max-sm:text-[28px]', FOCO)}
          />
          <p className="mt-1 text-[16px] text-muted-foreground">{sobre}. {fraseDoPerfil(rascunho)}.</p>
        </div>
        {!novo && (
          <MenuDaLinha
            de={perfil.nome}
            itens={[
              { nome: 'Duplicar', icone: Copy, fazer: () => onDuplicar(rascunho) },
              perfil.fabrica && { nome: 'Voltar ao padrão', icone: RotateCcw, fazer: voltarAoPadrao },
              !perfil.fabrica && pessoas.length === 0 && { nome: 'Apagar', icone: Trash2, fazer: apagar, grave: true },
            ]}
          />
        )}
      </header>

      {novo && (
        <Bloco nome="Começar de">
          <Pilulas rotulo="Começar de" itens={[BRANCO, ...MODELOS_DE_PERFIL]} valor={modelo} mudar={comecarDe} />
        </Bloco>
      )}

      <Bloco
        nome="O que pode ver e fazer"
        acao={(
          <Escolha
            nome="Comparar com outro perfil"
            valor={cmp?.id || ''}
            opcoes={[{ value: '', label: 'Comparar com…' }, ...(perfis || []).filter((p) => p.id !== rascunho.id).map((p) => ({ value: p.id, label: p.nome }))]}
            mudar={setCmpId}
          />
        )}
      >
        <ListaDasAreas rascunho={rascunho} abrir={(id) => area.abrir({ id })} cmp={cmp} mudadas={mudadas} />
      </Bloco>

      <Bloco nome="No menu, a pessoa vai ver">
        <ul aria-label="Itens do menu" className="flex flex-wrap gap-x-4 gap-y-1 text-[15px]">
          {menuDoPerfil(rascunho).map(({ nome, soVe }) => (
            <li key={nome}>{nome}{soVe && <span className="text-muted-foreground"> (só vê)</span>}</li>
          ))}
        </ul>
      </Bloco>

      {!novo && (
        <Bloco
          nome="Pessoas com este perfil"
          ajuda={!perfil.fabrica && pessoas.length > 0 ? 'Para apagar o perfil, passe as pessoas para outro antes.' : undefined}
        >
          {pessoas.length === 0 ? (
            <p className="text-[15px] text-muted-foreground">Ninguém está neste perfil ainda. Para trocar o perfil de alguém, abra o perfil em que a pessoa está.</p>
          ) : pessoas.map((u) => (
            <Linha key={u.id} nome={u.name || u.email || 'Sem nome'} ajuda={daAula(u) ? 'Dá aula' : undefined}>
              <Escolha nome={`Perfil de ${u.name || 'pessoa'}`} valor={perfil.id} opcoes={mesmoAtende.map((p) => ({ value: p.id, label: p.nome }))} mudar={(id) => { if (id !== perfil.id) trocar(u, id); }} />
            </Linha>
          ))}
        </Bloco>
      )}

      {mudou && (
        <div className="sticky -bottom-4 z-10 -mx-3 md:-bottom-8 mt-9 flex flex-wrap items-center gap-2.5 border-t border-border bg-background px-3 py-3">
          <div className="mr-auto min-w-0 flex-1 basis-72 text-[14px]">
            <p role="status">{rodape}</p>
            {erro && <p role="alert" className="text-grave-texto">{erro}</p>}
          </div>
          <Button variant="ghost" size="lg" onClick={() => (novo ? onSair() : editar(rascunhoDe(perfil)))}>Descartar</Button>
          <Button size="lg" aria-disabled={!!problema || salvando} className="aria-disabled:opacity-50" onClick={salvar}>
            {salvando ? 'Salvando…' : 'Salvar'}
          </Button>
        </div>
      )}

      <Gaveta
        aberta={Boolean(area.aberto?.aberta)}
        fechar={area.fechar}
        titulo={area.aberto ? areaDoMapa(area.aberto.id).nome : ''}
        frase={area.aberto ? SOBRE_A_AREA[area.aberto.id][0] : undefined}
        rodape={<Button size="lg" className="ml-auto" onClick={area.fechar}>Pronto</Button>}
      >
        {area.aberto && <DetalheDaArea areaId={area.aberto.id} rascunho={rascunho} onChange={editar} cmp={cmp} atendeTravado={atendeTravado} />}
      </Gaveta>
      {pergunta}
    </section>
  );
}
