// Os dados de uma pessoa da equipe, para ler, em três blocos. Editar abre a
// gaveta do bloco, e o "Adicionar" de um dado vazio a abre com o cursor nele.
// Cada bloco grava só as chaves dele (useFichaDados).
import { useId, useRef, useState } from 'react';
import { Button } from '../../../components/gestao/button.jsx';
import { RadioGroup, RadioGroupOption } from '../../../components/gestao/radio-group.jsx';
import { AppLink } from '../../../components/nav/AppLink.jsx';
import { useBuscaCep } from '../../../hooks/useBuscaCep.js';
import { useFichaDados } from '../../../hooks/useFichaDados.js';
import { cn } from '../../../lib/utils.js';
import { TRATAMENTOS, VINCULOS, admissaoDe, dataBR, tempoDeCasa, vinculoTexto } from '../../../lib/equipe/ficha.js';
import { isClientLead } from '../../../lib/leads.js';
import { formatCPF, formatPhone } from '../../../lib/masks.js';
import { professorModalityNames } from '../../../lib/professores.js';
import { nivelTexto } from '../../../lib/professor/metas.js';
import { hrefFor } from '../../../lib/routes.js';
import { CHIP, FIELD_INPUT, FOCO } from '../estilos.js';
import { Bloco, Gaveta, Linha } from '../pecas.jsx';

const TITULOS = { identidade: 'Identidade', contato: 'Contato', trabalho: 'Trabalho' };

function enderecoTexto(end) {
  if (!end) return '';
  const cidade = end.city && `${end.city}${end.state ? `/${end.state}` : ''}`;
  return [end.street, end.number, end.complement, end.neighborhood, cidade, end.cep].filter(Boolean).join(', ');
}

// Um campo da gaveta: rótulo em cima e o erro embaixo, quando é nele.
function Campo({ rotulo, ajuda, erro, className, children }) {
  const id = useId();
  return (
    <div className={cn('min-w-0', className)}>
      <label htmlFor={id} className="mb-1.5 block text-[14px] font-medium">{rotulo}</label>
      {children({ id, 'aria-invalid': erro ? true : undefined, 'aria-describedby': erro || ajuda ? `${id}-nota` : undefined })}
      {(erro || ajuda) && <p id={`${id}-nota`} role={erro ? 'alert' : undefined} className={cn('mt-1.5 text-[14px]', erro ? 'text-grave-texto' : 'text-muted-foreground')}>{erro || ajuda}</p>}
    </div>
  );
}

// Escolha em pílulas: uma só (`opcoes` com { id, label }) ou várias.
function Pilhas({ nome, rotulo, erro, children }) {
  const id = useId();
  return (
    <div data-campo={nome}>
      <p id={id} className="mb-2 text-[14px] font-medium">{rotulo}</p>
      {children({ 'aria-labelledby': id, className: 'flex flex-wrap gap-2' })}
      {erro && <p role="alert" className="mt-1.5 text-[14px] text-grave-texto">{erro}</p>}
    </div>
  );
}

