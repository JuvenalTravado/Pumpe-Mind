// Lê a exportação "Notes in Plain Text" do Anki e .txt simples. Sem banco e sem tela.
export const LIMITE = { frente: 2000, verso: 5000 };

const SEPARADORES = { tab: '\t', comma: ',', semicolon: ';', space: ' ', pipe: '|', colon: ':' };
const CABECALHO = /^#(separator|html|guid column|deck column|tags column|notetype column|notetype|deck|tags|columns|if matches):(.*)$/i;

export async function lerArquivo(arquivo) {
  const bytes = await arquivo.arrayBuffer();
  let texto = new TextDecoder('utf-8').decode(bytes);
  if (texto.includes('\uFFFD')) texto = new TextDecoder('windows-1252').decode(bytes);   // .txt antigo do Windows
  return interpretar(texto);
}

export function interpretar(entrada) {
  const texto = entrada.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const cab = {};
  let pos = 0, linha = 1;
  while (pos < texto.length) {
    let fim = texto.indexOf('\n', pos);
    if (fim < 0) fim = texto.length;
    const m = texto.slice(pos, fim).match(CABECALHO);
    if (!m) break;
    cab[m[1].toLowerCase()] = m[2];
    pos = fim + 1; linha++;
  }
  const anki = Object.keys(cab).length > 0;
  const s = cab.separator ?? '';
  const sep = SEPARADORES[s.trim().toLowerCase()] || s[0] || (texto.includes('\t') ? '\t' : ';');

  const registros = [], erros = [];
  while (pos < texto.length) {
    const inicio = linha, campos = [];
    for (;;) {
      let valor = null;
      if (texto[pos] === '"') {                       // campo entre aspas; "" vale uma aspa
        let i = pos + 1, v = '';
        while (i < texto.length) {
          if (texto[i] === '"') {
            if (texto[i + 1] !== '"') break;
            i++;
          } else if (!anki && texto[i] === '\n') break;   // .txt simples: um cartão por linha
          v += texto[i++];
        }
        if (texto[i] === '"' && [undefined, '\n', sep].includes(texto[i + 1])) { valor = v; pos = i + 1; }
        else if (anki && i >= texto.length) erros.push({ linha: inicio, motivo: 'Aspas abertas e não fechadas.' });
      }
      if (valor === null) {
        let i = pos;
        // Em "frente;verso" sem cabeçalho, os ";" seguintes fazem parte do verso.
        while (i < texto.length && texto[i] !== '\n' && (texto[i] !== sep || (!anki && sep === ';' && campos.length))) i++;
        valor = texto.slice(pos, i); pos = i;
      }
      campos.push(valor);
      if (texto[pos] !== sep) break;
      pos++;
    }
    pos++;
    linha += campos.join('').split('\n').length;
    if (campos.some(c => c.trim())) registros.push({ linha: inicio, campos });
  }

  const coluna = nome => (cab[nome] ? Number(cab[nome]) - 1 : null);
  const guia = coluna('guid column'), baralho = coluna('deck column');
  const especiais = [guia, baralho, coluna('tags column'), coluna('notetype column')];
  const total = registros.reduce((n, r) => Math.max(n, r.campos.length), 0);
  const nomes = cab.columns?.split(sep) || [];
  const colunas = [...Array(total).keys()].filter(i => !especiais.includes(i))
    .map(i => ({ i, nome: nomes[i] || `Coluna ${i + 1}` }));

  // Nome sugerido: o trecho comum dos baralhos ("A::B" e "A::C" viram "A").
  const decks = [...new Set(registros.map(r => (baralho === null ? cab.deck : r.campos[baralho]) || ''))].map(d => d.split('::'));
  let n = 0;
  while (decks[0]?.[n] && decks.every(d => d[n] === decks[0][n])) n++;

  return { html: cab.html?.trim() === 'true', registros, erros, colunas, guia, nomeSugerido: decks[0]?.slice(0, n).join(' · ') || '' };
}

