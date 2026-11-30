// Peças compartilhadas dos três mockups do layout de Metas e Comissões (30/11/2026).
const brl = (v, d = 2) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: d, maximumFractionDigits: d });
function ring(pct, size = 44, stroke = 5, color = '#2B59FF', track = '#e2e8f0', txtColor = '#0E1A40') {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, v = Math.min(1, pct / 100), m = size / 2;
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${pct}%"><circle cx="${m}" cy="${m}" r="${r}" fill="none" stroke="${track}" stroke-width="${stroke}"/><circle cx="${m}" cy="${m}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c * v} ${c}" transform="rotate(-90 ${m} ${m})"/><text x="50%" y="52%" dominant-baseline="central" text-anchor="middle" font-weight="700" font-size="${size * 0.27}" fill="${txtColor}" font-family="Space Grotesk">${pct}%</text></svg>`;
}
const METAS = [
  ['Faturamento', 84, 'Faltam R$ 9.552,00 para a Meta', '#2B59FF', false],
  ['Receita', 73, 'Faltam R$ 14.567,20 para a Meta', '#10B981', false],
  ['Alunos ativos', 8, 'Faltam 552 alunos para a Meta', '#8B5CF6', false],
  ['Vendas Clube+ Start', 100, 'Meta batida', '#10B981', true],
];
function lista(extra = '') {
  return `<div class="card list">${METAS.map((m, i) => `<div class="li${i === 0 ? ' on' : ''}">${ring(m[1], 42, 5, m[3])}<span><b>${m[0]}</b><small class="${m[4] ? 'ok' : ''}">${m[2]}</small></span></div>`).join('')}${extra}</div>`;
}
const PESSOAS = [['CM', 'Carla Mendes', 16128, 15000, true], ['BL', 'Bruno Lima', 15876, 15000, true], ['DR', 'Diego Rocha', 7848, 12000, false], ['AS', 'Ana Souza', 10596, 18000, false]];
function ranking() {
  return PESSOAS.map((p) => {
    const w = Math.min(100, p[2] / 21000 * 100), mk = [15000, 18750, 22500].map((x) => `<u style="left:${x / 21000 * 100}%"></u>`).join('');
    if (p[4]) return `<div class="rk"><span class="av">${p[0]}</span><span>${p[1]}</span><span class="bar"><i class="ok" style="width:${w}%"></i>${mk}</span><span class="t"><b>✓ Meta</b></span></div>`;
    return `<div class="rk"><span class="av">${p[0]}</span><span>${p[1]}</span><span class="bar"><i style="width:${w}%"></i>${mk}</span><span class="t">faltam ${brl(p[3] - p[2])}</span></div>`;
  }).join('');
}
// A trilha dos níveis, na escala de 0 até o último nível.
function trilha() {
  const fim = 95400, pos = (v) => v / fim * 100, nv = [['Meta', 60000, '#8FB0FF'], ['Supermeta', 75000, '#C4B5FD'], ['Hipermeta', 90000, '#FDBA74']];
  return `<div class="trl"><i style="width:${pos(50448)}%"></i>${nv.map((n) => `<u style="left:${pos(n[1])}%"></u>`).join('')}</div><div class="trl-l">${nv.map((n) => `<span style="left:${pos(n[1])}%"><b style="color:${n[2]}">${n[0]}</b>R$ ${(n[1] / 1000).toFixed(0)}.000</span>`).join('')}</div>`;
}
function curva() {
  const W = 640, H = 150, y = (v) => 128 - v / 95000 * 110, x = (d) => 40 + d / 30 * (W - 60);
  const pts = Array.from({ length: 30 }, (_, i) => [x(i + 1), y(50448 * Math.pow((i + 1) / 29, 1.12))]).filter((_, i) => i < 29);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  const lv = [['Hipermeta', 90000], ['Supermeta', 75000], ['Meta', 60000]].map((l) => `<line x1="40" x2="${W - 20}" y1="${y(l[1])}" y2="${y(l[1])}" stroke="rgba(255,255,255,.3)" stroke-dasharray="4 4"/><text x="40" y="${y(l[1]) - 4}">${l[0]} R$ ${(l[1] / 1000).toFixed(0)}.000</text>`).join('');
  return `<svg class="crv" viewBox="0 0 ${W} ${H}" role="img" aria-label="Faturamento do mês dia a dia">${lv}<path d="${path}" fill="none" stroke="#8FB0FF" stroke-width="2.4"/><line x1="${pts.at(-1)[0]}" y1="${pts.at(-1)[1]}" x2="${x(30)}" y2="${y(52187)}" stroke="#FDBA74" stroke-width="2" stroke-dasharray="3 4"/><circle cx="${pts.at(-1)[0]}" cy="${pts.at(-1)[1]}" r="4.5" fill="#fff" stroke="#8FB0FF" stroke-width="2"/><text x="40" y="146">1</text><text x="${x(10)}" y="146">10</text><text x="${x(20)}" y="146">20</text><text x="${x(30) - 8}" y="146">30</text></svg>`;
}
const RULES = {
  venda: [['Matrícula nova', 'Só vendas novas · todos os contratos', '5%'], ['Venda de Clube+ Start', 'Clube+ Start · todos os tipos de venda', 'R$ 30'], ['Venda de Clube+ Flow', 'Clube+ Flow · todos os tipos de venda', 'R$ 40']],
  meta: [['Bateu o faturamento', 'Meta de faturamento · parte de cada um', 'R$ 350'], ['Supermeta de faturamento', 'Supermeta de faturamento · parte de cada um', 'R$ 800'], ['Ana, sobre o que passou da meta', 'Meta de faturamento · só Ana Souza', '1% do que passou']],
  equipe: [['Prêmio da equipe, Supermeta', 'Supermeta de faturamento · proporcional ao que cada um fez', 'R$ 2.500']],
};
const GRUPOS = [['venda', 'Por venda', 'Pagam na venda do contrato'], ['meta', 'Por meta batida', 'Pagam a quem bate a própria parte'], ['equipe', 'Prêmio da equipe', 'Um valor dividido quando a academia bate o nível']];
function regras(grupos = true) {
  return GRUPOS.map((g) => `<div class="gh"><h3>${g[1]} <small>· ${RULES[g[0]].length}</small></h3><small>${g[2]}</small></div>${g[0] === 'venda' ? '<div class="note"><span>ⓘ</span><span>Matrícula nova soma com Venda de Clube+ Start e com Venda de Clube+ Flow: uma matrícula nova de Clube+ Start paga R$ 30 + 5%.</span></div>' : ''}${RULES[g[0]].map((r) => `<div class="rr"><span><b>${r[0]}</b><small>${r[1]}</small></span><span class="val">${r[2]}</span><span class="btn sm">Editar</span></div>`).join('')}`).join('');
}
