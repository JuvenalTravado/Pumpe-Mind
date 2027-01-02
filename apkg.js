// Lê o .apkg do Anki no próprio aparelho: ZIP, zstd, protobuf e SQLite. Não grava nada.
// Devolve o mesmo formato de interpretar() do anki.js, mais o mapa de mídia.
// Bibliotecas (MIT), carregadas só quando alguém escolhe um .apkg: sql.js 1.17.0 e fzstd 0.1.1.
const CDN = 'https://cdn.jsdelivr.net/npm/';
const TIPOS = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
  mp3: 'audio/mpeg', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4',
  aac: 'audio/aac', flac: 'audio/flac', webm: 'audio/webm' };
const FALHA = 'Não deu para carregar o leitor de .apkg. Verifique a internet e tente de novo.';

function script(caminho, integridade) {
  return new Promise((ok, erro) => {
    const s = Object.assign(document.createElement('script'), {
      src: CDN + caminho, integrity: integridade, crossOrigin: 'anonymous', onload: ok,
      onerror: () => { s.remove(); erro(new Error(FALHA)); }
    });
    document.head.append(s);
  });
}
let guardadas = null;
async function carregar() {
  if (guardadas) return guardadas;
  await script('fzstd@0.1.1/umd/index.js', 'sha384-j11FJIL1HatEZOwEloCeZcNzDESMGs1ncTc2Kt0LgG0QpBU7lZHgyGU0Mif1OHeH');
  await script('sql.js@1.17.0/dist/sql-wasm.js', 'sha384-o9sSRwR4Uvda2Zu4YdRBgsSybZmTPOsq8vagmU5DPs+UOjuqhOnaUwUfH0sTimHM');
  const resposta = await fetch(CDN + 'sql.js@1.17.0/dist/sql-wasm.wasm', { integrity: 'sha384-b2P1OTthx4V8B5/OadI7Wk+QdOLiRywJNk5VedSNeaBpiJXpD9iYRLyagv3EKH8i' });
  if (!resposta.ok) throw new Error(FALHA);
  const SQL = await window.initSqlJs({ wasmBinary: await resposta.arrayBuffer() });
  return (guardadas = { SQL, descompactar: window.fzstd.decompress });
}

const bytes = async blob => new Uint8Array(await blob.arrayBuffer());
const ver = b => new DataView(b.buffer, b.byteOffset, b.byteLength);
const texto = b => new TextDecoder().decode(b);

