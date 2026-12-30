// Ajudantes de tela. Texto do usuário entra sempre como texto, nunca como HTML.
export function el(tag, attrs = {}, ...filhos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'value') n.value = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...filhos.flat().filter(f => f !== null && f !== undefined && f !== false));
  return n;
}

export function aviso(texto, erro = false) {
  const caixa = document.getElementById('aviso');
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

export function diasAte(data) {
  if (!data) return 'Data da prova não informada';
  const [a, m, d] = data.split('-').map(Number);
  const hoje = new Date();
  const dias = Math.round((Date.UTC(a, m - 1, d) - Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())) / 864e5);
  const br = `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${a}`;
  if (dias < 0) return `Prova em ${br} (já passou)`;
  if (dias === 0) return `Prova hoje (${br})`;
  return `Prova em ${br}: faltam ${dias} dia${dias > 1 ? 's' : ''}`;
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
