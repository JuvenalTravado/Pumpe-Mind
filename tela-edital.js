// R5: resumo, busca, expandir/recolher, números por disciplina e por tópico, links de material, cartões.
import * as dados from './dados.js';
import * as P from './plano.js';
import { filaDeHoje } from './tela-topico.js';
import { el, botao, tentar, cabecalho, marcas, selo, barra, limpo, contar } from './ui.js';

const abertas = new Set();            // disciplinas abertas
const materiaisAbertos = new Set();   // tópicos com o material aberto
const buscas = new Map();
const simples = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// verde a partir de 80%, amarelo de 60 a 79, vermelho abaixo de 60
function etiquetaAcerto(r) {
  if (r.percentual === null) return null;
  const classe = r.percentual >= 80 ? 'ok' : r.percentual >= 60 ? 'medio' : 'ruim';
  return el('span', { class: 'etiqueta ' + classe }, `${r.percentual}% de acerto`);
}
const questoes = r => [
  el('span', {}, contar(r.acertos + r.erros, 'questão', 'questões')),
  el('span', {}, contar(r.acertos, 'acerto', 'acertos')),
  etiquetaAcerto(r)
];
function numeros(regs) {
  if (!regs.length) return el('span', { class: 'numeros' }, 'Sem estudo ainda');
  const r = P.resumo(regs);
  return el('span', { class: 'numeros' }, questoes(r),
    el('span', {}, contar(regs.length, 'sessão', 'sessões')),
    el('span', {}, `Tempo ${P.duracao(r.segundos)}`),
    el('span', {}, `Último ${P.br(r.ultimo)}`));
}

// Acrescenta https:// quando o endereço é colado sem ele. Só aceita links da web.
function endereco(texto) {
  const t = texto.trim();
  if (!t) throw new Error('Cole o endereço do material.');
  let u = null;
  try { u = new URL(/^[a-z][a-z\d+-]*:/i.test(t) ? t : 'https://' + t); } catch {}
  if (!u || !['http:', 'https:'].includes(u.protocol) || !u.hostname.includes('.')) {
    throw new Error('Link inválido. Use um endereço da web.');
  }
  return u.href;
}
function nomeDe(m) {
  if (m.titulo) return m.titulo;
  try { return new URL(m.url).hostname.replace(/^www\./, ''); } catch { return m.url; }
}

// Adicionar ou remover um link redesenha só este bloco, sem recarregar a tela.
function material(concursoId, t, lista) {
  const no = el('details', { class: 'material', open: materiaisAbertos.has(t.id) });
  no.addEventListener('toggle', () => no.open ? materiaisAbertos.add(t.id) : materiaisAbertos.delete(t.id));
  function desenhar() {
    const url = el('input', { type: 'url', maxlength: 2000, placeholder: 'Cole o link', 'aria-label': `Link de material do tópico ${t.codigo}` });
    const titulo = el('input', { type: 'text', maxlength: 200, placeholder: 'Título (opcional)', 'aria-label': `Título do material do tópico ${t.codigo}` });
    no.replaceChildren(
      el('summary', {}, lista.length ? `Material (${lista.length})` : 'Adicionar material'),
      ...lista.map(m => el('div', { class: 'material-item' },
        el('a', { href: m.url, target: '_blank', rel: 'noopener noreferrer' }, nomeDe(m)),
        botao('Remover', async () => {
          if (!confirm(`Remover o link "${nomeDe(m)}"?`)) return;
          await dados.excluir('materiais', m.id);
          lista.splice(lista.indexOf(m), 1);
          desenhar();
        }, 'mini perigo'))),
      el('div', { class: 'material-novo' }, url, titulo,
        botao('Adicionar', async () => {
          lista.push(await dados.criar('materiais', {
            concurso_id: concursoId, topico_id: t.id, url: endereco(url.value), titulo: titulo.value.trim()
          }));
          desenhar();
        }, 'mini')));
  }
  desenhar();
  return no;
}

export async function telaEdital(id, atualizar) {
  const x = await dados.carregarConcurso(id);
  if (!x) return el('section', {}, el('p', {}, 'Concurso não encontrado.'), el('a', { href: '#/' }, 'Ver meus concursos'));
  const { concurso, discs, tops } = x;
  const marca = marcas(discs);
  if (!discs.length) {
    return el('section', {}, cabecalho(concurso, 'Edital'),
      el('div', { class: 'cartao vazio' }, el('p', {}, 'Nenhum edital importado.'),
        el('a', { class: 'botao', href: `#/importar/${id}` }, 'Importar edital')));
  }
  const [regs, mats, cartoes, baralhos] = await Promise.all([dados.registros(id), dados.materiais.listar(id),
    dados.cartoes.listar(id), dados.baralhos.listar(id)]);
  const liberados = new Set(filaDeHoje(cartoes, baralhos).map(c => c.id));   // mesma fila da tela-topico.js, com o limite diário
  const vencidos = lista => lista.filter(c => liberados.has(c.id)).length;
  const paraHoje = vencidos(cartoes);
  const linkCartoes = t => {
    const meus = cartoes.filter(c => c.topico_id === t.id), hoje = vencidos(meus);
    const total = meus.length ? ` (${meus.length}${hoje ? `, ${hoje} para hoje` : ''})` : '';
    return el('a', { class: 'cartoes-link', href: `#/topico/${id}/${t.id}` }, 'Resumo e cartões' + total);
  };
  const links = new Map(tops.map(t => [t.id, mats.filter(m => m.topico_id === t.id)]));
  const todas = P.folhas(tops);
  const feitas = todas.filter(t => t.concluido_em).length;
  const rit = P.ritmo(todas, concurso.data_prova);
  const porCento = (n, total) => total ? Math.round(100 * n / total) : 0;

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
          el('div', {}, el('p', {}, el('b', {}, t.codigo + ' '), limpo(t.titulo)), numeros(regs.filter(r => ids.has(r.topico_id))), linkCartoes(t)),
          el('a', { class: 'ir', href: `#/estudar/${id}/t-${t.id}` }, 'Estudar')),
        material(id, t, links.get(t.id)),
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
          el('span', { class: 'numeros' }, el('span', {}, `${n} de ${fs.length} concluídos (${porCento(n, fs.length)}%)`), questoes(r)))),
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
      indicador(`${porCento(feitas, todas.length)}%`, 'do edital'),
      indicador(String(rit.ultimos7), 'concluídos nos últimos 7 dias'),
      indicador(rit.porSemana === null ? '—' : String(rit.porSemana),
        rit.porSemana !== null ? 'por semana para fechar até a prova' : rit.dias === null ? 'informe a data da prova' : 'sem dias até a prova')),
    barra(feitas, todas.length),
    rit.porSemana === null ? null : el('p', { class: 'nota' },
      `Por semana = pendentes ÷ (dias até a prova ÷ 7, no mínimo 1) = ${rit.pendentes} pendentes em ${rit.dias} dias, arredondado para cima.`),
    paraHoje ? el('div', { class: 'botoes' },
      el('a', { class: 'botao', href: `#/topico/${id}` }, `Revisar cartões de hoje (${paraHoje})`)) : null,
    el('div', { class: 'ferramentas' }, campoBusca,
      botao('Expandir tudo', () => todos(true), 'secundario'), botao('Recolher tudo', () => todos(false), 'secundario')),
    nada, blocos.map(b => b.no));
}
