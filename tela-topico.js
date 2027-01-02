// Resumo e flashcards. #/topico/ID/TOPICO = um tópico; #/topico/ID = aba Cartões (hoje e cartão rápido).
// A data de cada revisão vem do ts-fsrs (global FSRS).
import * as dados from './dados.js';
import { nos } from './anki.js';
import { telaAnki, lado } from './tela-anki.js';
import { el, botao, aviso, cabecalho, contar, limpo, rascunho } from './ui.js';

const fimDeHoje = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return d; };
const paraHoje = c => new Date(c.vence) <= fimDeHoje();
// O que vence hoje, com os novos de cada baralho até o limite do dia. Cartão sem baralho não tem limite.
export function filaDeHoje(cartoes, baralhos) {
  const inicio = new Date();
  inicio.setHours(0, 0, 0, 0);
  const vagas = new Map(baralhos.map(b => [b.id, b.novos_por_dia
    - cartoes.filter(c => c.baralho_id === b.id && c.iniciado_em && new Date(c.iniciado_em) >= inicio).length]));
  return cartoes.filter(c => {
    if (!paraHoje(c)) return false;
    if (c.fsrs || !c.baralho_id) return true;
    const resta = vagas.get(c.baralho_id) ?? 0;
    vagas.set(c.baralho_id, resta - 1);
    return resta > 0;
  });
}
const lerJson = chave => { try { return JSON.parse(rascunho.ler(chave)); } catch { return null; } };
const situacao = c => !c.fsrs ? 'Novo' : paraHoje(c) ? 'Para hoje' : 'Volta em ' + new Date(c.vence).toLocaleDateString('pt-BR');

function prazo(de, ate) {
  const min = Math.round((ate - de) / 6e4);
  if (min < 60) return `${Math.max(1, min)} min`;
  if (min < 1440) return `${Math.round(min / 60)} h`;
  return contar(Math.round(min / 1440), 'dia', 'dias');
}

function area(rotulo, linhas, maximo, valor = '') {
  const input = el('textarea', { rows: linhas, maxlength: maximo, value: valor });
  return { input, no: el('label', {}, rotulo, input) };
}

// Formulário de cartão novo, com rascunho. Ctrl+Enter salva.
function novoCartao(chave, salvar, depois) {
  const r = lerJson(chave) || {};
  const frente = area('Frente (pergunta)', 2, 2000, r.f), verso = area('Verso (resposta)', 3, 5000, r.v);
  const adicionar = botao('Adicionar cartão', async () => {
    const f = frente.input.value.trim(), v = verso.input.value.trim();
    if (!f || !v) throw new Error('Preencha a frente e o verso.');
    await salvar(f, v);
    rascunho.apagar(chave);
    frente.input.value = verso.input.value = '';
    depois(frente.input);
  });
  return el('div', {
    oninput: () => rascunho.gravar(chave, JSON.stringify({ f: frente.input.value, v: verso.input.value })),
    onkeydown: ev => { if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) adicionar.click(); }
  }, frente.no, verso.no, el('div', { class: 'botoes' }, adicionar));
}

// Um cartão já salvo, para editar ou excluir.
function itemCartao(c, lista, aoMudar) {
  const a = area('Frente', 2, 2000, c.frente), b = area('Verso', 3, 5000, c.verso);
  return el('details', { class: 'cartao-item' },
    el('summary', {}, c.html ? nos(c.frente).textContent.trim().slice(0, 100) : c.frente, ' ', el('span', { class: 'etiqueta info' }, situacao(c))),
    a.no, b.no,
    el('div', { class: 'botoes' },
      botao('Salvar', async () => {
        const campos = { frente: a.input.value.trim(), verso: b.input.value.trim() };
        await dados.atualizar('cartoes', c.id, campos);
        Object.assign(c, campos);
        aoMudar();
        aviso('Cartão salvo.');
      }, 'mini'),
      botao('Excluir', async () => {
        if (!confirm('Excluir este cartão?')) return;
        await dados.excluir('cartoes', c.id);
        lista.splice(lista.indexOf(c), 1);
        aoMudar();
      }, 'mini perigo')));
}