// Índice do ZIP, lendo só o final do arquivo. Devolve nome -> função que lê a entrada.
async function abrirZip(arquivo) {
  const ruim = () => new Error('Arquivo .apkg inválido ou incompleto. Exporte de novo no Anki.');
  const fim = await bytes(arquivo.slice(Math.max(0, arquivo.size - 65557)));
  let p = fim.length - 22;
  while (p >= 0 && ver(fim).getUint32(p, true) !== 0x06054b50) p--;
  if (p < 0) throw ruim();
  const total = ver(fim).getUint16(p + 10, true), tamanho = ver(fim).getUint32(p + 12, true), inicio = ver(fim).getUint32(p + 16, true);
  if (total === 0xffff || inicio === 0xffffffff) throw new Error('Pacote grande demais (ZIP64). Exporte um baralho por vez.');
  const dir = await bytes(arquivo.slice(inicio, inicio + tamanho)), v = ver(dir), entradas = new Map();
  for (let i = 0, q = 0; i < total; i++) {
    if (v.getUint32(q, true) !== 0x02014b50) throw ruim();
    const metodo = v.getUint16(q + 10, true), comprimido = v.getUint32(q + 20, true), local = v.getUint32(q + 42, true);
    const nLen = v.getUint16(q + 28, true);
    entradas.set(texto(dir.subarray(q + 46, q + 46 + nLen)), async () => {
      const cab = ver(await bytes(arquivo.slice(local, local + 30)));
      const dados = local + 30 + cab.getUint16(26, true) + cab.getUint16(28, true);
      const parte = arquivo.slice(dados, dados + comprimido);
      if (metodo === 0) return bytes(parte);
      if (metodo !== 8) throw ruim();
      return new Uint8Array(await new Response(parte.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    });
    q += 46 + nLen + v.getUint16(q + 30, true) + v.getUint16(q + 32, true);
  }
  return entradas;
}

// Protobuf: só inteiros e campos com tamanho, que é o que "meta" e "media" usam.
function proto(b) {
  const campos = [];
  let i = 0;
  const inteiro = () => {
    let n = 0, casa = 1, x;
    do { x = b[i++]; n += (x & 127) * casa; casa *= 128; } while (x > 127);
    return n;
  };
  while (i < b.length) {
    const chave = inteiro(), valor = inteiro();
    if ((chave & 7) === 2) { campos.push([chave >>> 3, b.subarray(i, i + valor)]); i += valor; }
    else campos.push([chave >>> 3, valor]);
  }
  return campos;
}

const linhas = (banco, sql) => banco.exec(sql)[0]?.values || [];

export async function lerApkg(arquivo, libs) {
  const zip = await abrirZip(arquivo);
  const nomeBanco = ['collection.anki21b', 'collection.anki21', 'collection.anki2'].find(n => zip.has(n));
  if (!nomeBanco) throw new Error('Este arquivo não é um pacote do Anki.');
  const versao = zip.has('meta') ? proto(await zip.get('meta')()).find(c => c[0] === 1)?.[1] : 0;
  if (versao > 3) throw new Error('Formato mais novo que o suportado. No Anki, marque "Support older Anki versions" ao exportar.');
  const { SQL, descompactar } = libs || await carregar();
  const abrir = async nome => {
    const b = await zip.get(nome)();
    return versao === 3 ? descompactar(b) : b;
  };

  const binario = (await abrir(nomeBanco)).slice();
  binario[18] = binario[19] = 1;          // sai do modo WAL, que o sql.js não abre
  const banco = new SQL.Database(binario);
  let tipos, baralhos, notas;
  try {
    if (linhas(banco, "select 1 from sqlite_master where name = 'notetypes'").length) {
      // O Anki usa uma ordenação própria ("unicase") que o sql.js não tem: tirada do esquema, só nesta cópia em memória.
      banco.exec("pragma writable_schema = on; update sqlite_master set sql = replace(sql, 'COLLATE unicase', '') where sql like '%unicase%'; pragma writable_schema = reset");
      tipos = new Map();
      for (const [nt, nome] of linhas(banco, 'select ntid, name from fields order by ntid, ord')) {
        tipos.set(nt, [...(tipos.get(nt) || []), nome]);
      }
      baralhos = new Map(linhas(banco, 'select id, name from decks').map(([i, n]) => [i, n.split('\x1f')]));
    } else {                               // formato antigo: tipos e baralhos em JSON
      const [models, decks] = linhas(banco, 'select models, decks from col')[0];
      tipos = new Map(Object.values(JSON.parse(models)).map(m => [Number(m.id), m.flds.map(f => f.name)]));
      baralhos = new Map(Object.values(JSON.parse(decks)).map(d => [Number(d.id), d.name.split('::')]));
    }
    notas = linhas(banco, `select guid, mid, flds,
      (select case when odid <> 0 then odid else did end from cards where nid = notes.id limit 1) from notes order by id`);
  } finally { banco.close(); }

  const registros = notas.map(([guid, , flds], i) => ({ linha: i + 1, campos: [guid, ...flds.split('\x1f')] }));
  const colunas = [];
  for (const mid of new Set(notas.map(n => n[1]))) {
    (tipos.get(mid) || []).forEach((nome, i) => (colunas[i] ||= new Set()).add(nome));
  }
  const decks = [...new Set(notas.map(n => n[3]))].map(d => baralhos.get(d) || []);
  let n = 0;
  while (decks[0]?.[n] && decks.every(d => d[n] === decks[0][n])) n++;

  // midia: nome citado no cartão -> { nome (no Storage), tipo, tamanho, ler() }
  const midia = new Map();
  if (zip.has('media')) {
    const mapa = await abrir('media');
    const itens = versao === 3
      ? proto(mapa).filter(c => c[0] === 1).map(([, b], i) => {
        const e = new Map(proto(b));
        return { original: texto(e.get(1)), entrada: String(e.get(255) ?? i), tamanho: e.get(2) || 0, sha1: e.get(3) };
      })
      : Object.entries(JSON.parse(texto(mapa))).map(([entrada, original]) => ({ original, entrada }));
    for (const m of itens) {
      if (!zip.has(m.entrada)) continue;
      if (!m.sha1) {
        const b = await zip.get(m.entrada)();
        m.tamanho = b.length;
        m.sha1 = new Uint8Array(await crypto.subtle.digest('SHA-1', b));
      }
      const ext = m.original.split('.').pop().toLowerCase();
      const tipo = Object.hasOwn(TIPOS, ext) ? TIPOS[ext] : null;   // SVG e outros ficam de fora
      midia.set(m.original, {
        nome: [...m.sha1].map(x => x.toString(16).padStart(2, '0')).join('') + '.' + ext,
        tipo, tamanho: m.tamanho, ler: async () => new Blob([await abrir(m.entrada)], { type: tipo })
      });
    }
  }

  return {
    html: true, registros, erros: [], guia: 0, midia,
    colunas: colunas.map((nomes, i) => ({ i: i + 1, nome: [...nomes].join(' / ') })),
    nomeSugerido: decks[0]?.slice(0, n).join(' · ') || ''
  };
}
