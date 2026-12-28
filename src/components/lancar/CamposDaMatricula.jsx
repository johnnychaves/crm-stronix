// Os campos do Cadastro obrigatório no visual da Gestão: no passo "Dados do aluno" de quem
// lança o contrato (só o que o cadastro ainda não tem, pelo passoDosDados de
// src/lib/dadosDaMatricula.js) e no Novo lead. O CEP e os erros vêm do useCamposObrigatorios.
import { campoDoCadastro, DIAS_SEMANA, HORARIOS } from '../../lib/cadastroObrigatorio.js';
import { falaDosDias, opcoesDe, SEXOS, useCamposObrigatorios } from '../../hooks/useCamposObrigatorios.js';
import { formatCPF } from '../../lib/masks.js';
import { cn } from '../../lib/utils.js';
import { CampoDaJanela, Pilulas } from '../../views/ficha/CamposDaJanela.jsx';

function Escolha({ nome, children }) {
  return (
    <div className="@md:col-span-2">
      <p className="px-1 pb-2 text-[14px] font-semibold">{nome}</p>
      {children}
    </div>
  );
}

// O passo de quem lança o contrato.
export function PassoDosDados({ l }) {
  const { ids, form, catalogos } = l.dados;
  return (
    <>
      <p className="-mt-3 text-[15px] leading-[22px] text-muted-foreground">O que ainda falta no cadastro. Fica salvo na ficha.</p>
      <CamposDaGestao ids={ids} form={form} catalogos={catalogos} onChange={l.mudarDados} hoje={l.hojeIso} />
    </>
  );
}

// Os campos em si, que o Novo lead da Gestão também usa. A grade abre em duas
// colunas pela largura de quem a envolve: na gaveta do lead fica numa só.
export function CamposDaGestao({ ids, form, onChange, hoje, catalogos = {}, opcionais = [], autoFocus = false, ondeLigarMenor = 'na ficha' }) {
  const { tem, cep, mudarCep, tocar, erroDe, erroDoResponsavel, comEndereco, menorPelaData } = useCamposObrigatorios({ ids, form, onChange, hoje });

  const texto = (id, { chave = campoDoCadastro(id).chave, nome = campoDoCadastro(id).nome, erro = erroDe(id, chave), nota = opcionais.includes(id) ? 'Opcional.' : undefined, mascara = (v) => v, ...resto } = {}) => (
    <CampoDaJanela
      key={chave} name={chave} nome={nome} value={form[chave] ?? ''} nota={erro || nota} notaCor={erro ? 'grave' : undefined}
      autoFocus={autoFocus && ids[0] === id && chave === campoDoCadastro(id).chave}
      aria-invalid={erro ? true : undefined} onBlur={() => tocar(chave)} onChange={(e) => onChange({ [chave]: mascara(e.target.value) })} {...resto}
    />
  );
  const lista = (id, className) => {
    const { chave, nome } = campoDoCadastro(id);
    return (
      <CampoDaJanela key={id} Como="select" name={chave} nome={nome} className={className} value={form[chave] ?? ''} onChange={(e) => onChange({ [chave]: e.target.value })}>
        <option value="">Selecione…</option>
        {opcoesDe(catalogos[id]).map((o) => <option key={o.valor} value={o.valor}>{o.nome}</option>)}
      </CampoDaJanela>
    );
  };
  const pilulas = (id, itens) => {
    const { chave, nome } = campoDoCadastro(id);
    // O número de dias vem do campo como texto, e o da lista é número.
    const valor = itens.find(([v]) => String(v) === String(form[chave] ?? ''))?.[0];
    return <Escolha key={id} nome={nome}><Pilulas nome={nome} itens={itens} valor={valor} onMudar={(v) => onChange({ [chave]: v })} /></Escolha>;
  };
  const cpf = { inputMode: 'numeric', placeholder: '000.000.000-00', mascara: formatCPF };

  return (
    <div className="@container">
      <div className="grid gap-x-4 gap-y-5 @md:grid-cols-2">
        {tem('cpf') && (form.isMinor ? (
          <>
            {texto('cpf', { ...cpf, nome: 'CPF do aluno', nota: 'Basta um dos dois.' })}
            {texto('cpf', { ...cpf, chave: 'guardianCpf', nome: 'CPF do responsável', erro: erroDoResponsavel })}
          </>
        ) : texto('cpf', cpf))}
        {tem('nascimento') && texto('nascimento', { type: 'date', max: hoje })}
        {tem('email') && texto('email', { type: 'email', inputMode: 'email', placeholder: 'nome@exemplo.com', className: cn(tem('cpf') === tem('nascimento') && '@md:col-span-2') })}
        {menorPelaData && (
          <p role="status" className="px-1 text-[14px] leading-5 text-atencao-texto @md:col-span-2">Pela data, tem menos de 18 anos. Ligue a chave Menor de idade {ondeLigarMenor} para guardar o responsável.</p>
        )}
        {tem('sexo') && pilulas('sexo', SEXOS.map((s) => [s, s]))}
        {comEndereco && (
          <fieldset className="grid min-w-0 gap-x-4 gap-y-5 @md:col-span-2 @md:grid-cols-6">
            <legend className="sr-only">Endereço</legend>
            {tem('cep') && texto('cep', {
              inputMode: 'numeric', placeholder: '00000-000', className: '@md:col-span-2', onChange: (e) => mudarCep(e.target.value),
              nota: cep === 'buscando' ? 'Buscando o endereço…' : undefined,
              erro: cep === 'nao-achou' ? 'CEP não encontrado. Confira o número ou preencha o endereço.' : erroDe('cep', 'cep'),
            })}
            {tem('rua') && texto('rua', { className: tem('cep') ? '@md:col-span-4' : '@md:col-span-6' })}
            {tem('numero') && texto('numero', { placeholder: '123 ou S/N', className: '@md:col-span-2' })}
            {tem('complemento') && texto('complemento', { placeholder: 'Apto, bloco', className: '@md:col-span-2' })}
            {tem('bairro') && texto('bairro', { className: '@md:col-span-2' })}
            {cep === 'nao-achou' ? (
              <>
                {texto('bairro', { chave: 'city', nome: 'Cidade', erro: null, className: '@md:col-span-4' })}
                {texto('bairro', { chave: 'state', nome: 'UF', erro: null, maxLength: 2, mascara: (v) => v.toUpperCase(), className: '@md:col-span-2' })}
              </>
            ) : form.city && (
              <p role="status" className="-mt-2 px-1 text-[14px] text-muted-foreground @md:col-span-6">{[form.city, form.state].filter(Boolean).join(', ')}</p>
            )}
          </fieldset>
        )}
        {tem('origem') && lista('origem')}
        {tem('objetivo') && lista('objetivo')}
        {tem('modalidade') && pilulas('modalidade', opcoesDe(catalogos.modalidade).map((o) => [o.valor, o.nome]))}
        {tem('horario') && pilulas('horario', HORARIOS.map((h) => [h.id, h.nome]))}
        {tem('professor') && lista('professor', '@md:col-span-2')}
        {tem('dias') && pilulas('dias', DIAS_SEMANA.map((n) => [n, String(n), falaDosDias(n)]))}
      </div>
    </div>
  );
}
