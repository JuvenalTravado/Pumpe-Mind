// R3: programa em ciclo ou quadro semanal.
import * as dados from './dados.js';
import * as P from './plano.js';
import { el, botao, campo, aviso, tentar } from './ui.js';

// O que foi digitado no formulário sobrevive quando a tela é redesenhada.
const rascunhos = new Map();

export async function telaPlano(id, atualizar) {
  const x = await dados.carregarConcurso(id);
  if (!x) return el('p', {}, 'Concurso não encontrado.');
  const { concurso, discs, tops, programa, blocos } = x;
  const nome = d => discs.find(y => y.id === d)?.nome || '?';
  const gravar = async fn => { await fn(); await atualizar(); };

  return el('section', {},
    el('a', { href: `#/concurso/${id}` }, '← ' + concurso.nome),
    el('h1', {}, 'Plano de estudo'),
    !discs.length ? el('p', {}, 'Importe o edital antes de montar o plano.') : [
      programa && blocos.length ? quadro() : null,
      formulario()
    ]);

  function linhaBloco(b, extra, acoes) {
    const top = P.topicoDoBloco(b, tops);
    const daDisc = P.folhas(tops.filter(t => t.disciplina_id === b.disciplina_id));
    const escolha = el('select', {
      onchange: ev => tentar(ev.target, () => gravar(() => dados.atualizar('blocos', b.id, { topico_id: ev.target.value || null })))
    }, el('option', { value: '' }, 'Seguir a ordem do edital'),
      daDisc.map(t => el('option', { value: t.id }, `${t.concluido_em ? '✓ ' : ''}${t.codigo} ${t.titulo.slice(0, 70)}`)));
    escolha.value = b.topico_id || '';
    const mins = el('input', {
      type: 'number', min: P.MIN, max: P.MAX, step: 5, value: b.minutos,
      onchange: ev => tentar(ev.target, () => {
        const v = Number(ev.target.value);
        if (!Number.isInteger(v) || v < P.MIN || v > P.MAX) throw new Error(`Bloco deve ter de ${P.MIN} a ${P.MAX} minutos.`);
        return gravar(() => dados.atualizar('blocos', b.id, { minutos: v }));
      })
    });
    const disc = el('select', {
      onchange: ev => tentar(ev.target, () => gravar(() => dados.atualizar('blocos', b.id, { disciplina_id: ev.target.value, topico_id: null })))
    }, discs.map(d => el('option', { value: d.id }, d.nome)));
    disc.value = b.disciplina_id;

    return el('li', { class: 'bloco ' + extra },
      el('strong', {}, `${nome(b.disciplina_id)} · ${b.minutos} min`),
      el('span', {}, top ? `${top.codigo} ${top.titulo}` : 'Todos os tópicos concluídos'),
      el('a', { class: 'botao', href: `#/estudar/${id}/${b.id}` }, 'Estudar'),
      acoes,
      el('details', {}, el('summary', {}, 'Editar bloco'),
        el('label', {}, 'Tópico', escolha), el('label', {}, 'Disciplina', disc), el('label', {}, 'Minutos', mins),
        botao('Excluir bloco', async () => {
          if (confirm('Excluir este bloco do plano?')) await gravar(() => dados.excluir('blocos', b.id));
        }, 'mini perigo')));
  }

  // Muda a posição gravando um único registro.
  function mover(lista, i, passo) {
    const j = i + passo;
    if (j < 0 || j >= lista.length) return null;
    const alem = lista[j + passo];
    const ordem = alem ? (lista[j].ordem + alem.ordem) / 2 : lista[j].ordem + passo;
    return botao(passo < 0 ? 'Subir' : 'Descer', () => gravar(() => dados.atualizar('blocos', lista[i].id, { ordem })), 'mini');
  }

  function novoBloco(dia) {
    return botao('Adicionar bloco', () => gravar(() => dados.criar('blocos', {
      concurso_id: id, disciplina_id: discs[0].id, minutos: 60, dia,
      ordem: 1 + Math.max(0, ...blocos.map(b => b.ordem)),
      voltas: dia === null && blocos.length ? Math.min(...blocos.map(b => b.voltas)) : 0
    })), 'mini');
  }

  function quadro() {
    if (programa.tipo === 'ciclo') {
      const c = P.estadoCiclo(blocos, programa.ciclos_anteriores);
      const feitos = c.ordenados.filter(b => b.voltas > c.volta).length;
      return el('div', {},
        el('p', {}, el('strong', {}, `Ciclos completos: ${c.completos}.`), ` Neste ciclo: ${feitos} de ${c.ordenados.length} blocos.`),
        el('p', { class: 'nota' }, 'No ciclo não há atraso: o próximo bloco espera por você.'),
        el('ol', { class: 'blocos' }, c.ordenados.map((b, i) => linhaBloco(b,
          b.voltas > c.volta ? 'feito' : b.id === c.proximo?.id ? 'proximo' : '',
          el('div', {},
            b.voltas > c.volta
              ? botao('Desfazer', () => gravar(() => dados.atualizarSe('blocos', b.id, { voltas: b.voltas - 1 }, { voltas: b.voltas })), 'mini')
              : botao('Marcar feito', async () => {
                  if (feitos === c.ordenados.length - 1 && !confirm('Este é o último bloco: o ciclo fecha e não dá para desfazer. Marcar?')) return;
                  await gravar(() => dados.atualizarSe('blocos', b.id, { voltas: b.voltas + 1 }, { voltas: b.voltas }));
                }, 'mini'),
            mover(c.ordenados, i, -1), mover(c.ordenados, i, 1))))),
        novoBloco(null));
    }
    const estado = P.estadoSemana(blocos, programa.desde);
    const atrasados = estado.filter(b => b.atrasado).length;
    const ini = P.inicioDaSemana(P.hoje());
    return el('div', {},
      el('p', {}, el('strong', {}, `Semana: ${estado.filter(b => b.feito).length} de ${estado.length} blocos feitos.`)),
      atrasados ? el('div', { class: 'alerta' }, `${atrasados} bloco(s) atrasado(s). `,
        botao('Replanejar atrasados', async () => {
          const r = P.replanejar(estado, programa.minutos_dias);
          if (r.excesso.length && !confirm('Vai passar das horas do dia:\n' + r.excesso.map(e => `${P.br(e.data)}: +${e.minutos} min`).join('\n') + '\nContinuar?')) return;
          await gravar(() => Promise.all(r.mudancas.map(m => dados.atualizar('blocos', m.id, { adiado_para: m.adiado_para }))));
        })) : null,
      P.DIAS.map((dia, i) => {
        const data = P.somarDias(ini, i);
        const doDia = estado.filter(b => b.data === data);
        return el('details', { open: data === P.hoje() },
          el('summary', {}, `${dia} ${P.br(data).slice(0, 5)}${data === P.hoje() ? ' (hoje)' : ''}: ${doDia.filter(b => b.feito).length}/${doDia.length}`),
          el('ol', { class: 'blocos' }, doDia.map((b, k) => {
            const trocaDia = el('select', {
              onchange: ev => tentar(ev.target, () => gravar(() => dados.atualizar('blocos', b.id, { dia: Number(ev.target.value), adiado_para: null })))
            }, P.DIAS.map((n, v) => el('option', { value: v }, n)));
            trocaDia.value = b.dia;
            return linhaBloco(b, b.feito ? 'feito' : b.atrasado ? 'atrasado' : '',
              el('div', {},
                botao(b.feito ? 'Desfazer' : 'Marcar feito', () => gravar(() => dados.atualizar('blocos', b.id, { feito_na: b.feito ? null : P.hoje() })), 'mini'),
                mover(doDia, k, -1), mover(doDia, k, 1),
                el('label', {}, 'Dia fixo na semana', trocaDia)));
          })),
          novoBloco(i));
      }));
  }

  function formulario() {
    const r0 = rascunhos.get(id) || {};
    const tipo = el('select', {}, el('option', { value: 'ciclo' }, 'Ciclo (horas por semana)'), el('option', { value: 'semanal' }, 'Quadro semanal (horas por dia)'));
    tipo.value = r0.tipo || programa?.tipo || 'ciclo';
    const semana = campo('Horas por semana', { type: 'number', min: 1, max: 100, step: 0.5, inputmode: 'decimal', value: r0.semana ?? (programa ? programa.minutos_semana / 60 : 10) });
    const dias = P.DIAS.map((n, i) => campo(n, { type: 'number', min: 0, max: 14, step: 0.25, inputmode: 'decimal', value: r0.dias?.[i] ?? (programa?.minutos_dias?.[i] !== undefined ? programa.minutos_dias[i] / 60 : (i < 5 ? 2 : 0)) }));
    const caixaDias = el('div', { class: 'par' }, dias.map(d => d.no));
    const alternar = () => { semana.no.hidden = tipo.value !== 'ciclo'; caixaDias.hidden = tipo.value !== 'semanal'; };
    tipo.addEventListener('change', alternar);
    alternar();
    const guardar = () => rascunhos.set(id, { ...rascunhos.get(id), tipo: tipo.value, semana: semana.input.value, dias: dias.map(d => d.input.value) });
    [tipo, semana.input, ...dias.map(d => d.input)].forEach(c => c.addEventListener('input', guardar));
    tipo.addEventListener('change', guardar);

    const marcadas = () => discs.filter(d => d.no_programa);
    const tabela = discs.map(d => {
      const marca = el('input', {
        type: 'checkbox', class: 'marca-caixa',
        onchange: ev => tentar(ev.target, () => gravar(() => dados.atualizar('disciplinas', d.id, { no_programa: ev.target.checked })))
      });
      marca.checked = d.no_programa;
      const sabe = el('select', {
        onchange: ev => tentar(ev.target, () => gravar(() => dados.atualizar('disciplinas', d.id, { conhecimento: Number(ev.target.value) })))
      }, [1, 2, 3, 4, 5].map(v => el('option', { value: v }, String(v))));
      sabe.value = d.conhecimento || 3;
      return el('div', { class: 'disc' },
        el('label', { class: 'marcar' }, marca, d.nome),
        el('label', {}, 'Conhecimento (1 pouco, 5 muito)', sabe));
    });

    let sugestao = null;
    if (marcadas().length > 6) {
      const e = P.escala(marcadas());
      const fora = [...marcadas()].sort((a, b) => e.valor(a) * (6 - (a.conhecimento || 3)) - e.valor(b) * (6 - (b.conhecimento || 3))).slice(0, marcadas().length - 6);
      sugestao = el('div', { class: 'alerta' },
        `Sugestão: comece com 5 ou 6 disciplinas. Para ficar com 6, deixe para depois: ${fora.map(d => d.nome).join(', ')}. `,
        'Antes de tirar, veja no edital oficial se existe nota mínima por disciplina.');
    }

    const calculo = el('div', {});
    function montar() {
      if (tipo.value === 'ciclo') {
        const total = Math.round(Number(semana.input.value) * 60);
        return { r: P.gerarCiclo(marcadas(), total), prog: { tipo: 'ciclo', minutos_dias: [], minutos_semana: total } };
      }
      const min = dias.map(d => Math.round(Number(d.input.value || 0) * 60));
      const r = P.gerarSemana(marcadas(), min);
      return { r, prog: { tipo: 'semanal', minutos_dias: min, minutos_semana: r.blocos.reduce((s, b) => s + b.minutos, 0) } };
    }
    function mostrar() {
      const { r } = montar();
      const total = r.blocos.reduce((s, b) => s + b.minutos, 0);
      calculo.replaceChildren(
        el('p', {}, el('strong', {}, 'Fatia = valor × (6 − conhecimento) ÷ soma de todas')),
        el('p', { class: 'nota' }, `Valor usado: ${r.escala === 'iguais' ? '1 para todas (faltam pontos e pesos)' : r.escala + ' de cada disciplina'}. Soma: ${r.soma}. Quem ficaria abaixo de 45 min recebe 45.`),
        el('ul', {}, r.linhas.map(l => {
          const bs = r.blocos.filter(b => b.disciplina_id === l.d.id);
          return el('li', {}, `${l.d.nome}: ${l.valor} × (6 − ${l.conhecimento}) = ${l.nota}; ${l.nota} ÷ ${r.soma} = ${Math.round(100 * l.nota / r.soma)}% → ${P.duracao(bs.reduce((s, b) => s + b.minutos, 0) * 60)} em ${bs.length} bloco(s)`);
        })),
        el('p', {}, `Total montado: ${P.duracao(total * 60)}. Pode diferir um pouco por causa dos blocos de 45 a 90 min.`));
    }

    const caixa = el('details', { open: rascunhos.get(id)?.aberto ?? (!programa || !blocos.length) },
      el('summary', {}, programa && blocos.length ? 'Gerar o plano de novo' : 'Montar o plano'),
      el('label', {}, 'Tipo', tipo), semana.no, caixaDias,
      el('h2', {}, 'Disciplinas'), sugestao, tabela,
      botao('Ver a conta', mostrar, 'secundario'), calculo,
      botao('Gerar plano', async () => {
        const { r, prog } = montar();
        if (blocos.length && !confirm('Isso substitui os blocos atuais (inclusive suas edições). Registros de estudo são mantidos. Continuar?')) return;
        await gravar(async () => {
          await dados.salvarPrograma(id, { ...prog, desde: P.hoje() }, r.blocos);
          rascunhos.delete(id);
        });
        aviso('Plano gerado.');
      }));
    caixa.addEventListener('toggle', () => rascunhos.set(id, { ...rascunhos.get(id), aberto: caixa.open }));
    return caixa;
  }
}
