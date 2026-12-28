import { RadioGroup, RadioGroupOption } from '../../../components/gestao/radio-group.jsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../components/gestao/select.jsx';
import { NUMEROS, numerosDaBase } from '../../../lib/carreira/numeros.js';
import { mesesDaAvaliacao } from '../../../lib/carreira/periodo.js';
import { com, trocarAjuste, trocarBase, trocarFrequencia, trocarSugestao } from '../../../lib/carreira/rascunho.js';
import { Bloco } from '../../configuracoes/pecas.jsx';
import { maiuscula, MESES, NUMERO_UI, periodoTexto } from './carreiraTexto.js';
import { CampoNumero } from './CampoNumero.jsx';

// A aba Regras da trilha: quem segue, quando avalia e como cada
// número conta, com o ajuste de cada um.
// w-fit com max-w-full: do tamanho das opções, e quebra linha quando não cabe.
const SEG = 'inline-flex w-fit max-w-full flex-wrap gap-0 rounded-[20px] bg-muted p-[3px]';
const PILULA = 'inline-flex h-8 items-center rounded-full px-3.5 text-[14px] font-medium text-muted-foreground pointer-coarse:h-11 data-[state=checked]:bg-background data-[state=checked]:text-foreground data-[state=checked]:shadow-sm dark:data-[state=checked]:bg-foreground/15';
// O chip de escolha (vínculo) e o de marcar (modalidades): cheio quando escolhido.
const CHIP = 'inline-flex h-9 items-center rounded-full bg-muted px-3.5 text-[14px] font-medium text-foreground outline-none hover:bg-muted/70 focus-visible:anel-foco focus-visible:ring-offset-2 focus-visible:ring-offset-background pointer-coarse:h-11 data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground';
const AJUSTE = 'mt-2.5 flex flex-wrap items-center gap-2 text-[14px] text-foreground/80';
const VINCULOS = [['qualquer', 'Qualquer vínculo'], ['formado', 'Formados'], ['estagio', 'Estagiários']];

function Regra({ rotulo, ajuda, children }) {
  return (
    <div className="grid gap-x-7 gap-y-2 border-b border-border py-4 last:border-b-0 @xl:grid-cols-[220px_minmax(0,1fr)]">
      <div className="text-[16px] font-medium">
        {rotulo}
        {ajuda && <small className="mt-0.5 block text-[14px] font-normal leading-snug text-muted-foreground">{ajuda}</small>}
      </div>
      <div className="grid content-start gap-2.5">{children}</div>
    </div>
  );
}

function Ajuste({ id, trilha, onMudar }) {
  const campo = (k, rotulo, depois) => (
    <CampoNumero valor={trilha.ajustes[k]} onValor={(v) => onMudar((t) => trocarAjuste(t, k, v))} depois={depois} vazio="" rotulo={rotulo} className="h-9" />
  );
  if (id === 'conversao') {
    return <div className={AJUSTE}>Aulas dos últimos {campo('janelaDias', 'Dias de aula recente que ainda não contam', 'dias')} ainda não contam, porque a pessoa pode se matricular depois.</div>;
  }
  if (id === 'aderencia') {
    return <div className={AJUSTE}>A semana conta com {campo('barra', 'Aulas na semana para contar', 'aulas')} ou mais. A faixa da meta vai até {campo('faixaMax', 'Fim da faixa da meta', '%')}</div>;
  }
  if (id === 'vendas') {
    return (
      <div className={AJUSTE}>
        Contar em
        <RadioGroup aria-label="Vendas contam em" value={trilha.ajustes.vendasEm} onValueChange={(v) => onMudar((t) => trocarAjuste(t, 'vendasEm', v))} className={SEG}>
          <RadioGroupOption value="reais" className={PILULA}>reais</RadioGroupOption>
          <RadioGroupOption value="quantidade" className={PILULA}>quantidade de vendas</RadioGroupOption>
        </RadioGroup>
        <span className="text-muted-foreground">Trocar apaga as metas de vendas.</span>
      </div>
    );
  }
  return null;
}

