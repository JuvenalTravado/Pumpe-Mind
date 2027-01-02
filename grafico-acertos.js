// Início: cartões, linhas e rosca de acertos e erros.
// Fonte única: registros. O simulado corrigido já lança lá, então nada é somado duas vezes.
import * as P from './plano.js';
import { el, botao, contar, rosca } from './ui.js';

const PERIODOS = [[7, '7 dias'], [30, '30 dias'], [0, 'Tudo']];
const MAX_DIAS = 60;          // em "Tudo", acima disto cada ponto é uma semana
const L = 1000, A = 200;      // medidas internas do SVG (ele estica para a largura da tela)
let periodo = 7;              // continua escolhido quando a tela se redesenha

const curta = data => P.br(data).slice(0, 5);

function somar(registros, de, ate) {
  let acertos = 0, erros = 0;
  for (const r of registros) {
    if (r.data < de || r.data > ate) continue;
    acertos += Number(r.acertos) || 0;
    erros += Number(r.erros) || 0;
  }
  const total = acertos + erros;
  return { acertos, erros, total, taxa: total ? Math.round(100 * acertos / total) : null };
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

export function graficoAcertos(concursoId, registros) {
  const raiz = el('div', { class: 'acertos' });

  function desenhar() {
    const hoje = P.hoje();
    const primeira = registros.reduce((min, r) =>
      (r.data <= hoje && (Number(r.acertos) || 0) + (Number(r.erros) || 0) > 0 && (!min || r.data < min) ? r.data : min), '');
    // "Tudo" começa na primeira questão, mas mostra pelo menos 7 dias.
    const semana = P.somarDias(hoje, -6);
    const inicio = periodo ? P.somarDias(hoje, 1 - periodo) : (primeira && primeira < semana ? primeira : semana);
    const total = somar(registros, inicio, hoje);

    let comparacao = primeira ? `Desde ${P.br(primeira)}` : '';
    if (periodo) {
      const antes = somar(registros, P.somarDias(inicio, -periodo), P.somarDias(inicio, -1));
      const dif = total.taxa - antes.taxa;
      comparacao = total.taxa !== null && antes.taxa !== null
        ? `${dif > 0 ? '+' : ''}${dif} pontos (antes ${antes.taxa}%)`
        : `Sem comparação com os ${periodo} dias anteriores`;
    }

    const cartao = (rotulo, valor, detalhe, classe = '') => el('div', { class: `cartao indicador ${classe}` },
      el('span', {}, rotulo), el('strong', {}, valor), detalhe ? el('span', {}, detalhe) : null);
    const seletor = el('div', { class: 'segmentos', role: 'group', 'aria-label': 'Período' }, PERIODOS.map(([dias, rotulo]) => {
      const b = botao(rotulo, () => {
        periodo = dias;
        desenhar();
        raiz.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
      });
      b.setAttribute('aria-pressed', String(dias === periodo));
      return b;
    }));

    let graficos;
    if (!total.total) {
      graficos = el('div', { class: 'cartao vazio' },
        el('p', {}, primeira
          ? 'Nenhuma questão neste período. Escolha um período maior ou resolva um simulado.'
          : 'Ainda não há questões. Os gráficos aparecem depois do primeiro simulado ou registro com acertos e erros.'),
        el('a', { class: 'botao', href: `#/simulado/${concursoId}` }, 'Resolver simulado'));
    } else {
      const dias = Math.round((Date.parse(hoje) - Date.parse(inicio)) / 864e5) + 1;
      const porSemana = !periodo && dias > MAX_DIAS;
      graficos = el('div', { class: 'g-duas' },
        linhas(serie(registros, inicio, hoje, porSemana), porSemana),
        distribuicao(total));
    }

    raiz.replaceChildren(
      el('h2', {}, 'Acertos e erros'),
      seletor,
      el('div', { class: 'indicadores' },
        cartao('Questões resolvidas', String(total.total), periodo ? `Últimos ${periodo} dias` : 'Todo o histórico'),
        cartao('Taxa de acerto', total.taxa === null ? '—' : `${total.taxa}%`, comparacao),
        cartao('Acertos', String(total.acertos), '', 'g-ok'),
        cartao('Erros', String(total.erros), '', 'g-ruim')),
      graficos);
  }

  desenhar();
  return raiz;
}
