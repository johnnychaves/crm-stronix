import { usePaginas } from '../../hooks/usePaginas.js';
import { NOTA } from '../financeiro/aparencia.js';
import { Alerta, Selo, Vazio } from '../financeiro/pecas.jsx';
import { Lista, LinhaDaPessoa } from './PerfilLista.jsx';
import { Resumo } from './pecas.jsx';

// A aba Aulas experimentais do perfil: o resumo da conversão do ciclo e as
// pessoas do pessoasDasAulas. O registro da aula não guarda se foi aula
// experimental ou freepass (decisão 7 do plano), então a lista mostra a última
// aula, a modalidade e se a pessoa se matriculou.
export function AulasTab({ conversao, pessoas, chave, janelaDias, nome }) {
  const p = conversao.professor;
  const a = conversao.academia;
  const { visiveis, listaRef, pe } = usePaginas(pessoas, chave);
  return (
    <div className="flex flex-col gap-4">
      {conversao.incompleto && <Alerta assunto="atencao">Os registros de aula de antes de setembro de 2026 estão incompletos, então a conta deste ciclo deixa de fora parte das pessoas que vieram.</Alerta>}
      <Resumo
        numeros={[
          { rotulo: 'Pessoas na conta', valor: p.vieram },
          { rotulo: 'Matricularam', valor: p.matricularam, nota: p.taxa != null && `${p.taxa}%` },
          {
            rotulo: 'Academia toda', valor: a.taxa == null ? '—' : `${a.taxa}%`, nota: `${a.matricularam} de ${a.vieram}`,
            selo: conversao.passa != null && (
              <Selo tom={conversao.passa ? 'bom' : 'aberto'}>
                {!conversao.passa ? (p.taxa >= a.taxa ? 'Empatou com a academia' : 'Abaixo da academia') : p.taxa > a.taxa ? 'Acima da academia' : 'Dentro da folga'}
              </Selo>
            ),
          },
        ]}
      />
      <p className={NOTA}>Cada pessoa conta uma vez, com aula experimental e freepass juntos. Só contrato pago conta como matrícula.</p>

      {pessoas.length === 0 ? <div ref={listaRef}><Vazio>Ninguém veio a uma aula com {nome} neste ciclo.</Vazio></div> : (
        <Lista rotulo="Aulas experimentais do ciclo" listaRef={listaRef} pe={pe}>
          {visiveis.map((quem) => (
            <LinhaDaPessoa
              key={quem.leadId}
              leadId={quem.leadId}
              nome={quem.nome || 'Sem nome'}
              marca={quem.naJanela && <Selo tom="cinza">Nos últimos {janelaDias} dias</Selo>}
              sub={quem.modalidade || 'Sem modalidade'}
              meio={quem.ultima.toLocaleDateString('pt-BR')}
              fim={quem.matriculou ? <Selo tom="bom">Matriculou</Selo> : <span className="text-muted-foreground">Ainda não</span>}
            />
          ))}
        </Lista>
      )}
      {pessoas.some((x) => x.naJanela) && (
        <p className={NOTA}>Quem veio nos últimos {janelaDias} dias aparece na lista, mas ainda não conta na conversão: falta tempo para a pessoa decidir.</p>
      )}
    </div>
  );
}
