// Importar do Anki (.apkg ou .txt) ou de texto colado, e gerenciar baralhos. #/topico/ID/importar. Nada é gravado antes de confirmar.
import * as dados from './dados.js';
import { lerArquivo, montar, nos, LIMITE } from './anki.js';
import { lerApkg } from './apkg.js';
import { el, botao, tentar, aviso, campo, barra, cabecalho, contar, limpo, rascunho } from './ui.js';

document.head.append(el('style', {}, `.texto-anki { overflow-wrap: anywhere; overflow-x: auto; }
.texto-anki [style*="--cor-anki"] { color: var(--cor-anki); }
:root[data-tema="escuro"] .texto-anki [style*="--cor-anki"] { color: color-mix(in srgb, var(--cor-anki) 55%, white); }
.texto-anki img { max-width: 100%; height: auto; }
.texto-anki audio { display: block; max-width: 100%; }`));

// O nome da mídia é o SHA-1 do conteúdo: o mesmo nome é sempre o mesmo arquivo, então baixa uma vez só.
const enderecos = new Map();
// Um lado do cartão: importado com formatação ou texto comum. obter(nome) devolve o Blob da mídia.
export function lado(c, qual, obter = nome => dados.midia.baixar(c.baralho_id, nome)) {
  if (!c.html) return el('p', { class: 'texto-livre' }, c[qual]);
  const no = el('div', { class: 'texto-anki' }, nos(c[qual]));
  for (const m of no.querySelectorAll('[data-midia]')) {
    const nome = m.dataset.midia;
    if (!enderecos.has(nome)) enderecos.set(nome, obter(nome).then(blob => URL.createObjectURL(blob)));
    enderecos.get(nome).then(url => { m.src = url; }, () => { enderecos.delete(nome); m.replaceWith('[mídia não carregou]'); });
  }
  return no;
}

const mb = n => `${(n / 1048576).toFixed(1).replace('.', ',')} MB`;
const nomesDeMidia = c => [...(c.frente + c.verso).matchAll(/data-midia="([^"]+)"/g)].map(m => m[1]);
const opcoes = lista => lista.map(([v, t]) => el('option', { value: v }, t));
function escolha(rotulo, lista, valor) {
  const input = el('select', {}, opcoes(lista));
  if (valor !== undefined) input.value = valor;
  return { input, no: el('label', {}, rotulo, input) };
}

const PEDIDO = `Crie flashcards para concurso sobre o assunto no fim deste pedido.

Regras:
- Um fato por cartão. Pergunta específica e resposta curta (até 3 linhas).
- Use só o material que eu enviar ou norma vigente, e cite o artigo no comentário. Sem certeza, não crie o cartão.
- Antes de cada grupo, escreva o código e o título do tópico, como no meu edital.
- Cada cartão tem "Frente:" e "Verso:", ou só "Omissão:" com a lacuna {{c1::resposta}}. "Comentário:" é opcional.
- Nada antes ou depois, sem tabelas e sem linha em branco dentro de um cartão.
- Responda dentro de um bloco de código.

Formato exato:

1.11 Infrações de trânsito.

Cartão 1
Frente: Qual a natureza da infração de avançar o sinal vermelho?
Verso: Gravíssima.
Comentário: CTB, art. 208.

Cartão 2
Omissão: Avançar o sinal vermelho é infração {{c1::gravíssima}}.
Comentário: CTB, art. 208.

Tópico e material:
Quantidade de cartões: 10`;

