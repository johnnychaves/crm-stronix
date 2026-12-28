// O "Para quem" de uma conta. O nome é livre: enquanto não bate com nenhum
// cadastrado, aparecem os parecidos, e escolher preenche a categoria e o Pix que
// estiverem vazios. `cadastra` diz se o nome novo vira fornecedor ao gravar.
import { useRef, useState } from 'react';
import { LIMITES_DA_CONTA } from '../../../lib/contasPagar/contas.js';
import { acharFornecedor, aoEscolher, sugerirFornecedores } from '../../../lib/contasPagar/fornecedores.js';
import { CampoDaJanela, Pilulas } from '../../ficha/CamposDaJanela.jsx';

export function CampoDoFornecedor({ r, fornecedores, cadastra, onMuda }) {
  const caixa = useRef(null);
  const [mexeu, setMexeu] = useState(false);
  const achado = fornecedores && acharFornecedor(fornecedores, r);
  const sugestoes = mexeu && fornecedores && !achado ? sugerirFornecedores(fornecedores, r.fornecedorNome) : [];
  const novo = cadastra && fornecedores && !achado && r.fornecedorNome.trim();
  return (
    <div ref={caixa}>
      <CampoDaJanela
        nome="Para quem (opcional)"
        value={r.fornecedorNome}
        maxLength={LIMITES_DA_CONTA.fornecedor}
        placeholder="Imobiliária, companhia de luz, loja"
        nota={novo ? 'Novo fornecedor: vai ser cadastrado com este nome.' : ''}
        onFocus={() => setMexeu(true)}
        onChange={(e) => onMuda({ fornecedorNome: e.target.value, fornecedorId: null })}
      />
      {sugestoes.length > 0 && (
        <Pilulas
          className="mt-2"
          nome="Fornecedores cadastrados"
          itens={sugestoes.map((f) => [f.id, f.nome])}
          valor={null}
          onMudar={(id) => { onMuda(aoEscolher(sugestoes.find((f) => f.id === id), r)); caixa.current?.querySelector('input')?.focus(); }}
        />
      )}
    </div>
  );
}
