import { useState } from 'react';
import { cn } from '@/lib/utils';
import { Switch } from '../../components/gestao/switch.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { Pergunta } from '../crm/pecas.jsx';

// A chave de um produto da Loja da Gestão, só do gestor. Ligar e desligar
// perguntam antes. `gravar(ligar)` é uma promessa; `textos` traz a pergunta, a
// frase e o aviso de cada lado: { ligar: { titulo, frase, feito }, desligar }.
// `falha(erro)` escolhe o texto da falha; sem ela, vale o de sempre.
export function ChaveDeLigar({ nome, ligada, estados = ['Ligada', 'Desligada'], textos, gravar, trava = false, falha }) {
  const toast = useToast();
  const [aberta, setAberta] = useState(false);
  const [lado, setLado] = useState('ligar');
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState('');
  const t = textos[lado];

  async function confirmar() {
    setGravando(true);
    setErro('');
    try {
      await gravar(lado === 'ligar');
      toast.success(t.feito);
      setAberta(false);
    } catch (e) {
      console.error('Loja: chave', nome, e?.code || e);
      setErro(falha?.(e) || 'Não deu para salvar. Tente de novo.');
    } finally {
      setGravando(false);
    }
  }

  return (
    <>
      <label className="relative z-10 inline-flex shrink-0 items-center gap-2 text-[14px] font-medium">
        <span className={cn(ligada ? 'text-tranquilo-texto' : 'text-muted-foreground')}>{estados[ligada ? 0 : 1]}</span>
        <Switch checked={ligada} disabled={trava} onCheckedChange={(v) => { setErro(''); setLado(v ? 'ligar' : 'desligar'); setAberta(true); }} aria-label={nome} />
      </label>
      <Pergunta aberta={aberta} titulo={t.titulo} frase={t.frase} botao={lado === 'ligar' ? 'Ligar' : 'Desligar'} erro={erro} gravando={gravando} onConfirmar={confirmar} onFechar={() => setAberta(false)} />
    </>
  );
}
