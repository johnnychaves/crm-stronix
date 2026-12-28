// Os cadastros do Contas a pagar: as contas de todo mês, os fornecedores e as
// categorias. Nada se apaga, só se desliga, porque as contas já lançadas
// apontam para eles.
import { useId, useRef, useState } from 'react';
import { Button } from '../../../components/gestao/button.jsx';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../../components/gestao/sheet.jsx';
import { Switch } from '../../../components/gestao/switch.jsx';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../../components/gestao/tabs.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { cn } from '../../../lib/utils.js';
import { brl } from '../../../lib/financeiro/telaFinanceiro.js';
import { LIMITES_DA_CONTA, nomeDaCategoria } from '../../../lib/contasPagar/contas.js';
import { fraseDoModelo, ordenarModelos, somaPorMes, terminou } from '../../../lib/contasPagar/recorrentes.js';
import { fornecedorVazio, ordenarFornecedores, problemaDoFornecedor, rascunhoDoFornecedor } from '../../../lib/contasPagar/fornecedores.js';
import { ligarFornecedor, ligarModelo, novaCategoria, problemaDaCategoria, salvarCategorias, salvarFornecedor } from '../../../lib/contasPagar/cadastrosWrites.js';
import { CampoDaJanela, Pilulas } from '../../ficha/CamposDaJanela.jsx';
import { useGravar } from './useGravar.js';

const ABAS = [
  { id: 'mensal', nome: 'Todo mês', pode: 'lancar' },
  { id: 'fornecedores', nome: 'Fornecedores', pode: 'lancar' },
  { id: 'categorias', nome: 'Categorias', pode: 'categorias' },
];

const Vazio = ({ children }) => <p className="px-6 py-5 text-[15px] leading-6 text-muted-foreground">{children}</p>;
const Erro = ({ children }) => <p role="alert" className="px-6 pt-4 text-[14px] text-grave-texto empty:hidden">{children}</p>;

// Uma linha da lista: o nome, o que diz dela, o Editar e a chave.
function Item({ nome, apoio, ligado, chave = true, busy, onEditar, onLigar }) {
  return (
    <li className="mx-6 flex min-h-[62px] items-center gap-3 border-b border-border py-2.5 last:border-b-0">
      <span className="min-w-0 flex-1">
        <span className={cn('block truncate text-[15px] font-semibold', !ligado && 'text-muted-foreground')}>{nome}</span>
        <span className="block text-[14px] leading-5 text-muted-foreground tabular-nums empty:hidden">{[!ligado && 'Desligado', apoio].filter(Boolean).join(' · ')}</span>
      </span>
      <Button variant="ghost" data-editar={nome} onClick={onEditar} aria-label={`Editar ${nome}`}>Editar</Button>
      {chave && <Switch checked={ligado} disabled={busy} onCheckedChange={onLigar} aria-label={`${nome}: ligado`} />}
    </li>
  );
}

function TodoMes({ db, appUser, hoje, modelos, erroDaLeitura, onEditar, onNova }) {
  const toast = useToast();
  const { busy, erro, gravar } = useGravar();
  if (erroDaLeitura) return <Vazio>Não deu para ler as contas de todo mês. Recarregue a página.</Vazio>;
  if (!modelos) return <Vazio>Carregando…</Vazio>;
  const ligar = (m, ativo) => gravar(async () => {
    await ligarModelo({ db, appUser, modelo: m, ativo, hoje });
    toast.success(ativo ? 'Conta ligada de novo.' : 'Conta desligada. As que já foram lançadas continuam.');
  });
  return (
    <>
      <Erro>{erro}</Erro>
      {modelos.length ? (
        <>
          <p className="px-6 pt-5 text-[15px] text-muted-foreground">Ligadas, somam <b className="font-semibold tabular-nums text-foreground">{brl(somaPorMes(modelos, hoje))}</b> por mês.</p>
          <ul className="mt-2">
            {ordenarModelos(modelos).map((m) => (
              <Item key={m.id} nome={m.descricao} apoio={fraseDoModelo(m, hoje)} ligado={m.ativo} chave={!terminou(m, hoje)} busy={busy} onEditar={() => onEditar(m)} onLigar={(v) => ligar(m, v)} />
            ))}
          </ul>
        </>
      ) : <Vazio>Aluguel, luz, internet: lance uma vez, e a conta aparece sozinha todo mês.</Vazio>}
      <div className="px-6 py-4"><Button size="lg" variant="secondary" onClick={onNova}>Nova conta de todo mês</Button></div>
    </>
  );
}

