// @vitest-environment jsdom
// src/lib/__tests__/cadastrarPessoa.behavior.test.js
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act, useState } from 'react';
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
// Com o Stronix 2.0 a gaveta lê os perfis de acesso; aqui, só os de fábrica.
vi.mock('../../hooks/usePerfis.js', async () => {
  const { listaDePerfis } = await import('../perfis.js');
  return { usePerfis: ({ enabled }) => ({ perfis: enabled ? listaDePerfis(globalThis.__perfisSalvos || []) : null, erro: false }) };
});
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
  open: true, onOpenChange: () => {}, db: {}, appUser: { id: 'g1', name: 'Johnny', role: 'admin' }, professorEnabled: true,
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
const status = () => document.querySelector('footer [data-slot="cadastro-status"]').textContent;
const anunciado = () => document.querySelector('[data-slot="cadastro-anunciador"]').textContent;
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const semCaixaAlta = () => [...document.querySelectorAll('label span')].every((el) => !el.className.includes('uppercase'));

// A gaveta montada atrás de um botão, como no cabeçalho de Equipe & acessos.
function TelaComGaveta(props) {
  const [open, setOpen] = useState(false);
  return h('div', null,
    h('button', { type: 'button', onClick: () => setOpen(true) }, 'Cadastrar pessoa'),
    h(CadastrarPessoa, {
      open, onOpenChange: setOpen, db: {}, appUser: { id: 'g1', name: 'Johnny', role: 'admin' }, professorEnabled: true,
      modalities: [], professores: [], seats: null, consultantCount: 0, onAbrirFicha: () => {}, agora: new Date(2026, 10, 26, 10), ...props,
    }));
}
async function abrirPeloBotao() {
  const b = botao('Cadastrar pessoa');
  b.focus();
  await clicar(b);
  return b;
}

async function consultorAteOAcesso(email = 'bruna@x.com') {
  await clicar(botao('Consultor'));
  await escrever('nome', 'Bruna Lopes');
  await escrever('email', email);
  await clicar(botao('Continuar'));
  await clicar(botao('PJ'));
  await clicar(botao('Continuar'));
}

