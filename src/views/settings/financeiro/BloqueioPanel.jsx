// Configurações → Financeiro → Bloqueio por inadimplência (Johnny, 24/12/2026).
// Nasce desligado. Ligar pede confirmação e diz quantos clientes ficam
// bloqueados na hora; desligar solta todo mundo, e por isso também confirma.
import { useId, useState } from 'react';
import { SettingsPanel } from '../../../components/ui/SettingsCard.jsx';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../../components/ui/dialog.jsx';
import { Switch } from '../../../components/ui/switch.jsx';
import { AppLink } from '../../../components/nav/AppLink.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { useTitulosVencidos } from '../../../hooks/useTitulosFinanceiro.js';
import { bloqueioDoCliente, vencidasPorCliente } from '../../../lib/bloqueioInadimplencia.js';
import { BLOQUEIO_DIAS_MAX, lerDias } from '../../../lib/financeiro/config.js';
import { hojeEmBrasilia } from '../../../lib/financeiro/titulos.js';
import { BOTAO_CHEIO, BOTAO_CONTORNO, BOTAO_PEQUENO } from '../../financeiro/estilos.js';
import { CampoConfig } from './CampoConfig.jsx';

const LUGARES = [
  { id: 'recepcao', titulo: 'Avisar na recepção', texto: 'O programa da catraca mostra "Bloqueado" ao lado do nome. Quem abre a catraca ainda é a Next Fit.' },
  { id: 'app', titulo: 'Travar aulas no app do aluno', texto: 'O aluno não marca aula nem entra na fila. Cancelar continua liberado.' },
  { id: 'equipe', titulo: 'Travar aulas marcadas pela equipe', texto: 'Ninguém marca aula, põe na fila nem dá horário fixo para ele.' },
];
const clientes = (n) => `${n} ${n === 1 ? 'cliente' : 'clientes'}`;

function Chave({ titulo, texto, ligado, onTrocar }) {
  const id = useId();
  return (
    <div className="flex items-start gap-4 py-3.5">
      <div className="min-w-0 flex-1">
        <p id={id} className="text-[13.5px] font-semibold text-foreground">{titulo}</p>
        <p id={`${id}-t`} className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">{texto}</p>
      </div>
      <Switch checked={ligado} aria-labelledby={id} aria-describedby={`${id}-t`} onCheckedChange={onTrocar} className="mt-0.5" />
    </div>
  );
}

