// Configurações → Equipe → Perfis de acesso (spec 2026-12-01-perfis-de-acesso;
// visual novo da Gestão, 27/12/2026). Só com o Stronix 2.0 e só para o gestor.
// A página é a lista dos perfis; o escolhido abre como sub-tela, no endereço
// (?perfil=<id>, e ?perfil=novo no que ainda não existe). A cópia de um perfil
// anda no state da navegação, nunca no endereço.
import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ChevronLeft, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../../components/gestao/button.jsx';
import { AppLink } from '../../../components/nav/AppLink.jsx';
import { AoLadoDoTitulo, Aviso, Bloco, LinhaQueAbre, ListaDaPagina } from '../../configuracoes/pecas.jsx';
import { FOCO, TITULO } from '../../configuracoes/estilos.js';
import { usePerfis } from '../../../hooks/usePerfis.js';
import { PERFIL_GESTOR, pessoasPorPerfil } from '../../../lib/perfis.js';
import { useScreenParams } from '../../../hooks/useScreenParams.js';
import { PERFIL_NOVO, fraseDoPerfil, pessoasTexto } from '../../../lib/perfisTela.js';
import { PerfilEditor } from './PerfilEditor.jsx';

const VAZIO = { id: null, nome: '', atende: false, coach: 'off', permissoes: [], alcance: {}, fabrica: false, versao: 0, salvo: false };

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
        O Gestor sempre pode tudo, inclusive mexer nos perfis. Esse perfil não se edita nem se apaga. Para dar parte desse poder a alguém, crie um perfil como o de um coordenador.
      </p>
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
            state: { copiaDoPerfil: { nome: `Cópia de ${r.nome}`.slice(0, 40), atende: r.atende, coach: r.coach, permissoes: [...r.permissoes], alcance: { ...r.alcance } } },
          })}
          onSair={() => navigate(pathname, { replace: true })}
        />
      );
    } else conteudo = <Aviso>{pedido === pendente ? 'Abrindo o perfil…' : 'Esse perfil não existe mais.'}</Aviso>;
    return (
      <div className="mx-auto max-w-[780px]">
        <Volta to={pathname} />
        {conteudo}
      </div>
    );
  }

  return (
    <>
      <AoLadoDoTitulo>
        <Button asChild size="lg">
          <AppLink to={`${pathname}?perfil=${PERFIL_NOVO}`}><Plus data-icon="inline-start" aria-hidden="true" />Novo perfil</AppLink>
        </Button>
      </AoLadoDoTitulo>
      {!perfis ? <Aviso>Carregando os perfis…</Aviso> : (
        <ListaDaPagina aria-label="Perfis da academia">
          <LinhaQueAbre to={`${pathname}?perfil=${PERFIL_GESTOR}`} nome="Gestor" sub="Pode tudo, e não se edita" valor={pessoasTexto(gestores.length)} />
          {perfis.map((p) => (
            <LinhaQueAbre
              key={p.id}
              to={`${pathname}?perfil=${encodeURIComponent(p.id)}`}
              nome={p.nome}
              sub={fraseDoPerfil(p)}
              valor={pessoasTexto((porPerfil[p.id] || []).length)}
            />
          ))}
        </ListaDaPagina>
      )}
    </>
  );
}
