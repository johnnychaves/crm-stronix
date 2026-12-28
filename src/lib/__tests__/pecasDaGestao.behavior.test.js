// @vitest-environment jsdom
// As peças do visual novo da Gestão em uso: o que abre no body leva a classe
// do tema, o foco vai e volta, o Esc fecha, e o nome lido está em português.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { createElement as h, act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '../../components/gestao/button.jsx';
import { Field, FieldLabel, FieldError } from '../../components/gestao/field.jsx';
import { Input } from '../../components/gestao/input.jsx';
import { Switch } from '../../components/gestao/switch.jsx';
import { Checkbox } from '../../components/gestao/checkbox.jsx';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../../components/gestao/tabs.jsx';
import { Sheet, SheetTrigger, SheetContent, SheetTitle, SheetDescription } from '../../components/gestao/sheet.jsx';
import { Dialog, DialogTrigger, DialogContent, DialogTitle, DialogDescription } from '../../components/gestao/dialog.jsx';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '../../components/gestao/dropdown-menu.jsx';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '../../components/gestao/select.jsx';
import { Popover, PopoverTrigger, PopoverContent } from '../../components/gestao/popover.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= () => {};
Element.prototype.hasPointerCapture ??= () => false;

let root = null;
let avisos = [];
async function montar(el) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(el); });
}
beforeEach(() => {
  avisos = [];
  vi.spyOn(console, 'error').mockImplementation((...args) => { avisos.push(args.map(String).join(' ')); });
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  expect(avisos).toEqual([]);
});

const $ = (s) => document.querySelector(s);
const parte = (nome) => $(`[data-slot="${nome}"]`);
const clicar = (el) => act(async () => { el.focus(); el.click(); });
const tecla = async (el, key) => {
  await act(async () => { el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); });
  // O Radix devolve o foco num setTimeout, depois de tirar a janela.
  await act(async () => { await new Promise((r) => { setTimeout(r, 0); }); });
};

describe.each([
  ['gaveta', 'sheet', [Sheet, SheetTrigger, SheetContent, SheetTitle, SheetDescription]],
  ['janela', 'dialog', [Dialog, DialogTrigger, DialogContent, DialogTitle, DialogDescription]],
])('%s', (_, slot, [Raiz, Abrir, Conteudo, Titulo, Texto]) => {
  const peca = h(Raiz, null,
    h(Abrir, { asChild: true }, h(Button, null, 'Abrir')),
    h(Conteudo, null, h(Titulo, null, 'Novo lead'), h(Texto, null, 'Preencha os dados.'), h(Input, { 'aria-label': 'Nome' })));

  it('abre fora da tela já com o tema, no fundo e no conteúdo', async () => {
    await montar(peca);
    await clicar(parte(`${slot}-trigger`));
    expect(parte(`${slot}-content`).closest('body > div:first-child')).toBeNull();
    expect(parte(`${slot}-content`).classList).toContain('gestao');
    expect(parte(`${slot}-overlay`).classList).toContain('gestao');
    expect(parte(`${slot}-content`).contains(document.activeElement)).toBe(true);
  });

  it('o X diz "Fechar", e o Esc fecha e devolve o foco a quem abriu', async () => {
    await montar(peca);
    const abrir = parte(`${slot}-trigger`);
    await clicar(abrir);
    expect(parte(`${slot}-close`).textContent).toBe('Fechar');
    await tecla(document.activeElement, 'Escape');
    expect(parte(`${slot}-content`)).toBeNull();
    expect(document.activeElement).toBe(abrir);
  });
});

describe('menu, lista e balão', () => {
  it('o menu abre pelo teclado com o tema e roda a ação', async () => {
    const acao = vi.fn();
    await montar(h(DropdownMenu, null,
      h(DropdownMenuTrigger, null, 'Mais ações'),
      h(DropdownMenuContent, null, h(DropdownMenuItem, { onSelect: acao }, 'Editar'))));
    await tecla(parte('dropdown-menu-trigger'), 'Enter');
    expect(parte('dropdown-menu-content').classList).toContain('gestao');
    await clicar(parte('dropdown-menu-item'));
    expect(acao).toHaveBeenCalledTimes(1);
    expect(parte('dropdown-menu-content')).toBeNull();
  });

  it('a lista abre pelo teclado com o tema e mostra o que foi escolhido', async () => {
    const mudou = vi.fn();
    await montar(h(Select, { onValueChange: mudou },
      h(SelectTrigger, { 'aria-label': 'Origem' }, h(SelectValue, { placeholder: 'Escolha' })),
      h(SelectContent, null, h(SelectItem, { value: 'ig' }, 'Instagram'), h(SelectItem, { value: 'pa' }, 'Passou na frente'))));
    expect(parte('select-trigger').hasAttribute('data-placeholder')).toBe(true);
    await tecla(parte('select-trigger'), 'Enter');
    expect(parte('select-content').classList).toContain('gestao');
    await tecla(document.querySelectorAll('[data-slot="select-item"]')[1], 'Enter');
    expect(mudou).toHaveBeenCalledWith('pa');
    expect(parte('select-trigger').textContent).toContain('Passou na frente');
  });

  it('o balão leva o tema', async () => {
    await montar(h(Popover, null, h(PopoverTrigger, null, 'Ver'), h(PopoverContent, null, 'Texto')));
    await clicar(parte('popover-trigger'));
    expect(parte('popover-content').classList).toContain('gestao');
  });
});