export function BloqueioPanel({ db, bloqueio, dono = null, bloqueadosHref = null, onSalvar }) {
  const toast = useToast();
  const [pedindo, setPedindo] = useState(null); // 'ligar' | 'desligar'
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState('');
  const hoje = hojeEmBrasilia();
  // Quem tem "Só os dele" só lê as próprias parcelas: a conta seria de menos.
  const { titulos } = useTitulosVencidos({ db, hoje: dono ? null : hoje });
  const naConta = { bloqueio: { ...bloqueio, ligado: true } };
  const quantos = titulos
    ? [...vencidasPorCliente(titulos, hoje).values()].filter((v) => bloqueioDoCliente({ maisAntiga: v.maisAntiga, config: naConta, hoje })).length
    : null;
  const ligar = pedindo === 'ligar';

  const trocar = (campo) => async (valor) => {
    try {
      await onSalvar(campo, valor);
    } catch (e) {
      console.error('Erro ao salvar o bloqueio por inadimplência:', e?.code);
      toast.error('Não deu para salvar. Tente de novo.');
    }
  };
  async function confirmar() {
    if (gravando) return;
    setGravando(true);
    setErro('');
    try {
      await onSalvar('bloqueio.ligado', ligar);
      setPedindo(null);
    } catch (e) {
      console.error('Erro ao salvar o bloqueio por inadimplência:', e?.code);
      setErro('Não deu para salvar. Tente de novo.');
    } finally {
      setGravando(false);
    }
  }

  const depois = bloqueio.dias === 0 ? 'no dia seguinte ao vencimento' : `depois de ${bloqueio.dias} ${bloqueio.dias === 1 ? 'dia' : 'dias'} de atraso`;
  const agora = quantos == null ? '' : quantos === 0 ? 'Hoje ninguém passa desse prazo.' : `Hoje ${clientes(quantos)} ${quantos === 1 ? 'passa' : 'passam'} desse prazo.`;
  return (
    <SettingsPanel title="Bloqueio por inadimplência" hint="O cliente com parcela vencida fica bloqueado sozinho e volta sozinho quando paga." padded>
      <Chave
        titulo={bloqueio.ligado ? 'Ligado' : 'Desligado'}
        texto={bloqueio.ligado ? `O cliente é bloqueado ${depois}. ${agora}`.trim() : 'Ninguém é bloqueado por parcela vencida.'}
        ligado={bloqueio.ligado}
        onTrocar={(v) => { setErro(''); setPedindo(v ? 'ligar' : 'desligar'); }}
      />
      <div className="border-t border-border pt-4">
        <CampoConfig
          campo="bloqueio.dias"
          rotulo="Dias de folga"
          unidade="dias"
          vazio="0"
          ajuda={`Atraso até aqui não bloqueia. De 0 a ${BLOQUEIO_DIAS_MAX}.`}
          valor={bloqueio.dias}
          ler={lerDias}
          texto={(n) => String(n ?? 0)}
          onSalvar={onSalvar}
        />
      </div>
      <div className="mt-4 divide-y divide-border border-t border-border">
        {LUGARES.map((l) => <Chave key={l.id} titulo={l.titulo} texto={l.texto} ligado={bloqueio[l.id]} onTrocar={trocar(`bloqueio.${l.id}`)} />)}
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted px-3 py-2.5">
        <p className="min-w-0 flex-1 basis-[260px] text-[13px] text-foreground">Dá para liberar um cliente por alguns dias, com o motivo, na ficha dele ou em Relatórios, Clientes bloqueados.</p>
        {bloqueadosHref && <AppLink to={bloqueadosHref} className={BOTAO_PEQUENO}>Ver bloqueados</AppLink>}
      </div>
      <Dialog open={Boolean(pedindo)} onOpenChange={(v) => { if (!v && !gravando) setPedindo(null); }}>
        <DialogContent showCloseButton={false} overlayClassName="z-[130] bg-ink-950/35" className="z-[130] w-full gap-3 border-border bg-white px-6 py-5 dark:bg-ink-900 sm:max-w-[480px]">
          <DialogTitle className="font-display text-[19px] font-bold tracking-tight">{ligar ? 'Ligar o bloqueio?' : 'Desligar o bloqueio?'}</DialogTitle>
          <DialogDescription className="text-[13.5px] text-muted-foreground">
            {ligar
              ? `O cliente com parcela vencida passa a ficar bloqueado ${depois}. ${quantos == null ? '' : quantos === 0 ? 'Agora ninguém fica bloqueado.' : `Agora mesmo ${clientes(quantos)} ${quantos === 1 ? 'fica bloqueado' : 'ficam bloqueados'}.`}`.trim()
              : 'Todos os clientes bloqueados por parcela vencida ficam livres na hora. As parcelas continuam vencidas.'}
          </DialogDescription>
          {erro && <p role="alert" className="text-[13px] font-medium text-rose-700 dark:text-rose-300">{erro}</p>}
          <div className="mt-2 flex justify-end gap-2">
            <button type="button" className={BOTAO_CONTORNO} onClick={() => { if (!gravando) setPedindo(null); }}>Voltar</button>
            <button type="button" className={BOTAO_CHEIO} aria-disabled={gravando || undefined} onClick={confirmar}>{gravando ? 'Salvando…' : ligar ? 'Ligar bloqueio' : 'Desligar bloqueio'}</button>
          </div>
        </DialogContent>
      </Dialog>
    </SettingsPanel>
  );
}
