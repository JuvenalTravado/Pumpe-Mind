// E2: pdf.js 6.5.438 (Apache-2.0): getDocument, getPage, getTextContent.
// Diferença em relação a E2: usamos a pasta "legacy/", porque a build comum exige
// funções de navegador muito recentes e falha em aparelhos desatualizados.
const BASE = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/legacy/build/';

export async function lerPdf(arquivo) {
  if (arquivo.size > 20 * 1024 * 1024) throw new Error('PDF maior que 20 MB. Separe só as páginas do conteúdo programático.');
  let pdfjs;
  try { pdfjs = await import(BASE + 'pdf.min.mjs'); }
  catch (e) { console.error(e); throw new Error('Não consegui carregar o leitor de PDF. Cole o texto manualmente.'); }
  pdfjs.GlobalWorkerOptions.workerSrc = BASE + 'pdf.worker.min.mjs';

  const tarefa = pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) });
  const paginas = [];
  try {
    const doc = await tarefa.promise;
    for (let p = 1; p <= doc.numPages; p++) {
      const conteudo = await (await doc.getPage(p)).getTextContent();
      const texto = conteudo.items.map(i => (i.str ?? '') + (i.hasEOL ? '\n' : '')).join('');
      paginas.push(texto.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean));
    }
  } catch (e) {
    console.error(e);
    throw new Error(e.name === 'PasswordException' ? 'PDF protegido por senha.' : 'Não consegui ler este PDF.');
  } finally {
    await tarefa.destroy();
  }
  return limpar(paginas);
}

// Tira linhas repetidas em quase todas as páginas (cabeçalho, rodapé, marca d'água)
// e informa quais foram. Depois detecta páginas sem texto (escaneadas).
export function limpar(paginas) {
  const vezes = new Map();
  paginas.forEach(linhas => new Set(linhas).forEach(l => vezes.set(l, (vezes.get(l) || 0) + 1)));
  const repetidas = paginas.length >= 3
    ? [...vezes].filter(([, v]) => v >= Math.ceil(paginas.length * 0.6)).map(([l]) => l)
    : [];
  const fora = new Set(repetidas);
  const limpas = paginas.map(ls => ls.filter(l => !fora.has(l)));
  const semTexto = limpas.map((ls, i) => (ls.join('').length < 30 ? i + 1 : null)).filter(Boolean);
  return {
    texto: limpas.map(ls => ls.join('\n')).join('\n').trim(),
    paginas: paginas.length,
    semTexto,
    escaneado: semTexto.length === paginas.length,
    repetidas
  };
}
