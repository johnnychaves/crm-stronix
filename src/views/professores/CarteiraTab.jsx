import { useState } from 'react';
import { cn } from '@/lib/utils';
import { calendarDaysBetween, getSafeDateOrNull } from '../../lib/dates.js';
import { usePaginas } from '../../hooks/usePaginas.js';
import { FOCO, NOTA } from '../financeiro/aparencia.js';
import { Pilulas, Selo, Vazio } from '../financeiro/pecas.jsx';
import { Lista, LinhaDaPessoa } from './PerfilLista.jsx';

// A aba Carteira do perfil: as linhas do carteiraDoCiclo, com as pílulas de
// situação e o aviso de quem não tem CPF. As pílulas e o "Ver quem são" são
// estado da aba, e não do endereço: é um recorte dentro do perfil de um
// professor, e não um filtro de tela.
const SITUACOES = [
  ['todos', 'Todos'],
  ['vencer', 'A vencer'],
  ['tolerancia', 'Na tolerância'],
  ['renovou', 'Renovou'],
  ['nao', 'Não renovou'],
];
// A cor diz a gravidade: renovou é verde, o que ainda dá para salvar é amarelo.
const SITUACAO = {
  vencer: { texto: 'A vencer', tom: 'cinza' },
  tolerancia: { texto: 'Na tolerância', tom: 'aberto' },
  renovou: { texto: 'Renovou', tom: 'bom' },
  nao: { texto: 'Não renovou', tom: 'ruim' },
  trancado: { texto: 'Trancado', tom: 'cinza' },
};
const DEPOIS_DE_VENCER = { renovou: 'Contrato novo em seguida', tolerancia: 'Ainda dá para renovar' };
// O selo da linha: o trancado é "A vencer" no filtro, mas o selo diz Trancado.
const situacaoDe = (l) => SITUACAO[l.situacao === 'vencer' && l.estado === 'trancado' ? 'trancado' : l.situacao];

const dataBr = (d) => getSafeDateOrNull(d)?.toLocaleDateString('pt-BR') ?? null;

const DuasLinhas = ({ titulo, children }) => (
  <>
    <span className="block text-foreground">{titulo}</span>
    {children}
  </>
);

function Vencimento({ linha, agora }) {
  const data = dataBr(linha.vence);
  if (!data) return 'Sem data';
  if (linha.situacao === 'vencer' && linha.estado === 'trancado') {
    return <DuasLinhas titulo="Trancado"><span className="block text-[13px]">O fim previsto, {data}, anda com o trancamento</span></DuasLinhas>;
  }
  if (linha.situacao === 'vencer') {
    const dias = calendarDaysBetween(agora, linha.vence);
    return (
      <DuasLinhas titulo={`Vence em ${data}`}>
        {dias != null && dias <= 30 && (
          <span className="block text-[13px] font-medium text-atencao-texto">
            {dias <= 0 ? 'vence hoje' : dias === 1 ? 'daqui a 1 dia' : `daqui a ${dias} dias`}
          </span>
        )}
      </DuasLinhas>
    );
  }
  return (
    <DuasLinhas titulo={`Venceu em ${data}`}>
      <span className="block text-[13px]">{DEPOIS_DE_VENCER[linha.situacao] ?? (linha.emDia ? 'Voltou com outro contrato' : 'Saiu da carteira')}</span>
    </DuasLinhas>
  );
}

export function CarteiraTab({ linhas, chave, planosById, agora, descricao, professorLogado }) {
  const [filtro, setFiltro] = useState('todos');
  const [soSemCpf, setSoSemCpf] = useState(false);

  const semCpf = linhas.filter((l) => l.semCpf).length;
  const base = soSemCpf ? linhas.filter((l) => l.semCpf) : linhas;
  const conta = (k) => (k === 'todos' ? base.length : base.filter((l) => l.situacao === k).length);
  const lista = filtro === 'todos' ? base : base.filter((l) => l.situacao === filtro);
  const { visiveis, listaRef, pe } = usePaginas(lista, `${chave}|${filtro}|${soSemCpf}`);

  return (
    <div className="flex flex-col gap-4">
      <p className={NOTA}>{descricao}</p>
      <Pilulas
        rotulo="Filtrar por situação"
        className="self-start"
        opcoes={SITUACOES.map(([id, nome]) => ({ id, nome, qtd: conta(id) }))}
        valor={filtro}
        onValor={setFiltro}
      />

      {semCpf > 0 && (
        <p data-assunto="atencao" className="rounded-2xl bg-tinta px-4 py-3 text-[14px] leading-5">
          {soSemCpf
            ? <>Mostrando só {semCpf === 1 ? 'o aluno' : `os ${semCpf} alunos`} sem CPF no cadastro. </>
            : (
              <>
                {semCpf === 1
                  ? '1 aluno não tem CPF no cadastro e não consegue responder o NPS. '
                  : `${semCpf} alunos não têm CPF no cadastro e não conseguem responder o NPS. `}
                {professorLogado ? 'Peça o CPF ao aluno e avise a recepção para completar o cadastro. ' : 'Peça o CPF na recepção e complete o cadastro. '}
              </>
            )}
          <button type="button" className={cn('rounded font-semibold text-assunto-texto hover:underline pointer-coarse:min-h-11', FOCO)} onClick={() => setSoSemCpf((v) => !v)}>
            {soSemCpf ? 'Mostrar todos' : 'Ver quem são'}
          </button>
        </p>
      )}

      {lista.length === 0 ? <div ref={listaRef}><Vazio>Ninguém nesta situação.</Vazio></div> : (
        <Lista rotulo="Carteira do professor" listaRef={listaRef} pe={pe}>
          {visiveis.map((l) => {
            const situacao = situacaoDe(l);
            return (
              <LinhaDaPessoa
                key={l.lead.id}
                lead={l.lead}
                leadId={l.lead.id}
                nome={l.lead.name || 'Sem nome'}
                marca={l.semCpf && <Selo tom="aberto">Sem CPF</Selo>}
                sub={planosById.get(l.contrato?.planId)?.name || l.contrato?.planName || (l.contrato?.planId ? 'Plano fora do catálogo' : 'Contrato sem plano')}
                meio={<Vencimento linha={l} agora={agora} />}
                fim={<Selo tom={situacao.tom}>{situacao.texto}</Selo>}
              />
            );
          })}
        </Lista>
      )}
    </div>
  );
}