function FormDoFornecedor({ db, appUser, fornecedor, fornecedores, categorias, onFechar }) {
  const toast = useToast();
  const [r, setR] = useState(() => (fornecedor ? rascunhoDoFornecedor(fornecedor) : fornecedorVazio()));
  const { busy, erro, limparErro, gravar } = useGravar(onFechar);
  const muda = (patch) => { limparErro(); setR((antes) => ({ ...antes, ...patch })); };
  const problema = problemaDoFornecedor(r, fornecedores, fornecedor?.id);
  const salvar = (e) => {
    e.preventDefault();
    if (problema) return;
    gravar(async () => {
      await salvarFornecedor({ db, appUser, fornecedor, rascunho: r, fornecedores });
      toast.success(fornecedor ? 'Fornecedor salvo.' : 'Fornecedor cadastrado.');
    });
  };
  const campo = (nome, rotulo, max, props = {}) => (
    <CampoDaJanela nome={nome === 'nome' ? rotulo : `${rotulo} (opcional)`} value={r[nome]} maxLength={max} onChange={(e) => muda({ [nome]: e.target.value })} {...props} />
  );
  return (
    <form onSubmit={salvar} inert={busy || undefined} className="flex flex-col gap-4 px-6 py-5">
      {campo('nome', 'Nome', LIMITES_DA_CONTA.fornecedor, { autoFocus: true })}
      {campo('documento', 'CNPJ ou CPF', LIMITES_DA_CONTA.documento, { inputMode: 'numeric' })}
      {campo('contato', 'Contato', LIMITES_DA_CONTA.contato, { placeholder: 'Telefone, e-mail ou nome' })}
      {campo('pix', 'Chave Pix', LIMITES_DA_CONTA.pix)}
      <div>
        <h4 className="px-1 pb-1.5 text-[14px] font-semibold">Categoria de costume (opcional)</h4>
        <Pilulas nome="Categoria de costume" itens={categorias.filter((c) => c.ativa || c.id === r.categoriaId).map((c) => [c.id, c.nome])} valor={r.categoriaId} onMudar={(v) => muda({ categoriaId: v })} />
      </div>
      <p role="status" className={cn('min-h-5 px-1 text-[14px]', erro ? 'text-grave-texto' : 'text-muted-foreground')}>{erro || problema}</p>
      <div className="flex justify-end gap-2">
        <Button type="button" size="lg" variant="secondary" onClick={onFechar}>Voltar</Button>
        <Button type="submit" size="lg" aria-disabled={busy || Boolean(problema)}>{busy ? 'Gravando…' : 'Salvar'}</Button>
      </div>
    </form>
  );
}

function Fornecedores({ db, appUser, fornecedores, erroDaLeitura, categorias }) {
  const [aberto, setAberto] = useState(null);
  const lista = useRef(null);
  const { busy, erro, gravar } = useGravar();
  if (erroDaLeitura) return <Vazio>Não deu para ler os fornecedores. Recarregue a página.</Vazio>;
  if (!fornecedores) return <Vazio>Carregando…</Vazio>;
  const fechar = () => {
    setAberto(null);
    setTimeout(() => lista.current?.querySelector('[data-novo]')?.focus(), 0);
  };
  if (aberto) return <FormDoFornecedor db={db} appUser={appUser} fornecedor={aberto.fornecedor} fornecedores={fornecedores} categorias={categorias} onFechar={fechar} />;
  return (
    <div ref={lista}>
      <Erro>{erro}</Erro>
      {fornecedores.length ? (
        <ul>
          {ordenarFornecedores(fornecedores).map((f) => (
            <Item
              key={f.id}
              nome={f.nome}
              apoio={[f.categoriaId && nomeDaCategoria(f.categoriaId, categorias), f.contato, f.documento].filter(Boolean).join(' · ')}
              ligado={f.ativo !== false}
              busy={busy}
              onEditar={() => setAberto({ fornecedor: f })}
              onLigar={(v) => gravar(() => ligarFornecedor({ db, appUser, fornecedor: f, ativo: v }))}
            />
          ))}
        </ul>
      ) : <Vazio>Quem você escrever em “Para quem” ao lançar uma conta aparece aqui.</Vazio>}
      <div className="px-6 py-4"><Button size="lg" variant="secondary" data-novo="" onClick={() => setAberto({ fornecedor: null })}>Novo fornecedor</Button></div>
    </div>
  );
}

