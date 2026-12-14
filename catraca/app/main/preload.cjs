// A ponte entre a tela e o processo principal. A tela não tem Node: só estas
// funções, cada uma um pedido ao index.js.
const { contextBridge, ipcRenderer } = require('electron');

const pedir = (canal) => (dados) => ipcRenderer.invoke(canal, dados);

contextBridge.exposeInMainWorld('catraca', {
  inicio: pedir('inicio'),
  ligar: pedir('ligar'),
  retrato: pedir('retrato'),
  buscarAlunos: pedir('buscar-alunos'),
  aluno: pedir('aluno'),
  operadores: pedir('operadores'),
  liberar: pedir('liberar'),
  ficha: pedir('ficha'),
  previa: pedir('previa'),
  imprimir: pedir('imprimir'),
  impressoras: pedir('impressoras'),
  sincronizar: pedir('sincronizar'),
  abrirNoGestao: pedir('abrir-no-gestao'),
  entrarConfig: pedir('entrar-config'),
  sairConfig: pedir('sair-config'),
  salvarConfig: pedir('salvar-config'),
  salvarOperador: pedir('salvar-operador'),
  removerOperador: pedir('remover-operador'),
  testarLeitor: pedir('testar-leitor'),
  desligarComputador: pedir('desligar-computador'),
  atualizarAgora: pedir('atualizar-agora'),
  aoAtualizar: (fn) => {
    const ouvir = (_e, estado) => fn(estado);
    ipcRenderer.on('atualizacao', ouvir);
    return () => ipcRenderer.removeListener('atualizacao', ouvir);
  },
  aoMudar: (fn) => {
    const ouvir = (_e, retrato) => fn(retrato);
    ipcRenderer.on('mudou', ouvir);
    return () => ipcRenderer.removeListener('mudou', ouvir);
  },
  aoAtalho: (fn) => {
    const ouvir = (_e, nome) => fn(nome);
    ipcRenderer.on('atalho', ouvir);
    return () => ipcRenderer.removeListener('atalho', ouvir);
  },
});
