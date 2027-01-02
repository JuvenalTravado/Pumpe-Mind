// Início: o que estudar agora, revisões do dia e se o ritmo está bom.
import * as dados from './dados.js';
import * as P from './plano.js';
import * as C from './cronometro.js';
import { el, botao, campo, cabecalho, marcas, selo, barra, limpo, contar, diasRestantes, icone, preferencia } from './ui.js';

const ESTADOS = {
  feito: ['✓', 'estudado'], falha: ['✕', 'não estudado'], livre: ['–', 'dia sem meta'],
  aberto: ['', 'hoje, ainda em aberto'], antes: ['', 'antes do primeiro registro']
};

export async function telaInicio(id, userId, atualizar) {
  const x = await dados.carregarConcurso(id);
  if (!x) return el('section', {}, el('p', {}, 'Concurso não encontrado.'), el('a', { href: '#/' }, 'Ver meus concursos'));
  const { concurso, discs, tops, programa, blocos } = x;
  if (!discs.length) {
    return el('section', {}, cabecalho(concurso, 'Início'),
      el('div', { class: 'cartao vazio' }, el('p', {}, 'Importe o edital para começar a estudar.'),
        el('a', { class: 'botao', href: `#/importar/${id}` }, 'Importar edital')));
  }
  const [registros, revisoes, questoes] = await Promise.all([dados.registros(id), dados.revisoes.listar(id), dados.questoes.listar(id)]);
  const marca = marcas(discs);
  const hoje = P.hoje();
  const nomeTopico = t => (t ? `${t.codigo} ${limpo(t.titulo)}` : 'Sem tópico específico');
  const estudar = extra => `#/estudar/${id}${extra ? '/' + extra : ''}`;
  const segundosHoje = P.resumo(registros.filter(r => r.data === hoje)).segundos;

  // --- caderno de erros da última semana fechada (dispensar vale neste aparelho, só para aquela semana) ---
  function avisoErros() {
    const ini = P.somarDias(P.inicioDaSemana(hoje), -7), fim = P.somarDias(ini, 6);
    const n = questoes.filter(q => !q.superada_em && q.errada_em >= ini && q.errada_em <= fim).length;
    const chave = 'aviso-erros:' + id;
    if (!n || preferencia.ler(chave, '') === ini) return null;
    const fechar = botao('✕', () => { preferencia.gravar(chave, ini); caixa.remove(); }, 'mini secundario');
    fechar.setAttribute('aria-label', 'Dispensar aviso');
    const caixa = el('div', { class: 'cartao linha-alerta' }, icone('concurso'),
      el('div', { style: 'flex:1 1 200px' },
        el('strong', {}, 'Hora da Revisão: seu caderno de erros da semana está pronto'),
        el('p', { class: 'nota' }, `${contar(n, 'questão', 'questões')} para revisar (semana de ${P.br(ini).slice(0, 5)} a ${P.br(fim).slice(0, 5)})`)),
      el('a', { class: 'botao', href: `#/erros/${id}/${ini}` }, 'Abrir caderno'), fechar);
    return caixa;
  }

  // --- o que estudar agora ---
  function agora() {
    const crono = C.ler(userId);
    const { plano, fila, feitos } = P.estudoDeHoje(programa, blocos);
    const b = fila[0];
    const falta = P.INICIO.minDia - Math.floor(segundosHoje / 60);
    const rodape = el('p', { class: 'depois' }, falta > 0
      ? `Faltam ${falta} min hoje para o dia contar na sequência.`
      : `Hoje: ${P.duracao(segundosHoje)} estudados. O dia já conta.`);
    const caixa = (...filhos) => el('div', { class: 'destaque' }, ...filhos, rodape);
    const acao = (href, texto) => el('div', { class: 'botoes' }, el('a', { class: 'botao', href }, texto));

    if (crono?.concurso === id) return caixa(el('h2', {}, 'Cronômetro aberto'), acao(estudar(), 'Voltar ao cronômetro'));
    if (!plano) return caixa(el('h2', {}, 'Você ainda não tem um plano'), acao(`#/plano/${id}`, 'Criar plano'),
      el('p', {}, el('a', { href: estudar() }, 'Estudar sem plano')));
    if (!b) return caixa(el('h2', {}, feitos ? 'Plano de hoje concluído' : 'Nada planejado para hoje'), acao(estudar(), 'Estudar mesmo assim'));

    const quando = b.atrasado ? `Atrasado, de ${P.br(b.data)}` : plano === 'ciclo' ? 'Próxima sessão do ciclo' : 'Para hoje';
    const depois = fila.slice(1, 4).map(y => marca.get(y.disciplina_id)?.nome).filter(Boolean);
    return caixa(
      el('p', { class: 'quando' }, `${quando}, ${b.minutos} min`),
      el('h2', {}, selo(marca.get(b.disciplina_id)), marca.get(b.disciplina_id)?.nome),
      el('p', { class: 'topico' }, nomeTopico(P.topicoDoBloco(b, tops))),
      acao(estudar(b.id), 'Iniciar estudo'),
      depois.length ? el('p', { class: 'depois' }, `Depois: ${depois.join(', ')}`) : null);
  }

  // --- revisões de hoje e atrasadas ---
  function revisoesDoDia() {
    const lista = P.montarRevisoes(revisoes, registros).filter(v => v.hoje || v.situacao === 'atrasada');
    return el('div', { class: 'cartao' },
      el('h2', {}, `Revisões do dia (${lista.length})`),
      lista.length ? el('ul', { class: 'itens' }, lista.slice(0, 4).map(v => {
        const m = marca.get(v.origem.disciplina_id);
        return el('li', { class: 'linha-item' }, selo(m),
          el('div', {}, m?.nome, el('span', {}, nomeTopico(tops.find(t => t.id === v.origem.topico_id))),
            v.situacao === 'atrasada' ? el('span', {}, `Atrasada, de ${P.br(v.data)}`) : null),
          el('a', { class: 'botao secundario', href: estudar(`r-${v.id}`) }, 'Revisar'));
      })) : el('p', { class: 'nota' }, 'Nenhuma revisão para hoje.'),
      el('p', {}, el('a', { href: `#/revisoes/${id}` }, 'Ver todas as revisões')));
  }

  // --- tempo, acertos, edital e prova ---
  function indicadores() {
    const { atual, anterior } = P.comparar(registros);
    const edital = P.progressoEdital(tops);
    const dias = diasRestantes(concurso.data_prova);
    const sinal = n => (n > 0 ? `+${n}` : `${n}`);
    const cartao = (rotulo, valor, detalhe, extra) => el('div', { class: 'cartao indicador' },
      el('span', {}, rotulo), el('strong', {}, valor), el('span', {}, detalhe), extra);
    const tempo = anterior.segundos
      ? `${sinal(Math.round(100 * (atual.segundos - anterior.segundos) / anterior.segundos))}% (antes ${P.duracao(anterior.segundos)})`
      : 'Sem estudo nos 30 dias anteriores';
    const acertos = atual.percentual !== null && anterior.percentual !== null
      ? `${sinal(atual.percentual - anterior.percentual)} pontos (antes ${anterior.percentual}%)`
      : 'Sem questões para comparar';
    return el('div', { class: 'indicadores' },
      cartao('Tempo em 30 dias', P.duracao(atual.segundos), tempo),
      cartao(`Acertos em 30 dias (${atual.acertos} de ${atual.acertos + atual.erros})`,
        atual.percentual === null ? '—' : `${atual.percentual}%`, acertos),
      cartao('Progresso no edital', `${edital.percentual}%`, `${edital.concluidos} de ${contar(edital.total, 'tópico', 'tópicos')}`,
        barra(edital.concluidos, edital.total)),
      cartao('Dias até a prova', dias === null || dias < 0 ? '—' : String(dias),
        dias === null ? 'Sem data de prova' : dias < 0 ? 'A prova já passou' : P.br(concurso.data_prova)));
  }

  function constancia() {
    const c = P.constancia(registros, programa);
    return el('div', { class: 'cartao' },
      el('h2', {}, 'Constância'),
      el('p', {}, 'Sequência: ', el('strong', {}, contar(c.atual, 'dia', 'dias')),
        '. Recorde: ', el('strong', {}, contar(c.recorde, 'dia', 'dias')), '.'),
      el('ol', { class: 'constancia' }, c.dias.map(d => {
        const [sinal, texto] = ESTADOS[d.estado];
        const rotulo = `${P.br(d.data)}: ${texto}`;
        return el('li', { class: d.estado + (d.data === hoje ? ' hoje' : ''), title: rotulo, 'aria-label': rotulo }, sinal);
      })),
      el('p', { class: 'nota' }, `Últimos 30 dias. Conta o dia com ${P.INICIO.minDia} min ou mais.`));
  }

  // --- metas e gráfico da semana ---
  const semana = P.semanaAtual(registros, programa);

  function metas() {
    const questoes = semana.total.acertos + semana.total.erros;
    const meta = concurso.meta_questoes;
    const linha = (rotulo, feito, alvo, texto) => el('div', {},
      el('p', {}, el('strong', {}, rotulo), ' ', texto),
      alvo ? barra(Math.min(feito, alvo), alvo) : null);
    const nova = campo('Questões por semana (vazio remove a meta)',
      { type: 'number', min: 1, max: 10000, step: 1, inputmode: 'numeric', value: meta ?? '' });
    return el('div', { class: 'cartao' },
      el('h2', {}, 'Metas da semana'),
      linha('Horas:', semana.total.segundos, semana.metaMinutos * 60,
        semana.metaMinutos ? `${P.duracao(semana.total.segundos)} de ${P.duracao(semana.metaMinutos * 60)}`
          : `${P.duracao(semana.total.segundos)} (crie um plano para ter meta)`),
      linha('Questões:', questoes, meta, meta ? `${questoes} de ${meta}` : `${questoes} (sem meta)`),
      el('details', {}, el('summary', {}, meta ? 'Mudar meta de questões' : 'Definir meta de questões'), nova.no,
        botao('Salvar meta', async () => {
          const texto = nova.input.value.trim();
          const v = texto ? Number(texto) : null;
          if (nova.input.validity?.badInput || (v !== null && (!Number.isInteger(v) || v < 1 || v > 10000))) {
            throw new Error('Use um número inteiro de 1 a 10000.');
          }
          await dados.atualizar('concursos', id, { meta_questoes: v });
          await atualizar();
        })));
  }

  function graficoSemana() {
    const maior = Math.max(1, ...semana.dias.map(d => Math.max(d.segundos, (d.planejado || 0) * 60)));
    const altura = s => `height:${Math.round(100 * s / maior)}%`;
    return el('div', { class: 'cartao' },
      el('h2', {}, 'Esta semana'),
      el('ol', { class: 'grafico' }, semana.dias.map(d => {
        const rotulo = `${d.nome}: ${P.duracao(d.segundos)}${d.planejado ? ` de ${P.duracao(d.planejado * 60)}` : ''}`;
        return el('li', { class: d.data === hoje ? 'hoje' : '', title: rotulo, 'aria-label': rotulo },
          el('span', {}, d.segundos ? String(Math.round(d.segundos / 60)) : ''),
          el('div', { class: 'trilho' },
            d.planejado ? el('div', { class: 'alvo', style: altura(d.planejado * 60) }) : null,
            el('div', { class: 'feito', style: altura(d.segundos) })),
          el('b', {}, d.nome.slice(0, 3)));
      })),
      el('p', { class: 'nota' }, programa?.tipo === 'semanal' ? 'Minutos estudados. O contorno é o planejado.' : 'Minutos estudados por dia.'));
  }

  function graficoDisciplinas() {
    const linhas = P.porDisciplina(discs, tops, registros);
    const maior = Math.max(1, ...linhas.map(l => l.segundos));
    return el('div', { class: 'cartao' },
      el('h2', {}, 'Por disciplina (30 dias)'),
      el('ul', { class: 'itens' }, linhas.map(l => {
        const m = marca.get(l.id);
        return el('li', { class: 'linha-item' }, selo(m),
          el('div', {}, l.nome, barra(l.segundos, maior, m.cor),
            el('span', {}, `${P.duracao(l.segundos)}, ${l.percentual === null ? 'sem questões' : `${l.percentual}% de acertos`}, edital ${l.edital.concluidos} de ${l.edital.total}`)));
      })));
  }

  return el('section', { class: 'tela-inicio' },
    cabecalho(concurso, 'Início'),
    avisoErros(),
    el('div', { class: 'colunas' }, agora(), revisoesDoDia()),
    indicadores(),
    constancia(),
    el('div', { class: 'colunas' }, metas(), graficoSemana()),
    graficoDisciplinas());
}
