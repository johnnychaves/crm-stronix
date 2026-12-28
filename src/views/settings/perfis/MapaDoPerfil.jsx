// As áreas de um perfil, em linhas, e o detalhe da área aberta na gaveta
// (perfis livres, PR 2; visual novo da Gestão, 27/12/2026). A linha diz o que
// está ligado, se mudou e, comparando, o que difere, sempre em texto. O detalhe
// tem o nível, o Atende leads (em Pipeline e leads), o alcance, as ações uma a
// uma ou o papel no STRONIX Coach. As contas moram em perfisTela.js.
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../../components/gestao/button.jsx';
import { RadioGroup, RadioGroupOption } from '../../../components/gestao/radio-group.jsx';
import { Switch } from '../../../components/gestao/switch.jsx';
import { aplicarNivel, NOMES_DAS_PERMISSOES as NOMES } from '../../../lib/perfis.js';
import {
  GRUPOS_DE_AREAS, SOBRE_A_AREA, COACH_OPCOES, areaDoMapa, itensDaArea, nivelNoPerfil, seloDaArea, diferencaDaArea,
} from '../../../lib/perfisTela.js';
import { Bloco, Linha, LinhaQueAbre, Pilulas } from '../../configuracoes/pecas.jsx';

// Os níveis que a área oferece: com tela e ações, os três; só com telas (a
// Visão geral), entra ou não; sem tela própria, ligada ou não.
function niveisDa(area) {
  if (area.telas.length === 0) return [['off', 'Desligada'], ['edit', 'Ligada']];
  if (area.acoes.length === 0) return [['off', 'Não entra'], ['view', 'Entra']];
  return [['off', 'Não entra'], ['view', 'Só vê'], ['edit', 'Vê e mexe']];
}

function textoDaDiferenca(area, d) {
  const outro = d.outro && (area.coach ? 'Papel diferente' : 'Atende leads diferente');
  return [outro, d.mais && `${d.mais} a mais`, d.menos && `${d.menos} a menos`].filter(Boolean).join(', ');
}