function Formulario({ aberto, set, setForm, prof, comTratamento, modalities }) {
  const { form } = aberto;
  const { buscando, buscar } = useBuscaCep(setForm('contato'));
  const erroDe = (nome) => (aberto.erro && aberto.campo === nome ? aberto.erro : null);
  const texto = (rotulo, nome, { mascara, className, ajuda, ...props } = {}) => (
    <Campo rotulo={rotulo} ajuda={ajuda} erro={erroDe(nome)} className={className}>
      {(a) => (
        <input {...a} name={nome} autoComplete="off" className={FIELD_INPUT} value={form[nome] ?? ''}
          onChange={(e) => set(nome, mascara ? mascara(e.target.value) : e.target.value)} {...props} />
      )}
    </Campo>
  );
  const umaDe = (nome, rotulo, opcoes) => (
    <Pilhas nome={nome} rotulo={rotulo} erro={erroDe(nome)}>
      {(a) => (
        <RadioGroup value={form[nome]} onValueChange={(v) => set(nome, v)} {...a}>
          {opcoes.map((o) => <RadioGroupOption key={o.id} value={o.id} className={CHIP}>{o.label}</RadioGroupOption>)}
        </RadioGroup>
      )}
    </Pilhas>
  );

  if (aberto.bloco === 'identidade') {
    return (
      <>
        {texto('Nome completo', 'nome')}
        {texto('CPF', 'cpf', { inputMode: 'numeric', placeholder: '000.000.000-00', mascara: formatCPF })}
        {texto('RG', 'rg')}
        {texto('Nascimento', 'nascimento', { type: 'date' })}
      </>
    );
  }
  if (aberto.bloco === 'contato') {
    return (
      <>
        {texto('Celular', 'celular', { inputMode: 'tel', placeholder: '(51) 9 0000-0000', mascara: formatPhone })}
        {texto('E-mail pessoal', 'emailPessoal', { type: 'email' })}
        <div className="grid grid-cols-6 gap-x-3 gap-y-5">
          {texto('CEP', 'cep', { className: 'col-span-6', inputMode: 'numeric', placeholder: '00000-000', ajuda: buscando ? 'Buscando…' : 'Traz a rua, o bairro e a cidade.', onBlur: () => buscar(form.cep) })}
          {texto('Rua', 'street', { className: 'col-span-6' })}
          {texto('Número', 'number', { className: 'col-span-2' })}
          {texto('Complemento', 'complement', { className: 'col-span-4' })}
          {texto('Bairro', 'neighborhood', { className: 'col-span-6' })}
          {texto('Cidade', 'city', { className: 'col-span-4' })}
          {texto('UF', 'state', { className: 'col-span-2', maxLength: 2, mascara: (v) => v.toUpperCase() })}
        </div>
      </>
    );
  }
  return (
    <>
      {umaDe('vinculo', 'Vínculo', VINCULOS)}
      {texto('Admissão', 'admissao', { type: 'date' })}
      {prof && form.vinculo !== 'estagio' && texto('CREF', 'cref', { placeholder: '000000-G/RS' })}
      {prof && (
        <Pilhas nome="modalidadeIds" rotulo="Modalidades em que dá aula" erro={erroDe('modalidadeIds')}>
          {(a) => (
            <div role="group" {...a}>
              {(modalities || []).map((m) => {
                const on = form.modalidadeIds.includes(m.id);
                return (
                  <button key={m.id} type="button" aria-pressed={on} className={CHIP}
                    onClick={() => set('modalidadeIds', on ? form.modalidadeIds.filter((x) => x !== m.id) : [...form.modalidadeIds, m.id])}>
                    {m.name}
                  </button>
                );
              })}
            </div>
          )}
        </Pilhas>
      )}
      {comTratamento && umaDe('tratamento', 'Como a pesquisa dos alunos chama', TRATAMENTOS)}
    </>
  );
}

