import { useState } from 'react';
import { Button } from '@/components/gestao/button';
import { Switch } from '@/components/gestao/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/gestao/table';
import { cn } from '@/lib/utils';
import { useGeneralConfig } from '../../../contexts/GeneralConfigContext.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { GRUPOS_DO_CADASTRO, igualASugestao, marcaDoCampo, quantosPede } from '../../../lib/cadastroObrigatorio.js';
import { ligarCadastro, marcarCampo, voltarParaSugestao } from '../../../lib/cadastroObrigatorioWrites.js';

// Configurações → CRM → Cadastro obrigatório (Johnny, 27/12/2026): sim ou não
// campo por campo, uma coluna para o lead e outra para o cliente. A regra mora
// em src/lib/cadastroObrigatorio.js, e cada chave grava na hora. Dá para montar
// a lista com ela desligada e ligar depois.
const GRANDE = 'align-middle data-[size=default]:h-7 data-[size=default]:w-12 [&>span]:size-6! [&>span]:data-checked:translate-x-5! data-unchecked:bg-input';
const COLUNAS = [['lead', 'Lead'], ['cliente', 'Cliente']];

function Celula({ config, quem, campo, onMarcar }) {
  const marca = marcaDoCampo(config, quem, campo);
  return (
    <TableCell className="w-20 px-0 text-center max-sm:w-[76px]">
      {marca === null && <span className="text-muted-foreground" role="img" aria-label="Não se aplica">–</span>}
      {marca === 'sempre' && <span className="text-sm text-muted-foreground">Sempre</span>}
      {typeof marca === 'boolean' && (
        <Switch
          className={GRANDE}
          checked={marca}
          aria-label={`${campo.nome}, obrigatório no ${quem}`}
          onCheckedChange={(valor) => onMarcar({ quem, id: campo.id, valor })}
        />
      )}
    </TableCell>
  );
}

export function CadastroObrigatorioSection({ db, appUser }) {
  const { cadastro } = useGeneralConfig();
  const toast = useToast();
  const [ligando, setLigando] = useState(false);
  const pronta = cadastro?.pronta === true && !cadastro.erro;
  const ligada = pronta && cadastro.ligada;
  const ctx = { db, appUser };

  const gravar = async (acao) => {
    try {
      await acao();
      return true;
    } catch (err) {
      console.error('Cadastro obrigatório: não gravou', err);
      toast.error('Não deu para salvar. Tente de novo.');
      return false;
    }
  };

  const ligar = async (valor) => {
    if (ligando) return;
    setLigando(true);
    const ok = await gravar(() => ligarCadastro(ctx, valor));
    setLigando(false);
    if (ok) toast.success(valor ? 'Cadastro obrigatório ligado.' : 'Cadastro obrigatório desligado.');
  };

  return (
    <section className="gestao rounded-3xl bg-background px-5 py-6 text-foreground sm:px-8 sm:py-8" aria-labelledby="cadastro-obrigatorio-titulo">
      <header className="flex flex-wrap-reverse items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 max-w-[36em] flex-1 basis-72">
          <h2 id="cadastro-obrigatorio-titulo" className="text-[clamp(26px,3.2vw,34px)] leading-[1.1] font-bold tracking-[-.025em] text-balance">Cadastro obrigatório</h2>
          <p className="mt-2 text-[15px] text-pretty text-muted-foreground">
            {ligada
              ? 'O lead responde o básico para vender. O cliente completa o resto na matrícula.'
              : 'Desligado, a equipe cadastra como hoje e a matrícula não pede nada da pessoa. Você pode montar a lista antes de ligar.'}
          </p>
        </div>
        <label className="ml-auto flex h-11 shrink-0 cursor-pointer items-center gap-3 text-[15px] font-medium">
          <span aria-hidden="true">{ligada ? 'Ligado' : 'Desligado'}</span>
          <Switch
            className={cn(GRANDE, 'data-[state=checked]:border-marca data-[state=checked]:bg-marca')}
            checked={ligada}
            disabled={!pronta}
            aria-busy={ligando}
            aria-label="Cadastro obrigatório"
            onCheckedChange={ligar}
          />
        </label>
      </header>

      {cadastro?.erro && <p role="alert" className="mt-5 text-[15px] text-destructive">Não deu para ler a configuração. Recarregue a página.</p>}
      {!cadastro?.erro && !pronta && <p role="status" className="mt-5 text-[15px] text-muted-foreground">Carregando…</p>}

      {pronta && (
        <>
          <Button
            variant="link"
            className={cn('mt-3 h-10 px-0 text-marca-texto', igualASugestao(cadastro) && 'invisible')}
            onClick={() => gravar(() => voltarParaSugestao(ctx))}
          >
            Voltar para a sugestão
          </Button>
          <div className="[&_[data-slot=table-container]]:overflow-visible">
            <Table className="table-fixed text-[15px]">
              <TableHeader className="sticky -top-4 z-10 bg-page md:-top-8">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="h-auto px-0 pb-3"><span className="sr-only">Campo</span></TableHead>
                  {COLUNAS.map(([quem, nome]) => (
                    <TableHead key={quem} scope="col" className="h-auto w-20 px-0 pt-3 pb-3 text-center text-sm font-semibold max-sm:w-[76px]">
                      {nome}
                      <small className="block text-[13px] font-normal text-muted-foreground">{quantosPede(cadastro, quem)} campos</small>
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              {GRUPOS_DO_CADASTRO.map((grupo) => (
                <TableBody key={grupo.id}>
                  <TableRow className="border-0 hover:bg-transparent">
                    <TableHead colSpan={3} scope="rowgroup" className="h-auto px-0 pt-9 pb-1.5 text-base font-semibold tracking-[-.015em] whitespace-normal">
                      {grupo.nome}
                      <small className="block text-sm font-normal tracking-normal text-muted-foreground">{grupo.ajuda}</small>
                    </TableHead>
                  </TableRow>
                  {grupo.campos.map((campo) => (
                    <TableRow key={campo.id} className="h-[58px] border-b! hover:bg-transparent">
                      <TableCell className="px-0 py-2.5 pr-4 whitespace-normal">
                        <span className="font-medium">{campo.nome}</span>
                        {campo.ajuda && <small className="block text-[13.5px] leading-snug text-muted-foreground">{campo.ajuda}</small>}
                      </TableCell>
                      {COLUNAS.map(([quem]) => (
                        <Celula key={quem} config={cadastro} quem={quem} campo={campo} onMarcar={(m) => gravar(() => marcarCampo(ctx, m))} />
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              ))}
            </Table>
          </div>
          <p className="mt-8 max-w-[44em] text-[14.5px] text-pretty text-muted-foreground">
            Só a equipe é barrada, no Novo lead e na matrícula. Quem chega pelo Stronizap ou pelo link de indicação entra do mesmo jeito, e a ficha mostra o que falta. RG, profissão, estado civil e contato de emergência continuam na ficha, sem obrigar ninguém.
          </p>
        </>
      )}
    </section>
  );
}
