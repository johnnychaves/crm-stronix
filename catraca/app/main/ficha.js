// A ficha de treino impressa: o HTML que a janela escondida carrega e manda
// para a impressora. Dois formatos: cupom de 80 mm (térmica Epson da recepção,
// um treino) e folha A4 (um treino ou o programa inteiro). Abre no treino da
// vez, e quem imprime pode escolher outro (Johnny, 14/12/2026).
// A ficha vem do STRONIX Coach pela ação catraca-ficha e fica guardada no
// computador, então sem internet imprime a última versão.

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const texto = (v, max = 200) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : typeof v === 'number' ? String(v) : '');
const DIA_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A ficha que chegou do Coach (ou do disco), conferida campo a campo. Sem
// treino nenhum, null.
export function lerFicha(bruta) {
  if (!bruta || typeof bruta !== 'object' || !Array.isArray(bruta.treinos)) return null;
  const treinos = bruta.treinos.slice(0, 14).map((t, i) => ({
    id: texto(t?.id, 40) || `t${i + 1}`,
    nome: texto(t?.nome, 80) || `Treino ${i + 1}`,
    exercicios: (Array.isArray(t?.exercicios) ? t.exercicios : []).slice(0, 40).map((e) => ({
      nome: texto(e?.nome, 100),
      series: texto(e?.series, 20),
      reps: texto(e?.reps, 30),
      carga: texto(e?.carga, 30) || null,
      descanso: texto(e?.descanso, 20) || null,
      obs: texto(e?.obs, 200) || null,
    })).filter((e) => e.nome),
  })).filter((t) => t.exercicios.length);
  if (!treinos.length) return null;
  const proximo = treinos.some((t) => t.id === bruta.proximo) ? bruta.proximo : treinos[0].id;
  return {
    aluno: texto(bruta.aluno, 100),
    professor: texto(bruta.professor, 100) || null,
    programa: texto(bruta.programa, 100) || null,
    objetivo: texto(bruta.objetivo, 60) || null,
    inicio: DIA_RE.test(bruta.inicio ?? '') ? bruta.inicio : null,
    atualizadoEm: typeof bruta.atualizadoEm === 'string' && !Number.isNaN(Date.parse(bruta.atualizadoEm)) ? bruta.atualizadoEm : null,
    obs: texto(bruta.obs, 400) || null,
    proximo,
    treinos,
    // A semana e o programa voltam ao Coach quando um treino é impresso (decisão 070 do Coach).
    semana: Number.isInteger(bruta.semana) && bruta.semana >= 1 && bruta.semana <= 520 ? bruta.semana : null,
    programaId: typeof bruta.programaId === 'string' && UUID_RE.test(bruta.programaId) ? bruta.programaId.toLowerCase() : null,
  };
}

const diaBr = (dia) => (dia ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}` : '');
const dataHoraBr = (d) => {
  const f = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  return f.format(d).replace(',', ' às');
};

// O programa inteiro: só na folha A4.
export const TUDO = 'tudo';

// O treino escolhido como ele vale no formato: um treino que a ficha não tem
// volta ao da vez, e o programa inteiro no cupom também.
export function treinoEscolhido(ficha, treino, formato) {
  if (treino === TUDO && formato !== 'cupom') return TUDO;
  return ficha.treinos.some((t) => t.id === treino) ? treino : ficha.proximo;
}

// Os treinos que vão para o papel.
export function treinosParaImprimir(ficha, treino, formato) {
  const escolhido = treinoEscolhido(ficha, treino, formato);
  return escolhido === TUDO ? ficha.treinos : ficha.treinos.filter((t) => t.id === escolhido);
}

// O treino impresso que conta como feito no Coach: só um treino, com a semana e
// o programa que vieram na ficha. O programa inteiro não conta.
export function treinoQueConta(ficha, treino, formato) {
  const escolhido = treinoEscolhido(ficha, treino, formato);
  const dia = /^t(\d{1,2})$/.exec(escolhido)?.[1];
  if (escolhido === TUDO || !dia || !ficha.semana || !ficha.programaId) return null;
  return { programaId: ficha.programaId, semana: ficha.semana, dia: Number(dia) };
}

function linhaDoCupom(e) {
  const partes = [`${e.series}x ${e.reps}`.trim(), e.carga && `carga ${e.carga}`, e.descanso && `desc ${e.descanso}`].filter(Boolean);
  return `<div class="ex"><p class="n">[ ] ${esc(e.nome)}</p><p class="d">${esc(partes.join('  '))}</p>${e.obs ? `<p class="d">${esc(e.obs)}</p>` : ''}</div>`;
}

function cupom({ ficha, academia, impressoEm, treinos }) {
  const corpo = treinos.map((t) => `<p class="t">${esc(t.nome.toUpperCase())}</p><p class="r">--------------------------------</p>${t.exercicios.map(linhaDoCupom).join('')}`).join('<p class="r">&nbsp;</p>');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>
@page { margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { width: 72mm; margin: 0 4mm; padding: 4mm 0 8mm; font: 11px/1.45 Consolas, "Courier New", monospace; color: #000; }
.c { text-align: center; } .b { font-weight: 700; } .t { font-weight: 700; margin-top: 6px; }
.ex { margin-bottom: 5px; break-inside: avoid; } .n { font-weight: 700; } .d { padding-left: 4ch; }
</style></head><body>
<p class="c b" style="font-size:13px">${esc(academia || 'Academia')}</p>
<p class="c">Ficha de treino</p>
<p class="c">--------------------------------</p>
<p class="b">${esc(ficha.aluno)}</p>
${ficha.professor ? `<p>Prof. ${esc(ficha.professor)}</p>` : ''}
${ficha.programa ? `<p>${esc(ficha.programa)}${ficha.inicio ? ` · desde ${esc(diaBr(ficha.inicio))}` : ''}</p>` : ''}
<p>Impresso ${esc(dataHoraBr(impressoEm))}</p>
${corpo}
<p class="r">--------------------------------</p>
${ficha.obs ? `<p>Obs.: ${esc(ficha.obs)}</p>` : ''}
<p class="c" style="margin-top:8px">Treine também pelo app STRONIX</p>
</body></html>`;
}

