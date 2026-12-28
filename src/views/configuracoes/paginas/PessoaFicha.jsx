// A página de uma pessoa da equipe: quem é, Dados, Acesso e Movimentações.
import { useState } from 'react';
import { Camera, ChevronLeft, Trash2, UserCheck, UserMinus } from 'lucide-react';
import { Button } from '../../../components/gestao/button.jsx';
import { AppLink } from '../../../components/nav/AppLink.jsx';
import { FotoDaFicha } from '../../ficha/FotoDaFicha.jsx';
import { useFotoDaEquipe } from '../../../hooks/useFotoDaEquipe.js';
import { cn } from '../../../lib/utils.js';
import { roleLabel } from '../../../lib/acesso.js';
import { acoesDoAcesso } from '../../../lib/equipe/equipe.js';
import { FUNCAO_TEXTO, admissaoDe, dataBR, fotoDe, hojeIso, naEquipeTexto, periodoNaEquipe, tipoDesligamentoTexto, vinculoSelo, vinculoTexto } from '../../../lib/equipe/ficha.js';
import { FOCO, TITULO } from '../estilos.js';
import { Bloco, Linha, MenuDaLinha, Pilulas } from '../pecas.jsx';
import { DadosDaPessoa } from './DadosDaPessoa.jsx';
import { FotoDaPessoa } from './FotoDaPessoa.jsx';

const ABAS = [{ id: 'dados', nome: 'Dados' }, { id: 'acesso', nome: 'Acesso' }, { id: 'movimentacoes', nome: 'Entradas e saídas' }];
const MOVIMENTO = { admissao: 'Admissão', desligamento: 'Desligamento', readmissao: 'Readmissão' };

function Volta({ to }) {
  return (
    <AppLink to={to} className={cn('-ml-2 inline-flex h-9 items-center gap-1 rounded-full px-2 text-[15px] text-muted-foreground hover:text-foreground pointer-coarse:h-11', FOCO)}>
      <ChevronLeft className="size-4" aria-hidden="true" />
      Pessoas
    </AppLink>
  );
}

export function SemPessoa({ voltarHref, alerta = false, children }) {
  return (
    <div className="max-w-[780px]">
      <Volta to={voltarHref} />
      <h1 className="sr-only">Pessoa da equipe</h1>
      <p role={alerta ? 'alert' : 'status'} className="mt-6 text-[16px] text-muted-foreground">{children}</p>
    </div>
  );
}

function tempoTexto(pessoa, agora) {
  const periodo = pessoa.desligada ? periodoNaEquipe(pessoa.ficha) : null;
  if (periodo) return periodo.de ? `Esteve na equipe de ${dataBR(periodo.de)} a ${dataBR(periodo.ate)}` : `Saiu da equipe em ${dataBR(periodo.ate)}`;
  const admissao = admissaoDe(pessoa.ficha);
  return admissao ? naEquipeTexto(admissao, agora) : null;
}

function Acesso({ appUser, eq }) {
  const { pessoa } = eq;
  const u = pessoa.user;
  const pode = acoesDoAcesso(appUser, pessoa, eq.professorEnabled);
  const { convite } = pode;
  return (
    <Bloco nome="Acesso ao sistema" acao={pode.editar && <Button variant="secondary" onClick={() => eq.setEditandoAcesso(true)}>Editar</Button>}>
      {u ? (
        <>
          <Linha nome="Situação" ajuda={u.authUid ? undefined : 'O login ainda não está vinculado: a pessoa entra uma vez com o e-mail de login para vincular.'}>
            <Valor>{pessoa.acesso === 'com' ? 'Entra no sistema' : 'Ainda não entrou'}</Valor>
          </Linha>
          <Linha nome="Função no sistema"><Valor>{roleLabel(u)}</Valor></Linha>
          <Linha nome="E-mail de login"><Valor>{u.email}</Valor></Linha>
          {u.shiftStart && u.shiftEnd && <Linha nome="Turno"><Valor>{`${u.shiftStart} às ${u.shiftEnd}`}</Valor></Linha>}
          {Number(u.dailyVolumeTarget) > 0 && <Linha nome="Meta de prospecção"><Valor>{`${u.dailyVolumeTarget} ações por dia`}</Valor></Linha>}
        </>
      ) : convite ? (
        <>
          <Linha nome="Convite enviado para"><Valor>{convite.email}</Valor></Linha>
          <Linha nome="Vale até"><Valor>{dataBR(hojeIso(new Date(convite.expiraEm)))}</Valor></Linha>
        </>
      ) : (
        <p className="text-[16px] text-muted-foreground">
          {pessoa.desligada ? 'O acesso saiu no desligamento.'
            : pessoa.funcao === 'professor' ? 'Aparece na agenda das aulas e na pesquisa dos alunos, mas não entra no sistema.'
              : 'Esta pessoa ainda não entra no sistema.'}
        </p>
      )}
      {(pode.dar || pode.convidarDeNovo || pode.tirar) && (
        <div className="mt-5 flex flex-wrap gap-2">
          {pode.dar && <Button size="lg" onClick={() => eq.setDandoAcesso(true)}>Dar acesso</Button>}
          {pode.convidarDeNovo && <Button size="lg" variant="secondary" onClick={() => eq.setDandoAcesso(true)}>Gerar outro convite</Button>}
          {pode.tirar && <Button variant="ghost" className="-ml-3 text-destructive hover:text-destructive" onClick={() => eq.deleteMember(pessoa)}>Tirar o acesso</Button>}
        </div>
      )}
    </Bloco>
  );
}

