// Configurações → Equipe → Perfis de acesso (spec 2026-12-01-perfis-de-acesso;
// visual novo da Gestão, 27/12/2026). Só com o Stronix 2.0 e só para o gestor.
// A página é a lista dos perfis; o escolhido abre como sub-tela, no endereço
// (?perfil=<id>, e ?perfil=novo no que ainda não existe). A cópia de um perfil
// anda no state da navegação, nunca no endereço.
import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ChevronLeft, Crown, Dumbbell, Plus, Trash2, UserRound, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../../components/gestao/button.jsx';
import { AppLink } from '../../../components/nav/AppLink.jsx';
import { AoLadoDoTitulo, Aviso, Bloco, LinhaQueAbre, MenuDaLinha } from '../../configuracoes/pecas.jsx';
import { useConfirmar } from '../../configuracoes/confirmar.jsx';
import { FOCO, TITULO } from '../../configuracoes/estilos.js';
import { usePerfis } from '../../../hooks/usePerfis.js';
import { PERFIL_GESTOR, pessoasPorPerfil } from '../../../lib/perfis.js';
import { useScreenParams } from '../../../hooks/useScreenParams.js';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { apagarPerfil } from '../../../lib/perfisApi.js';
import { NOMES_DAS_METAS, PERFIL_NOVO, SOBRE_A_META, fraseDoPerfil, pessoasTexto } from '../../../lib/perfisTela.js';
import { Fixo } from './Fixo.jsx';
import { PerfilEditor } from './PerfilEditor.jsx';

const VAZIO = { id: null, nome: '', atende: false, coach: 'off', meta: 'nenhuma', permissoes: [], alcance: {}, fabrica: false, versao: 0, salvo: false };