function a4({ ficha, academia, impressoEm, treinos }) {
  const tabela = (t) => `<section><h2>${esc(t.nome)}${t.id === ficha.proximo ? ' <span class="hoje">DA VEZ</span>' : ''}</h2>
<table><thead><tr><th>Exercício</th><th>Séries</th><th>Repetições</th><th>Carga</th><th>Descanso</th><th class="ok">✓</th></tr></thead><tbody>
${t.exercicios.map((e) => `<tr><td class="n">${esc(e.nome)}${e.obs ? `<div class="o">${esc(e.obs)}</div>` : ''}</td><td>${esc(e.series)}</td><td>${esc(e.reps)}</td><td>${esc(e.carga || '—')}</td><td>${esc(e.descanso || '—')}</td><td class="ok"><span class="cx"></span></td></tr>`).join('')}
</tbody></table></section>`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>
@page { size: A4; margin: 14mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font: 10.5px/1.4 "Segoe UI", Arial, sans-serif; color: #111; }
header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid #111; padding-bottom: 6px; margin-bottom: 10px; }
header b { font-size: 15px; letter-spacing: -.01em; } header span { color: #666; }
.dados { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 12px; }
.dados p:first-child { color: #666; } .dados p:last-child { font-weight: 600; font-size: 12px; }
section { margin-bottom: 14px; break-inside: avoid; }
h2 { font-size: 12.5px; margin-bottom: 4px; } .hoje { background: #111; color: #fff; font-size: 9px; padding: 1px 5px; border-radius: 3px; vertical-align: 1px; }
table { width: 100%; border-collapse: collapse; } th { text-align: left; color: #666; font-weight: 500; border-bottom: 1px solid #bbb; padding: 3px 4px; }
td { border-bottom: 1px solid #e3e3e3; padding: 4px; } td.n { font-weight: 600; } .o { font-weight: 400; color: #555; }
.ok { width: 22px; text-align: center; } .cx { display: inline-block; width: 10px; height: 10px; border: 1px solid #888; border-radius: 2px; }
footer { border-top: 1px solid #bbb; padding-top: 6px; color: #555; }
</style></head><body>
<header><b>${esc(academia || 'Academia')}</b><span>Impresso em ${esc(dataHoraBr(impressoEm))}</span></header>
<div class="dados">
<div><p>Aluno</p><p>${esc(ficha.aluno)}</p></div>
<div><p>Professor</p><p>${esc(ficha.professor || '—')}</p></div>
<div><p>Programa</p><p>${esc(ficha.programa || '—')}${ficha.inicio ? ` · desde ${esc(diaBr(ficha.inicio).slice(0, 5))}` : ''}</p></div>
</div>
${treinos.map(tabela).join('')}
${ficha.obs || ficha.atualizadoEm ? `<footer>${ficha.obs ? `Observação do professor: ${esc(ficha.obs.replace(/[.!]+$/, ''))}. ` : ''}${ficha.atualizadoEm ? `Treino atualizado em ${esc(dataHoraBr(new Date(ficha.atualizadoEm)).slice(0, 10))}.` : ''}</footer>` : ''}
</body></html>`;
}

export function montarFichaHtml({ ficha, academia, formato, treino, impressoEm = new Date() }) {
  const treinos = treinosParaImprimir(ficha, treino, formato);
  return formato === 'cupom' ? cupom({ ficha, academia, impressoEm, treinos }) : a4({ ficha, academia, impressoEm, treinos });
}
