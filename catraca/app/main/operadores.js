// Quem pode liberar a catraca à mão neste computador (Johnny, 14/12/2026: toda
// a recepção libera). Cada pessoa tem nome e um PIN de 4 números, guardado só
// como scrypt com sal. O gestor cadastra as pessoas em Configurações, com o
// login dele. Cinco PINs errados seguidos travam a pessoa por 1 minuto.
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { gravarAtomico, lerJson } from '../../src/estado.js';

export const PIN_RE = /^\d{4}$/;
export const ERROS_ATE_TRAVAR = 5;
export const TRAVA_MS = 60_000;
export const MAX_OPERADORES = 40;

const hashDoPin = (pin, sal) => scryptSync(pin, sal, 32).toString('hex');
const limparNome = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 60) : '');

export function criarOperadores(caminho, { agora = () => Date.now() } = {}) {
  const erros = new Map(); // id -> { n, ate }

  function lerTodos() {
    const lista = lerJson(caminho, []);
    return Array.isArray(lista)
      ? lista.filter((o) => o && typeof o.id === 'string' && limparNome(o.nome) && typeof o.sal === 'string' && typeof o.hash === 'string')
      : [];
  }
  const gravar = (lista) => gravarAtomico(caminho, JSON.stringify(lista));

  // A lista para a tela, sem sal nem hash.
  const listar = () => lerTodos().map(({ id, nome }) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  function salvar({ id = null, nome, pin }) {
    const n = limparNome(nome);
    if (!n) return { erro: 'Escreva o nome da pessoa.' };
    const lista = lerTodos();
    const atual = id ? lista.find((o) => o.id === id) : null;
    if (id && !atual) return { erro: 'Essa pessoa não está mais na lista.' };
    if (lista.some((o) => o.id !== id && o.nome.toLowerCase() === n.toLowerCase())) return { erro: 'Já tem alguém com esse nome.' };
    if (!atual && !PIN_RE.test(pin ?? '')) return { erro: 'O PIN tem 4 números.' };
    if (atual && pin && !PIN_RE.test(pin)) return { erro: 'O PIN tem 4 números.' };
    if (!atual && lista.length >= MAX_OPERADORES) return { erro: `Cabem até ${MAX_OPERADORES} pessoas.` };
    const sal = pin ? randomBytes(16).toString('hex') : atual.sal;
    const item = { id: atual?.id ?? randomUUID(), nome: n, sal, hash: pin ? hashDoPin(pin, sal) : atual.hash };
    gravar(atual ? lista.map((o) => (o.id === id ? item : o)) : [...lista, item]);
    erros.delete(item.id);
    return { ok: true, id: item.id };
  }

  function remover(id) {
    gravar(lerTodos().filter((o) => o.id !== id));
  }

  // { ok: true, nome } ou { erro }.
  function conferir(id, pin) {
    const o = lerTodos().find((x) => x.id === id);
    if (!o) return { erro: 'Escolha quem está liberando.' };
    const e = erros.get(id);
    if (e && e.ate > agora()) return { erro: 'PIN errado várias vezes. Espere 1 minuto.' };
    const certo = PIN_RE.test(pin ?? '') && timingSafeEqual(Buffer.from(hashDoPin(pin, o.sal), 'hex'), Buffer.from(o.hash, 'hex'));
    if (certo) {
      erros.delete(id);
      return { ok: true, nome: o.nome };
    }
    const n = (e?.n ?? 0) + 1;
    const travou = n >= ERROS_ATE_TRAVAR;
    erros.set(id, travou ? { n: 0, ate: agora() + TRAVA_MS } : { n, ate: 0 });
    return { erro: travou ? 'PIN errado várias vezes. Espere 1 minuto.' : 'PIN errado.' };
  }

  return { listar, salvar, remover, conferir };
}