export function DadosDaPessoa({ db, appUser, eq, leads, onLeadsChanged }) {
  const { pessoa, professores, modalities, professorEnabled, agora, tenantId } = eq;
  const uid = useId();
  const corpo = useRef(null);
  const focar = ({ campo, editar }) => {
    // O Editar recebe o foco de volta pela própria gaveta.
    if (editar) return;
    // Depois do render que mostra o erro. Na abertura quem foca é o aoAbrir.
    requestAnimationFrame(() => focarNo(campo));
  };
  const ficha = useFichaDados({ db, appUser, pessoa, professores, agora, onLeadsChanged, focar });
  const { aberto, salvando, abrir, fechar, salvar } = ficha;
  // A gaveta fecha com animação: o último bloco fica desenhado até ela acabar.
  const [ultimo, setUltimo] = useState(null);
  if (aberto && aberto !== ultimo) setUltimo(aberto);
  const mostrado = aberto ?? ultimo;

  function focarNo(campo) {
    const raiz = corpo.current;
    if (!raiz) return;
    const alvo = campo && (raiz.querySelector(`[name="${campo}"]`) || raiz.querySelector(`[data-campo="${campo}"] button`));
    (alvo || raiz.querySelector('input, button'))?.focus();
  }

  const f = pessoa.ficha || {};
  const prof = pessoa.funcao === 'professor';
  const comTratamento = professorEnabled && Boolean(pessoa.professor);
  const admissao = admissaoDe(f);
  const alunos = prof && pessoa.professor ? (leads || []).filter((l) => l.professorId === pessoa.professor.id && isClientLead(l)).length : null;
  const carteira = pessoa.funcao === 'consultor' && pessoa.user ? (leads || []).filter((l) => l.consultantId === pessoa.user.id).length : null;

  // Um dado do bloco; vazio, vira o "Adicionar" que abre a gaveta nele.
  const dado = (bloco, campo, nome, valor) => (
    <Linha key={campo} nome={nome}>
      {valor
        ? <span className="text-right text-[16px] text-muted-foreground [overflow-wrap:anywhere]">{valor}</span>
        : <Button variant="ghost" className="-mr-3 text-muted-foreground" aria-label={`Adicionar ${nome}`} onClick={() => abrir(bloco, campo)}>Adicionar</Button>}
    </Linha>
  );
  const bloco = (id, linhas) => (
    <Bloco nome={TITULOS[id]} acao={<Button variant="secondary" aria-label={`Editar ${TITULOS[id]}`} onClick={() => abrir(id)}>Editar</Button>}>{linhas}</Bloco>
  );

  return (
    <>
      {bloco('identidade', [
        dado('identidade', 'cpf', 'CPF', f.cpf && formatCPF(f.cpf)),
        dado('identidade', 'rg', 'RG', f.rg),
        dado('identidade', 'nascimento', 'Nascimento', f.nascimento && dataBR(f.nascimento)),
      ])}
      {bloco('contato', [
        dado('contato', 'celular', 'Celular', f.celular && formatPhone(f.celular)),
        dado('contato', 'emailPessoal', 'E-mail pessoal', f.emailPessoal),
        dado('contato', 'cep', 'Endereço', enderecoTexto(f.endereco)),
      ])}
      {bloco('trabalho', [
        dado('trabalho', 'vinculo', 'Vínculo', f.vinculo && vinculoTexto(f.vinculo)),
        dado('trabalho', 'admissao', 'Admissão', admissao && `${dataBR(admissao)}${tempoDeCasa(admissao, agora) ? `, ${tempoDeCasa(admissao, agora)}` : ''}`),
        prof && dado('trabalho', 'modalidadeIds', 'Modalidades', professorModalityNames(pessoa.professor, modalities).join(' e ')),
        prof && f.vinculo !== 'estagio' && dado('trabalho', 'cref', 'CREF', f.cref),
        comTratamento && dado('trabalho', 'tratamento', 'Na pesquisa dos alunos', TRATAMENTOS.find((t) => t.id === pessoa.professor.tratamento)?.label),
        prof && professorEnabled && pessoa.professor && (
          <Linha key="nivel" nome="Nível na carreira">
            <span className="flex items-center gap-3 text-[16px] text-muted-foreground">
              {nivelTexto(pessoa.professor.nivel)}
              <AppLink to={hrefFor(tenantId, 'professorPerfil', { profId: pessoa.professor.id })} className={cn('rounded text-foreground underline underline-offset-4', FOCO)}>Ver perfil</AppLink>
            </span>
          </Linha>
        ),
        alunos !== null && dado('trabalho', 'alunos', 'Alunos na carteira', String(alunos)),
        carteira !== null && dado('trabalho', 'carteira', 'Leads na carteira', String(carteira)),
      ])}

      <Gaveta
        rascunho
        aberta={Boolean(aberto)}
        fechar={() => { if (!salvando) fechar(); }}
        titulo={mostrado ? TITULOS[mostrado.bloco] : ''}
        frase={pessoa.nome}
        aoAbrir={(e) => { e.preventDefault(); focarNo(aberto?.campo); }}
        rodape={(
          <>
            <Button variant="ghost" size="lg" className="-ml-3" aria-disabled={salvando || undefined} onClick={() => { if (!salvando) fechar(); }}>Cancelar</Button>
            <Button size="lg" type="submit" form={`${uid}-form`} aria-disabled={salvando || undefined}>{salvando ? 'Salvando…' : 'Salvar'}</Button>
          </>
        )}
      >
        {mostrado && (
          <form id={`${uid}-form`} ref={corpo} noValidate inert={salvando || undefined} className="flex flex-col gap-5 pt-3" onSubmit={(e) => { e.preventDefault(); if (!salvando) salvar(); }}>
            <Formulario aberto={mostrado} set={ficha.set} setForm={ficha.setForm} prof={prof} comTratamento={comTratamento} modalities={modalities} />
            {mostrado.erro && !mostrado.campo && <p role="alert" className="text-[15px] text-grave-texto">{mostrado.erro}</p>}
          </form>
        )}
      </Gaveta>
    </>
  );
}