function Valor({ children }) {
  return <span className="text-right text-[16px] text-muted-foreground [overflow-wrap:anywhere]">{children}</span>;
}

function Movimentacoes({ pessoa }) {
  const movs = [...(pessoa.ficha?.movimentacoes || [])].reverse();
  return (
    <Bloco nome="Entradas e saídas" ajuda="O que está aqui não se apaga. O tipo e o motivo de um desligamento, só o gestor vê.">
      {movs.length ? (
        <ol>
          {movs.map((m, i) => (
            <li key={m.registradoEm ?? i} className="flex min-h-[62px] items-center gap-4 border-b border-border py-2.5 last:border-b-0">
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-medium">{MOVIMENTO[m.tipo] || 'Movimentação'}</span>
                <span className="block text-[14px] leading-snug text-muted-foreground">
                  {m.tipo === 'desligamento'
                    ? [tipoDesligamentoTexto(m.tipoDesligamento), m.motivo].filter(Boolean).join('. ')
                    : m.vinculo ? `Vínculo ${vinculoTexto(m.vinculo)}` : 'Sem vínculo informado'}
                </span>
              </span>
              <span className="shrink-0 text-[15px] text-muted-foreground tabular-nums">{dataBR(m.data)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-[16px] text-muted-foreground">Nada por enquanto. A admissão entra quando você preenche a data em Dados, no bloco Trabalho.</p>
      )}
    </Bloco>
  );
}

export function PessoaFicha({ db, appUser, eq, aba, leads, onLeadsChanged }) {
  const { pessoa, agora } = eq;
  const [fotoAberta, setFotoAberta] = useState(false);
  const { salvarFoto, removerFoto } = useFotoDaEquipe({ db, appUser, pessoa });
  const temFoto = Boolean(fotoDe(pessoa));
  const frase = [FUNCAO_TEXTO[pessoa.funcao], pessoa.ficha?.vinculo && vinculoSelo(pessoa.ficha.vinculo), tempoTexto(pessoa, agora)].filter(Boolean).join(' · ');

  return (
    <div className="max-w-[780px]">
      <Volta to={eq.listaHref} />
      <header className="mt-4 flex items-center gap-5">
        <div className="relative shrink-0">
          <FotoDaPessoa pessoa={pessoa} grande />
          <Button variant="secondary" size="icon-sm" className="absolute -right-1.5 -bottom-1.5 ring-2 ring-background" aria-label={temFoto ? 'Trocar foto' : 'Adicionar foto'} onClick={() => setFotoAberta(true)}>
            <Camera />
          </Button>
        </div>
        <div className="min-w-0 flex-1">
          <h1 tabIndex={-1} className={cn(TITULO, 'text-[34px] [overflow-wrap:anywhere] max-sm:text-[26px]')}>{pessoa.nome}</h1>
          <p className="mt-1 text-[16px] text-muted-foreground">{frase}</p>
        </div>
        <MenuDaLinha de={pessoa.nome} itens={[
          pessoa.desligada && { nome: 'Readmitir', icone: UserCheck, fazer: () => eq.setReadmitindo(true) },
          eq.podeDesligar && { nome: 'Desligar', icone: UserMinus, grave: true, fazer: () => eq.setDesligando(true) },
          eq.podeExcluir && { nome: 'Excluir cadastro', icone: Trash2, grave: true, fazer: () => eq.excluirCadastro(pessoa) },
        ]} />
      </header>

      <div className="mt-7"><Pilulas itens={ABAS} valor={aba} mudar={eq.irParaAba} rotulo="O que ver" /></div>

      {aba === 'acesso' ? <Acesso appUser={appUser} eq={eq} />
        : aba === 'movimentacoes' ? <Movimentacoes pessoa={pessoa} />
          : <DadosDaPessoa db={db} appUser={appUser} eq={eq} leads={leads} onLeadsChanged={onLeadsChanged} />}

      {fotoAberta && <FotoDaFicha open={fotoAberta} sub="Aparece na equipe e, para quem dá aula, para os alunos." onClose={() => setFotoAberta(false)} onPicked={salvarFoto} onRemove={temFoto ? removerFoto : null} />}
    </div>
  );
}
