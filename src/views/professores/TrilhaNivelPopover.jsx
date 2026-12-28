import { useState } from 'react';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import { Input } from '../../components/gestao/input.jsx';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/gestao/popover.jsx';
import { RadioGroup, RadioGroupOption } from '../../components/gestao/radio-group.jsx';
import { fromDateInputValue, getSafeDateOrNull, toDateInputValue } from '../../lib/dates.js';

// "Trilha e nível" do perfil, só do gestor (spec 2026-11-26, "Menu
// Carreira"): a trilha (a sugerida marcada), o nível dela e a data em que
// passou a valer. Quem segue no mesmo nível segue com a data gravada
// (`nivelDesde`), senão abrir e salvar zeraria o tempo no nível; trilha ou
// nível novo começa em hoje. A data nunca é depois de hoje, porque o nível vale
// assim que grava. Trocar a trilha pede o nível de novo. Quem grava é a tela:
// onSalvar({ trilhaId, nivel, desde }) devolve true quando gravou.
const PILULA = 'inline-flex min-h-9 items-center gap-1.5 rounded-full bg-muted px-3.5 text-[14px] font-medium transition-colors data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground pointer-coarse:min-h-11';
const ROTULO = 'text-[14px] font-semibold';

// `rotulo` troca o texto do botão (a aba Pessoas das Configurações usa "Mudar
// nível" e "Pôr na trilha"); sem ele, vale o de sempre.
export function TrilhaNivelPopover({ trilhas, trilhaId, nivel, nivelDesde = null, sugeridaId, onSalvar, rotulo = null }) {
  const [aberto, setAberto] = useState(false);
  const [trilha, setTrilha] = useState('');
  const [escolha, setEscolha] = useState('');
  // A data que a pessoa escolheu, ou null enquanto vale a do nível.
  const [dataEscolhida, setDataEscolhida] = useState(null);
  const [salvando, setSalvando] = useState(false);

  const atual = (trilhas || []).find((t) => t.id === trilhaId) ?? null;
  const temNivel = Boolean(atual?.niveis.some((n) => n.id === nivel));

  // Cada abertura começa da trilha, do nível e da data de agora.
  const abrir = (sim) => {
    if (sim) {
      setTrilha(atual ? atual.id : sugeridaId ?? '');
      setEscolha(temNivel ? nivel : '');
      setDataEscolhida(null);
    }
    if (!salvando) setAberto(sim);
  };

  const escolhida = (trilhas || []).find((t) => t.id === trilha) ?? null;
  const trocarTrilha = (id) => {
    if (id === trilha) return;
    setTrilha(id);
    setEscolha('');
  };

  const hoje = toDateInputValue(new Date());
  const mesmoNivel = temNivel && trilha === atual.id && escolha === nivel;
  const gravada = mesmoNivel ? getSafeDateOrNull(nivelDesde) : null;
  const data = dataEscolhida ?? (gravada ? toDateInputValue(gravada) : hoje);
  const desde = fromDateInputValue(data);
  const falta = !escolhida ? 'Escolha a trilha.'
    : !escolhida.niveis.some((n) => n.id === escolha) ? 'Escolha o nível.'
      : !desde ? 'Escolha a data.'
        : data > hoje ? 'A data não pode ser depois de hoje.' : null;

  const salvar = async (e) => {
    e.preventDefault();
    if (falta || salvando) return;
    setSalvando(true);
    const ok = await onSalvar({ trilhaId: escolhida.id, nivel: escolha, desde });
    setSalvando(false);
    if (ok) setAberto(false);
  };

  // A trilha arquivada só aparece para quem já está nela.
  const opcoes = (trilhas || []).filter((t) => !t.arquivada || t.id === trilhaId);

  return (
    <Popover open={aberto} onOpenChange={abrir}>
      <PopoverTrigger asChild><Button variant="secondary">{rotulo ?? (atual && temNivel ? 'Trilha e nível' : 'Definir trilha e nível')}</Button></PopoverTrigger>
      <PopoverContent align="start" className="w-[340px] max-w-[calc(100vw-2rem)] p-5">
        <form onSubmit={salvar} className="flex flex-col gap-4">
          <div>
            <p id="carreira-trilha" className={cn('mb-2', ROTULO)}>Trilha</p>
            <RadioGroup aria-labelledby="carreira-trilha" value={trilha} onValueChange={trocarTrilha} className="flex flex-wrap gap-2">
              {opcoes.map((t) => (
                <RadioGroupOption key={t.id} value={t.id} className={PILULA}>
                  {t.nome}
                  {t.id === sugeridaId && <span className="text-[13px] font-normal opacity-80">sugerida</span>}
                </RadioGroupOption>
              ))}
            </RadioGroup>
          </div>
          {escolhida && (
            <div>
              <p id="carreira-nivel" className={cn('mb-2', ROTULO)}>Nível</p>
              <RadioGroup aria-labelledby="carreira-nivel" value={escolha} onValueChange={setEscolha} className="flex flex-wrap gap-2">
                {escolhida.niveis.map((n) => <RadioGroupOption key={n.id} value={n.id} className={PILULA}>{n.nome}</RadioGroupOption>)}
              </RadioGroup>
            </div>
          )}
          <label className={cn('flex flex-col gap-2', ROTULO)}>
            Desde
            <Input type="date" value={data} max={hoje} onChange={(e) => setDataEscolhida(e.target.value)} className="font-normal" />
          </label>
          <div className="flex items-center justify-between gap-3">
            <p id="carreira-falta" role="status" className="text-[14px] text-muted-foreground">{falta}</p>
            <Button type="submit" size="lg" aria-disabled={Boolean(falta) || salvando || undefined} aria-describedby="carreira-falta">{salvando ? 'Salvando…' : 'Salvar'}</Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}