// O ícone de cada perfil fixo, na ordem da lista.
const ICONES = { gestor: Crown, consultor: UserRound, coordenador: Users, professor: Dumbbell };
function LinhaFixa({ id, nome, to, pessoas }) {
  const Icone = ICONES[id];
  return (
    <LinhaQueAbre
      to={to}
      antes={<span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-background text-assunto-texto dark:bg-tinta-forte max-sm:hidden"><Icone className="size-5" /></span>}
      nome={<span className="inline-flex items-center gap-2">{nome} <Fixo /></span>}
      sub={SOBRE_A_META[id].frase}
      valor={pessoasTexto(pessoas)}
    />
  );
}

function Volta({ to }) {
  return (
    <AppLink to={to} className={cn('-ml-2 inline-flex h-9 items-center gap-1 rounded-full px-2 text-[15px] text-muted-foreground hover:text-foreground pointer-coarse:h-11', FOCO)}>
      <ChevronLeft className="size-4" aria-hidden="true" />
      Perfis de acesso
    </AppLink>
  );
}

function Gestor({ gestores }) {
  return (
    <>
      <h1 className={cn(TITULO, 'mt-2 text-[34px] max-sm:text-[28px]')}>Gestor</h1>
      <p className="mt-1 max-w-[60ch] text-[16px] text-muted-foreground">
        O Gestor sempre pode tudo, inclusive mexer nos perfis. Esse perfil não se edita nem pode ser excluído. Para dar parte desse poder a alguém, use o Coordenador ou crie um perfil.
      </p>
      <Bloco nome="Meta diária">
        <p className="text-[16px]">A dos leads dele. Em “Ver a Meta de”, ele abre a de cada consultor e professor.</p>
      </Bloco>
      <Bloco nome="Quem é gestor">
        <ul>
          {gestores.map((u) => <li key={u.id} className="flex min-h-[52px] items-center border-b border-border text-[16px] last:border-b-0">{u.name || u.email || 'Sem nome'}</li>)}
        </ul>
      </Bloco>
    </>
  );
}

export function PerfisSection({ db, usersList, listenersActive = true }) {
  const { perfis, erro } = usePerfis({ db, enabled: true, listenersActive });
  const { pathname, state, key } = useLocation();
  const [{ perfilEscolhido: pedido }] = useScreenParams('settings');
  const navigate = useNavigate();
  const porPerfil = useMemo(() => pessoasPorPerfil(usersList), [usersList]);
  // O perfil recém-criado ainda não chegou pela leitura.
  const [pendente, setPendente] = useState(null);
  const toast = useToast();
  const { confirmar, pergunta } = useConfirmar();
  // Só o perfil da academia sem ninguém. Devolve { erro } para quem mostra.
  const apagar = async (p) => {
    if (!await confirmar({ titulo: `Apagar o perfil ${p.nome}?`, frase: 'Ninguém está nele. Não dá para desfazer.', botao: 'Apagar', grave: true })) return null;
    const r = await apagarPerfil(p.id);
    if (r.erro) return { erro: r.erro };
    toast.success('Perfil apagado.');
    return {};
  };

  const aberto = (perfis || []).find((p) => p.id === pedido) || null;
  const gestores = porPerfil[PERFIL_GESTOR] || [];
  const abrir = (id, opcoes) => navigate(`${pathname}?perfil=${encodeURIComponent(id)}`, opcoes);

  if (erro) return <Aviso>Não deu para ler os perfis. Recarregue a página.</Aviso>;

  if (pedido) {
    let conteudo;
    if (pedido === PERFIL_GESTOR) conteudo = <Gestor gestores={gestores} />;
    else if (!perfis) conteudo = <Aviso>Carregando o perfil…</Aviso>;
    else if (pedido === PERFIL_NOVO || aberto) {
      const novo = !aberto;
      conteudo = (
        <PerfilEditor
          key={novo ? `novo-${key}` : aberto.id}
          perfil={novo ? { ...VAZIO, ...(state?.copiaDoPerfil || null) } : aberto}
          pessoas={novo ? [] : porPerfil[aberto.id] || []}
          perfis={perfis}
          onSalvo={(id) => { if (novo) { setPendente(id); abrir(id, { replace: true }); } }}
          onDuplicar={(r) => abrir(PERFIL_NOVO, {
            state: { copiaDoPerfil: { nome: `Cópia de ${r.nome}`.slice(0, 40), atende: r.atende, coach: r.coach, meta: r.meta, permissoes: [...r.permissoes], alcance: { ...r.alcance } } },
          })}
          onSair={() => navigate(pathname, { replace: true })}
          onApagar={async (p) => {
            const r = await apagar(p);
            if (r && !r.erro) navigate(pathname, { replace: true });
            return r;
          }}
        />
      );
    } else conteudo = <Aviso>{pedido === pendente ? 'Abrindo o perfil…' : 'Esse perfil não existe mais.'}</Aviso>;
    return (
      <div className="mx-auto max-w-[780px]">
        <Volta to={pathname} />
        {conteudo}
        {pergunta}
      </div>
    );
  }

  const linkDe = (id) => `${pathname}?perfil=${encodeURIComponent(id)}`;
  const quantos = (id) => (porPerfil[id] || []).length;
  const daAcademia = (perfis || []).filter((p) => !p.fabrica);
  return (
    <>
      <AoLadoDoTitulo>
        <Button asChild size="lg">
          <AppLink to={linkDe(PERFIL_NOVO)}><Plus data-icon="inline-start" aria-hidden="true" />Novo perfil</AppLink>
        </Button>
      </AoLadoDoTitulo>
      {!perfis ? <Aviso>Carregando os perfis…</Aviso> : (
        <>
          <Bloco nome="Perfis fixos" ajuda="Definem a Meta diária de quem está neles. Não podem ser excluídos.">
            <ul aria-label="Perfis fixos">
              <LinhaFixa id="gestor" nome="Gestor" to={linkDe(PERFIL_GESTOR)} pessoas={gestores.length} />
              {perfis.filter((p) => p.fabrica).map((p) => <LinhaFixa key={p.id} id={p.id} nome={p.nome} to={linkDe(p.id)} pessoas={quantos(p.id)} />)}
            </ul>
          </Bloco>
          <Bloco nome="Perfis da academia" ajuda="Criados por você. Podem ser excluídos quando não têm ninguém.">
            {daAcademia.length === 0 ? <p className="text-[15px] text-muted-foreground">Nenhum perfil criado ainda.</p> : (
              <ul aria-label="Perfis da academia">
                {daAcademia.map((p) => (
                  <LinhaQueAbre
                    key={p.id}
                    to={linkDe(p.id)}
                    nome={p.nome}
                    sub={`${fraseDoPerfil(p)}. ${p.meta === 'nenhuma' ? 'Sem Meta diária' : `Segue a Meta do ${NOMES_DAS_METAS[p.meta]}`}`}
                    valor={pessoasTexto(quantos(p.id))}
                    acoes={quantos(p.id) === 0 && (
                      <MenuDaLinha
                        de={p.nome}
                        itens={[{ nome: 'Apagar', icone: Trash2, grave: true, fazer: async () => { const r = await apagar(p); if (r?.erro) toast.error(r.erro); } }]}
                      />
                    )}
                  />
                ))}
              </ul>
            )}
          </Bloco>
        </>
      )}
      {pergunta}
    </>
  );
}
