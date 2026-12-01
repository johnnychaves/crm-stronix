import { describe, it, expect } from 'vitest';
import * as programa from '../../../catraca/src/vinculo.js';
import * as servidor from '../../../api/_catracaVinculo.js';
import { nomeChave } from '../faltosos/nextfitArquivos.js';

// O programa da catraca embaralha o CPF e o nome do cliente com a chave, e o
// servidor embaralha os dos alunos do mesmo jeito para comparar. Se as duas
// cópias divergirem, nenhum cliente casa. Mudou um lado, mude o outro.
const CHAVES = [`ctk_${'ab'.repeat(24)}`, `ctk_${'0'.repeat(48)}`];
const CPFS = ['529.982.247-25', '52998224725', '1234567890', '', null, undefined, ' 111.444.777-35 '];
const NOMES = ['  JOÃO  da Silva ', 'Ana-Souza', 'Çécília Ñúñez', "D'Ávila", 'ana souza', '', null, '0', 'Zoë  O’Brien'];

describe('espelho do embaralhamento', () => {
  it('nomeChave é a mesma da importação da Next Fit', () => {
    for (const n of NOMES) expect(programa.nomeChave(n)).toBe(nomeChave(n));
  });

  it('cpfDigitos é o mesmo', () => {
    for (const c of CPFS) expect(programa.cpfDigitos(c)).toBe(servidor.cpfDigitos(c));
  });

  it('hashDoCpf e hashDoNome dão o mesmo resultado nos dois lados', () => {
    for (const chave of CHAVES) {
      for (const c of CPFS) expect(programa.hashDoCpf(chave, c)).toBe(servidor.hashDoCpf(chave, c));
      for (const n of NOMES) expect(programa.hashDoNome(chave, n)).toBe(servidor.hashDoNome(chave, n));
    }
  });
});
