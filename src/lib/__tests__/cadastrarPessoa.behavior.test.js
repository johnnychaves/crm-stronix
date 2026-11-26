// @vitest-environment jsdom
// src/lib/__tests__/cadastrarPessoa.behavior.test.js
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';

const feito = vi.hoisted(() => ({ criadas: [], acessos: [], blocos: [], respostas: [], falhaCriar: false }));
vi.mock('../equipe/equipeWrites.js', () => ({
  criarPessoa: async (_db, form, _autor, _agora, ordem) => {
    if (feito.falhaCriar) throw new Error('offline');
    feito.criadas.push({ ...form, ordem });
    return { fichaId: 'f-nova', professorId: form.funcao === 'professor' ? 'p-novo' : null };
  },
  gravarBloco: async (_db, pessoa, campos) => { feito.blocos.push({ id: pessoa.id, campos }); },
}));
vi.mock('../equipe/acessoApi.js', () => ({
  darAcesso: async (args) => {
    feito.acessos.push(args);
    if (feito.respostas.length) return feito.respostas.shift();
    return args.modo === 'senha' ? { ok: true, authUid: 'uid-1', senha: 'Senha@2026x', fichaLigada: true } : { ok: true, link: 'https://app/?invite=t' };
  },
}));
vi.mock('../../contexts/ToastContext.jsx', () => ({ useToast: () => ({ success: () => {}, error: () => {}, warning: () => {}, info: () => {} }) }));

const { CadastrarPessoa } = await import('../../views/settings/equipe/CadastrarPessoa.jsx');
const { DarAcessoDialog } = await import('../../views/settings/equipe/DarAcessoDialog.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
let root;
afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.innerHTML = '';
  Object.assign(feito, { criadas: [], acessos: [], blocos: [], respostas: [], falhaCriar: false });
});

async function render(el) {
  const div = document.createElement('div');
  document.body.appendChild(div);
  root = createRoot(div);
  await act(async () => { root.render(el); });
}
const montar = (props = {}) => render(h(CadastrarPessoa, {
  open: true, onOpenChange: () => {}, db: {}, appUser: { id: 'g1', name: 'Johnny' }, professorEnabled: true,
  modalities: [{ id: 'm-func', name: 'Funcional' }], professores: [], seats: null, consultantCount: 0, onAbrirFicha: () => {},
  agora: new Date(2026, 10, 26, 10), ...props,
}));
const botao = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(t));
const clicar = async (el) => act(async () => { el.click(); await new Promise((r) => setTimeout(r, 0)); });
async function escrever(nome, valor) {
  const el = document.querySelector(`input[name="${nome}"]`);
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  await act(async () => { setter.call(el, valor); el.dispatchEvent(new Event('input', { bubbles: true })); });
}
const status = () => document.querySelector('footer [role="status"]').textContent;

async function consultorAteOAcesso(email = 'bruna@x.com') {
  await clicar(botao('Consultor'));
  await escrever('nome', 'Bruna Lopes');
  await escrever('email', email);
  await clicar(botao('Continuar'));
  await clicar(botao('PJ'));
  await clicar(botao('Continuar'));
}