// --- texto colado ---
const CABECA = /^(\d+(?:\.\d+)*)\.?\s+(.{3,})$/;
const MARCA = /^(?:cart[ãa]o|flashcard|card)\s*\d+\s*[:.)–—-]?$/i;
const ROTULO = /^(frente|pergunta|verso|resposta|omiss[ãa]o|coment[áa]rio)\s*:\s*(.*)$/i;
const ITEM_LISTA = /^(?:[-*+•]|[a-e]\)|\d{1,2}\))\s+/i;
const SEPARADOR = /^\s*(```\w*|-{3,}|\*{3,}|_{3,})\s*$/;
const LACUNA = /\{\{c\d+::[\s\S]+?\}\}/;
const CAMPOS = { frente: 'f', pergunta: 'f', verso: 'v', resposta: 'v', omissao: 'o', comentario: 'c' };

// Tira negrito, itálico, título, citação e crase. Lacunas como "______" ficam.
const semMarcas = l => l
  .replace(/^\s*(>\s*)+/, '').replace(/^\s*#{1,6}\s+/, '')
  .replace(/(\*\*|__)(?=[^\s*_])(.+?)(?<=[^\s*_])\1/g, '$2')
  .replace(/(?<![\p{L}\p{N}*\\])\*(?=[^\s*])([^*]+?)(?<=[^\s\\])\*(?![\p{L}\p{N}*])/gu, '$1')
  .replace(/(?<![\p{L}\p{N}_\\])_(?=[^\s_])([^_]+?)(?<=[^\s_\\])_(?![\p{L}\p{N}_])/gu, '$1')
  .replace(/`([^`]+)`/g, '$1')
  .replace(/\\([\\`*_{}\[\]()#+\-.!>|~:])/g, '$1').trim();
// "- Frente:" ou "* Cartão 2": o marcador de lista sai só antes do que estrutura o texto.
const estrutura = l => {
  const nu = l.replace(/^[-*+•]\s+/, '');
  return MARCA.test(nu) || ROTULO.test(nu) || CABECA.test(nu) ? nu : l;
};
const escapar = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const emHtml = t => escapar(t).replace(/\n/g, '<br>');

// Texto colado. O que não for reconhecido vai para "blocos", com o texto original: nada some calado.
export function interpretarColado(texto) {
  const original = texto.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const L = original.map(l => estrutura(semMarcas(l)));
  const registros = [], blocos = [], secoes = new Map(), comentarios = new Map();
  let atual = null, campo = null, solto = null, grupo = [];
  let noCabecalho = false, pausa = true, emBranco = false;

  const abrir = i => { atual = { ini: i, f: [], v: [], o: [], c: [], soltos: [] }; campo = null; };
  const fechar = fim => {
    if (atual) {
      const [f, v, o, c] = ['f', 'v', 'o', 'c'].map(k => atual[k].join('\n').trim());
      const motivo = o && (f || v) ? 'Cartão com "Omissão:" junto de "Frente:" ou "Verso:".'
        : o && !LACUNA.test(o) ? '"Omissão:" sem nenhuma lacuna {{c1::resposta}}.'
        : !o && !f ? 'Cartão sem "Frente:" nem "Omissão:".'
        : !o && !v && !LACUNA.test(f) ? 'Cartão sem "Verso:".' : '';
      const linha = atual.ini + 1;
      if (motivo) blocos.push({ linha, motivo, texto: original.slice(atual.ini, fim).join('\n').trim() });
      else {
        registros.push({ linha, campos: [emHtml(o || f), emHtml(o ? '' : v)] });
        secoes.set(linha, grupo);
        if (c) comentarios.set(linha, c);
        blocos.push(...atual.soltos.map(s => ({ linha: s.linha, texto: s.texto.join('\n'),
          motivo: `Trecho fora do cartão da linha ${linha}. Se faz parte dele, apague a linha em branco antes.` })));
      }
    }
    atual = campo = solto = null;
  };
  // Linha numerada só é tópico se o título começa em maiúscula e logo vem um cartão.
  const ehCabeca = i => {
    const m = L[i].match(CABECA);
    if (!m || !/^[\p{Lu}\d"“(–—-]/u.test(m[2]) || !(pausa || /\d\.\d/.test(m[1]))) return false;
    const prox = L.slice(i + 1).find((l, k) => l && !CABECA.test(l) && !SEPARADOR.test(original[i + 1 + k]));
    return prox !== undefined && (MARCA.test(prox) || /^(frente|pergunta|omiss[ãa]o)\s*:/i.test(prox));
  };

  L.forEach((l, i) => {
    const r = l.match(ROTULO);
    if (SEPARADOR.test(original[i])) { fechar(i); noCabecalho = emBranco = false; pausa = true; }
    else if (!l) {
      pausa = true;
      solto = null;
      if (campo && atual[campo].join('').trim()) emBranco = true;
    } else if (MARCA.test(l)) { fechar(i); abrir(i); noCabecalho = pausa = emBranco = false; }
    else if (r) {
      const k = CAMPOS[chave(r[1])];
      if ((k === 'f' || k === 'o') && atual && (atual.f.length || atual.v.length || atual.o.length)) fechar(i);
      if (!atual) abrir(i);
      campo = k;
      atual[k].push(r[2]);
      solto = null;
      noCabecalho = pausa = emBranco = false;
    } else if (ehCabeca(i)) {
      fechar(i);
      const [, codigo, titulo] = l.match(CABECA);
      grupo = [...(noCabecalho ? grupo : []), { codigo, titulo }];
      noCabecalho = pausa = true;
      emBranco = false;
    } else {
      // Depois de linha em branco, o campo só continua se for uma lista.
      if (emBranco && campo) {
        const antes = atual[campo].join('\n').trim();
        if (ITEM_LISTA.test(l) || antes.endsWith(':')) atual[campo].push('');
        else campo = null;
      }
      emBranco = pausa = false;
      if (campo) atual[campo].push(l);
      else {
        if (!solto) {
          solto = { linha: i + 1, texto: [] };
          if (atual) atual.soltos.push(solto);
          else blocos.push({ linha: i + 1, motivo: 'Texto que não pertence a nenhum cartão.', lista: solto });
        }
        solto.texto.push(original[i]);
      }
    }
  });
  fechar(L.length);
  for (const b of blocos) if (b.lista) b.texto = b.lista.texto.join('\n');
  blocos.sort((a, b) => a.linha - b.linha);
  return { colado: true, html: true, registros, erros: [], blocos, secoes, comentarios, guia: null, nomeSugerido: '',
    colunas: [{ i: 0, nome: 'Frente' }, { i: 1, nome: 'Verso' }] };
}
const chave = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export async function telaAnki(id) {
  const x = await dados.carregarConcurso(id);
  if (!x) return el('section', {}, el('p', {}, 'Concurso não encontrado.'), el('a', { href: '#/' }, 'Ver meus concursos'));
  const { concurso, discs, tops } = x;
  let [baralhos, existentes] = await Promise.all([dados.baralhos.listar(id), dados.cartoes.listar(id)]);
  const previa = el('div', {}), lista = el('div', {});
  dados.midia.limparSobras().catch(e => console.warn(e));   // arquivos de baralhos apagados junto com tópico ou disciplina

  function desenharLista() {
    lista.replaceChildren(el('h2', {}, `Baralhos (${baralhos.length})`), ...baralhos.map(b => {
      const total = existentes.filter(c => c.baralho_id === b.id).length;
      const nome = campo('Nome', { type: 'text', maxlength: 120, value: b.nome });
      const limite = campo('Cartões novos por dia', { type: 'number', min: 0, max: 999, value: b.novos_por_dia });
      return el('details', { class: 'cartao' }, el('summary', {}, `${b.nome} (${contar(total, 'cartão', 'cartões')})`),
        nome.no, limite.no, el('div', { class: 'botoes' },
          botao('Salvar', async () => {
            const campos = { nome: nome.input.value.trim(), novos_por_dia: Number(limite.input.value) };
            await dados.atualizar('baralhos', b.id, campos);
            Object.assign(b, campos);
            desenharLista();
            aviso('Baralho salvo.');
          }, 'mini'),
          botao('Excluir', async () => {
            if (!confirm(`Excluir o baralho "${b.nome}", com ${total} cartões e o progresso deles? Não dá para desfazer.`)) return;
            await dados.baralhos.excluir(b.id);
            baralhos = baralhos.filter(y => y !== b);
            existentes = existentes.filter(c => c.baralho_id !== b.id);
            desenharLista();
            aviso('Baralho excluído.');
          }, 'mini perigo')));
    }));
  }

  async function mostrarPrevia(lido, nomeArquivo) {
    if (lido.colunas.length < 2) throw new Error('O arquivo precisa ter pelo menos duas colunas (frente e verso).');
    const uso = lido.midia?.size ? await dados.midia.uso() : null;
    const livre = uso ? Math.max(0, Math.min(uso.limite_conta - uso.minha, uso.limite_total - uso.total)) : 0;
    const colunas = lido.colunas.map(c => [c.i, c.nome]);
    const frente = escolha('Coluna da frente', colunas, colunas[0][0]);
    const verso = escolha('Coluna do verso', colunas, colunas[1][0]);
    const inverso = el('input', { type: 'checkbox' });
    const nome = campo('Nome do baralho', { type: 'text', maxlength: 120, value: lido.nomeSugerido || nomeArquivo.replace(/\.[^.]+$/, '') });
    const disc = escolha('Disciplina', discs.map(d => [d.id, d.nome]));
    const topico = escolha('Tópico (opcional)', []);
    const limite = campo('Cartões novos por dia', { type: 'number', min: 0, max: 999, value: 20 });
    const resumo = el('div', {}), progresso = el('div', {});
    let r, enviar = [], arquivos = [], peso = 0;

    // Tópico do cabeçalho colado: primeiro pelo título, depois pelo código.
    const achado = (grupo, d) => {
      const daDisc = tops.filter(t => t.disciplina_id === d);
      for (const x of [...grupo].reverse()) {   // o cabeçalho mais próximo do cartão vale mais
        const t = daDisc.find(t => chave(limpo(t.titulo)) === chave(x.titulo)) || daDisc.find(t => chave(t.codigo) === chave(x.codigo));
        if (t) return t.id;
      }
      return null;
    };
    let nomeAutomatico = '';
    const sugerirNome = () => {
      if (!lido.colado || nome.input.value !== nomeAutomatico) return;
      nomeAutomatico = `IA · ${discs.find(d => d.id === disc.input.value)?.nome}`.slice(0, 120);
      nome.input.value = nomeAutomatico;
    };
    if (lido.colado) {   // escolhe a disciplina que mais reconhece os cabeçalhos
      const pontos = d => [...lido.secoes.values()].filter(g => achado(g, d)).length;
      disc.input.value = discs.reduce((a, b) => (pontos(b.id) > pontos(a.id) ? b : a)).id;
      nome.input.value = '';
      sugerirNome();
    }

    const preencherTopicos = () => topico.input.replaceChildren(...opcoes([['', 'Sem tópico'],
      ...tops.filter(t => t.disciplina_id === disc.input.value).map(t => [t.id, `${t.codigo} ${limpo(t.titulo)}`.slice(0, 80)])]));
    const achar = () => baralhos.find(b => b.nome.trim().toLowerCase() === nome.input.value.trim().toLowerCase());
    // Nome de baralho que já existe: repete o destino dele, para não mudar nada sem querer.
    function usarDestino() {
      const b = achar();
      if (b) disc.input.value = b.disciplina_id;
      preencherTopicos();
      if (b) { topico.input.value = b.topico_id || ''; limite.input.value = b.novos_por_dia; }
    }

    const confirmar = botao('Importar', async () => {
      const titulo = nome.input.value.trim(), porDia = Number(limite.input.value);
      if (!titulo) throw new Error('Dê um nome ao baralho.');
      if (!Number.isInteger(porDia) || porDia < 0 || porDia > 999) throw new Error('O limite diário vai de 0 a 999.');
      const destino = { disciplina_id: disc.input.value, topico_id: topico.input.value || null, novos_por_dia: porDia };
      const cartoes = enviar, midias = arquivos;
      let b = achar();
      if (!b && peso > livre) throw new Error(`Não cabe: a mídia tem ${mb(peso)} e há ${mb(livre)} livres. Nada foi salvo.`);
      if (b) { await dados.atualizar('baralhos', b.id, destino); Object.assign(b, destino); }
      else { b = await dados.criar('baralhos', { concurso_id: id, nome: titulo, ...destino }); baralhos.push(b); }
      const passo = oQue => (feitos, total) => progresso.replaceChildren(barra(feitos, total),
        el('p', { class: 'nota' }, `${oQue}: ${feitos} de ${total}`));
      if (midias.length) {   // a mídia sobe primeiro, para nenhum cartão apontar para arquivo que não existe
        const prontos = [];
        for (const m of midias) prontos.push({ nome: m.nome, blob: await m.ler() });
        await dados.midia.enviar(b.id, prontos, passo('Arquivos'));
      }
      // Sem vence, fsrs nem versao: reimportar não zera o progresso.
      await dados.importarCartoes(cartoes.map(c => ({ concurso_id: id, baralho_id: b.id, topico_id: c.topico || destino.topico_id,
        origem: c.origem, frente: c.frente, verso: c.verso, html: c.html })), passo('Cartões'));
      existentes = await dados.cartoes.listar(id);
      previa.replaceChildren(el('p', { class: 'cartao' }, `${cartoes.length} cartões importados. `,
        el('a', { href: `#/topico/${id}` }, 'Revisar')));
      arquivo.value = '';
      if (lido.colado) {   // só limpa o campo se tudo entrou
        if (!lido.blocos.length && !r.erros.length) { colar.value = ''; rascunho.apagar('colar:' + id); }
        else previa.append(el('p', { class: 'nota' }, 'O texto continua no campo, porque uma parte não entrou. Reimportar não duplica.'));
        previa.dataset.colado = '';
      }
      desenharLista();
    });

    function calcular() {
      r = montar(lido, { frente: Number(frente.input.value), verso: Number(verso.input.value), inverso: inverso.checked });
      // O comentário entra na resposta depois do identificador: mudar o comentário não duplica o cartão.
      if (lido.colado) r.cartoes = r.cartoes.filter(c => {
        const com = lido.comentarios.get(c.linha);
        if (!com) return true;
        c.verso += c.html ? `<br><br>Comentário: ${emHtml(com)}` : `\n\nComentário: ${com}`;
        if (c.verso.length <= LIMITE.verso) return true;
        r.erros.push({ linha: c.linha, motivo: 'Verso com o comentário passa de 5.000 caracteres.' });
        return false;
      });
      const noSite = new Map(existentes.filter(c => c.origem).map(c => [c.origem, c]));
      // Não troca um cartão que já tem imagem ou áudio por outro a que a mídia faltou (.txt depois do .apkg).
      enviar = r.cartoes.filter(c => !(c.faltaMidia && noSite.has(c.origem)
        && nomesDeMidia(noSite.get(c.origem)).length > nomesDeMidia(c).length));
      arquivos = [...new Set(enviar.flatMap(nomesDeMidia))].map(n => r.midia.get(n)).filter(Boolean);
      peso = arquivos.reduce((soma, m) => soma + m.tamanho, 0);
      const n = enviar.length, novos = enviar.filter(c => !noSite.has(c.origem)).length, mantidos = r.cartoes.length - n;
      // Para onde vai cada linha de tópico colada, para um vínculo errado aparecer antes de gravar.
      const destinos = new Map();
      if (lido.colado) for (const c of enviar) {
        const grupo = lido.secoes.get(c.linha);
        c.topico = achado(grupo, disc.input.value);
        const t = tops.find(y => y.id === c.topico);
        const para = t ? `${t.codigo} ${limpo(t.titulo)}`
          : topico.input.value ? `não achei; usa o escolhido em "Tópico"` : 'não achei; fica sem tópico';
        const de = grupo.length ? grupo.map(g => `${g.codigo} ${g.titulo}`).join(' / ') : 'Sem linha de tópico';
        const linha = `${de} → ${para}`;
        destinos.set(linha, (destinos.get(linha) || 0) + 1);
      }
      const porDia = Number(limite.input.value);
      resumo.replaceChildren(
        el('p', {}, el('strong', {}, `${contar(n, 'cartão', 'cartões')}: ${novos} novos e ${n - novos} já existentes (só o texto é atualizado).`)),
        el('p', { class: 'nota' }, porDia > 0 ? `A ${porDia} por dia, os novos entram em ${contar(Math.ceil(novos / porDia), 'dia', 'dias')}.`
          : 'Com limite 0, nenhum cartão novo entra na fila.'),
        mantidos ? el('p', { class: 'nota' }, `${mantidos} já têm mídia no site e ficam como estão.`) : '',
        arquivos.length ? el('p', { class: peso > livre ? 'erro-caixa' : 'nota' },
          `Imagens e áudios: ${contar(arquivos.length, 'arquivo', 'arquivos')}, ${mb(peso)}. Livre para você: ${mb(livre)}.`) : '',
        r.comMidia + r.puladosPorMidia ? el('p', { class: 'erro-caixa' },
          `${lido.midia ? 'Há mídia ausente ou não aceita (SVG, vídeo ou acima de 5 MB)' : 'Imagens e áudios não vêm no .txt'}: `
          + `${r.comMidia} cartões entram sem parte deles e ${r.puladosPorMidia} ficam de fora.`) : '',
        destinos.size ? el('div', {}, el('h2', {}, 'Tópicos'), el('ul', {},
          [...destinos].map(([linha, q]) => el('li', {}, `${linha} (${contar(q, 'cartão', 'cartões')})`)))) : '',
        lido.blocos?.length ? el('div', {},
          el('p', { class: 'erro-caixa' }, `${contar(lido.blocos.length, 'bloco não reconhecido', 'blocos não reconhecidos')}. `
            + 'Não entram na importação: corrija no campo de texto e leia de novo.'),
          lido.blocos.map(b => el('div', { class: 'cartao' }, el('p', { class: 'nota' }, `Linha ${b.linha}: ${b.motivo}`),
            el('p', { class: 'texto-livre' }, b.texto)))) : '',
        r.repetidos ? el('p', { class: 'nota' }, `${r.repetidos} repetidos no arquivo entram uma vez só.`) : '',
        el('h2', {}, 'Exemplos'),
        ...r.cartoes.slice(0, 5).map(c => {
          const obter = nome => r.midia.get(nome).ler();
          return el('div', { class: 'cartao' }, lado(c, 'frente', obter), el('hr'), lado(c, 'verso', obter));
        }),
        r.erros.length ? el('details', { open: !!lido.colado }, el('summary', {}, `Linhas com erro (${r.erros.length})`),
          el('ul', {}, r.erros.slice(0, 100).map(e => el('li', {}, `${lido.midia ? 'Nota' : 'Linha'} ${e.linha}: ${e.motivo}`))),
          r.erros.length > 100 ? el('p', {}, `E mais ${r.erros.length - 100}.`) : '') : '');
      confirmar.textContent = `Importar ${contar(n, 'cartão', 'cartões')}`;
      confirmar.disabled = !n;
    }

    for (const campoDe of [frente.input, verso.input, inverso, topico.input, limite.input]) campoDe.addEventListener('change', calcular);
    disc.input.addEventListener('change', () => { sugerirNome(); usarDestino(); calcular(); });
    nome.input.addEventListener('change', () => { usarDestino(); calcular(); });
    usarDestino();
    calcular();
    previa.dataset.colado = lido.colado ? '1' : '';
    previa.replaceChildren(el('div', { class: 'cartao' }, lido.colado ? '' : [frente.no, verso.no],
      el('label', {}, inverso, ' Criar também o cartão inverso'),
      nome.no, disc.no, topico.no, limite.no, resumo, progresso, el('div', { class: 'botoes' }, confirmar)));
  }

  const arquivo = el('input', { type: 'file', accept: '.apkg,.colpkg,.txt,.tsv,text/plain' });
  arquivo.addEventListener('change', () => tentar(arquivo, async () => {
    const f = arquivo.files[0];
    previa.replaceChildren(f ? el('p', { class: 'cartao' }, 'Lendo o arquivo...') : '');
    if (!f) return;
    try { await mostrarPrevia(/\.(apkg|colpkg)$/i.test(f.name) ? await lerApkg(f) : await lerArquivo(f), f.name); }
    catch (e) { previa.replaceChildren(); throw e; }
  }));

  const colar = el('textarea', { rows: 8, placeholder: '1.11 Infrações de trânsito.\n\nCartão 1\nFrente: ...\nVerso: ...', value: rascunho.ler('colar:' + id) });
  colar.addEventListener('input', () => {
    rascunho.gravar('colar:' + id, colar.value);
    // Texto mudou: a prévia antiga sai, para não gravar o que não está mais no campo.
    if (previa.dataset.colado) { previa.replaceChildren(); previa.dataset.colado = ''; }
  });
  const caixaColar = el('div', { class: 'cartao' }, el('label', {}, 'Ou cole aqui os cartões gerados pela IA', colar),
    el('div', { class: 'botoes' },
      botao('Ver prévia', async () => {
        previa.replaceChildren();
        const lido = interpretarColado(colar.value);
        if (!lido.registros.length && !lido.blocos.length) throw new Error('Cole o texto dos cartões primeiro.');
        await mostrarPrevia(lido, 'Cartões da IA');
      }),
      botao('Copiar o pedido para a IA', async () => {
        await navigator.clipboard.writeText(PEDIDO);
        aviso('Pedido copiado. Cole na IA e complete o tópico e o material.');
      }, 'secundario')),
    el('details', {}, el('summary', {}, 'Ver o pedido'), el('p', { class: 'texto-livre' }, PEDIDO)));

  desenharLista();
  return el('section', {}, cabecalho(concurso, 'Importar cartões', el('a', { class: 'botao secundario', href: `#/topico/${id}` }, 'Voltar')),
    discs.length ? el('div', { class: 'cartao' }, el('label', {}, 'Arquivo do Anki: .apkg (com "Incluir mídia") ou .txt', arquivo))
      : el('p', { class: 'cartao' }, 'Importe o edital primeiro: o baralho precisa de uma disciplina.'),
    discs.length ? caixaColar : '', previa, lista);
}