function Categorias({ db, appUser, categorias, pronta, erroDaLeitura }) {
  const [aberta, setAberta] = useState(null);
  const [nome, setNome] = useState('');
  const { busy, erro, limparErro, gravar } = useGravar();
  const id = useId();
  if (erroDaLeitura) return <Vazio>Não deu para ler as categorias. Recarregue a página.</Vazio>;
  if (!pronta) return <Vazio>Carregando…</Vazio>;
  const abrir = (c) => { limparErro(); setAberta(c?.id || 'nova'); setNome(c?.nome || ''); };
  const problema = aberta ? problemaDaCategoria(nome, categorias, aberta) : '';
  const gravarLista = (lista) => gravar(() => salvarCategorias({ db, appUser, categorias: lista }));
  const salvar = async (e) => {
    e.preventDefault();
    if (problema) return;
    const lista = aberta === 'nova'
      ? [...categorias, novaCategoria(nome)]
      : categorias.map((c) => (c.id === aberta ? { ...c, nome: nome.trim() } : c));
    if (await gravarLista(lista)) setAberta(null);
  };
  const form = (
    <form onSubmit={salvar} className="px-6 py-3">
      <label htmlFor={id} className="sr-only">Nome da categoria</label>
      <div className="flex flex-wrap items-center gap-2">
        <input id={id} autoFocus value={nome} maxLength={LIMITES_DA_CONTA.categoria} autoComplete="off" onChange={(e) => { limparErro(); setNome(e.target.value); }} className="h-11 min-w-40 flex-1 rounded-[14px] bg-muted px-4 text-[16px] outline-none focus-visible:anel-foco" />
        <Button type="submit" size="lg" aria-disabled={busy || Boolean(problema)}>Salvar</Button>
        <Button type="button" size="lg" variant="ghost" onClick={() => setAberta(null)}>Voltar</Button>
      </div>
      <p role="status" className="mt-1.5 min-h-[18px] text-[13px] text-muted-foreground">{nome.trim() ? problema : ''}</p>
    </form>
  );
  return (
    <>
      <Erro>{erro}</Erro>
      <ul>
        {categorias.map((c) => (aberta === c.id ? <li key={c.id} className="border-b border-border">{form}</li> : (
          <Item
            key={c.id}
            nome={c.nome}
            apoio={c.dica}
            ligado={c.ativa}
            busy={busy}
            onEditar={() => abrir(c)}
            onLigar={(v) => gravarLista(categorias.map((x) => (x.id === c.id ? { ...x, ativa: v } : x)))}
          />
        )))}
      </ul>
      <div>
        {aberta === 'nova' ? form : <div className="px-6 py-4"><Button size="lg" variant="secondary" onClick={() => abrir(null)}>Nova categoria</Button></div>}
      </div>
    </>
  );
}

export function CadastrosGaveta({ db, appUser, hoje, pode, aba: inicial, recorrentes, fornecedores, categorias, onEditarModelo, onNovaMensal, onClose }) {
  const abas = ABAS.filter((a) => pode[a.pode]);
  const [aba, setAba] = useState(() => (abas.some((a) => a.id === inicial) ? inicial : abas[0]?.id));
  const comum = { db, appUser };
  return (
    <Sheet open onOpenChange={(v) => { if (!v) onClose(); }}>
      <SheetContent data-assunto="ciano" className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[520px]">
        <header className="px-6 pt-6 pb-3">
          <SheetTitle className="pr-10 text-[22px] font-bold tracking-[-.02em]">Cadastros</SheetTitle>
          <SheetDescription className="text-[15px]">O que se repete, para quem e em que categoria.</SheetDescription>
        </header>
        <Tabs value={aba} onValueChange={setAba} className="min-h-0 flex-1 gap-0">
          <div className="px-6 pt-1 pb-2">
            <TabsList aria-label="Cadastros" className="w-full rounded-full group-data-[orientation=horizontal]/tabs:h-10">
              {abas.map((a) => <TabsTrigger key={a.id} value={a.id} className="rounded-full data-[state=active]:font-semibold data-[state=active]:shadow-sm">{a.nome}</TabsTrigger>)}
            </TabsList>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <TabsContent value="mensal" tabIndex={-1}><TodoMes {...comum} hoje={hoje} modelos={recorrentes.modelos} erroDaLeitura={recorrentes.erro} onEditar={onEditarModelo} onNova={onNovaMensal} /></TabsContent>
            <TabsContent value="fornecedores" tabIndex={-1}><Fornecedores {...comum} fornecedores={fornecedores.fornecedores} erroDaLeitura={fornecedores.erro} categorias={categorias.categorias} /></TabsContent>
            <TabsContent value="categorias" tabIndex={-1}><Categorias {...comum} categorias={categorias.categorias} pronta={categorias.pronta} erroDaLeitura={categorias.erro} /></TabsContent>
          </div>
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}
