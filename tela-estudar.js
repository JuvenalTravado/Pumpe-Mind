// R4: cronômetro (progressivo, regressivo, Pomodoro) e registro automático ou manual.
import * as dados from './dados.js';
import * as P from './plano.js';
import * as C from './cronometro.js';
import { el, botao, campo, aviso, tentar } from './ui.js';

const CATEGORIAS = { teoria: 'Teoria', revisao: 'Revisão', questoes: 'Questões' };

export async function telaEstudar(id, blocoId, userId, atualizar) {
  const x = await dados.carregarConcurso(id);
  if (!x) return el('p', {}, 'Concurso não encontrado.');
  const { concurso, discs, tops, blocos, programa } = x;
  const registros = await dados.registros(id);
  const voltar = el('a', { href: `#/concurso/${id}` }, '← ' + concurso.nome);
  if (!discs.length) return el('section', {}, voltar, el('p', {}, 'Importe o edital antes de registrar estudo.'));

  let crono = C.ler(userId);
  if (crono && crono.concurso !== id) {
    return el('section', {}, voltar, el('p', { class: 'alerta' }, 'Há um cronômetro aberto em outro concurso.'),
      el('a', { class: 'botao', href: `#/estudar/${crono.concurso}` }, 'Ir até ele'));
  }
  const bloco = blocos.find(b => b.id === (crono ? crono.bloco : blocoId));
  const sugerido = bloco ? P.topicoDoBloco(bloco, tops) : null;

  // --- escolha do que estudar ---
  function seletores(inicial) {
    const disc = el('select', {}, discs.map(d => el('option', { value: d.id }, d.nome)));
    const top = el('select', {});
    const preencher = () => top.replaceChildren(el('option', { value: '' }, 'Sem tópico específico'),
      ...tops.filter(t => t.disciplina_id === disc.value).sort((a, b) => a.ordem - b.ordem)
        .map(t => el('option', { value: t.id }, `${t.concluido_em ? '✓ ' : ''}${t.codigo} ${t.titulo.slice(0, 80)}`)));
    disc.value = inicial.disciplina || discs[0].id;
    preencher();
    top.value = inicial.topico || '';
    disc.addEventListener('change', preencher);
    const cat = el('select', {}, Object.entries(CATEGORIAS).map(([v, n]) => el('option', { value: v }, n)));
    cat.value = inicial.categoria || 'teoria';
    return { disc, top, cat, no: [el('label', {}, 'Disciplina', disc), el('label', {}, 'Tópico', top), el('label', {}, 'Categoria', cat)] };
  }

  // --- formulário de registro (serve para o cronômetro e para o manual) ---
  function formulario(inicial, aoSalvar) {
    const s = seletores(inicial);
    const data = campo('Data', { type: 'date', value: inicial.data || P.hoje(), max: P.hoje() });
    const minutos = campo('Minutos', { type: 'number', min: 0, max: 1440, step: 1, inputmode: 'numeric', value: inicial.minutos ?? '' });
    const paginas = campo('Páginas', { type: 'number', min: 0, step: 1, inputmode: 'numeric' });
    const acertos = campo('Acertos', { type: 'number', min: 0, step: 1, inputmode: 'numeric' });
    const erros = campo('Erros', { type: 'number', min: 0, step: 1, inputmode: 'numeric' });
    const concluiu = el('input', { type: 'checkbox', class: 'marca-caixa' });
    const feito = el('input', { type: 'checkbox', class: 'marca-caixa' });
    // No ciclo, um bloco já feito nesta volta não conta de novo.
    const podeMarcar = !!bloco && (programa?.tipo !== 'ciclo' || bloco.voltas === Math.min(...blocos.map(b => b.voltas)));
    feito.checked = podeMarcar && inicial.minutos >= bloco.minutos * 0.8;
    const rid = inicial.rid || crypto.randomUUID();   // o mesmo id evita registro duplicado ao repetir
    const inteiro = c => {
      const v = Number(c.input.value || 0);
      if (!Number.isInteger(v) || v < 0) throw new Error('Use números inteiros, sem negativos.');
      return v;
    };
    return el('div', {}, s.no, data.no,
      el('div', { class: 'par' }, minutos.no, paginas.no, acertos.no, erros.no),
      el('label', { class: 'marcar' }, concluiu, 'Concluí este tópico'),
      podeMarcar ? el('label', { class: 'marcar' }, feito, 'Dar o bloco do plano como feito') : null,
      botao('Salvar registro', async () => {
        const reg = {
          id: rid, concurso_id: id, disciplina_id: s.disc.value, topico_id: s.top.value || null,
          data: data.input.value || P.hoje(), categoria: s.cat.value, segundos: inteiro(minutos) * 60,
          paginas: inteiro(paginas), acertos: inteiro(acertos), erros: inteiro(erros)
        };
        if (!reg.segundos && !reg.paginas && !reg.acertos && !reg.erros) throw new Error('Informe minutos, páginas ou questões.');
        if (concluiu.checked && !reg.topico_id) throw new Error('Escolha o tópico para marcar como concluído.');
        await dados.criarOuAtualizar('registros', reg);
        aoSalvar?.();   // o registro já está salvo: o cronômetro pode ser liberado
        if (concluiu.checked) await dados.atualizar('topicos', reg.topico_id, { concluido_em: reg.data });
        if (podeMarcar && feito.checked) {
          if (programa?.tipo === 'ciclo') await dados.atualizarSe('blocos', bloco.id, { voltas: bloco.voltas + 1 }, { voltas: bloco.voltas });
          else await dados.atualizar('blocos', bloco.id, { feito_na: reg.data });
        }
        aviso('Registro salvo.');
        location.hash = bloco ? `#/plano/${id}` : `#/estudar/${id}`;
        await atualizar();
      }));
  }

  // --- cronômetro ---
  const area = el('div', {});
  function parado() {
    const s = seletores({ disciplina: bloco?.disciplina_id, topico: sugerido?.id });
    const modo = el('select', {}, el('option', { value: 'progressivo' }, 'Progressivo'), el('option', { value: 'regressivo' }, 'Regressivo'), el('option', { value: 'pomodoro' }, 'Pomodoro'));
    const minutos = campo('Minutos', { type: 'number', min: 1, max: 600, value: bloco?.minutos || 60 });
    const foco = campo('Foco (min)', { type: 'number', min: 1, max: 120, value: 25 });
    const pausa = campo('Pausa (min)', { type: 'number', min: 1, max: 60, value: 5 });
    const par = el('div', { class: 'par' }, foco.no, pausa.no);
    const alternar = () => { minutos.no.hidden = modo.value !== 'regressivo'; par.hidden = modo.value !== 'pomodoro'; };
    modo.addEventListener('change', alternar);
    alternar();
    area.replaceChildren(el('div', {}, s.no, el('label', {}, 'Modo', modo), minutos.no, par,
      botao('Iniciar', () => {
        if (![minutos, foco, pausa].every(c => Number(c.input.value) >= 1)) throw new Error('Os tempos precisam ser de 1 minuto ou mais.');
        crono = C.iniciar({
          concurso: id, bloco: bloco?.id || null, disciplina: s.disc.value, topico: s.top.value, categoria: s.cat.value,
          modo: modo.value, minutos: Number(minutos.input.value), foco: Number(foco.input.value), pausa: Number(pausa.input.value),
          data: P.hoje(), rid: crypto.randomUUID()
        });
        C.gravar(userId, crono);
        rodando();
      })));
  }

  function rodando() {
    const visor = el('div', { class: 'visor', role: 'timer' });
    const fase = el('p', { class: 'nota' });
    let anterior = null, timer = null;
    const desenhar = () => {
      const l = C.leitura(crono);
      visor.textContent = C.relogio(l.mostrar);
      fase.textContent = (!crono.desde ? 'Pausado. ' : '') +
        (crono.modo === 'pomodoro' ? `${l.fase === 'foco' ? 'Foco' : 'Pausa'} · Pomodoro ${l.pomodoro}. ` : l.fase === 'fim' ? 'Tempo esgotado. ' : '') +
        `Estudo contado: ${P.duracao(l.estudado)}.`;
      if (anterior && anterior !== l.fase) navigator.vibrate?.([300, 150, 300]);
      anterior = l.fase;
    };
    const tique = () => {
      if (timer && !visor.isConnected) return clearInterval(timer);   // saiu da tela
      desenhar();
    };
    const pausa = botao(crono.desde ? 'Pausar' : 'Continuar', () => {
      crono = crono.desde ? C.pausar(crono) : C.retomar(crono);
      C.gravar(userId, crono);
      pausa.textContent = crono.desde ? 'Pausar' : 'Continuar';
      desenhar();
    }, 'secundario');
    area.replaceChildren(el('div', {},
      el('p', {}, el('strong', {}, discs.find(d => d.id === crono.disciplina)?.nome || '')),
      visor, fase, pausa,
      botao('Terminar e registrar', () => {
        crono = C.pausar(crono);
        C.gravar(userId, crono);
        clearInterval(timer);
        terminando();
      }),
      botao('Descartar', () => {
        if (!confirm('Descartar este tempo sem salvar?')) return;
        C.gravar(userId, null); crono = null; clearInterval(timer); parado();
      }, 'perigo')));
    desenhar();
    timer = setInterval(tique, 500);
  }

  function terminando() {
    const l = C.leitura(crono);
    area.replaceChildren(el('div', {},
      el('p', {}, 'Confira os minutos antes de salvar.'),
      formulario({ ...crono, minutos: Math.max(1, Math.round(l.estudado / 60)) }, () => C.gravar(userId, null)),
      botao('Voltar ao cronômetro', () => rodando(), 'secundario')));
  }

  if (crono) rodando(); else parado();

  const manual = el('details', {}, el('summary', {}, 'Registrar manualmente'));
  manual.addEventListener('toggle', () => {
    if (manual.open && manual.children.length === 1) manual.append(formulario({ disciplina: bloco?.disciplina_id, topico: sugerido?.id }));
  });

  const ultimos = registros.slice(0, 15);
  return el('section', {}, voltar, el('h1', {}, 'Estudar'), area, manual,
    el('h2', {}, 'Últimos registros'),
    ultimos.length ? el('ul', { class: 'lista' }, ultimos.map(r => el('li', { class: 'linha' },
      el('span', {}, `${P.br(r.data)} · ${discs.find(d => d.id === r.disciplina_id)?.nome} ${tops.find(t => t.id === r.topico_id)?.codigo || ''} · ${CATEGORIAS[r.categoria]} · ${P.duracao(r.segundos)}` +
        (r.paginas ? ` · ${r.paginas} pág.` : '') + (r.acertos + r.erros ? ` · ${r.acertos} certas, ${r.erros} erradas` : '')),
      botao('Excluir', async () => {
        if (!confirm('Excluir este registro?')) return;
        await dados.excluir('registros', r.id);
        await atualizar();
      }, 'mini perigo')))) : el('p', {}, 'Nenhum registro ainda.'));
}
