// @vitest-environment jsdom
// O editor do modelo: os blocos desenhados no contentEditable e lidos de volta
// sem perder nada que o modelo guarda, e o que vem colado de fora reduzido ao
// que o editor sabe desenhar.
import { describe, expect, it } from 'vitest';
import { desenharBlocos, lerBlocos, CLASSE_DO_CAMPO } from '../contratoModelos/html.js';

const div = () => document.createElement('div');

describe('desenharBlocos e lerBlocos', () => {
  it('a ida e a volta devolvem os mesmos blocos', () => {
    const blocos = [
      { t: 'h1', a: 'center', c: [{ x: 'CONTRATO DE PRESTAÇÃO DE SERVIÇOS' }] },
      { t: 'p', c: [{ x: 'Eu, ' }, { k: 'aluno.nome', b: true }, { x: ', CPF ' }, { k: 'aluno.cpf' }, { x: '.' }] },
      { t: 'h2', c: [{ x: 'Cláusula 1', b: true }] },
      { t: 'p', a: 'justify', c: [{ x: 'Texto ' }, { x: 'em itálico', i: true }, { x: ' e ' }, { x: 'sublinhado', u: true }] },
      { t: 'li', c: [{ x: 'um' }] },
      { t: 'li', c: [{ x: 'dois' }] },
      { t: 'ol', c: [{ x: 'primeiro' }] },
      { t: 'ol', c: [{ x: 'segundo' }] },
      { t: 'p', c: [] },
      { t: 'p', a: 'right', c: [{ k: 'data.hoje' }] },
    ];
    const el = div();
    desenharBlocos(el, blocos);
    expect(el.querySelectorAll('ul > li')).toHaveLength(2);
    expect(el.querySelectorAll('ol > li')).toHaveLength(2);
    const campo = el.querySelector(`.${CLASSE_DO_CAMPO}`);
    expect(campo.getAttribute('contenteditable')).toBe('false');
    expect(lerBlocos(el)).toEqual(blocos);
  });

  it('o documento vazio ganha um parágrafo para o cursor e volta vazio', () => {
    const el = div();
    desenharBlocos(el, []);
    expect(el.innerHTML).toBe('<p><br></p>');
    expect(lerBlocos(el)).toEqual([]);
  });

  it('o que o navegador cria ao digitar vira blocos', () => {
    const el = div();
    el.innerHTML = 'solto<div>linha <b>forte</b></div><div><br></div><div>fim<br>outra</div>'
      + '<p style="font-weight: bold; text-align: center">centro</p>';
    expect(lerBlocos(el)).toEqual([
      { t: 'p', c: [{ x: 'solto' }] },
      { t: 'p', c: [{ x: 'linha ' }, { x: 'forte', b: true }] },
      { t: 'p', c: [] },
      { t: 'p', c: [{ x: 'fim' }] },
      { t: 'p', c: [{ x: 'outra' }] },
      { t: 'p', a: 'center', c: [{ x: 'centro', b: true }] },
    ]);
  });

  it('o resto se perde: imagem, script, link vira texto, campo desconhecido vira o id', () => {
    const el = div();
    el.innerHTML = '<p>a<img src="x.png"><script>alert(1)</script><a href="http://x">link</a>'
      + '<span data-campo="nao.existe">?</span></p>';
    const [b] = lerBlocos(el);
    expect(b.c.map((p) => p.x).join('')).toContain('link');
    expect(b.c.map((p) => p.x).join('')).toContain('[nao.existe]');
    expect(JSON.stringify(b)).not.toContain('img');
    expect(JSON.stringify(b)).not.toContain('alert');
  });
});