describe('Cadastrar pessoa', () => {
  it('no perfil que não atende leads, a pergunta "dá aula?" decide a função', async () => {
    globalThis.__perfisSalvos = [{ id: 'coord', data: { nome: 'Coordenação', atende: false, coach: 'coordenacao', permissoes: [], alcance: {}, versao: 1 } }];
    try {
      await montar();
      const coord = [...document.querySelectorAll('[aria-label="Perfil de acesso"] [role="radio"]')].find((r) => r.textContent.startsWith('Coordenação'));
      expect(coord.textContent).toContain('Não atende leads.');
      await clicar(coord);
      expect(document.body.textContent).toContain('Essa pessoa dá aula?');
      expect(status()).toContain('Diga se a pessoa dá aula.');
      await clicar(botao('Não'));
      expect(document.body.textContent).toContain('Coordenação, não dá aula');
      expect(document.body.textContent).not.toContain('Modalidades');
      await clicar([...document.querySelectorAll('button')].find((b) => b.textContent.includes('Coordenação, não dá aula')));
      await clicar(botao('Sim, tem alunos'));
      expect(document.body.textContent).toContain('Coordenação, dá aula');
    } finally {
      globalThis.__perfisSalvos = undefined;
    }
  });

  it('o rodapé diz o que falta, e o foco abre na função', async () => {
    await montar();
    expect(status()).toBe('Escolha o perfil.');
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
    await clicar(botao('Professora'));
    await clicar(botao('Continuar'));
    await clicar(botao('Estágio'));
    await clicar(botao('Continuar'));
    await clicar(botao('Sem acesso por enquanto'));
    await clicar(botao('Cadastrar'));
    expect(feito.criadas).toHaveLength(1);
    expect(feito.criadas[0]).toMatchObject({ funcao: 'professor', nome: 'Paula Martins', modalidadeIds: ['m-func'], tratamento: 'professora', vinculo: 'estagio', acesso: 'sem', ordem: 1 });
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
    // Com o Stronix 2.0, o perfil escolhido vai junto (spec 2026-12-01).
    expect(feito.acessos[0]).toMatchObject({ fichaId: 'f-nova', funcao: 'consultor', perfilId: 'consultor', modo: 'senha', email: 'bruna@x.com', allowExtra: false });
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
    expect(botao('Tentar de novo')).toBeUndefined();
    expect(document.activeElement.tagName).toBe('H3');
    expect(document.activeElement.textContent).toContain('Bruna Lopes entrou na equipe');
  });

  it('o extra pedido pelo servidor: avisa o preço sem erro, e o Confirmar o extra confirma', async () => {
    feito.respostas.push({ extra: 99 });
    await montar();
    await consultorAteOAcesso();
    await clicar(botao('Mandar convite'));
    await clicar(botao('Cadastrar'));
    expect(document.body.textContent).toContain('R$ 99');
    expect(document.querySelector('[role="alert"]')).toBeNull();
    expect(botao('Tentar de novo')).toBeUndefined();
    await clicar(botao('Confirmar o extra'));
    expect(feito.acessos[1].allowExtra).toBe(true);
  });

  it('consultor não tem a opção sem acesso', async () => {
    await montar();
    await consultorAteOAcesso();
    expect(botao('Mandar convite')).toBeTruthy();
    expect(botao('Sem acesso por enquanto')).toBeUndefined();
  });

  it('os rótulos dos campos não são em caixa alta', async () => {
    await montar();
    await clicar(botao('Consultor'));
    expect(document.querySelector('input[name="nome"]')).toBeTruthy();
    expect(semCaixaAlta()).toBe(true);
  });

  it('fechar sem cadastrar devolve o foco ao Cadastrar pessoa', async () => {
    await render(h(TelaComGaveta));
    const b = await abrirPeloBotao();
    expect(document.querySelector('[role="dialog"]')).toBeTruthy();
    await clicar(botao('Cancelar'));
    await esperar();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(b);
  });

  it('abrir de novo começa a gaveta do zero', async () => {
    await render(h(TelaComGaveta));
    await abrirPeloBotao();
    await clicar(botao('Consultor'));
    await escrever('nome', 'Bruna Lopes');
    await clicar(document.querySelector('button[aria-label="Fechar"]'));
    await clicar(botao('Descartar'));
    await esperar();
    await abrirPeloBotao();
    expect(status()).toBe('Escolha o perfil.');
    expect(document.querySelector('input[name="nome"]')).toBeNull();
    expect(document.body.textContent).not.toContain('Bruna Lopes');
  });

  it('fechar com a senha temporária na tela pergunta antes', async () => {
    await render(h(TelaComGaveta));
    await abrirPeloBotao();
    await consultorAteOAcesso();
    await clicar(botao('Criar com senha temporária'));
    await clicar([...document.querySelectorAll('footer button')].find((b) => b.textContent.trim() === 'Cadastrar'));
    expect(document.body.textContent).toContain('Senha@2026x');
    await clicar(document.querySelector('button[aria-label="Fechar"]'));
    expect(document.querySelector('[role="alertdialog"]').textContent).toContain('A senha temporária some ao fechar. Copiou?');
    await clicar(botao('Ainda não'));
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(document.body.textContent).toContain('Senha@2026x');
    await clicar(document.querySelector('button[aria-label="Fechar"]'));
    await clicar(botao('Sim, fechar'));
    await esperar();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('com as vagas cheias, o passo mostra o preço e o botão diz que é extra', async () => {
    await montar({ seats: { maxConsultants: 2, extraUserPrice: 79 }, consultantCount: 2 });
    await consultorAteOAcesso();
    await clicar(botao('Mandar convite'));
    expect(document.body.textContent).toContain('R$ 79');
    await clicar(botao('Cadastrar como extra'));
    expect(feito.acessos[0].allowExtra).toBe(true);
  });

  it('com as vagas cheias, o perfil que não atende leads não é extra (perfis livres, PR 3)', async () => {
    globalThis.__perfisSalvos = [{ id: 'coord', data: { nome: 'Coordenação', atende: false, coach: 'coordenacao', permissoes: [], alcance: {}, versao: 1 } }];
    try {
      await montar({ seats: { maxConsultants: 2, extraUserPrice: 79 }, consultantCount: 2 });
      await clicar([...document.querySelectorAll('[aria-label="Perfil de acesso"] [role="radio"]')].find((r) => r.textContent.startsWith('Coordenação')));
      await clicar(botao('Não'));
      await escrever('nome', 'Bruna Lopes');
      await escrever('email', 'bruna@x.com');
      await clicar(botao('Continuar'));
      await clicar(botao('PJ'));
      await clicar(botao('Continuar'));
      await clicar(botao('Mandar convite'));
      expect(document.body.textContent).not.toContain('R$ 79');
      expect(botao('Cadastrar como extra')).toBeUndefined();
    } finally {
      globalThis.__perfisSalvos = undefined;
    }
  });

  it('quem cuida da equipe sem ser gestor não vê o perfil Gestor (PR 4c)', async () => {
    await montar({ appUser: { id: 'c1', name: 'Carla', role: 'consultant', acesso: { perfilId: 'coord', permissoes: ['cfg.equipe'], alcance: {}, versao: 1 } } });
    expect(botao('Consultor')).toBeTruthy();
    expect(botao('Gestor')).toBeUndefined();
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
    expect(botao('Mandar convite').getAttribute('aria-checked')).toBe('true');
    expect(botao('Criar com senha temporária')).toBeUndefined();
    expect(status()).toBe('Tudo certo para cadastrar.');
    // O gestor fica no perfil Gestor, fixo: o convite não leva perfil.
    await clicar(botao('Cadastrar'));
    expect(feito.acessos[0]).toMatchObject({ funcao: 'gestor', perfilId: null });
  });

  it('sem o módulo, o professor é só o nome e as modalidades', async () => {
    await montar({ professorEnabled: false });
    await clicar(botao('Professor'));
    expect(document.querySelector('input[name="email"]')).toBeNull();
    expect(document.querySelector('input[name="celular"]')).toBeNull();
    await escrever('nome', 'Paula');
    await clicar(botao('Continuar'));
    await clicar(botao('Funcional'));
    await clicar(botao('Continuar'));
    expect(botao('Professora')).toBeUndefined();
    expect(botao('CLT')).toBeUndefined();
    expect(botao('Mandar convite')).toBeUndefined();
    expect(botao('Sem acesso por enquanto')).toBeUndefined();
    expect(status()).toBe('Tudo certo para cadastrar.');
    expect(document.activeElement).toBe(botao('Cadastrar'));
    await clicar(botao('Cadastrar'));
    expect(feito.criadas[0]).toMatchObject({ funcao: 'professor', nome: 'Paula', modalidadeIds: ['m-func'], vinculo: '', acesso: 'sem' });
    expect(feito.acessos).toEqual([]);
    expect(document.body.textContent).toContain('Paula entrou na equipe');
    expect(botao('Completar a ficha')).toBeUndefined();
  });

  it('sem o módulo, o consultor continua com vínculo e acesso', async () => {
    await montar({ professorEnabled: false });
    await consultorAteOAcesso();
    expect(botao('Mandar convite')).toBeTruthy();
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

  it('o rodapé visível fica fora do leitor de tela, e o anúncio sai depois da pausa', async () => {
    await montar();
    const visivel = document.querySelector('footer [data-slot="cadastro-status"]');
    expect(visivel.getAttribute('aria-hidden')).toBe('true');
    expect(document.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(anunciado()).toBe('Escolha o perfil.');
    await clicar(botao('Consultor'));
    await escrever('nome', 'B');
    await escrever('nome', 'Br');
    expect(status()).toBe('Escreva o e-mail, que vira o login.');
    expect(anunciado()).toBe('Escolha o perfil.');
    await act(async () => { await new Promise((r) => setTimeout(r, 750)); });
    expect(anunciado()).toBe('Escreva o e-mail, que vira o login.');
  });

  it('a seta troca a função sem fechar o passo', async () => {
    await montar();
    const tecla = (tipo, key) => act(async () => {
      document.activeElement.dispatchEvent(new KeyboardEvent(tipo, { key, bubbles: true }));
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(document.activeElement.textContent).toContain('Consultor');
    await tecla('keydown', 'ArrowDown');
    await tecla('keyup', 'ArrowDown');
    expect(document.activeElement.textContent).toContain('Coordenador');
    await tecla('keydown', 'ArrowDown');
    await tecla('keyup', 'ArrowDown');
    expect(document.activeElement.textContent).toContain('Professor');
    expect(botao('Professor').getAttribute('aria-checked')).toBe('true');
    expect(document.querySelector('[role="radiogroup"][aria-label="Perfil de acesso"]')).toBeTruthy();
    expect(document.querySelector('input[name="nome"]')).toBeNull();
    await tecla('keydown', 'Enter');
    expect(document.querySelector('input[name="nome"]')).toBeTruthy();
  });

  it('o e-mail que já é login de alguém da equipe trava o passo', async () => {
    await montar({ usersList: [{ id: 'u1', email: 'Bruna@X.com' }] });
    await clicar(botao('Consultor'));
    await escrever('nome', 'Bruna Lopes');
    await escrever('email', ' bruna@x.com ');
    expect(status()).toBe('Esse e-mail já é login de alguém da equipe.');
    expect(botao('Continuar').disabled).toBe(true);
  });

  it('função e vínculo são grupos de rádio do Radix, e clicar na função já escolhida confirma', async () => {
    await montar();
    const grupo = document.querySelector('[role="radiogroup"][aria-label="Perfil de acesso"]');
    expect(grupo.getAttribute('data-slot')).toBe('radio-group');
    const consultor = botao('Consultor');
    expect(consultor.getAttribute('role')).toBe('radio');
    await clicar(consultor);
    await escrever('nome', 'Bruna Lopes');
    await escrever('email', 'bruna@x.com');
    await clicar(botao('Continuar'));
    expect(document.querySelector('[role="radiogroup"][aria-label="Vínculo"]').getAttribute('data-slot')).toBe('radio-group');
    await clicar(botao('PJ'));
    expect(botao('PJ').getAttribute('aria-checked')).toBe('true');
    // Volta à função e clica na já escolhida: confirma de novo.
    await clicar([...document.querySelectorAll('button')].find((b) => b.textContent.includes('Perfil de acesso')));
    await clicar(botao('Consultor'));
    expect(document.querySelector('[role="radiogroup"][aria-label="Perfil de acesso"]')).toBeNull();
  });

  it('o nome do login vai sem espaços repetidos', async () => {
    await montar();
    await clicar(botao('Consultor'));
    await escrever('nome', '  Bruna   Lopes ');
    await escrever('email', 'bruna@x.com');
    await clicar(botao('Continuar'));
    await clicar(botao('PJ'));
    await clicar(botao('Continuar'));
    await clicar(botao('Mandar convite'));
    await clicar(botao('Cadastrar'));
    expect(feito.acessos[0].nome).toBe('Bruna Lopes');
  });

  it('fechar com o link do convite na tela pergunta antes', async () => {
    const fechou = [];
    await montar({ onOpenChange: (v) => fechou.push(v) });
    await consultorAteOAcesso();
    await clicar(botao('Mandar convite'));
    await clicar(botao('Cadastrar'));
    expect(document.body.textContent).toContain('https://app/?invite=t');
    await clicar(document.querySelector('button[aria-label="Fechar"]'));
    expect(fechou).toEqual([]);
    expect(document.querySelector('[role="alertdialog"]').textContent).toContain('O link do convite some ao fechar. Copiou?');
    await clicar(botao('Sim, fechar'));
    expect(fechou).toEqual([false]);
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
    open: true, onOpenChange: () => {}, db: {}, appUser: { id: 'g1', role: 'admin' }, pessoa, professorEnabled: true, extra: null, ...props,
  }));

  it('professor sem ficha: cria a ficha antes e manda o fichaId', async () => {
    await abrir(marina);
    expect(botao('Sem acesso por enquanto')).toBeUndefined();
    // Só os perfis que não atendem leads, porque a ficha é de professor.
    expect([...document.querySelector('select[name="perfil"]').options].map((o) => o.value)).toEqual(['coordenador', 'professor']);
    await escrever('email', 'marina@x.com');
    await clicar(botao('Criar com senha temporária'));
    await clicar([...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Dar acesso'));
    expect(feito.blocos).toEqual([{ id: 'p-marina', campos: {} }]);
    expect(feito.acessos[0]).toMatchObject({ fichaId: 'p-marina', funcao: 'professor', professorId: 'p-marina', modo: 'senha', email: 'marina@x.com', perfilId: 'professor' });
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

  // A ficha com o botão que abre o diálogo, como no TeamAccessSection.
  function FichaComDialogo({ someAoFechar = false }) {
    const [aberto, setAberto] = useState(false);
    const [dado, setDado] = useState(false);
    return h('section', { 'aria-label': 'Acesso ao app', tabIndex: -1 },
      !dado && h('button', { type: 'button', onClick: () => setAberto(true) }, 'Abrir o acesso'),
      aberto && h(DarAcessoDialog, {
        open: true, onOpenChange: (v) => { setAberto(v); if (!v && someAoFechar) setDado(true); },
        db: {}, appUser: { id: 'g1', role: 'admin' }, pessoa: bruna, professorEnabled: true, extra: null,
      }));
  }
  const abrirAcesso = async () => { const b = botao('Abrir o acesso'); b.focus(); await clicar(b); return b; };

  it('fechar devolve o foco ao botão que abriu', async () => {
    await render(h(FichaComDialogo));
    const b = await abrirAcesso();
    await clicar(botao('Cancelar'));
    await esperar();
    expect(document.activeElement).toBe(b);
  });

  it('sem o botão na tela, o foco vai para o bloco de acesso', async () => {
    await render(h(FichaComDialogo, { someAoFechar: true }));
    await abrirAcesso();
    await clicar(botao('Cancelar'));
    await esperar();
    expect(botao('Abrir o acesso')).toBeUndefined();
    expect(document.activeElement).toBe(document.querySelector('section[aria-label="Acesso ao app"]'));
  });

  it('rótulo do e-mail sem caixa alta', async () => {
    await abrir(bruna);
    expect(semCaixaAlta()).toBe(true);
  });

  it('o extra pedido pelo servidor não sai como erro, e o botão confirma', async () => {
    feito.respostas.push({ extra: 99 });
    await abrir(bruna);
    await clicar(botao('Mandar convite'));
    await clicar([...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Dar acesso'));
    expect(document.body.textContent).toContain('R$ 99');
    expect(document.querySelector('[role="alert"]')).toBeNull();
    await clicar(botao('Confirmar o extra'));
    expect(feito.acessos[1].allowExtra).toBe(true);
  });

  it('fechar com a senha na tela pergunta antes', async () => {
    const fechou = [];
    await abrir(bruna, { onOpenChange: (v) => fechou.push(v) });
    await clicar(botao('Criar com senha temporária'));
    await clicar([...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Dar acesso'));
    await clicar([...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Fechar'));
    expect(fechou).toEqual([]);
    expect(document.querySelector('[role="alertdialog"]').textContent).toContain('Copiou?');
    await clicar(botao('Ainda não'));
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    await clicar([...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Fechar'));
    await clicar(botao('Sim, fechar'));
    expect(fechou).toEqual([false]);
  });

  it('Gerar outro convite: já vem no convite, com o e-mail do convite, e fechar com o link pergunta antes', async () => {
    const fechou = [];
    const comConvite = { ...bruna, ficha: { ...bruna.ficha, convite: { email: 'bruna.login@x.com', inviteId: 'i1' } } };
    await abrir(comConvite, { onOpenChange: (v) => fechou.push(v) });
    expect(document.querySelector('[role="dialog"] h2').textContent).toBe('Gerar outro convite para Bruna');
    expect(document.querySelector('input[name="email"]').value).toBe('bruna.login@x.com');
    expect(botao('Mandar convite').getAttribute('aria-checked')).toBe('true');
    await clicar(botao('Gerar convite'));
    expect(feito.acessos[0]).toMatchObject({ fichaId: 'f1', modo: 'convite', email: 'bruna.login@x.com' });
    expect(document.body.textContent).toContain('https://app/?invite=t');
    await clicar([...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Fechar'));
    expect(fechou).toEqual([]);
    expect(document.querySelector('[role="alertdialog"]').textContent).toContain('O link do convite some ao fechar. Copiou?');
    await clicar(botao('Sim, fechar'));
    expect(fechou).toEqual([false]);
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
