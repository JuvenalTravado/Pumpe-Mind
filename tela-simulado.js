// Tela do simulado: montar, resolver (relógio com pausa), resultado, histórico e banco de questões.
import * as dados from './dados.js';
import * as P from './plano.js';
import * as C from './cronometro.js';
import { lerQuestoes, sortear } from './simulado.js';
import { el, botao, campo, aviso, cabecalho, contar, limpo, rascunho, preferencia } from './ui.js';
const LETRAS = 'abcde';
const relogio = s => [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(n => String(n).padStart(2, '0')).join(':');
const texto = (t, classe = '') => el('p', { class: `texto-livre ${classe}` }, t);
// Questão salva de volta para o formato de colar (usado na edição).
function paraTexto(q) {
  const ce = q.alternativas.join() === 'Certo,Errado';
  return [q.enunciado,
    ...(ce ? [] : q.alternativas.map((a, i) => `${LETRAS[i]}) ${a}`)),
    `Gabarito: ${ce ? q.alternativas[q.gabarito] : LETRAS[q.gabarito].toUpperCase()}`,
    q.comentario ? `Comentário: ${q.comentario}` : ''].join('\n').trim();
}
function opcao(nome, rotulo, marcada, aoMarcar) {
  const c = el('input', { type: 'radio', class: 'marca-caixa', name: nome, onchange: aoMarcar });
  c.checked = marcada;
  return el('label', { class: 'opcao' }, c, el('span', {}, rotulo));
}
// Confirmação dentro da página.
function confirmar(rotulo, pergunta, fn, classe = 'mini perigo') {
  const caixa = el('div', { class: 'botoes' });
  const inicial = () => caixa.replaceChildren(botao(rotulo, () => caixa.replaceChildren(
    el('span', { class: 'nota' }, pergunta), botao('Confirmar', fn, classe), botao('Cancelar', inicial, 'mini')), classe));
  inicial();
  return caixa;
}
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// Acha o tópico pelo título; o número desempata. Na dúvida devolve '' e a tela pede para escolher.
function acharTopico(tops, codigo, titulo) {
  const t = norm(titulo);
  const iguais = tops.filter(x => norm(x.titulo) === t);
  if (iguais.length === 1) return iguais[0].id;
  const doNumero = tops.filter(x => x.codigo === codigo && (norm(x.titulo).startsWith(t) || t.startsWith(norm(x.titulo))));
  return doNumero.length === 1 ? doNumero[0].id : '';
}
// Uma linha "1.3 Título" vale para as questões abaixo dela, até o próximo título.
// topico: null = não havia título; '' = título não reconhecido.
function lerLote(conteudo, tops) {
  const grupos = [{ titulos: [], topico: null, inicio: 0, linhas: [] }];
  conteudo.split(/\r\n?|\n/).forEach((linha, i) => {
    const m = linha.replace(/\*\*|^\s*#+/g, '').trim().match(/^(\d+(?:\.\d+)*)\.?\s*[-–—:]?\s+([A-ZÀ-Ý].*)$/);
    const topico = m ? acharTopico(tops, m[1], m[2]) : '';
    // número sem ponto ("1. De acordo...") só é título se for o nome de um tópico
    if (!m || (!m[1].includes('.') && !topico)) {
      grupos.at(-1).linhas.push(linha.replace(/(quest[ãa]o\s*\d+\**\s*)—/i, '$1–'));
      return;
    }
    let g = grupos.at(-1);
    if (!g.titulos.length || g.linhas.some(l => l.trim())) {
      g = { titulos: [], topico: '', inicio: 0, linhas: [] };
      grupos.push(g);
    }
    g.titulos.push(`${m[1]} ${m[2]}`);
    g.topico ||= topico;          // dois títulos seguidos: fica o primeiro reconhecido
    g.inicio = i + 1;
    g.linhas.length = 0;
  });
  const questoes = [], erros = [];
  let antes = 0;
  for (const g of grupos) {
    const r = lerQuestoes(g.linhas.join('\n'));
    erros.push(...r.erros.map(x => ({ ...x, numero: antes + x.numero, linha: g.inicio + x.linha })));
    questoes.push(...r.questoes.map(q => ({ ...q, titulos: g.titulos, topico: g.topico })));
    antes += r.questoes.length + r.erros.length;
  }
  return { questoes, erros };
}
export async function telaSimulado(concursoId, userId) {
  const info = await dados.carregarConcurso(concursoId);
  if (!info) return el('p', { class: 'erro-caixa' }, 'Concurso não encontrado.');
  const { concurso, tops } = info;
  const discs = [...info.discs].sort((a, b) => a.ordem - b.ordem);
  let questoes = [], sims = [], tique = null, topicoAtual = '';
  const raiz = el('div', {});
  const mostrar = (...nos) => {
    clearInterval(tique);
    raiz.replaceChildren(el('div', {}, cabecalho(concurso, 'Simulado'), nos));
  };
  async function inicio() {
    [questoes, sims] = await Promise.all([dados.questoes.listar(concursoId), dados.simulados.listar(concursoId)]);
    mostrar(el('p', { class: 'alerta' }, 'O simulado lança os acertos nas estatísticas: não lance as mesmas questões no Estudar.',
      C.ler(userId)?.desde ? ' O cronômetro está rodando: o tempo contaria em dobro.' : ''),
      montar(), historico(), banco());
  }
  function montar() {
    const discDe = new Map(tops.map(t => [t.id, t.disciplina_id]));
    const caixas = discs.map(d => ({ d, n: questoes.filter(q => discDe.get(q.topico_id) === d.id).length })).filter(x => x.n)
      .map(({ d, n }) => {
        const c = el('input', { type: 'checkbox', class: 'marca-caixa', value: d.id });
        c.checked = true;
        return { c, no: el('label', { class: 'marcar' }, c, `${limpo(d.nome)} (${n})`) };
      });
    if (!caixas.length) return el('div', { class: 'cartao vazio' }, 'Cadastre questões abaixo para montar um simulado.');
    const [pq, pm] = preferencia.ler('prova:' + concursoId, ',').split(',');
    const qtd = campo('Questões no simulado', { type: 'number', min: 1, max: 200, value: 30 });
    const provaQ = campo('Questões na prova real', { type: 'number', min: 1, value: pq });
    const provaM = campo('Minutos da prova real', { type: 'number', min: 1, value: pm });
    return el('div', { class: 'cartao' }, el('h2', {}, 'Montar'), caixas.map(x => x.no), qtd.no,
      el('div', { class: 'par' }, provaQ.no, provaM.no),
      botao('Começar', async () => {
        const prova = { questoes: Number(provaQ.input.value), minutos: Number(provaM.input.value) };
        const n = Number(qtd.input.value);
        const { itens, disponiveis } = sortear(questoes, tops, caixas.filter(x => x.c.checked).map(x => x.c.value), n, prova);
        preferencia.gravar('prova:' + concursoId, `${prova.questoes},${prova.minutos}`);
        if (disponiveis < n) aviso(`Só há ${disponiveis} questões: o simulado saiu com ${itens.length}.`);
        resolver(await dados.criar('simulados', { concurso_id: concursoId, itens }));
      }));
  }
  function historico() {
    if (!sims.length) return null;
    return el('div', { class: 'cartao' }, el('h2', {}, 'Histórico'), el('ul', { class: 'itens' }, sims.map(s =>
      el('li', { class: 'linha-item' },
        el('div', {}, P.br(P.iso(new Date(s.criado_em))),
          el('span', {}, s.finalizado_em ? `${s.acertos} de ${s.itens.length} certas` : `${s.itens.length} questões, não finalizado`)),
        botao(s.finalizado_em ? 'Ver' : 'Continuar', () => (s.finalizado_em ? resultado(s) : resolver(s)), 'mini'),
        confirmar('Excluir', 'Sai também das estatísticas.', async () => {
          await dados.excluir('simulados', s.id);
          rascunho.apagar('sim:' + s.id);
          await inicio();
        })))));
  }
  function resolver(s) {
    const chave = 'sim:' + s.id;
    const limite = s.itens[0].limite_seg || 0;
    let e = null;
    try { e = JSON.parse(rascunho.ler(chave)); } catch {}
    if (e?.r?.length !== s.itens.length) e = { r: s.itens.map(() => null), gasto: 0, desde: Date.now() };
    if (e.x?.length !== s.itens.length) e.x = s.itens.map(() => []);   // alternativas riscadas
    const gravar = () => rascunho.gravar(chave, JSON.stringify(e));
    const decorrido = () => {
      const t = e.gasto + (e.desde ? (Date.now() - e.desde) / 1000 : 0);
      return Math.floor(limite ? Math.min(t, limite) : t);
    };
    const acabou = () => limite > 0 && decorrido() >= limite;
    const pausa = () => { e.gasto = decorrido(); e.desde = null; gravar(); };
    gravar();
    const lista = el('div', {}, s.itens.map((q, i) => {
      const opcoes = q.alternativas.map((a, j) => {
        const op = opcao(`s${i}`, a, e.r[i] === j, () => {
          if (acabou()) return atualiza();
          e.r[i] = j;
          riscar(false);
        });
        const tesoura = el('button', { type: 'button', class: 'tesoura', 'aria-label': `Eliminar ou restaurar: ${a}`,
          onclick: () => riscar(!e.x[i].includes(j)) }, '✂\uFE0E');
        const linha = el('div', { class: 'alternativa' }, tesoura, op);
        const pintar = sim => { linha.classList.toggle('riscada', sim); tesoura.setAttribute('aria-pressed', sim); };
        function riscar(sim) {
          e.x[i] = e.x[i].filter(k => k !== j).concat(sim ? j : []);
          if (sim && e.r[i] === j) { e.r[i] = null; op.querySelector('input').checked = false; }
          pintar(sim);
          gravar();
        }
        pintar(e.x[i].includes(j));
        return linha;
      });
      return el('div', { class: 'cartao' }, el('strong', {}, `Questão ${i + 1}`), texto(q.enunciado), opcoes,
        botao('Deixar em branco', () => {
          e.r[i] = null;
          gravar();
          opcoes.forEach(o => { o.querySelector('input').checked = false; });
        }, 'mini'));
    }));
    const visor = el('strong', { style: 'font-size:1.8rem;font-variant-numeric:tabular-nums' });
    const situacao = el('p', { class: 'nota', role: 'status' });
    const pausar = botao('Pausar', () => {
      if (e.desde) pausa(); else { e.desde = Date.now(); gravar(); }
      atualiza();
    }, 'secundario');
    function atualiza() {
      const t = decorrido(), fim = acabou();
      visor.textContent = relogio(limite ? limite - t : t);
      lista.hidden = !e.desde && !fim;
      pausar.hidden = fim;
      pausar.textContent = e.desde ? 'Pausar' : 'Continuar';
      situacao.textContent = fim ? 'Tempo esgotado: respostas travadas. Toque em Corrigir.'
        : e.desde ? '' : 'Pausado: as questões ficam escondidas.';
      if (fim) lista.querySelectorAll('input, button').forEach(x => { x.disabled = true; });
    }
    mostrar(
      el('div', { class: 'cartao', style: 'position:sticky;top:0;z-index:5' },
        el('div', { class: 'botoes' }, visor, pausar, botao('Sair', async () => { pausa(); await inicio(); }, 'mini')),
        situacao),
      lista,
      confirmar('Corrigir', 'Depois não dá para mudar as respostas.', async () => {
        const salvo = await dados.finalizarSimulado(s.id, e.r, P.hoje(), decorrido());
        rascunho.apagar(chave);
        resultado(salvo);
      }, ''));
    atualiza();
    scrollTo(0, 0);
    tique = setInterval(() => (raiz.isConnected ? atualiza() : clearInterval(tique)), 1000);
  }
  function resultado(s) {
    mostrar(
      el('div', { class: 'cartao' },
        el('h2', {}, `${s.acertos} acertos, ${s.erros} erros, ${s.itens.length - s.acertos - s.erros} em branco`),
        el('p', { class: 'nota' }, `Tempo: ${P.duracao(s.segundos)}. Em branco não entra nas estatísticas.`),
        botao('Voltar', inicio)),
      s.itens.map((q, i) => {
        const r = q.resposta ?? null;
        const [classe, rotulo] = r === null ? ['medio', 'Em branco'] : r === q.gabarito ? ['ok', 'Certa'] : ['ruim', 'Errada'];
        return el('div', { class: 'cartao' }, el('strong', {}, `Questão ${i + 1} `),
          el('span', { class: `etiqueta ${classe}` }, rotulo), texto(q.enunciado),
          q.alternativas.map((a, j) => texto(`${j === q.gabarito ? '✔' : j === r ? '✘' : '•'} ${a}${j === r ? ' (sua resposta)' : ''}`)),
          q.comentario ? texto(q.comentario, 'nota') : null);
      }));
    scrollTo(0, 0);
  }
  function editor(q) {
    const area = el('textarea', { rows: 10, value: '' });
    area.value = paraTexto(q);
    return el('details', { class: 'cartao-item' }, el('summary', {}, q.enunciado.slice(0, 80)), area,
      el('div', { class: 'botoes' }, botao('Salvar', async () => {
        const { questoes: [nova, sobra], erros } = lerQuestoes(area.value);
        if (erros.length) throw new Error(erros[0].motivo);
        if (!nova || sobra || nova.gabarito === null) throw new Error('Deixe uma só questão, com a linha "Gabarito:".');
        await dados.atualizar('questoes', q.id, nova);
        await inicio();
        aviso('Questão salva.');
      }, 'mini'), confirmar('Excluir', 'Simulados já montados não mudam.', async () => {
        await dados.excluir('questoes', q.id);
        await inicio();
      })));
  }
  function banco() {
    if (!tops.length) return el('div', { class: 'cartao vazio' }, 'Importe o edital antes de cadastrar questões.');
    const opcoesTopicos = () => discs.map(d => el('optgroup', { label: limpo(d.nome) },
      tops.filter(t => t.disciplina_id === d.id).sort((x, y) => x.codigo.localeCompare(y.codigo, 'pt', { numeric: true }))
        .map(t => el('option', { value: t.id }, `${t.codigo} ${t.titulo}`.slice(0, 80)))));
    const sel = el('select', {}, opcoesTopicos());
    const escolha = q => {
      const c = el('select', { onchange: () => { q.topico_id = c.value; } }, el('option', { value: '' }, 'Escolha o tópico'), opcoesTopicos());
      c.value = q.topico_id;
      return el('label', {}, q.titulos.length ? `No texto: ${q.titulos.join(' + ')}` : 'Tópico', c);
    };
    if (topicoAtual) sel.value = topicoAtual;
    const lote = 'lote:' + concursoId;
    const area = el('textarea', { rows: 8, placeholder: 'Cole uma ou várias questões' });
    const arquivo = campo('Ou anexe um arquivo .txt', { type: 'file', accept: '.txt,.md,text/plain' });
    const previa = el('div', {}), salvas = el('div', {});
    const guardar = () => { rascunho.gravar(lote, area.value); previa.replaceChildren(); };
    area.value = rascunho.ler(lote);
    area.addEventListener('input', guardar);
    arquivo.input.addEventListener('change', async () => {
      const bytes = await arquivo.input.files[0]?.arrayBuffer();
      if (!bytes) return;
      let t = new TextDecoder().decode(bytes);
      if (t.includes('\uFFFD')) t = new TextDecoder('windows-1252').decode(bytes);   // Bloco de Notas antigo
      area.value = t;
      arquivo.input.value = '';
      guardar();
    });
    const listar = () => {
      const doTopico = questoes.filter(q => q.topico_id === sel.value);
      salvas.replaceChildren(el('div', {}, el('p', { class: 'nota' }, `Salvas neste tópico: ${doTopico.length}`), doTopico.map(editor)));
    };
    sel.addEventListener('change', () => { topicoAtual = sel.value; listar(); });
    const ler = () => {
      const { questoes: novas, erros } = lerLote(area.value, tops);
      const igual = q => JSON.stringify([q.enunciado, q.alternativas]);
      const jaSalvas = new Map(questoes.map(q => [igual(q), q]));
      const vistas = new Set(), linhas = [];
      for (const { titulos, topico, ...q } of novas) {
        const antiga = jaSalvas.get(igual(q));
        // já salva só volta se o título apontar outro tópico: aí ela é movida
        if (vistas.has(igual(q)) || (antiga && (!topico || antiga.topico_id === topico))) continue;
        vistas.add(igual(q));
        linhas.push({ id: antiga?.id ?? crypto.randomUUID(), ...q, titulos, muda: !!antiga, topico_id: topico ?? sel.value });
      }
      previa.replaceChildren(el('div', {},
        el('p', { class: 'nota' }, `${contar(linhas.length, 'questão pronta', 'questões prontas')}. Repetidas ignoradas: ${novas.length - linhas.length}. Sem tópico: ${linhas.filter(q => !q.topico_id).length}.`),
        erros.map(x => el('p', { class: 'erro-caixa' }, `Questão ${x.numero} (linha ${x.linha}): ${x.motivo}. ${x.trecho}`)),
        linhas.map((q, i) => el('div', { class: 'cartao' }, texto(`${i + 1}. ${q.enunciado}`),
          escolha(q),
          q.muda ? el('span', { class: 'etiqueta info' }, 'Já salva: vai mudar de tópico') : null,
          q.gabarito === null ? el('span', { class: 'etiqueta medio' }, 'Marque a certa') : null,
          q.alternativas.map((a, j) => opcao('p' + q.id, `${LETRAS[j]}) ${a}`, q.gabarito === j, () => { q.gabarito = j; })),
          q.comentario ? texto(q.comentario, 'nota') : null)),
        !erros.length && linhas.length ? botao('Salvar questões', async () => {
          const falta = linhas.findIndex(q => q.gabarito === null || !q.topico_id);
          if (falta >= 0) throw new Error(`Falta marcar a certa ou o tópico na questão ${falta + 1}.`);
          await dados.criarOuAtualizar('questoes', linhas.map(({ titulos, muda, ...q }) => ({ ...q, concurso_id: concursoId })));
          rascunho.apagar(lote);
          await inicio();
          aviso(`Questões salvas: ${linhas.length}, em ${new Set(linhas.map(q => q.topico_id)).size} tópico(s).`);
        }) : null));
    };
    listar();
    return el('div', { class: 'cartao' }, el('h2', {}, 'Banco de questões'), el('label', {}, 'Tópico (para ver as salvas, ou para questões sem título)', sel),
      area, arquivo.no, el('div', { class: 'botoes' }, botao('Ler questões', ler, 'secundario')), previa, salvas);
  }

  await inicio();
  return raiz;
}
