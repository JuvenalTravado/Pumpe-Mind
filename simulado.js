// Simulado: funções puras (ler texto colado e sortear). Sem tela e sem banco.
const LETRAS = 'abcde';
const GABARITO = /^(?:(?:gabarito|gab\.?|resposta(?: correta)?)\s*:|(?:gabarito|gab\.?)(?=\s*[-–]?\s*(?:letra\s+)?\(?(?:[a-e]|certo|errado)\)?\.?$))\s*[-–]?\s*(.*)$/i;
const COMENTARIO = /^coment[áa]rio\s*:\s*(.*)$/i;
// "a)" e "(a)" (grupos 1 e 2) ou "A." e "A -" (grupo 3)
const ALTERNATIVA = /^(?:\(([a-h])\)|([a-h])\)|([a-e])\s*[.\-–](?=\s|$))\s*(.*)$/i;
const CABECALHO = /^alternativas(?: da quest[ãa]o)?\s*:?$/i;
const NUMERO = /^(?:quest[ãa]o\s*\d+\s*[.:)\-–]?|\d{1,3}\s*[.)](?=\s|$))\s*/i;

// Devolve '' se a questão pode ser salva; senão, o motivo. Mesmos limites do 10-banco-simulados.sql.
export function validar({ enunciado, alternativas, gabarito, comentario = '' }) {
  if (!enunciado.trim()) return 'falta o enunciado';
  if (enunciado.length > 5000) return 'enunciado com mais de 5.000 caracteres';
  if (alternativas.length < 2 || alternativas.length > 5) return 'use de 2 a 5 alternativas';
  if (alternativas.some(a => !a.trim())) return 'há alternativa vazia';
  if (!Number.isInteger(gabarito) || gabarito < 0 || gabarito >= alternativas.length) return 'o gabarito não é uma das alternativas';
  if (comentario.length > 5000) return 'comentário com mais de 5.000 caracteres';
  return '';
}

function posicao(valor, certoErrado) {
  const v = valor.trim().replace(/^letra\s+/i, '').replace(/^\(|[).]+$/g, '').toLowerCase();
  if (certoErrado) return v === 'certo' || v === 'c' ? 0 : v === 'errado' || v === 'e' ? 1 : -1;
  return v.length === 1 ? LETRAS.indexOf(v) : -1;
}

// Tira marcação que vem de respostas de IA (negrito, título, separador, cerca de código).
const limpar = t => t.trim().replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#+\s+/, '').replace(/^(?:-{3,}|\*{3,}|_{3,}|```.*)$/, '').trim();