describe('campos e chaves', () => {
  // As classes de estado dependem destes atributos: se o Radix os trocar, a
  // chave ligada fica com cara de desligada.
  it('a chave e a caixa mudam de estado, pelo rótulo também', async () => {
    function Tela() {
      const [liga, setLiga] = useState(false);
      return h('div', null,
        h(Field, { orientation: 'horizontal' }, h(FieldLabel, { htmlFor: 'cpf' }, 'CPF'), h(Switch, { id: 'cpf', checked: liga, onCheckedChange: setLiga })),
        h(Checkbox, { 'aria-label': 'Todos' }));
    }
    await montar(h(Tela));
    expect(parte('switch').dataset.state).toBe('unchecked');
    await clicar(parte('field-label'));
    expect(parte('switch').dataset.state).toBe('checked');
    await clicar(parte('checkbox'));
    expect(parte('checkbox').dataset.state).toBe('checked');
  });

  it('as abas trocam pela seta e marcam a aberta', async () => {
    await montar(h(Tabs, { defaultValue: 'lead' },
      h(TabsList, null, h(TabsTrigger, { value: 'lead' }, 'Lead'), h(TabsTrigger, { value: 'cliente' }, 'Cliente')),
      h(TabsContent, { value: 'lead' }, 'Campos do lead'), h(TabsContent, { value: 'cliente' }, 'Campos do cliente')));
    const [lead, cliente] = document.querySelectorAll('[role="tab"]');
    expect(parte('tabs').dataset.orientation).toBe('horizontal');
    await act(async () => { lead.focus(); });
    await tecla(lead, 'ArrowRight');
    expect(cliente.dataset.state).toBe('active');
    expect($('[role="tabpanel"][data-state="active"]').textContent).toBe('Campos do cliente');
  });

  it('o erro do campo é lido na hora, uma vez cada', async () => {
    await montar(h(FieldError, { errors: [{ message: 'Falta o nome.' }, { message: 'Falta o nome.' }] }));
    expect($('[role="alert"]').textContent).toBe('Falta o nome.');
  });
});

describe('janela aberta por estado, sem Trigger, devolve o foco', () => {
  function Tela({ Janela, Conteudo, Titulo }) {
    const [aberta, setAberta] = useState(false);
    return h('div', null,
      h('button', { id: 'direto', onClick: () => setAberta(true) }, 'Editar'),
      h(DropdownMenu, null,
        h(DropdownMenuTrigger, null, 'Opções'),
        h(DropdownMenuContent, null, h(DropdownMenuItem, { id: 'item', onSelect: () => setAberta(true) }, 'Editar'))),
      h(Janela, { open: aberta, onOpenChange: setAberta },
        h(Conteudo, { 'aria-describedby': undefined }, h(Titulo, null, 'Editar'))));
  }
  for (const [nome, partes, slot] of [
    ['gaveta', { Janela: Sheet, Conteudo: SheetContent, Titulo: SheetTitle }, 'sheet-content'],
    ['janela', { Janela: Dialog, Conteudo: DialogContent, Titulo: DialogTitle }, 'dialog-content'],
  ]) {
    it(`${nome}: volta ao botão que abriu`, async () => {
      await montar(h(Tela, partes));
      await clicar($('#direto'));
      expect(parte(slot).contains(document.activeElement)).toBe(true);
      await tecla(document.activeElement, 'Escape');
      expect(parte(slot)).toBeNull();
      expect(document.activeElement.id).toBe('direto');
    });
    it(`${nome}: aberta por um item de menu, volta ao botão do menu`, async () => {
      await montar(h(Tela, partes));
      const botao = parte('dropdown-menu-trigger');
      await act(async () => { botao.focus(); });
      await tecla(botao, 'Enter');
      await clicar($('#item'));
      await tecla(document.activeElement, 'Escape');
      expect(parte(slot)).toBeNull();
      expect(document.activeElement).toBe(botao);
    });
  }
});
