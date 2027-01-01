// Ajudantes de tela. Texto do usuário entra sempre como texto, nunca como HTML.
export function el(tag, attrs = {}, ...filhos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'value') n.value = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...filhos.flat(Infinity).filter(f => f !== null && f !== undefined && f !== false && f !== ''));
  return n;
}

export function aviso(texto, erro = false) {
  const caixa = document.getElementById('aviso') || el('div', { id: 'aviso', role: 'status' });
  (document.querySelector('dialog[open]') || document.body).append(caixa);   // fica visível sobre uma janela aberta
  caixa.textContent = texto;
  caixa.className = erro ? 'erro' : '';
  caixa.hidden = false;
  clearTimeout(aviso.t);
  aviso.t = setTimeout(() => { caixa.hidden = true; }, erro ? 9000 : 4000);
}

// Executa uma ação com o botão travado (evita clique duplo) e mostra o erro.
export async function tentar(botao, fn) {
  if (botao) botao.disabled = true;
  try { await fn(); }
  catch (e) { console.error(e); aviso(e.message || String(e), true); }
  finally { if (botao) botao.disabled = false; }
}

export function botao(rotulo, fn, classe = '') {
  return el('button', { type: 'button', class: classe, onclick: ev => tentar(ev.currentTarget, fn) }, rotulo);
}

export function campo(rotulo, atributos) {
  const input = el('input', atributos);
  return { input, no: el('label', {}, rotulo, input) };
}

export function diasRestantes(data) {
  if (!data) return null;
  const [a, m, d] = data.split('-').map(Number);
  const hoje = new Date();
  return Math.round((Date.UTC(a, m - 1, d) - Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())) / 864e5);
}
export function diasAte(data) {
  if (!data) return 'Data da prova não informada';
  const dias = diasRestantes(data);
  const br = data.split('-').reverse().join('/');
  if (dias < 0) return `Prova em ${br} (já passou)`;
  if (dias === 0) return `Prova hoje (${br})`;
  return `Prova em ${br}: faltam ${dias} dia${dias > 1 ? 's' : ''}`;
}

export const contar = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
export const limpo = texto => texto.replace(/\s*:\s*$/, '');        // só na tela; o banco não muda

// --- cor e sigla por disciplina (pela ordem no edital) ---
function sigla(nome) {
  const p = nome.replace(/\/.*$/, '').split(/\s+/).filter(w => !/^(de|do|da|das|dos|e|no|na|em|noções)$/i.test(w));
  return (p.length > 1 ? p[0][0] + p[1][0] : (p[0] || nome).slice(0, 2)).toUpperCase();
}
export function marcas(discs) {
  return new Map([...discs].sort((a, b) => a.ordem - b.ordem || a.id.localeCompare(b.id)).map((d, i) =>
    [d.id, { nome: d.nome, sigla: sigla(d.nome), cor: i < 8 ? `var(--d${i + 1})` : 'var(--fraco)' }]));
}
export const selo = m => el('span', { class: 'selo', style: `--c:${m?.cor || 'var(--fraco)'}`, 'aria-hidden': 'true' }, m?.sigla || '?');

export function barra(feitos, total, cor = 'var(--cor)') {
  const p = total ? Math.round(100 * feitos / total) : 0;
  return el('div', { class: 'barra', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': p, style: `--c:${cor}` },
    el('div', { style: `width:${p}%` }));
}

export function cabecalho(concurso, titulo, ...direita) {
  const dias = diasRestantes(concurso.data_prova);
  return el('div', { class: 'cabecalho' },
    el('div', {},
      el('h1', {}, titulo),
      el('p', { class: 'nota' }, el('a', { href: `#/concurso/${concurso.id}` }, concurso.nome),
        dias === null ? ', sem data de prova' : dias < 0 ? ', prova já passou' : `, ${contar(dias, 'dia', 'dias')} até a prova`)),
    el('div', { class: 'acoes' }, direita));
}

// --- ícones e gráfico de rosca em SVG (sem biblioteca) ---
function svg(tag, attrs, ...filhos) {
  const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.append(...filhos);
  return n;
}
const TRACOS = {
  inicio: 'M4 11l8-7 8 7M6 10v10h5v-6h2v6h5V10',
  estudar: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M10 8.5v7l6-3.500z',
  plano: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
  edital: 'M4 6l1.5 1.500L8 5M4 13l1.5 1.500L8 12M4 20l1.5 1.500L8 19M11 6h9M11 13h9M11 20h9',
  revisoes: 'M20 12a8 8 0 1 1-2.500-5.700M20 4v4h-4M12 8v4l3 2',
  concurso: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
  importar: 'M12 15V4M8 8l4-4 4 4M4 15v5h16v-5',
  lista: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  conta: 'M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8M4 21c1-5 15-5 16 0',
  sair: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9',
  tema: 'M20 14A8.500 8.500 0 0 1 10 4a8.500 8.500 0 1 0 10 10z',
  relogio: 'M12 7a7 7 0 1 0 0 14a7 7 0 0 0 0-14M12 10v4l3 2M9 3h6'
};
export const icone = nome => svg('svg', { viewBox: '0 0 24 24', class: 'icone', 'aria-hidden': 'true' },
  svg('path', { d: TRACOS[nome] }));

export function rosca(fatias, centro, legenda) {
  const R = 46, C = 2 * Math.PI * R, total = fatias.reduce((s, f) => s + f.valor, 0) || 1;
  let inicio = 0;
  const arcos = fatias.map(f => {
    const tam = C * f.valor / total;
    const c = svg('circle', {
      cx: 60, cy: 60, r: R, fill: 'none', 'stroke-width': f.destaque ? 20 : 13,
      'stroke-dasharray': `${Math.max(0.5, tam - 1.5)} ${C}`, 'stroke-dashoffset': -inicio,
      transform: 'rotate(-90 60 60)', class: f.feito ? 'feita' : ''
    }, svg('title', {}, f.titulo));
    c.style.stroke = f.cor;
    inicio += tam;
    return c;
  });
  return el('div', { class: 'rosca' },
    svg('svg', { viewBox: '0 0 120 120', role: 'img', 'aria-label': legenda }, ...arcos),
    el('div', { class: 'centro' }, centro));
}

// Rascunhos ficam só neste aparelho (o celular pode recarregar a aba ao trocar de app).
export const rascunho = {
  ler(chave) { try { return localStorage.getItem('rascunho:' + chave) || ''; } catch { return ''; } },
  gravar(chave, v) { try { localStorage.setItem('rascunho:' + chave, v); } catch {} },
  apagar(chave) { try { localStorage.removeItem('rascunho:' + chave); } catch {} },
  limparTudo() {
    try { Object.keys(localStorage).filter(k => k.startsWith('rascunho:')).forEach(k => localStorage.removeItem(k)); } catch {}
  }
};
export const preferencia = {
  ler(chave, padrao) { try { return localStorage.getItem('pref:' + chave) ?? padrao; } catch { return padrao; } },
  gravar(chave, v) { try { localStorage.setItem('pref:' + chave, v); } catch {} }
};