// Mostra um cartão por vez. O que ainda vence hoje volta para o fim da fila.
function revisar(no, fila, nomeTopico, aoFim) {
  function mostrar() {
    const c = fila[0];
    if (!c) {
      no.replaceChildren(el('div', { class: 'cartao vazio' }, el('p', {}, 'Revisão terminada.'), aoFim()));
      return;
    }
    if (!window.FSRS) {
      no.replaceChildren(el('p', { class: 'erro-caixa' }, 'A biblioteca de revisão não carregou. Verifique a internet e recarregue.'));
      return;
    }
    const resposta = el('div', {});
    const ver = botao('Mostrar resposta', () => {
      ver.hidden = true;
      const agenda = window.FSRS.fsrs(), agora = new Date();
      const estado = c.fsrs || window.FSRS.createEmptyCard(agora);
      let ocupado = false;   // um toque em outra nota não grava duas vezes
      resposta.replaceChildren(el('hr'), lado(c, 'verso'),
        el('div', { class: 'botoes notas' }, ['Errei', 'Difícil', 'Bom', 'Fácil'].map((rotulo, i) => {
          const novo = agenda.next(estado, agora, i + 1).card;
          return botao([rotulo, el('small', {}, prazo(agora, novo.due))], async () => {
            if (ocupado) return;
            ocupado = true;
            try {
              const campos = { fsrs: JSON.parse(JSON.stringify(novo)), vence: novo.due.toISOString(), versao: c.versao + 1 };
              await dados.atualizarSe('cartoes', c.id, campos, { versao: c.versao });
              if (!c.fsrs) c.iniciado_em = agora.toISOString();   // no banco, o gatilho marca
              Object.assign(c, campos);
              fila.shift();
              if (paraHoje(c)) fila.push(c);
              mostrar();
            } finally { ocupado = false; }
          }, i === 2 ? '' : 'secundario');
        })));
    }, 'grande');
    no.replaceChildren(el('div', { class: 'cartao flash' },
      el('p', { class: 'nota' }, `${nomeTopico(c.topico_id, c.baralho_id)}. Na fila: ${fila.length}`),
      lado(c, 'frente'), ver, resposta,
      botao('Pular', () => { fila.shift(); mostrar(); }, 'mini secundario')));
  }
  mostrar();
}

