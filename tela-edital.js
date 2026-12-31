// R5: resumo, busca, expandir/recolher e números por disciplina e por tópico.
import * as dados from './dados.js';
import * as P from './plano.js';
import { el, botao, tentar, cabecalho, marcas, selo, barra, limpo, contar } from './ui.js';

const abertas = new Set();
const buscas = new Map();
const simples = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// verde a partir de 80%, amarelo de 60 a 79, vermelho abaixo de 60
function etiquetaAcerto(r) {
  if (r.percentual === null) return null;
  const classe = r.percentual >= 80 ? 'ok' : r.percentual >= 60 ? 'medio' : 'ruim';
  return el('span', { class: 'etiqueta ' + classe }, `${r.percentual}% de acerto (${r.acertos}/${r.acertos + r.erros})`);
}
function numeros(regs) {
  const r = P.resumo(regs);
  if (!r.ultimo) return el('span', { class: 'numeros' }, 'Sem estudo ainda');
  return el('span', { class: 'numeros' }, etiquetaAcerto(r), el('span', {}, `Tempo ${P.duracao(r.segundos)}`), el('span', {}, `Último ${P.br(r.ultimo)}`));
}

export async function telaEdital(id, atualizar) {
  const x = await dados.carregarConcurso(id);
  if (!x) return el('section', {}, el('p', {}, 'Concurso não encontrado.'), el('a', { href: '#/' }, 'Ver meus concursos'));
  const { concurso, discs, tops } = x;
  const regs = await dados.registros(id);
  const marca = marcas(discs);
  if (!discs.length) {
    return el('section', {}, cabecalho(concurso, 'Edital'),
      el('div', { class: 'cartao vazio' }, el('p', {}, 'Nenhum edital importado.'),
        el('a', { class: 'botao', href: `#/importar/${id}` }, 'Importar edital')));
  }
  const todas = P.folhas(tops);
  const feitas = todas.filter(t => t.concluido_em).length;
  const rit = P.ritmo(todas, concurso.data_prova);

  const indicador = (valor, rotulo) => el('div', { class: 'cartao indicador' }, el('strong', {}, valor), el('span', {}, rotulo));

  function caixa(t, folhasDele) {
    const n = folhasDele.filter(f => f.concluido_em).length;
    const c = el('input', {
      type: 'checkbox', class: 'marca-caixa', 'aria-label': `Concluído: ${t.codigo} ${limpo(t.titulo)}`,
      onchange: ev => tentar(ev.target, async () => {
        const marcar = ev.target.checked;
        if (folhasDele.length > 1 && !confirm(`${marcar ? 'Marcar' : 'Desmarcar'} os ${folhasDele.length} subtópicos?`)) { await atualizar(); return; }
        const alvos = folhasDele.filter(f => !!f.concluido_em !== marcar).map(f => f.id);
        if (alvos.length) await dados.concluirTopicos(alvos, marcar ? P.hoje() : null);
        await atualizar();
      })
    });
    c.checked = n === folhasDele.length;
    c.indeterminate = n > 0 && n < folhasDele.length;
    return c;
  }

  const blocos = discs.map(d => {
    const daDisc = tops.filter(t => t.disciplina_id === d.id).sort((a, b) => a.ordem - b.ordem);
    const fs = P.folhas(daDisc);
    const n = fs.filter(f => f.concluido_em).length;
    const ramo = pai => el('ul', { class: 'topicos' }, daDisc.filter(t => t.pai_id === pai).map(t => {
      const filhos = P.descendentes(t.id, daDisc);
      const ids = new Set([t.id, ...filhos.map(f => f.id)]);
      const li = el('li', {},
        el('div', { class: 'topico-linha' }, caixa(t, P.folhasDe(t, daDisc)),
          el('div', {}, el('p', {}, el('b', {}, t.codigo + ' '), limpo(t.titulo)), numeros(regs.filter(r => ids.has(r.topico_id)))),
          el('a', { class: 'ir', href: `#/estudar/${id}/t-${t.id}` }, 'Estudar')),
        filhos.length ? ramo(t.id) : null);
      li.dataset.busca = simples(`${t.codigo} ${t.titulo}`);
      return li;
    }));
    const r = P.resumo(regs.filter(y => y.disciplina_id === d.id));
    const arvore = ramo(null);
    const no = el('details', { class: 'cartao disciplina', open: abertas.has(d.id) },
      el('summary', {}, selo(marca.get(d.id)),
        el('span', { class: 'texto' }, el('strong', {}, d.nome),
          barra(n, fs.length, marca.get(d.id).cor),
          el('span', { class: 'numeros' }, el('span', {}, `${n} de ${contar(fs.length, 'item', 'itens')}`), etiquetaAcerto(r)))),
      arvore);
    no.addEventListener('toggle', () => { if (!campoBusca.value) no.open ? abertas.add(d.id) : abertas.delete(d.id); });
    return { d, no, arvore };
  });

  const nada = el('p', { class: 'cartao', hidden: true }, 'Nenhum tópico com esse texto.');
  // Um tópico aparece se ele, um pai ou um filho combinar com a busca.
  function filtrarRamo(lista, q, paiCombinou) {
    let algum = false;
    for (const li of lista.children) {
      const combina = li.dataset.busca.includes(q);
      const filhos = li.querySelector(':scope > ul');
      const algumFilho = filhos ? filtrarRamo(filhos, q, paiCombinou || combina) : false;
      li.hidden = !(!q || combina || paiCombinou || algumFilho);
      algum ||= combina || algumFilho;
    }
    return algum;
  }
  function filtrar() {
    const q = simples(campoBusca.value.trim());
    buscas.set(id, campoBusca.value);
    let algum = false;
    blocos.forEach(b => {
      const nomeCombina = !!q && simples(b.d.nome).includes(q);
      const tem = filtrarRamo(b.arvore, q, nomeCombina) || nomeCombina || !q;
      b.no.hidden = !tem;
      b.no.open = q ? tem : abertas.has(b.d.id);
      algum ||= tem;
    });
    nada.hidden = algum;
  }
  const campoBusca = el('input', { type: 'search', placeholder: 'Buscar tópico', 'aria-label': 'Buscar tópico', oninput: filtrar });
  campoBusca.value = buscas.get(id) || '';
  if (campoBusca.value) filtrar();

  const todos = abrir => blocos.forEach(b => {
    b.no.open = abrir;
    abrir ? abertas.add(b.d.id) : abertas.delete(b.d.id);
  });

  return el('section', {}, cabecalho(concurso, 'Edital'),
    el('div', { class: 'indicadores' },
      indicador(`${feitas}/${todas.length}`, 'itens concluídos'),
      indicador(`${todas.length ? Math.round(100 * feitas / todas.length) : 0}%`, 'do edital'),
      indicador(String(rit.ultimos7), 'concluídos nos últimos 7 dias'),
      indicador(rit.porSemana === null ? '—' : String(rit.porSemana), rit.porSemana === null ? 'informe a data da prova' : 'por semana para fechar até a prova')),
    barra(feitas, todas.length),
    rit.porSemana === null ? null : el('p', { class: 'nota' },
      `Por semana = pendentes ÷ (dias até a prova ÷ 7) = ${rit.pendentes} ÷ (${rit.dias} ÷ 7), arredondado para cima.`),
    el('div', { class: 'ferramentas' }, campoBusca,
      botao('Expandir tudo', () => todos(true), 'secundario'), botao('Recolher tudo', () => todos(false), 'secundario')),
    nada, blocos.map(b => b.no));
}
