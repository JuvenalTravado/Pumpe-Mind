// Início: filtros, cartões, linhas, rosca e tabela de acertos e erros.
// Fonte única: registros. O simulado corrigido já lança lá, então nada é somado duas vezes.
import * as P from './plano.js';
import { el, botao, campo, contar, rosca, icone, limpo } from './ui.js';
import { tabelaDisciplinas } from './tabela-disciplinas.js';

const PERIODOS = [[1, 'Hoje'], [7, '7 dias'], [15, '15 dias'], [30, '30 dias'], [0, 'Desde o início']];
const MAX_DIAS = 60;          // acima disto cada ponto do gráfico é uma semana
const L = 1000, A = 200;      // medidas internas do SVG (ele estica para a largura da tela)
// As escolhas continuam quando a tela se redesenha. periodo: dias, 0 (tudo) ou 'datas'.
const escolha = { periodo: 7, de: '', ate: '', disc: '', topico: '', painel: '' };

const curta = data => P.br(data).slice(0, 5);

const entre = (regs, de, ate) => regs.filter(r => r.data >= de && r.data <= ate);

function somar(regs) {
  const r = P.resumo(regs);
  return { acertos: r.acertos, erros: r.erros, total: r.acertos + r.erros, taxa: r.percentual };
}

// Um ponto por dia (ou por semana, de segunda a domingo). Sem questão, vale zero.
function serie(registros, inicio, fim, porSemana) {
  const chave = d => (porSemana ? P.inicioDaSemana(d) : d);
  const pontos = new Map();
  for (let d = inicio; d <= fim; d = P.somarDias(d, 1)) {
    if (!pontos.has(chave(d))) pontos.set(chave(d), { data: chave(d), acertos: 0, erros: 0 });
  }
  for (const r of registros) {
    if (r.data < inicio || r.data > fim) continue;
    const p = pontos.get(chave(r.data));
    p.acertos += Number(r.acertos) || 0;
    p.erros += Number(r.erros) || 0;
  }
  return [...pontos.values()];
}

// Curva suave "monótona": não ultrapassa os valores vizinhos, então nunca desce abaixo de zero.
function curva(pts) {
  const n = pts.length, h = pts[1][0] - pts[0][0];
  const s = pts.slice(1).map((p, i) => (p[1] - pts[i][1]) / h);
  const m = pts.map((_, i) => (i === 0 ? s[0] : i === n - 1 ? s[n - 2] : s[i - 1] * s[i] <= 0 ? 0 : (s[i - 1] + s[i]) / 2));
  s.forEach((d, i) => {
    if (!d) { m[i] = 0; m[i + 1] = 0; return; }
    const r = Math.hypot(m[i] / d, m[i + 1] / d);
    if (r > 3) { m[i] *= 3 / r; m[i + 1] *= 3 / r; }
  });
  return pts.slice(1).reduce((caminho, [x, y], i) => {
    const [x0, y0] = pts[i];
    return `${caminho} C${x0 + h / 3} ${y0 + m[i] * h / 3} ${x - h / 3} ${y - m[i + 1] * h / 3} ${x} ${y}`;
  }, `M${pts[0][0]} ${pts[0][1]}`);
}

function svg(tag, attrs, ...filhos) {
  const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.append(...filhos);
  return n;
}

