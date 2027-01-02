import { useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { Input } from '../../components/gestao/input.jsx';
import { RadioGroup, RadioGroupOption } from '../../components/gestao/radio-group.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { camposDoPremio, DESENHOS, NOME_MAX, problemaDoPremio, RASCUNHO_NOVO, rascunhoDe, RETIRAR_MAX, PREMIO_PONTOS_MAX, SUB_MAX } from '../../lib/clube/premios.js';
import { lerInteiro, valorDosPontos } from '../../lib/clube/tela.js';
import { excluirPremio, salvarPremio } from '../../lib/clubeWrites.js';
import { AREA, CAMPO } from '../crm/aparencia.js';
import { GavetaDoCrm, LinhaDaChave, PeDaGaveta, Quadro, Rotulado } from '../crm/pecas.jsx';
import { Desenho } from './desenhos.jsx';

// O prêmio novo e o que se edita. A gaveta guarda o prêmio como estava quando
// abriu: a gravação leva só o que mudou, e o estoque anda sozinho a cada troca.
export function PremioGaveta({ db, appUser, premio, premios, onClose }) {
  const toast = useToast();
  const [antes] = useState(premio);
  const [r, setR] = useState(() => (premio ? rascunhoDe(premio) : { ...RASCUNHO_NOVO }));
  const [tentou, setTentou] = useState(false);
  const [gravando, setGravando] = useState(false);
  const [tirando, setTirando] = useState(false);
  const [falha, setFalha] = useState('');
  const corpo = useRef(null);

  const outros = premios.filter((p) => p.id !== antes?.id);
  const problema = problemaDoPremio(r, outros);
  const erroDe = (campo) => (tentou && problema?.campo === campo ? problema.texto : null);
  const muda = (campo) => (e) => setR((v) => ({ ...v, [campo]: e.target.value }));
  const props = (campo) => ({
    id: `premio-${campo}`, name: `premio-${campo}`, value: r[campo], onChange: muda(campo), autoComplete: 'off', className: CAMPO,
    'aria-invalid': Boolean(erroDe(campo)) || undefined, 'aria-describedby': `premio-${campo}-dica`,
  });
  const pontos = lerInteiro(r.pontos, [1, PREMIO_PONTOS_MAX]);

  async function gravar(fazer, aviso) {
    if (gravando) return;
    setGravando(true);
    setFalha('');
    try {
      await fazer();
      toast.success(aviso);
      onClose();
    } catch (e) {
      console.error('PremioGaveta', e?.code);
      setFalha('Não deu para salvar. Tente de novo.');
      setGravando(false);
    }
  }
  function salvar() {
    setTentou(true);
    if (problema) {
      corpo.current?.querySelector(`#premio-${problema.campo}`)?.focus();
      return;
    }
    const campos = camposDoPremio(r, antes);
    if (!Object.keys(campos).length) { onClose(); return; }
    gravar(() => salvarPremio({ db, id: antes?.id ?? null, campos, appUser }), antes ? 'Prêmio salvo.' : 'Prêmio criado.');
  }

  const campo = (nome, extra) => <Input {...props(nome)} {...extra} />;
  const rotulado = (nome, rotulo, nota, dica) => ({ rotulo, nota, dica, htmlFor: `premio-${nome}`, notaId: `premio-${nome}-dica`, erroId: `premio-${nome}-dica`, erro: erroDe(nome) });
  return (
    <GavetaDoCrm
      titulo={antes ? 'Editar prêmio' : 'Novo prêmio'} rascunho gravando={gravando} onFechar={onClose}
      sub={antes ? 'O código que já foi trocado não muda.' : r.ativo ? 'Aparece no app assim que você salvar.' : 'Fica guardado aqui, e o aluno não vê.'}
      pe={(
        <PeDaGaveta
          aviso={falha} erro botao={antes ? 'Salvar' : 'Criar prêmio'} gravando={gravando} onCancelar={onClose} onSalvar={salvar}
          apagar={antes && {
            texto: tirando ? 'Tirar' : 'Tirar do clube', pergunta: 'Tirar do clube? Quem já trocou ainda retira o prêmio.', pedindo: tirando, setPedindo: setTirando,
            onApagar: () => gravar(() => excluirPremio({ db, id: antes.id, appUser }), `${antes.nome} saiu do clube.`),
          }}
        />
      )}
    >
      <div ref={corpo} className="flex flex-col gap-6">
        <Quadro as="div" className="flex items-center gap-4 p-3">
          <Desenho nome={r.desenho} className="h-[86px] w-[96px] flex-none rounded-2xl" />
          <div className="min-w-0">
            <p className="truncate text-[16px] font-semibold">{r.nome.trim() || 'Nome do prêmio'}</p>
            {r.sub.trim() && <p className="truncate text-[14px] text-muted-foreground">{r.sub}</p>}
            <p className="mt-1 text-[17px] font-semibold tabular-nums">{pontos ? `${pontos.toLocaleString('pt-BR')} pontos` : 'Pontos'}</p>
          </div>
        </Quadro>
        <Rotulado {...rotulado('nome', 'Nome')}>{campo('nome', { maxLength: NOME_MAX })}</Rotulado>
        <Rotulado {...rotulado('sub', 'Descrição curta, se quiser')}>{campo('sub', { maxLength: SUB_MAX, placeholder: 'Ex.: garrafa de 500 ml' })}</Rotulado>
        <div className="grid grid-cols-2 gap-3">
          <Rotulado {...rotulado('pontos', 'Pontos', pontos ? `Vale ${valorDosPontos(pontos)} para o aluno.` : '10 pontos valem R$ 1.')}>{campo('pontos', { inputMode: 'numeric' })}</Rotulado>
          <Rotulado {...rotulado('estoque', 'Estoque', 'Cada troca tira um.')}>{campo('estoque', { inputMode: 'numeric', placeholder: 'Sem limite' })}</Rotulado>
        </div>
        <Rotulado {...rotulado('retirar', 'Como o aluno retira')}>
          <textarea {...props('retirar')} rows={2} maxLength={RETIRAR_MAX} className={cn(AREA, 'resize-none')} />
        </Rotulado>
        <div>
          <p id="premio-desenhos" className="mb-2 text-[14px] font-semibold">Desenho</p>
          <RadioGroup value={r.desenho} onValueChange={(desenho) => setR((v) => ({ ...v, desenho }))} aria-labelledby="premio-desenhos" className="grid grid-cols-5 gap-1.5">
            {DESENHOS.map((d) => (
              <RadioGroupOption key={d.id} value={d.id} aria-label={d.nome} className={cn('overflow-hidden rounded-2xl border-2 p-0.5 outline-none focus-visible:anel-foco', r.desenho === d.id ? 'border-marca' : 'border-transparent')}>
                <Desenho nome={d.id} className="aspect-square w-full rounded-xl" />
              </RadioGroupOption>
            ))}
          </RadioGroup>
        </div>
        <LinhaDaChave nome="Aparece no app" nota="Desligado, ele fica guardado aqui e o aluno não vê." ligada={r.ativo} onMudar={(ativo) => setR((v) => ({ ...v, ativo }))} />
      </div>
    </GavetaDoCrm>
  );
}