export function TrilhaRegras({ trilha, onMudar, totalDePessoas, modalities }) {
  // As três que vêm prontas nunca mudam de base (problemaDaTrilha).
  const baseTravada = totalDePessoas > 0 || Boolean(trilha.padrao);
  const [primeiro] = mesesDaAvaliacao(trilha);
  const semestral = trilha.frequencia === 'semestral';
  const rotuloDoMes = semestral ? 'Meses da avaliação' : 'Mês da avaliação';
  const ligados = numerosDaBase(trilha.base).filter((id) => trilha.numeros[id]?.ligado);

  return (
    <div className="max-w-[780px]">
      <Bloco className="@container" nome="Quem segue">
        <Regra rotulo="Para quem">
          <div className="flex flex-wrap items-center gap-2">
            <RadioGroup aria-label="Para quem" value={trilha.base} onValueChange={(v) => onMudar((t) => trocarBase(t, v))} disabled={baseTravada} className={SEG}>
              <RadioGroupOption value="professor" className={PILULA}>Professores</RadioGroupOption>
              <RadioGroupOption value="consultor" className={PILULA}>Consultores</RadioGroupOption>
            </RadioGroup>
            {baseTravada && (
              <span className="text-[14px] text-muted-foreground">
                {trilha.padrao ? 'não muda nas trilhas que vêm prontas' : 'não muda com gente na trilha'}
              </span>
            )}
          </div>
        </Regra>
        {trilha.base === 'professor' && (
          <Regra rotulo="Sugerir para" ajuda="O gestor decide no perfil de cada pessoa.">
            <RadioGroup aria-label="Vínculo" value={trilha.sugestao.vinculo} onValueChange={(v) => onMudar((t) => trocarSugestao(t, { vinculo: v }))} className="flex flex-wrap gap-2">
              {VINCULOS.map(([v, rotulo]) => <RadioGroupOption key={v} value={v} className={CHIP}>{rotulo}</RadioGroupOption>)}
            </RadioGroup>
            {(modalities || []).length > 0 && (
              <div role="group" aria-label="Modalidades" className="flex flex-wrap gap-2">
                {modalities.map((m) => {
                  const on = trilha.sugestao.modalidadeIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => onMudar((t) => trocarSugestao(t, {
                        modalidadeIds: on ? t.sugestao.modalidadeIds.filter((x) => x !== m.id) : [...t.sugestao.modalidadeIds, m.id],
                      }))}
                      className={CHIP}
                    >
                      {m.name}
                    </button>
                  );
                })}
              </div>
            )}
            <p className="text-[14px] text-muted-foreground">Sem modalidade marcada, a trilha serve para todas.</p>
          </Regra>
        )}
      </Bloco>

      <Bloco className="@container" nome="Quando avalia">
        <Regra rotulo="Frequência">
          <RadioGroup aria-label="Frequência" value={trilha.frequencia} onValueChange={(v) => onMudar((t) => trocarFrequencia(t, v))} className={SEG}>
            <RadioGroupOption value="anual" className={PILULA}>Uma vez por ano</RadioGroupOption>
            <RadioGroupOption value="semestral" className={PILULA}>Duas vezes por ano</RadioGroupOption>
          </RadioGroup>
        </Regra>
        <Regra rotulo={rotuloDoMes}>
          <Select value={String(primeiro)} onValueChange={(v) => onMudar((t) => com(t, { mes: Number(v) }))}>
            <SelectTrigger aria-label={rotuloDoMes} className="h-10 w-[240px] rounded-full border-0 bg-muted px-4 text-[15px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(semestral ? MESES.slice(0, 6) : MESES).map((nome, i) => (
                <SelectItem key={nome} value={String(i + 1)}>
                  {semestral ? `${maiuscula(nome)} e ${MESES[i + 6]}` : maiuscula(nome)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-[14px] text-muted-foreground">{periodoTexto(trilha)}</p>
        </Regra>
        {semestral && (
          <Regra rotulo="A renovação olha" ajuda="Seis meses têm poucos vencimentos.">
            <RadioGroup aria-label="A renovação olha" value={trilha.janelaRenovacao} onValueChange={(v) => onMudar((t) => com(t, { janelaRenovacao: v }))} className={SEG}>
              <RadioGroupOption value="periodo" className={PILULA}>Só o semestre</RadioGroupOption>
              <RadioGroupOption value="12meses" className={PILULA}>12 meses até o fim do semestre</RadioGroupOption>
            </RadioGroup>
          </Regra>
        )}
      </Bloco>

      <Bloco className="@container" nome="Como cada número conta">
        {ligados.length === 0 && (
          <p className="py-4 text-[15px] text-muted-foreground">Nenhum número conta nesta trilha. Ligue um na aba Níveis e metas.</p>
        )}
        {ligados.map((id) => (
          <div key={id} className="border-b border-border py-4 last:border-b-0">
            <h3 className="text-[16px] font-medium">{NUMEROS[id].nome}</h3>
            <p className="mt-0.5 max-w-[62ch] text-[14px] leading-snug text-muted-foreground">{NUMERO_UI[id].regra}</p>
            <Ajuste id={id} trilha={trilha} onMudar={onMudar} />
          </div>
        ))}
      </Bloco>
    </div>
  );
}