function linhas(pontos, porSemana) {
  const ultimo = pontos.length - 1;
  // topo do eixo: múltiplo de 4 igual ou acima do maior valor
  const topo = Math.max(4, Math.ceil(Math.max(...pontos.map(p => Math.max(p.acertos, p.erros))) / 4) * 4);
  const x = i => L * i / ultimo;
  const y = v => A - A * v / topo;
  const desenho = (campo, classe) => {
    const d = curva(pontos.map((p, i) => [x(i), y(p[campo])]));
    return svg('g', { class: classe },
      svg('path', { d: `${d} L${L} ${A} L0 ${A} Z`, class: 'g-fundo' }),
      svg('path', { d, class: 'g-linha' }));
  };
  const grade = [0, 1, 2, 3, 4].map(k => svg('line', { x1: 0, x2: L, y1: A * k / 4, y2: A * k / 4, class: 'g-grade-linha' }));

  const guia = el('div', { class: 'g-guia', hidden: true });
  const bolaOk = el('i', { class: 'g-ponto g-ok', hidden: true });
  const bolaRuim = el('i', { class: 'g-ponto g-ruim', hidden: true });
  const convite = `Toque ou passe o mouse no gráfico para ver cada ${porSemana ? 'semana' : 'dia'}.`;
  const leitura = el('p', { class: 'g-leitura', role: 'status' }, convite);
  const area = el('div', { class: 'g-area', tabindex: 0, role: 'group', 'aria-label': 'Gráfico de certas e erradas. Use as setas para percorrer.' },
    svg('svg', { viewBox: `0 0 ${L} ${A}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' },
      ...grade, desenho('acertos', 'g-ok'), desenho('erros', 'g-ruim')),
    guia, bolaOk, bolaRuim);

  let atual = null;
  function mostrar(i) {
    atual = i;
    const escondido = i === null;
    guia.hidden = bolaOk.hidden = bolaRuim.hidden = escondido;
    if (escondido) { leitura.textContent = convite; return; }
    const p = pontos[i], total = p.acertos + p.erros, esquerda = `${100 * i / ultimo}%`;
    guia.style.left = bolaOk.style.left = bolaRuim.style.left = esquerda;
    bolaOk.style.top = `${100 * y(p.acertos) / A}%`;
    bolaRuim.style.top = `${100 * y(p.erros) / A}%`;
    leitura.textContent = `${porSemana ? 'Semana de ' : ''}${P.br(p.data)}: ` + (total
      ? `${contar(p.acertos, 'certa', 'certas')}, ${contar(p.erros, 'errada', 'erradas')} (${Math.round(100 * p.acertos / total)}% de acerto)`
      : 'nenhuma questão');
  }
  const apontar = ev => {
    const r = area.getBoundingClientRect();
    mostrar(Math.max(0, Math.min(ultimo, Math.round(ultimo * (ev.clientX - r.left) / r.width))));
  };
  area.addEventListener('pointerdown', apontar);
  area.addEventListener('pointermove', apontar);
  area.addEventListener('pointerleave', ev => { if (ev.pointerType === 'mouse') mostrar(null); });   // no toque, o valor fica
  area.addEventListener('keydown', ev => {
    const passo = { ArrowLeft: -1, ArrowRight: 1 }[ev.key];
    if (!passo) return;
    ev.preventDefault();
    mostrar(atual === null ? ultimo : Math.max(0, Math.min(ultimo, atual + passo)));
  });

  const quantos = Math.min(pontos.length, pontos.length <= 7 ? 7 : 5);
  const datas = Array.from({ length: quantos }, (_, k) => Math.round(k * ultimo / (quantos - 1)));
  return el('div', { class: 'cartao' },
    el('h2', {}, `Questões resolvidas por ${porSemana ? 'semana' : 'dia'}`),
    leitura,
    el('div', { class: 'g-grade' },
      el('div', { class: 'g-eixo-y', 'aria-hidden': 'true' }, [topo, topo / 2, 0].map(v => el('span', {}, String(v)))),
      area,
      el('div', { class: 'g-eixo-x', 'aria-hidden': 'true' },
        datas.map(i => el('span', { style: `left:${100 * i / ultimo}%` }, curta(pontos[i].data))))),
    el('ul', { class: 'g-legenda' }, el('li', { class: 'g-ok' }, 'Certas'), el('li', { class: 'g-ruim' }, 'Erradas')));
}

function distribuicao({ acertos, erros, total, taxa }) {
  const partes = [
    { valor: acertos, um: 'certa', varios: 'certas', classe: 'g-ok', pct: taxa },
    { valor: erros, um: 'errada', varios: 'erradas', classe: 'g-ruim', pct: 100 - taxa }
  ];
  const visiveis = partes.filter(p => p.valor);
  const numero = el('strong', {}), nome = el('span', {});
  const mostrar = p => {
    numero.textContent = String(p ? p.valor : total);
    const rotulo = p ? (p.valor === 1 ? p.um : p.varios) : (total === 1 ? 'questão' : 'questões');
    nome.textContent = p ? `${rotulo} (${p.pct}%)` : rotulo;
  };
  mostrar(null);
  const grafico = rosca(
    visiveis.map(p => ({ valor: p.valor, cor: `var(--${p.classe})`, titulo: `${contar(p.valor, p.um, p.varios)} (${p.pct}%)` })),
    [numero, nome],
    `${contar(acertos, 'certa', 'certas')} e ${contar(erros, 'errada', 'erradas')} de ${total}`);
  grafico.classList.add('g-rosca');
  grafico.querySelectorAll('circle').forEach((c, i) => {
    c.addEventListener('pointerenter', () => mostrar(visiveis[i]));
    c.addEventListener('click', () => mostrar(visiveis[i]));
    c.addEventListener('pointerleave', ev => { if (ev.pointerType === 'mouse') mostrar(null); });
  });
  grafico.querySelector('svg').addEventListener('click', ev => { if (ev.target.tagName !== 'circle') mostrar(null); });
  return el('div', { class: 'cartao' },
    el('h2', {}, 'Distribuição'),
    grafico,
    el('ul', { class: 'g-legenda' }, partes.map(p => el('li', { class: p.classe }, contar(p.valor, p.um, p.varios)))));
}

export function graficoAcertos(concursoId, registros, discs = [], tops = []) {
  const hoje = P.hoje();
  // escolha de outro concurso, ou item excluído, não vale mais
  if (!discs.some(d => d.id === escolha.disc)) escolha.disc = '';
  if (!tops.some(x => x.id === escolha.topico && x.disciplina_id === escolha.disc)) escolha.topico = '';
  const raiz = el('div', { class: 'acertos' });
  const resultado = el('div', {});
  const apertar = (no, sim) => no.setAttribute('aria-pressed', String(sim));
  // --- período ---
  const periodos = PERIODOS.map(([dias, rotulo]) => [dias, botao(rotulo, () => {
    escolha.periodo = dias;
    escolha.painel = escolha.painel === 'datas' ? '' : escolha.painel;
    atualizar();
  })]);
  const abrir = nome => () => { escolha.painel = escolha.painel === nome ? '' : nome; atualizar(); };
  const textoDatas = el('span', {}), textoFiltros = el('span', {});
  const verDatas = botao([icone('plano'), textoDatas], abrir('datas'), 'secundario');
  const verFiltros = botao([svg('svg', { viewBox: '0 0 24 24', class: 'icone', 'aria-hidden': 'true' },
    svg('path', { d: 'M4 7h9M17 7h3M15 5v4M4 17h3M11 17h9M9 15v4' })), textoFiltros], abrir('filtros'), 'secundario');
  const de = campo('De', { type: 'date', min: '2000-01-01', max: hoje, value: escolha.de });
  const ate = campo('Até', { type: 'date', min: '2000-01-01', max: hoje, value: escolha.ate || hoje });
  const painelDatas = el('div', { class: 'cartao g-painel' }, el('div', { class: 'par' }, de.no, ate.no),
    botao('Aplicar datas', () => {
      const a = de.input.value, b = ate.input.value;
      if (!a || !b) throw new Error('Preencha as duas datas.');
      if (a < '2000-01-01') throw new Error('Confira o ano da data inicial.');
      if (a > b) throw new Error('A data inicial está depois da final.');
      if (b > hoje) throw new Error('A data final não pode passar de hoje.');
      Object.assign(escolha, { periodo: 'datas', de: a, ate: b, painel: '' });
      atualizar();
    }));
  // --- disciplina e assunto ---
  const selDisc = el('select', {}, el('option', { value: '' }, 'Todas'),
    [...discs].sort((a, b) => a.ordem - b.ordem).map(d => el('option', { value: d.id }, limpo(d.nome))));
  const selTopico = el('select', {});
  const listarTopicos = () => {
    const daDisc = tops.filter(x => x.disciplina_id === escolha.disc)
      .sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt', { numeric: true }));
    selTopico.replaceChildren(el('option', { value: '' }, escolha.disc ? 'Todos' : 'Escolha a disciplina primeiro'),
      ...daDisc.map(x => el('option', { value: x.id }, `${x.codigo} ${limpo(x.titulo)}`.slice(0, 80))));
    selTopico.disabled = !escolha.disc;
    selTopico.value = escolha.topico;
  };
  selDisc.value = escolha.disc;
  listarTopicos();
  selDisc.addEventListener('change', () => { escolha.disc = selDisc.value; escolha.topico = ''; listarTopicos(); atualizar(); });
  selTopico.addEventListener('change', () => { escolha.topico = selTopico.value; atualizar(); });
  const painelFiltros = el('div', { class: 'cartao g-painel' },
    el('label', {}, 'Disciplina', selDisc), el('label', {}, 'Assunto', selTopico));
  const textoAtivo = el('strong', {});
  const ativo = el('p', { class: 'g-ativo' }, textoAtivo, botao('Limpar filtro', () => {
    escolha.disc = escolha.topico = '';
    selDisc.value = '';
    listarTopicos();
    atualizar();
  }, 'mini secundario'));
  // --- resultados ---
  function filtrar() {
    if (!escolha.disc) return registros;
    const ids = escolha.topico && new Set([escolha.topico, ...P.descendentes(escolha.topico, tops).map(x => x.id)]);
    return registros.filter(r => r.disciplina_id === escolha.disc && (!ids || ids.has(r.topico_id)));
  }
  function desenhar() {
    const { periodo } = escolha;
    const regs = filtrar();
    const primeira = regs.reduce((min, r) =>
      (r.data <= hoje && r.acertos + r.erros > 0 && (!min || r.data < min) ? r.data : min), '');
    // "Desde o início" começa na primeira questão, mas mostra pelo menos 7 dias.
    const semana = P.somarDias(hoje, -6);
    const [inicio, fim] = periodo === 'datas' ? [escolha.de, escolha.ate]
      : [periodo ? P.somarDias(hoje, 1 - periodo) : (primeira && primeira < semana ? primeira : semana), hoje];
    const dias = Math.round((Date.parse(fim) - Date.parse(inicio)) / 864e5) + 1;
    const doPeriodo = entre(regs, inicio, fim);
    const total = somar(doPeriodo);
    const nomePeriodo = periodo === 'datas' ? `De ${P.br(inicio)} a ${P.br(fim)}`
      : periodo === 1 ? 'Hoje' : periodo ? `Últimos ${periodo} dias` : 'Todo o histórico';
    let comparacao = primeira ? `Desde ${P.br(primeira)}` : '';
    let comparar;
    if (periodo === 0) {
      const corte = P.somarDias(hoje, -29);
      comparar = { agora: entre(regs, corte, hoje), antes: regs.filter(r => r.data < corte), explica: 'entre os últimos 30 dias e o que veio antes' };
    } else {
      const antes = entre(regs, P.somarDias(inicio, -dias), P.somarDias(inicio, -1));
      comparar = { agora: doPeriodo, antes, explica: 'para o período anterior de mesmo tamanho' };
      const anterior = somar(antes);
      const dif = total.taxa - anterior.taxa;
      comparacao = total.taxa !== null && anterior.taxa !== null
        ? `${dif > 0 ? '+' : ''}${dif} pontos (antes ${anterior.taxa}%)`
        : 'Sem comparação com o período anterior';
    }
    const cartao = (rotulo, valor, detalhe, classe = '') => el('div', { class: `cartao indicador ${classe}` },
      el('span', {}, rotulo), el('strong', {}, valor), detalhe ? el('span', {}, detalhe) : null);
    let graficos;
    if (!total.total) {
      graficos = el('div', { class: 'cartao vazio' },
        el('p', {}, primeira || escolha.disc
          ? 'Nenhuma questão neste período com estas escolhas.'
          : 'Ainda não há questões. Os gráficos aparecem depois do primeiro simulado ou registro com acertos e erros.'),
        el('a', { class: 'botao', href: `#/simulado/${concursoId}` }, 'Resolver simulado'));
    } else {
      const porSemana = dias > MAX_DIAS;
      // com um dia só não há linha para desenhar
      graficos = el('div', { class: dias > 1 ? 'g-duas' : 'g-duas so' },
        dias > 1 ? linhas(serie(doPeriodo, inicio, fim, porSemana), porSemana) : null,
        distribuicao(total));
    }
    resultado.replaceChildren(
      el('div', { class: 'indicadores' },
        cartao('Questões resolvidas', String(total.total), nomePeriodo),
        cartao('Taxa de acerto', total.taxa === null ? '—' : `${total.taxa}%`, comparacao),
        cartao('Acertos', String(total.acertos), '', 'g-ok'),
        cartao('Erros', String(total.erros), '', 'g-ruim')),
      graficos,
      discs.length ? tabelaDisciplinas({
        discs, so: escolha.disc, tops, regs: doPeriodo, comparar, periodo: nomePeriodo
      }) : '');
  }
  function atualizar() {
    for (const [dias, b] of periodos) apertar(b, dias === escolha.periodo);
    apertar(verDatas, escolha.periodo === 'datas');
    verDatas.setAttribute('aria-expanded', String(escolha.painel === 'datas'));
    verFiltros.setAttribute('aria-expanded', String(escolha.painel === 'filtros'));
    textoDatas.textContent = escolha.periodo === 'datas' ? `${curta(escolha.de)} a ${curta(escolha.ate)}` : 'Datas';
    textoFiltros.textContent = escolha.disc ? `Todos os filtros (${escolha.topico ? 2 : 1})` : 'Todos os filtros';
    painelDatas.hidden = escolha.painel !== 'datas';
    painelFiltros.hidden = escolha.painel !== 'filtros';
    ativo.hidden = !escolha.disc;
    const d = discs.find(x => x.id === escolha.disc), x = tops.find(y => y.id === escolha.topico);
    textoAtivo.textContent = d ? `Filtrando: ${limpo(d.nome)}${x ? `, ${x.codigo} ${limpo(x.titulo)}` : ''}` : '';
    desenhar();
  }
  raiz.append(
    el('h2', {}, 'Acertos e erros'),
    el('div', { class: 'segmentos periodos', role: 'group', 'aria-label': 'Período' }, periodos.map(p => p[1])),
    el('div', { class: 'botoes g-extras' }, verDatas, discs.length ? verFiltros : ''),
    painelDatas, painelFiltros, ativo, resultado);
  atualizar();
  return raiz;
}