// --- HTML seguro: o texto é escapado e só as marcas abaixo são recriadas, sem atributos perigosos ---
const PERMITIDAS = new Set('b strong i em u s br hr div p span ul ol li sub sup table thead tbody tr td th code pre blockquote mark a h1 h2 h3 h4 h5 h6'.split(' '));
const COM_CONTEUDO_PROIBIDO = /^(script|style|iframe|object|svg|math|template|noscript|textarea|select|title|video)$/;
const escTudo = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const esc = t => t.replace(/&(?!(#\d+|#x[\da-f]+|[a-z][a-z\d]*);)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const decodificar = t => t.replace(/&#(x?)([\da-f]+);/gi, (m, x, n) => {
  const c = parseInt(n, x ? 16 : 10);
  return c <= 0x10ffff ? String.fromCodePoint(c) : '';
}).replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

function atributo(attrs, nome) {
  const m = attrs.match(new RegExp(`(?:^|\\s)${nome}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i'));
  return m ? m[1] ?? m[2] ?? m[3] : null;
}
// Preto, branco e cinza são descartados: sumiriam no tema claro ou escuro.
function corViva(v) {
  let m = v.match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i), c;
  if (m) c = m.slice(1).map(Number);
  else if ((m = v.match(/^#([\da-f]{6})$/i))) c = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16));
  else return /^(red|blue|green|orange|purple|brown)$/i.test(v);
  return Math.max(...c) - Math.min(...c) >= 60;
}
const ESTILOS = {
  color: corViva,
  'font-weight': v => /^(bold|[5-9]00)$/.test(v),
  'font-style': v => v === 'italic',
  'text-decoration': v => /^(underline|line-through)$/.test(v),
  'text-align': v => /^(left|right|center|justify)$/.test(v)
};

// Mídia guardada: o nome é o SHA-1 do arquivo. Nada além disso vira endereço (sem "../" nem link de fora).
const NOME_MIDIA = { img: /^[0-9a-f]{40}\.(jpe?g|png|gif|webp)$/, audio: /^[0-9a-f]{40}\.(mp3|ogg|oga|opus|wav|m4a|aac|flac|webm)$/ };
const marcaMidia = (tag, nome) => (tag === 'img' ? `<img data-midia="${nome}">` : `<audio data-midia="${nome}" controls></audio>`);

// Acha no pacote o arquivo citado no cartão. Recusa tipo não aceito e o que passa de 5 MB.
function achar(midia, citado, familia) {
  if (!midia || !citado) return null;
  const tentativas = [decodificar(citado)];
  try { tentativas.push(decodificar(decodeURIComponent(citado))); } catch {}
  for (const t of tentativas) {
    const m = midia.get(t) || midia.get(t.normalize('NFC'));
    if (m?.tipo?.startsWith(familia) && m.tamanho <= 5242880) return m.nome;
  }
  return null;
}

export function limpar(bruto, midia) {
  let saida = '', i = 0, imagens = 0, audios = 0, m;
  const pilha = [];
  const fonte = bruto.replace(/\[sound:([^\]]*)\]/gi, (_, nome) => `<audio src="${encodeURIComponent(nome)}"></audio>`);
  const marca = /<!--[\s\S]*?(?:-->|$)|<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
  while ((m = marca.exec(fonte))) {
    saida += esc(fonte.slice(i, m.index));
    i = marca.lastIndex;
    if (!m[2]) continue;                               // comentário
    const [, fecha, nome, attrs] = m;
    const tag = nome.toLowerCase() === 'font' ? 'span' : nome.toLowerCase();
    if (tag === 'img' || tag === 'audio') {
      if (fecha) continue;
      const salvo = atributo(attrs, 'data-midia');
      const nome = salvo && NOME_MIDIA[tag].test(salvo) ? salvo
        : achar(midia, atributo(attrs, 'src'), tag === 'img' ? 'image/' : 'audio/');
      if (nome) saida += marcaMidia(tag, nome);
      else if (tag === 'img') imagens++;
      else audios++;
      if (tag === 'audio') {                          // o conteúdo de <audio> não interessa
        const fim = /<\/audio\s*>/ig;
        fim.lastIndex = i;
        if (fim.exec(fonte)) i = marca.lastIndex = fim.lastIndex;
      }
      continue;
    }
    if (COM_CONTEUDO_PROIBIDO.test(tag)) {
      if (!fecha) {
        if (tag === 'video') audios++;
        const fim = new RegExp(`</${tag}\\s*>`, 'ig');
        fim.lastIndex = i;
        i = marca.lastIndex = fim.exec(fonte) ? fim.lastIndex : fonte.length;
      }
      continue;
    }
    if (!PERMITIDAS.has(tag)) continue;                // marca desconhecida: fica só o texto
    if (fecha) {
      const k = pilha.lastIndexOf(tag);
      if (k >= 0) while (pilha.length > k) saida += `</${pilha.pop()}>`;
      continue;
    }
    let extra = '';
    const estilos = (atributo(attrs, 'style') || '').split(';').map(p => p.split(':').map(x => x.trim()))
      .filter(([k, v]) => v && Object.hasOwn(ESTILOS, k.toLowerCase()) && ESTILOS[k.toLowerCase()](v))
      .map(([k, v]) => `${k.toLowerCase()}: ${v}`);
    const cor = atributo(attrs, 'color');
    if (cor && corViva(cor)) estilos.push(`color: ${cor}`);
    if (estilos.length) extra += ` style="${estilos.join('; ')}"`;
    if (tag === 'a') {
      const href = decodificar(atributo(attrs, 'href') || '').trim();
      if (/^(https?:\/\/|mailto:)/i.test(href)) extra += ` href="${esc(href)}" target="_blank" rel="noopener noreferrer"`;
    }
    for (const a of ['colspan', 'rowspan']) {
      const v = atributo(attrs, a);
      if (/^\d{1,2}$/.test(v)) extra += ` ${a}="${v}"`;
    }
    saida += `<${tag}${extra}>`;
    if (tag !== 'br' && tag !== 'hr') pilha.push(tag);
  }
  saida += esc(fonte.slice(i));
  while (pilha.length) saida += `</${pilha.pop()}>`;
  return { html: saida.trim(), imagens, audios };
}

const puro = html => decodificar(html.replace(/<br>|<\/(div|p|li|tr|h\d)>/g, '\n').replace(/<[^>]+>/g, '')).trim();

// Para a tela: devolve os nós prontos. Limpa de novo, porque o banco pode ter sido alterado por fora.
export function nos(html) {
  const molde = document.createElement('template');
  molde.innerHTML = limpar(html).html.replace(/(style="|; )color: /g, '$1--cor-anki: ');
  return molde.content;
}

// --- omissões {{c1::resposta::dica}}: um cartão por número; as de dentro são resolvidas primeiro ---
function omitir(texto, alvo, naFrente) {
  let antes;
  do {
    antes = texto;
    texto = texto.replace(/\{\{c(\d+)::((?:(?!\{\{c\d+::)[\s\S])*?)\}\}/g, (_, n, corpo) => {
      const [resposta, ...dica] = corpo.split('::');
      if (Number(n) !== alvo) return resposta;
      return naFrente ? `[${dica.join('::') || '...'}]` : `<b>${resposta}</b>`;
    });
  } while (texto !== antes);
  return texto;
}

// Chave curta para arquivos sem identificador (cyrb53).
function impressao(s) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

// Devolve os cartões prontos ({ linha, origem, frente, verso, html, faltaMidia }), a mídia usada e o que ficou de fora.
export function montar(lido, { frente, verso, inverso = false }) {
  const cartoes = [], erros = [...lido.erros], vistos = new Set();
  let comMidia = 0, puladosPorMidia = 0, repetidos = 0;
  const porNome = new Map([...(lido.midia?.values() || [])].map(m => [m.nome, m])), usadas = new Map();
  const temConteudo = html => puro(html) || html.includes('data-midia=');
  for (const { linha, campos } of lido.registros) {
    const bruto = i => (lido.html ? campos[i] ?? '' : escTudo(campos[i] ?? '').replace(/\n/g, '<br>'));
    const f = bruto(frente), v = bruto(verso);
    const numeros = [...new Set([...f.matchAll(/\{\{c(\d+)::/g)].map(m => Number(m[1])))].sort((x, y) => x - y);
    const pares = numeros.length
      ? numeros.map(n => [`:c${n}`, omitir(f, n, true), omitir(f, n, false) + (puro(v) || /<img|\[sound:/i.test(v) ? '<br><br>' + omitir(v, -1, false) : '')])
      : inverso ? [['', f, v], [':inv', v, f]] : [['', f, v]];
    const guid = lido.guia === null ? '' : campos[lido.guia]?.trim();
    const base = guid ? `g:${guid}` : `t:${impressao(puro(limpar(f).html) + '\u0001' + puro(limpar(v).html))}`;

    for (const [sufixo, textoF, textoV] of pares) {
      const a = limpar(textoF, lido.midia), b = limpar(textoV, lido.midia);
      const midia = a.imagens + a.audios + b.imagens + b.audios > 0;
      const vazio = !temConteudo(a.html) ? 'Frente' : !temConteudo(b.html) ? 'Verso' : '';
      if (vazio) {
        if (midia) puladosPorMidia++;
        erros.push({ linha, motivo: midia ? `${vazio} só com imagem ou áudio que não veio ou não é aceito.` : `${vazio} vazio(a).` });
        break;
      }
      // Sem formatação nenhuma, grava como texto comum (fica fácil de editar).
      const rico = /<|&(?!(nbsp|lt|gt|quot|amp|#\w+);)\w+;/.test(a.html + b.html);
      const cartao = { linha, origem: base + sufixo, frente: rico ? a.html : puro(a.html), verso: rico ? b.html : puro(b.html), html: rico, faltaMidia: midia };
      if (cartao.frente.length > LIMITE.frente || cartao.verso.length > LIMITE.verso) {
        erros.push({ linha, motivo: 'Texto maior que o limite (frente 2.000, verso 5.000).' });
        continue;
      }
      if (vistos.has(cartao.origem)) { repetidos++; continue; }
      vistos.add(cartao.origem);
      if (midia) comMidia++;
      for (const [, nome] of (cartao.frente + cartao.verso).matchAll(/data-midia="([^"]+)"/g)) {
        if (porNome.has(nome)) usadas.set(nome, porNome.get(nome));
      }
      cartoes.push(cartao);
    }
  }
  return { cartoes, erros, comMidia, puladosPorMidia, repetidos, midia: usadas };
}
