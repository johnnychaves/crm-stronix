// Configurações → Equipe → Pessoas, na STRONIX Gestão (visual novo de
// 27/12/2026). A lista e, em /equipe/<id>, a página de cada pessoa. As regras
// moram no useEquipe, o mesmo do Equipe & acessos do Stronilead.
import { Plus, Search } from 'lucide-react';
import { useMemo } from 'react';
import { Button } from '../../../components/gestao/button.jsx';
import { useEquipe } from '../../../hooks/useEquipe.js';
import { isClientLead } from '../../../lib/leads.js';
import { filtrarEquipe } from '../../../lib/equipe/equipe.js';
import { FUNCAO_TEXTO, desligadoEmTexto, vinculoSelo } from '../../../lib/equipe/ficha.js';
import { professorModalityNames } from '../../../lib/professores.js';
import { CadastrarPessoa } from '../../settings/equipe/CadastrarPessoa.jsx';
import { useConfirmar } from '../confirmar.jsx';
import { FIELD_INPUT } from '../estilos.js';
import { AoLadoDoTitulo, Aviso, LinhaQueAbre, ListaDaPagina, Pilulas } from '../pecas.jsx';
import { DialogosDaPessoa } from './DialogosDaPessoa.jsx';
import { FotoDaPessoa } from './FotoDaPessoa.jsx';
import { PessoaFicha, SemPessoa } from './PessoaFicha.jsx';

const RECORTES = [
  { id: 'ativos', nome: 'Na equipe' },
  { id: 'com', nome: 'Com acesso' },
  { id: 'sem', nome: 'Sem acesso' },
  { id: 'desligados', nome: 'Desligados' },
];
const FILTRO_DO_RECORTE = {
  ativos: { situacao: 'ativos', acesso: null },
  com: { situacao: 'ativos', acesso: 'com' },
  sem: { situacao: 'ativos', acesso: 'sem' },
  desligados: { situacao: 'desligados', acesso: null },
};
const ACESSO = { com: 'Entra no sistema', convite: 'Convite enviado', sem: 'Sem acesso' };

const quantos = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// As vagas do plano só aparecem para quem tem limite; na Gestão, hoje, não há.
function fraseDasVagas({ seats, consultantCount, professorCount, semVagaCount }) {
  const limite = seats?.maxConsultants ?? null;
  if (limite == null) return null;
  const extra = Math.max(0, consultantCount - limite);
  return [
    `${Math.min(consultantCount, limite)} de ${limite} consultores inclusos${extra ? `, mais ${quantos(extra, 'extra', 'extras')}` : ''}.`,
    professorCount > 0 && `${quantos(professorCount, 'professor', 'professores')} com acesso, fora das vagas de consultor.`,
    semVagaCount > 0 && `${quantos(semVagaCount, 'pessoa', 'pessoas')} num perfil que não atende leads, fora das vagas de consultor.`,
  ].filter(Boolean).join(' ');
}

function contar(leads, campo, vale = () => true) {
  const m = new Map();
  for (const l of leads || []) if (l[campo] && vale(l)) m.set(l[campo], (m.get(l[campo]) || 0) + 1);
  return m;
}

