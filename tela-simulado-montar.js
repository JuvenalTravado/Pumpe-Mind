// Cartão "Montar" do simulado: filtra por histórico e por tópico e sorteia.
import { sortear } from './simulado.js';
import { el, botao, campo, aviso, limpo, preferencia } from './ui.js';

const FILTROS = [
  ['Todas', () => true],
  ['Não resolvidas', s => s === undefined],
  ['Resolvidas', s => s !== undefined],
  ['Acertei', s => s === true],
  ['Errei', s => s === false]
];

// Última resposta de cada questão (true = acertou). Em branco não conta.
// "feitos" vem do mais antigo ao mais novo, então a última tentativa vale.
export function situacoes(feitos) {
  const m = new Map();
  for (const s of feitos) {
    for (const i of s.itens) if (i.resposta !== null && i.resposta !== undefined) m.set(i.questao_id, i.resposta === i.gabarito);
  }
  return m;
}

export function cartaoMontar({ concursoId, discs, tops, questoes, feitos, aoComecar }) {
  if (!questoes.length) return el('div', { class: 'cartao vazio' }, 'Cadastre questões abaixo para montar um simulado.');
  const situacao = situacoes(feitos);
  let filtro = FILTROS[0];
  const caixa = aoMudar => {
    const c = el('input', { type: 'checkbox', class: 'marca-caixa', onchange: aoMudar });
    c.checked = true;
    return c;
  };

  const comQuestao = new Set(questoes.map(q => q.topico_id));
  const linhas = [];                       // um por tópico que tem questão
  const grupos = discs.map(d => {
    const doGrupo = tops.filter(t => t.disciplina_id === d.id && comQuestao.has(t.id))
      .sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt', { numeric: true }))
      .map(t => ({ t, c: caixa(() => atualiza()), n: el('strong', {}) }));
    linhas.push(...doGrupo);
    const todos = caixa(() => { doGrupo.forEach(x => { x.c.checked = todos.checked; }); atualiza(); });
    return { d, doGrupo, todos };
  }).filter(g => g.doGrupo.length);

  const marcados = () => new Set(linhas.filter(x => x.c.checked).map(x => x.t.id));
  const escolhidas = () => {
    const ids = marcados();
    return questoes.filter(q => ids.has(q.topico_id) && filtro[1](situacao.get(q.id)));
  };

  const botoes = FILTROS.map(f => ({ f, b: botao('', () => { filtro = f; atualiza(); }) }));
  const resumo = el('summary', {});
  const disponiveis = el('p', { class: 'nota', role: 'status' });
  const marcarTodos = sim => { linhas.forEach(x => { x.c.checked = sim; }); atualiza(); };

  function atualiza() {
    const ids = marcados();
    for (const { f, b } of botoes) {
      b.textContent = `${f[0]} (${questoes.filter(q => ids.has(q.topico_id) && f[1](situacao.get(q.id))).length})`;
      b.className = f === filtro ? '' : 'secundario';
      b.setAttribute('aria-pressed', f === filtro);
    }
    for (const x of linhas) {
      x.n.textContent = ` (${questoes.filter(q => q.topico_id === x.t.id && filtro[1](situacao.get(q.id))).length})`;
    }
    for (const g of grupos) {
      const n = g.doGrupo.filter(x => x.c.checked).length;
      g.todos.checked = n === g.doGrupo.length;
      g.todos.indeterminate = n > 0 && n < g.doGrupo.length;
    }
    resumo.textContent = `Tópicos: ${ids.size} de ${linhas.length} marcados (toque para escolher)`;
    disponiveis.textContent = `Disponíveis com esses filtros: ${escolhidas().length}`;
  }

  const [pq, pm] = preferencia.ler('prova:' + concursoId, ',').split(',');
  const qtd = campo('Questões no simulado', { type: 'number', min: 1, max: 200, value: 30 });
  const provaQ = campo('Questões na prova real', { type: 'number', min: 1, value: pq });
  const provaM = campo('Minutos da prova real', { type: 'number', min: 1, value: pm });

  const cartao = el('div', { class: 'cartao' }, el('h2', {}, 'Montar'),
    el('div', { class: 'botoes', role: 'group', 'aria-label': 'Minhas questões' }, botoes.map(x => x.b)),
    el('details', {}, resumo,
      el('div', { class: 'botoes' }, botao('Marcar todos', () => marcarTodos(true), 'mini'), botao('Desmarcar todos', () => marcarTodos(false), 'mini')),
      grupos.map(g => el('div', {},
        el('label', { class: 'marcar' }, g.todos, el('strong', {}, limpo(g.d.nome))),
        el('div', { style: 'padding-left:24px' }, g.doGrupo.map(x =>
          el('label', { class: 'marcar' }, x.c, el('span', {}, `${x.t.codigo} ${limpo(x.t.titulo)}`, x.n))))))),
    disponiveis, qtd.no, el('div', { class: 'par' }, provaQ.no, provaM.no),
    botao('Começar', async () => {
      const banco = escolhidas();
      if (!banco.length) throw new Error('Nenhuma questão com esse filtro e esses tópicos.');
      const prova = { questoes: Number(provaQ.input.value), minutos: Number(provaM.input.value) };
      const n = Number(qtd.input.value);
      const { itens } = sortear(banco, tops, discs.map(d => d.id), n, prova);
      preferencia.gravar('prova:' + concursoId, `${prova.questoes},${prova.minutos}`);
      if (itens.length < n) aviso(`Só há ${banco.length} questões nesse filtro: o simulado saiu com ${itens.length}.`);
      await aoComecar(itens);
    }));
  atualiza();
  return cartao;
}