describe('Cadastrar pessoa', () => {
  it('o rodapé diz o que falta, e o foco abre na função', async () => {
    await montar();
    expect(status()).toBe('Escolha a função.');
    expect(document.activeElement.textContent).toContain('Consultor');
  });

  it('o passo de texto não fecha enquanto se digita', async () => {
    await montar();
    await clicar(botao('Professor'));
    await escrever('nome', 'P');
    expect(document.querySelector('input[name="nome"]')).toBeTruthy();
  });

  it('o foco segue para o passo seguinte, nunca para o body', async () => {
    await montar();
    await clicar(botao('Professor'));
    expect(document.activeElement.getAttribute('name')).toBe('nome');
    await escrever('nome', 'Paula Martins');
    await clicar(botao('Continuar'));
    expect(document.activeElement.textContent).toBe('Funcional');
  });

  it('não deixa nascer um segundo professor com o mesmo nome', async () => {
    await montar({ professores: [{ id: 'p1', nome: 'Paula Martins' }] });
    await clicar(botao('Professor'));
    await escrever('nome', 'paula martins');
    expect(status()).toBe('Já existe um professor com o nome "paula martins".');
    expect(botao('Continuar').disabled).toBe(true);
  });

  it('professor estagiário sem acesso: grava a pessoa e não chama o acesso', async () => {
    await montar({ professores: [{ id: 'p1', nome: 'Outro' }] });
    await clicar(botao('Professor'));
    await escrever('nome', 'Paula Martins');
    await clicar(botao('Continuar'));
    await clicar(botao('Funcional'));
    await clicar(botao('Continuar'));
    await clicar(botao('Estágio'));
    await clicar(botao('Continuar'));
    await clicar(botao('Sem acesso por enquanto'));
    await clicar(botao('Cadastrar'));
    expect(feito.criadas).toHaveLength(1);
    expect(feito.criadas[0]).toMatchObject({ funcao: 'professor', nome: 'Paula Martins', modalidadeIds: ['m-func'], vinculo: 'estagio', acesso: 'sem', ordem: 1 });
    expect(feito.acessos).toEqual([]);
    expect(document.body.textContent).toContain('Paula Martins entrou na equipe');
    expect(document.activeElement.textContent).toContain('Paula Martins entrou na equipe');
  });

  it('o Editar reabre o passo e o Continuar o fecha de novo', async () => {
    await montar();
    await consultorAteOAcesso();
    await clicar([...document.querySelectorAll('button')].find((b) => b.textContent.includes('Bruna Lopes')));
    expect(document.querySelector('input[name="nome"]')).toBeTruthy();
    await escrever('nome', 'Bruna Lopes Silva');
    await clicar(botao('Continuar'));
    expect(document.querySelector('input[name="nome"]')).toBeNull();
    expect(botao('Mandar convite')).toBeTruthy();
  });

  it('consultor com senha temporária: cria o acesso com a ficha e mostra a senha', async () => {
    await montar();
    await consultorAteOAcesso();
    await clicar(botao('Criar com senha temporária'));
    expect(status()).toBe('Tudo certo para cadastrar.');
    await clicar(botao('Cadastrar'));
    expect(feito.acessos[0]).toMatchObject({ fichaId: 'f-nova', funcao: 'consultor', modo: 'senha', email: 'bruna@x.com', allowExtra: false });
    expect(document.body.textContent).toContain('Senha@2026x');
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it('senha criada mas a ficha não ligou: mostra a senha com o aviso', async () => {
    feito.respostas.push({ ok: true, authUid: 'uid-1', senha: 'Senha@2026x', fichaLigada: false });
    await montar();
    await consultorAteOAcesso();
    await clicar(botao('Criar com senha temporária'));
    await clicar(botao('Cadastrar'));
    expect(document.body.textContent).toContain('Senha@2026x');
    expect(document.querySelector('[role="alert"]').textContent).toContain('não ficou ligado à ficha');
    expect(botao('Tentar de novo')).toBeUndefined();
  });

  it('o acesso falha: a pessoa fica na lista e o Tentar de novo não cria outra ficha', async () => {
    feito.respostas.push({ erro: 'Essa pessoa já tem acesso.' });
    await montar();
    await consultorAteOAcesso();
    await clicar(botao('Mandar convite'));
    await clicar(botao('Cadastrar'));
    expect(document.querySelector('[role="alert"]').textContent).toContain('Essa pessoa já tem acesso.');
    expect(document.querySelector('[role="alert"]').textContent).toContain('já está na lista, sem acesso');
    await clicar(botao('Tentar de novo'));
    expect(feito.criadas).toHaveLength(1);
    expect(feito.acessos).toHaveLength(2);
    expect(document.body.textContent).toContain('https://app/?invite=t');
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it('o extra pedido pelo servidor: avisa o preço e o Tentar de novo confirma', async () => {
    feito.respostas.push({ extra: 99 });
    await montar();
    await consultorAteOAcesso();
    await clicar(botao('Mandar convite'));
    await clicar(botao('Cadastrar'));
    expect(document.querySelector('[role="alert"]').textContent).toContain('R$ 99');
    await clicar(botao('Tentar de novo'));
    expect(feito.acessos[1].allowExtra).toBe(true);
  });

  it('com as vagas cheias, o passo mostra o preço e o botão diz que é extra', async () => {
    await montar({ seats: { maxConsultants: 2, extraUserPrice: 79 }, consultantCount: 2 });
    await consultorAteOAcesso();
    await clicar(botao('Mandar convite'));
    expect(document.body.textContent).toContain('R$ 79');
    await clicar(botao('Cadastrar como extra'));
    expect(feito.acessos[0].allowExtra).toBe(true);
  });

  it('gestor só entra por convite', async () => {
    await montar();
    await clicar(botao('Gestor'));
    await escrever('nome', 'Gil');
    await escrever('email', 'gil@x.com');
    await clicar(botao('Continuar'));
    await clicar(botao('CLT'));
    await clicar(botao('Continuar'));
    expect(botao('Mandar convite')).toBeTruthy();
    expect(botao('Criar com senha temporária')).toBeUndefined();
  });

  it('sem o módulo, o professor só pode ficar sem acesso', async () => {
    await montar({ professorEnabled: false });
    await clicar(botao('Professor'));
    await escrever('nome', 'Paula');
    await clicar(botao('Continuar'));
    await clicar(botao('Funcional'));
    await clicar(botao('Continuar'));
    await clicar(botao('CLT'));
    await clicar(botao('Continuar'));
    expect(botao('Mandar convite')).toBeUndefined();
    expect(botao('Sem acesso por enquanto')).toBeTruthy();
  });

  it('a falha ao gravar não perde o formulário', async () => {
    feito.falhaCriar = true;
    await montar();
    await consultorAteOAcesso();
    await clicar(botao('Mandar convite'));
    await clicar(botao('Cadastrar'));
    expect(botao('Cadastrar')).toBeTruthy();
    expect(document.activeElement).toBe(botao('Cadastrar'));
  });

  it('fechar com algo preenchido pede confirmação', async () => {
    const fechou = [];
    await montar({ onOpenChange: (v) => fechou.push(v) });
    await clicar(botao('Consultor'));
    await clicar(document.querySelector('button[aria-label="Fechar"]'));
    expect(fechou).toEqual([]);
    expect(document.querySelector('[role="alertdialog"]')).toBeTruthy();
    await clicar(botao('Descartar'));
    expect(fechou).toEqual([false]);
  });
});

describe('Dar acesso', () => {
  const marina = { id: 'p-marina', nome: 'Marina Prado', funcao: 'professor', ficha: null, professor: { id: 'p-marina' } };
  const bruna = { id: 'f1', nome: 'Bruna', funcao: 'consultor', ficha: { id: 'f1', emailPessoal: 'bruna@x.com' }, professor: null };
  const abrir = (pessoa, props = {}) => render(h(DarAcessoDialog, {
    open: true, onOpenChange: () => {}, db: {}, appUser: { id: 'g1' }, pessoa, professorEnabled: true, extra: null, ...props,
  }));

  it('professor sem ficha: cria a ficha antes e manda o fichaId', async () => {
    await abrir(marina);
    expect(botao('Sem acesso por enquanto')).toBeUndefined();
    await escrever('email', 'marina@x.com');
    await clicar(botao('Criar com senha temporária'));
    await clicar([...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Dar acesso'));
    expect(feito.blocos).toEqual([{ id: 'p-marina', campos: {} }]);
    expect(feito.acessos[0]).toMatchObject({ fichaId: 'p-marina', funcao: 'professor', professorId: 'p-marina', modo: 'senha', email: 'marina@x.com' });
    expect(document.body.textContent).toContain('Senha@2026x');
  });

  it('consultor com ficha: não regrava a ficha e mostra o erro do servidor', async () => {
    feito.respostas.push({ erro: 'Essa pessoa já tem acesso. Para uma senha nova, use Trocar senha na ficha.' });
    await abrir(bruna);
    expect(document.querySelector('input[name="email"]').value).toBe('bruna@x.com');
    await clicar(botao('Mandar convite'));
    await clicar([...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Dar acesso'));
    expect(feito.blocos).toEqual([]);
    expect(document.querySelector('[role="alert"]').textContent).toContain('já tem acesso');
  });

  it('a senha que não ligou à ficha vem com aviso', async () => {
    feito.respostas.push({ ok: true, senha: 'Senha@2026x', fichaLigada: false });
    await abrir(bruna);
    await clicar(botao('Criar com senha temporária'));
    await clicar([...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Dar acesso'));
    expect(document.body.textContent).toContain('Senha@2026x');
    expect(document.querySelector('[role="alert"]').textContent).toContain('não ficou ligado à ficha');
  });
});