export async function telaTopico(id, topicoId) {
  if (topicoId === 'importar') return telaAnki(id);
  const x = await dados.carregarConcurso(id);
  if (!x) return el('section', {}, el('p', {}, 'Concurso não encontrado.'), el('a', { href: '#/' }, 'Ver meus concursos'));
  const { concurso, discs, tops } = x;
  const [todos, baralhos] = await Promise.all([dados.cartoes.listar(id), dados.baralhos.listar(id)]);
  const voltar = () => el('a', { class: 'botao secundario', href: `#/edital/${id}` }, 'Voltar ao edital');
  const nomeTopico = (tid, bid) => {
    const t = tops.find(y => y.id === tid);
    return t ? `${discs.find(d => d.id === t.disciplina_id)?.nome}, tópico ${t.codigo}` : baralhos.find(b => b.id === bid)?.nome || 'Sem tópico';
  };

  if (!topicoId) {
    const areaFila = el('div', {}), avulsos = el('details', { class: 'cartao' });
    const chave = 'cartao:avulso:' + id;
    let fila = [];
    function desenharFila(comecar) {
      const devidos = filaDeHoje(todos, baralhos);
      if (comecar && devidos.length) { fila = devidos; revisar(areaFila, fila, nomeTopico, voltar); return; }
      fila = [];
      areaFila.replaceChildren(el('div', { class: 'cartao vazio' },
        el('p', {}, devidos.length ? `${contar(devidos.length, 'cartão', 'cartões')} para hoje.`
          : todos.length ? 'Nenhum cartão para hoje.' : 'Você ainda não tem cartões. Crie o primeiro em "Novo cartão".'),
        devidos.length ? botao('Revisar', () => desenharFila(true)) : null, voltar()));
    }
    // Cartões sem tópico não aparecem no Edital: são editados aqui.
    function desenharAvulsos() {
      const soltos = todos.filter(c => !c.topico_id && !c.baralho_id);
      avulsos.hidden = !soltos.length;
      avulsos.replaceChildren(el('summary', {}, `Cartões sem tópico (${soltos.length})`),
        ...soltos.map(c => itemCartao(c, todos, () => { desenharAvulsos(); desenharFila(false); })));
    }
    let criado;
    const form = novoCartao(chave, async (frente, verso) => {
      try { criado = await dados.criar('cartoes', { concurso_id: id, frente, verso }); }
      catch (e) {
        if (/cartoes_destino/.test(e.message)) throw new Error('Falta atualizar o banco: rode o 13-banco-cartao-avulso.sql.');
        throw e;
      }
    }, campoFrente => {
      todos.push(criado);
      if (fila.length) fila.push(criado);   // revisão em andamento: entra no fim, sem trocar o cartão da tela
      else desenharFila(false);
      desenharAvulsos();
      campoFrente.focus();
      aviso('Cartão adicionado.');
    });
    const novo = el('details', { class: 'cartao', open: !todos.length || !!rascunho.ler(chave) },
      el('summary', {}, el('strong', {}, 'Novo cartão')), form);
    desenharFila(true);
    desenharAvulsos();
    return el('section', {}, cabecalho(concurso, 'Cartões',
      el('a', { class: 'botao secundario', href: `#/topico/${id}/importar` }, 'Importar do Anki')), novo, areaFila, avulsos);
  }

  const t = tops.find(y => y.id === topicoId);
  if (!t) return el('section', {}, el('p', {}, 'Tópico não encontrado.'), voltar());
  let resumo = await dados.resumos.obter(topicoId);
  const doTopico = todos.filter(c => c.topico_id === topicoId);
  const blocoResumo = el('div', { class: 'cartao' });
  const blocoCartoes = el('div', { class: 'cartao' });
  const areaRevisao = el('div', {});

  // O rascunho guarda a versão em que começou, para não apagar o texto salvo em outro aparelho.
  function desenharResumo() {
    const chave = 'resumo:' + topicoId;
    const r = lerJson(chave);
    const versao = resumo ? resumo.versao : -1;
    const base = r ? r.v : versao;
    const a = area('Resumo do tópico', 12, 50000, r ? r.texto : resumo?.texto);
    a.input.addEventListener('input', () => rascunho.gravar(chave, JSON.stringify({ v: base, texto: a.input.value })));
    blocoResumo.replaceChildren(a.no,
      base !== versao ? el('p', { class: 'erro-caixa' }, 'O resumo salvo mudou em outro aparelho. Copie o que quiser e toque em Descartar rascunho.') : '',
      el('div', { class: 'botoes' },
        botao('Salvar resumo', async () => {
          const texto = a.input.value;
          if (!resumo) resumo = await dados.criar('resumos', { concurso_id: id, topico_id: topicoId, texto });
          else {
            await dados.atualizarSe('resumos', resumo.id, { texto, versao: base + 1 }, { versao: base });
            resumo = { ...resumo, texto, versao: base + 1 };
          }
          rascunho.apagar(chave);
          desenharResumo();
          aviso('Resumo salvo.');
        }),
        r ? botao('Descartar rascunho', () => {
          if (!confirm('Descartar o que não foi salvo?')) return;
          rascunho.apagar(chave);
          desenharResumo();
        }, 'secundario') : null));
  }

  function desenharCartoes() {
    const novo = novoCartao('cartao:' + topicoId,
      async (frente, verso) => { doTopico.push(await dados.criar('cartoes', { concurso_id: id, topico_id: topicoId, frente, verso })); },
      () => { desenharCartoes(); blocoCartoes.querySelector('textarea').focus(); });

    const liberados = new Set(filaDeHoje(todos, baralhos).map(c => c.id));
    const hoje = doTopico.filter(c => paraHoje(c) && (c.fsrs || !c.baralho_id || liberados.has(c.id)));
    const iniciar = hoje.length ? botao(`Revisar ${contar(hoje.length, 'cartão', 'cartões')}`, () => {
      blocoResumo.hidden = blocoCartoes.hidden = true;   // o resumo não entrega a resposta
      revisar(areaRevisao, [...hoje], nomeTopico, () => botao('Voltar ao tópico', () => {
        blocoResumo.hidden = blocoCartoes.hidden = false;
        areaRevisao.replaceChildren();
        desenharCartoes();
      }, 'secundario'));
    }) : null;

    blocoCartoes.replaceChildren(
      el('h2', {}, `Cartões (${doTopico.length})`), iniciar || '', novo,
      ...doTopico.map(c => itemCartao(c, doTopico, desenharCartoes)));
  }

  desenharResumo();
  desenharCartoes();
  return el('section', {}, cabecalho(concurso, `Tópico ${t.codigo}`, voltar()),
    el('p', {}, limpo(t.titulo)), areaRevisao, blocoResumo, blocoCartoes);
}