function Lista({ eq, leads }) {
  const { pessoas, filtros, setFiltros, busca, setBusca, hrefDe, modalities, erro, pronto } = eq;
  const visiveis = useMemo(() => filtrarEquipe(pessoas, filtros, busca), [pessoas, filtros, busca]);
  const porConsultor = useMemo(() => contar(leads, 'consultantId'), [leads]);
  const porProfessor = useMemo(() => contar(leads, 'professorId', isClientLead), [leads]);
  // Um link com outro filtro (convite, por exemplo) não acende nenhuma pílula.
  const recorte = filtros.situacao === 'desligados' ? 'desligados' : filtros.acesso ?? 'ativos';
  const vagas = fraseDasVagas(eq);

  const subDe = (p) => {
    const prof = p.funcao === 'professor';
    const n = (prof ? porProfessor.get(p.professor?.id) : p.funcao === 'consultor' && porConsultor.get(p.user?.id)) || 0;
    return [
      FUNCAO_TEXTO[p.funcao],
      prof && professorModalityNames(p.professor, modalities).join(' e '),
      p.ficha?.vinculo && vinculoSelo(p.ficha.vinculo),
      n > 0 && (prof ? quantos(n, 'aluno', 'alunos') : quantos(n, 'lead', 'leads')),
    ].filter(Boolean).join(', ');
  };

  return (
    <>
      <AoLadoDoTitulo>
        <Button size="lg" onClick={() => eq.setCadastrando(true)}><Plus data-icon="inline-start" />Cadastrar pessoa</Button>
      </AoLadoDoTitulo>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Pilulas itens={RECORTES} valor={recorte} rotulo="O que mostrar" mudar={(id) => setFiltros({ ...FILTRO_DO_RECORTE[id], funcao: null, vinculo: null })} />
        <label className="relative min-w-[200px] flex-1">
          <span className="sr-only">Buscar pelo nome</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pelo nome" autoComplete="off" className={`${FIELD_INPUT} pl-9`} />
        </label>
      </div>
      {vagas && <p className="mt-4 text-[14px] text-muted-foreground">{vagas}</p>}
      {erro && <p role="alert" className="mt-4 text-[15px]"><Aviso>Não deu para ler as fichas da equipe.</Aviso></p>}
      {visiveis.length > 0 ? (
        <ListaDaPagina aria-label="Pessoas">
          {visiveis.map((p) => (
            <LinhaQueAbre
              key={p.id}
              to={hrefDe(p.id)}
              antes={<FotoDaPessoa pessoa={p} />}
              nome={p.nome}
              sub={subDe(p)}
              valor={<span className="text-[14px] max-sm:sr-only">{p.desligada ? desligadoEmTexto(p.ficha) : ACESSO[p.acesso]}</span>}
            />
          ))}
        </ListaDaPagina>
      ) : (
        <p role="status" className="mt-8 text-[16px] text-muted-foreground">{!pronto && !erro && !pessoas.length ? 'Abrindo a equipe…' : 'Ninguém aqui com esse filtro.'}</p>
      )}
    </>
  );
}

export function PessoasPagina({ db, appUser, usersList, leads, focusId, onFocusHandled, onLeadsChanged, listenersActive = true, pessoaId = null, pessoaAba = null }) {
  const { confirmar, pergunta } = useConfirmar();
  // O botão some com o login: o foco vai para o nome da pessoa.
  const aoTirarAcesso = () => document.querySelector('.gestao h1')?.focus();
  const eq = useEquipe({ db, appUser, usersList, focusId, onFocusHandled, listenersActive, pessoaId, confirmar, aoTirarAcesso });

  let corpo = <Lista eq={eq} leads={leads} />;
  if (pessoaId) {
    // Gravar sem a leitura das fichas poderia criar uma ficha duplicada.
    if (eq.erro) corpo = <SemPessoa voltarHref={eq.listaHref} alerta>Não deu para ler as fichas da equipe.</SemPessoa>;
    else if (!eq.pronto) corpo = <SemPessoa voltarHref={eq.listaHref}>Abrindo a ficha…</SemPessoa>;
    else if (!eq.pessoa) corpo = <SemPessoa voltarHref={eq.listaHref}>Não achamos essa pessoa na equipe.</SemPessoa>;
    else {
      // Uma ficha por vez: trocar de pessoa começa a ficha de novo.
      const fichaId = eq.pessoa.id;
      corpo = (
        <>
          <PessoaFicha key={fichaId} db={db} appUser={appUser} eq={eq} aba={pessoaAba || 'dados'} leads={leads} onLeadsChanged={onLeadsChanged} />
          <DialogosDaPessoa db={db} appUser={appUser} eq={eq} usersList={usersList} onLeadsChanged={onLeadsChanged} />
        </>
      );
    }
  }

  return (
    <>
      {corpo}
      <CadastrarPessoa
        open={eq.cadastrando} onOpenChange={eq.setCadastrando} db={db} appUser={appUser} professorEnabled={eq.professorEnabled}
        modalities={eq.modalities} professores={eq.professores} usersList={eq.users} seats={eq.seats} consultantCount={eq.consultantCount}
        agora={eq.agora} onAbrirFicha={eq.abrirFicha}
      />
      {pergunta}
    </>
  );
}
