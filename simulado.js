// Simulado: funções puras (ler texto colado e sortear). Sem tela e sem banco.
const LETRAS = 'abcde';
const GABARITO = /^(?:(?:gabarito|gab\.?|resposta(?: correta)?)\s*:|(?:gabarito|gab\.?)(?=\s*[-–]?\s*(?:letra\s+)?\(?(?:[a-e]|certo|errado)\)?\.?$))\s*[-–]?\s*(.*)$/i;
const COMENTARIO = /^coment[áa]rio\s*:\s*(.*)$/i;
// "a)" e "(a)" (grupos 1 e 2) ou "A." e "A -" (grupo 3)
const ALTERNATIVA = /^(?:\(([a-h])\)|([a-h])\)|([a-e])\s*[.\-–](?=\s|$))\s*(.*)$/i;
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

// Cada questão termina na linha "Gabarito:". O comentário, se houver, vai até a primeira linha em branco.
// Devolve { questoes, erros: [{ numero, linha, motivo, trecho }] }.
export function lerQuestoes(texto) {
  const blocos = [];
  let q = null;          // em leitura, ainda sem gabarito
  let ultima = null;     // já tem gabarito e pode receber comentário
  let comentando = false;

  String(texto).replace(/\u0000/g, '').split(/\r\n?|\n/).forEach((bruta, i) => {
    const t = bruta.trim();
    if (comentando) {
      if (GABARITO.test(t)) {
        ultima.falha ||= 'falta linha em branco depois do comentário (a questão seguinte grudou nele)';
        comentando = false;
        ultima = null;
      } else if (t) ultima.comentario.push(t);
      else if (ultima.comentario.join('')) { comentando = false; ultima = null; }
      return;
    }
    if (!q) {
      if (!t) return;
      const c = t.match(COMENTARIO);
      if (c && ultima) { ultima.comentario.push(c[1]); comentando = true; return; }
      q = { linha: i + 1, enunciado: [], alts: [], estilo: '', valor: '', comentario: [], falha: '' };
      ultima = null;
    }
    const g = t.match(GABARITO);
    if (g) { q.valor = g[1]; blocos.push(q); ultima = q; q = null; return; }

    const a = t.match(ALTERNATIVA);
    const estilo = a && (a[3] ? 'ponto' : 'parentese');
    if (a && (!q.estilo || q.estilo === estilo) && (estilo === 'parentese' || q.alts.length || a[3].toLowerCase() === 'a')) {
      const letra = (a[1] || a[2] || a[3]).toLowerCase();
      if (letra !== 'abcdefgh'[q.alts.length]) q.falha ||= `alternativa "${letra})" fora de ordem`;
      q.estilo = estilo;
      q.alts.push(a[4]);
    } else if (q.alts.length) {
      const n = q.alts.length - 1;          // linha quebrada (cópia de PDF): continua a alternativa
      if (t) q.alts[n] = `${q.alts[n]} ${t}`.trim();
    } else {
      const linha = q.enunciado.length ? t : t.replace(NUMERO, '');
      if (linha || q.enunciado.length) q.enunciado.push(linha);
    }
  });
  if (q) { q.falha ||= 'falta a linha "Gabarito:"'; blocos.push(q); }

  const questoes = [], erros = [];
  blocos.forEach((b, k) => {
    const certoErrado = !b.alts.length;
    const questao = {
      enunciado: b.enunciado.join('\n').trim(),
      alternativas: certoErrado ? ['Certo', 'Errado'] : b.alts.map(s => s.trim()),
      gabarito: posicao(b.valor, certoErrado),
      comentario: b.comentario.join('\n').trim()
    };
    let motivo = b.falha;
    // "A texto" / "B texto" sem pontuação não pode virar Certo/Errado em silêncio
    if (!motivo && certoErrado && /^A(\s|$)/m.test(questao.enunciado) && /^B(\s|$)/m.test(questao.enunciado)) {
      motivo = 'parece ter alternativas sem ")": escreva a), b), c)';
    }
    if (!motivo && certoErrado && questao.gabarito < 0) motivo = 'sem alternativas, o gabarito tem de ser Certo ou Errado (C/E)';
    motivo ||= validar(questao);
    if (motivo) erros.push({ numero: k + 1, linha: b.linha, motivo, trecho: questao.enunciado.slice(0, 60) });
    else questoes.push(questao);
  });
  return { questoes, erros };
}

// Sorteia sem repetição entre as disciplinas marcadas. Se disponiveis < quantidade, a tela avisa.
export function sortear(questoes, tops, disciplinaIds, quantidade, aleatorio = Math.random) {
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
  const itens = fila.slice(0, n).map(q => ({
    questao_id: q.id, disciplina_id: discDoTopico.get(q.topico_id), topico_id: q.topico_id,
    enunciado: q.enunciado, alternativas: q.alternativas, gabarito: q.gabarito, comentario: q.comentario
  }));
  return { itens, disponiveis: fila.length };
}