// Dois formatos: (1) "a) ..." com "Gabarito:"; (2) cópia de site, com "Alternativas da questão"
// e a letra sozinha ou grudada no texto. Sem linha "Gabarito:", gabarito = null (marcar na tela).
// Devolve { questoes, erros: [{ numero, linha, motivo, trecho }] }.
export function lerQuestoes(texto) {
  const blocos = [];
  let q = null;          // em leitura
  let ultima = null;     // já fechada, pode receber comentário
  let comentando = false;
  const fechar = () => { blocos.push(q); ultima = q; q = null; };

  // A linha começa a próxima alternativa da cópia de site? Depois de linha em branco, não vale grudada
  // (senão um enunciado "Em relação..." viraria a alternativa E).
  const marcaSite = t => {
    const letra = 'ABCDE'[q.alts.length];
    const vazia = q.alts.length && !q.alts.at(-1);
    if (!letra || !t.startsWith(letra) || (vazia && t !== letra)) return false;
    return !q.pausa || /^.(?:$|[\s).])/.test(t);
  };

  String(texto).replace(/\u0000/g, '').split(/\r\n?|\n/).forEach((bruta, i) => {
    const t = limpar(bruta);
    if (comentando) {
      if (GABARITO.test(t)) {
        ultima.falha ||= 'falta linha em branco depois do comentário (a questão seguinte grudou nele)';
        comentando = false;
        ultima = null;
      } else if (t) ultima.comentario.push(t);
      else if (ultima.comentario.join('')) { comentando = false; ultima = null; }
      return;
    }
    // alternativas + linha em branco + outra coisa = começou a próxima questão
    if (q?.pausa && t && !GABARITO.test(t) && !(q.site ? marcaSite(t) : ALTERNATIVA.test(t))) fechar();
    if (!q) {
      if (!t) return;
      const c = t.match(COMENTARIO);
      if (c && ultima) { ultima.comentario.push(c[1]); comentando = true; return; }
      q = { linha: i + 1, enunciado: [], alts: [], estilo: '', site: false, pausa: false, valor: null, comentario: [], falha: '' };
      ultima = null;
    }
    if (!t && q.alts.length >= 2 && q.alts.at(-1)) q.pausa = true;

    const g = t.match(GABARITO);
    if (g) { q.valor = g[1]; fechar(); return; }
    if (CABECALHO.test(t)) { q.site = true; return; }

    const a = !q.site && t.match(ALTERNATIVA);
    const estilo = a && (a[3] ? 'ponto' : 'parentese');
    if (q.site && marcaSite(t)) {
      q.alts.push(t.slice(1).replace(/^\s*(?:[).]|[-–](?=\s))?/, '').trim());
    } else if (a && (!q.estilo || q.estilo === estilo) && (estilo === 'parentese' || q.alts.length || a[3].toLowerCase() === 'a')) {
      const letra = (a[1] || a[2] || a[3]).toLowerCase();
      if (letra !== 'abcdefgh'[q.alts.length]) q.falha ||= `alternativa "${letra})" fora de ordem`;
      q.estilo = estilo;
      q.alts.push(a[4]);
    } else if (q.alts.length) {
      const n = q.alts.length - 1;          // linha quebrada: continua a alternativa
      if (t) q.alts[n] = `${q.alts[n]} ${t}`.trim();
    } else if (q.site) {
      if (t) q.falha ||= 'depois de "Alternativas da questão" esperava a letra A';
    } else {
      const linha = q.enunciado.length ? t : t.replace(NUMERO, '');
      if (linha || q.enunciado.length) q.enunciado.push(linha);
    }
    if (t) q.pausa = false;
  });
  if (q) fechar();

  const questoes = [], erros = [];
  blocos.forEach((b, k) => {
    const certoErrado = !b.alts.length;
    const semGabarito = b.valor === null;
    const questao = {
      enunciado: b.enunciado.join('\n').trim(),
      alternativas: certoErrado ? ['Certo', 'Errado'] : b.alts.map(s => s.trim()),
      gabarito: semGabarito ? null : posicao(b.valor, certoErrado),
      comentario: b.comentario.join('\n').trim()
    };
    let motivo = b.falha;
    // "A texto" / "B texto" sem pontuação não pode virar Certo/Errado em silêncio
    if (!motivo && certoErrado && /^A(\s|$)/m.test(questao.enunciado) && /^B(\s|$)/m.test(questao.enunciado)) {
      motivo = 'parece ter alternativas sem ")": escreva a), b), c)';
    }
    if (!motivo && certoErrado && semGabarito) motivo = 'sem alternativas e sem linha "Gabarito:"';
    if (!motivo && certoErrado && questao.gabarito < 0) motivo = 'sem alternativas, o gabarito tem de ser Certo ou Errado (C/E)';
    motivo ||= validar(semGabarito ? { ...questao, gabarito: 0 } : questao);
    if (motivo) erros.push({ numero: k + 1, linha: b.linha, motivo, trecho: questao.enunciado.slice(0, 60) });
    else questoes.push(questao);
  });
  return { questoes, erros };
}

// Sorteia sem repetição entre as disciplinas marcadas. Se disponiveis < quantidade, a tela avisa.
// prova = { questoes, minutos } da prova real: o tempo é proporcional às questões sorteadas.
export function sortear(questoes, tops, disciplinaIds, quantidade, prova, aleatorio = Math.random) {
  if (!(prova?.questoes > 0 && prova?.minutos > 0)) throw new Error('Informe quantas questões e quantos minutos tem a prova real.');
  if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 200) throw new Error('Escolha de 1 a 200 questões.');
  const discDoTopico = new Map(tops.map(t => [t.id, t.disciplina_id]));
  const marcadas = new Set(disciplinaIds);
  const fila = questoes.filter(q => marcadas.has(discDoTopico.get(q.topico_id)));
  if (!fila.length) throw new Error('Não há questões nas disciplinas escolhidas.');
  const n = Math.min(quantidade, fila.length);
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(aleatorio() * (fila.length - i));
    [fila[i], fila[j]] = [fila[j], fila[i]];
  }
  const limite_seg = Math.min(86400, Math.round(prova.minutos * 60 * n / prova.questoes));
  const itens = fila.slice(0, n).map(q => ({
    questao_id: q.id, disciplina_id: discDoTopico.get(q.topico_id), topico_id: q.topico_id,
    enunciado: q.enunciado, alternativas: q.alternativas, gabarito: q.gabarito, comentario: q.comentario, limite_seg
  }));
  return { itens, disponiveis: fila.length };
}