export function ListaDasAreas({ rascunho, abrir, cmp, mudadas }) {
  return (
    <div role="group" aria-label="Áreas do perfil">
      {GRUPOS_DE_AREAS.map(([grupo, ids]) => (
        <div key={grupo} className="mt-5 first:mt-2">
          <h3 className="text-[14px] font-medium text-muted-foreground">{grupo}</h3>
          <ul>
            {ids.map((id) => {
              const area = areaDoMapa(id);
              const selo = seloDaArea(area, rascunho);
              const dif = textoDaDiferenca(area, diferencaDaArea(area, rascunho, cmp));
              return (
                <LinhaQueAbre
                  key={id}
                  onClick={() => abrir(id)}
                  nome={<>{area.nome}{mudadas.includes(id) && <span className="ml-2 text-[14px] font-normal text-muted-foreground">mudou</span>}</>}
                  sub={dif ? <span className="text-atencao-texto">{dif} em relação ao {cmp.nome}</span> : undefined}
                  valor={<span className={selo.nivel === 'off' ? undefined : 'text-foreground'}>{selo.texto}</span>}
                />
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

const Diferente = ({ children }) => <span className="block text-atencao-texto">{children}</span>;

// `atendeTravado` é o motivo de o Atende leads não mudar (perfil de fábrica
// ou com gente), ou null.
export function DetalheDaArea({ areaId, rascunho, onChange, cmp, atendeTravado }) {
  const area = areaDoMapa(areaId);
  const { permissoes } = rascunho;

  if (area.coach) {
    const coach = rascunho.coach || 'off';
    return (
      <>
        <RadioGroup aria-label="Papel no STRONIX Coach" value={coach} onValueChange={(v) => onChange({ ...rascunho, coach: v })} className="mt-3 grid gap-0">
          {COACH_OPCOES.map(([v, nome, sobre]) => (
            <RadioGroupOption key={v} value={v} className="-mx-3 flex min-h-[62px] items-center justify-between gap-4 rounded-2xl px-3 py-2.5 text-left hover:bg-muted">
              <span>
                <span className="block text-[16px] font-medium">{nome}</span>
                <span className="block text-[14px] text-muted-foreground">{sobre}</span>
              </span>
              <Check aria-hidden="true" className={cn('size-5 shrink-0', coach !== v && 'invisible')} />
            </RadioGroupOption>
          ))}
        </RadioGroup>
        <p className="mt-4 text-[14px] text-muted-foreground">
          {cmp && (cmp.coach || 'off') !== coach && <Diferente>No perfil {cmp.nome}, o papel é outro.</Diferente>}
          Vale no próximo login da pessoa no STRONIX Coach, que confere o acesso de hora em hora.
        </p>
      </>
    );
  }

  const nivel = nivelNoPerfil(area, rascunho);
  const itens = itensDaArea(area);
  const ligadas = itens.filter((p) => permissoes.includes(p)).length;
  const alcance = rascunho.alcance?.[area.id] === 'meu' ? 'meu' : 'tudo';
  const mostraItens = itens.length > 1 && (nivel === 'edit' || (area.acoes.length === 0 && nivel !== 'off'));

  const setNivel = (v) => onChange({ ...rascunho, permissoes: aplicarNivel(permissoes, area, v) });
  const alternar = (p, ligar) => {
    const sem = permissoes.filter((x) => x !== p);
    let novas = ligar ? [...sem, p] : sem;
    // Ação ligada em área com tela traz a tela junto.
    if (ligar && area.acoes.includes(p) && !area.telas.some((t) => novas.includes(t))) novas = [...novas, ...area.telas];
    onChange({ ...rascunho, permissoes: novas });
  };
  const todas = (ligar) => {
    const sem = permissoes.filter((x) => !itens.includes(x));
    const telas = ligar ? area.telas.filter((t) => !sem.includes(t)) : [];
    onChange({ ...rascunho, permissoes: ligar ? [...sem, ...itens, ...telas.filter((t) => !itens.includes(t))] : sem });
  };

  return (
    <>
      <div className="mt-3">
        <Pilulas rotulo={`Nível em ${area.nome}`} itens={niveisDa(area).map(([id, nome]) => ({ id, nome }))} valor={nivel} mudar={setNivel} />
      </div>
      {nivel === 'off' && (
        <p className="mt-3 text-[14px] text-muted-foreground">
          {area.telas.length ? `${SOBRE_A_AREA[area.id][1]} não aparece no menu desta pessoa.` : 'Nenhuma ação desta área está liberada.'}
        </p>
      )}
      {nivel === 'view' && area.acoes.length > 0 && (
        <p className="mt-3 text-[14px] text-muted-foreground">Abre a tela, mas os botões de ação ficam escondidos.</p>
      )}

      {area.id === 'leads' && (
        <Linha
          className="mt-4"
          nome="Atende leads"
          ajuda={(
            <>
              Fica com leads, tem a Meta diária de vendas e ocupa vaga do plano.
              {atendeTravado && <span className="block">{atendeTravado}</span>}
              {cmp && (cmp.atende !== false) !== (rascunho.atende !== false) && <Diferente>No perfil {cmp.nome}, {cmp.atende !== false ? 'atende' : 'não atende'}.</Diferente>}
            </>
          )}
        >
          <Switch aria-label="Atende leads" checked={rascunho.atende !== false} disabled={!!atendeTravado} onCheckedChange={(v) => onChange({ ...rascunho, atende: v })} />
        </Linha>
      )}

      {area.alcance && nivel !== 'off' && (
        <Bloco nome="Vê os dados de">
          <Pilulas
            rotulo={`Dados que vê em ${area.nome}`}
            itens={[{ id: 'tudo', nome: 'Toda a academia' }, { id: 'meu', nome: 'Só os dele' }]}
            valor={alcance}
            mudar={(v) => onChange({ ...rascunho, alcance: { ...rascunho.alcance, [area.id]: v } })}
          />
          {/* O Financeiro já vale desde o PR 5a; as outras áreas, nos PRs 5b e 6. */}
          {alcance === 'meu' && area.id !== 'financeiro' && (
            <p className="mt-2 text-[14px] text-atencao-texto">Só os dele passa a valer numa próxima atualização.</p>
          )}
        </Bloco>
      )}

      {mostraItens && (
        <Bloco
          nome={`${area.acoes.length ? 'Ações' : 'Painéis'}, ${ligadas} de ${itens.length}`}
          acao={(
            <Button variant="ghost" className="-mr-2.5 text-muted-foreground" onClick={() => todas(ligadas < itens.length)}>
              {ligadas < itens.length ? 'Ligar todas' : 'Desligar todas'}
            </Button>
          )}
        >
          {itens.map((p) => {
            const on = permissoes.includes(p);
            const nome = NOMES[p] || p;
            const dif = cmp && cmp.permissoes.includes(p) !== on;
            return (
              <Linha key={p} nome={nome} ajuda={dif ? <Diferente>O perfil {cmp.nome} {cmp.permissoes.includes(p) ? 'tem' : 'não tem'}</Diferente> : undefined}>
                <Switch aria-label={nome} checked={on} onCheckedChange={(v) => alternar(p, v)} />
              </Linha>
            );
          })}
        </Bloco>
      )}
    </>
  );
}
