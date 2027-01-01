// Regras de cálculo da etapa 2 (funções puras, sem tela e sem banco).
export const MIN = 45, MAX = 90;
export const DIAS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];

// --- datas locais no formato AAAA-MM-DD ---
export const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const hoje = () => iso(new Date());
export const diaDaSemana = data => (new Date(data + 'T12:00:00').getDay() + 6) % 7;   // 0 = segunda
export function somarDias(data, n) {
  const d = new Date(data + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return iso(d);
}
export const inicioDaSemana = data => somarDias(data, -diaDaSemana(data));
export const br = data => data ? data.split('-').reverse().join('/') : '—';
export const duracao = seg => {
  const m = Math.round(seg / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
};

// --- divisão do tempo ---
// Pontos se TODAS as disciplinas tiverem; senão peso se TODAS tiverem; senão iguais.
export function escala(discs) {
  if (discs.every(d => d.pontos > 0)) return { nome: 'pontos', valor: d => Number(d.pontos) };
  if (discs.every(d => d.peso)) return { nome: 'peso', valor: d => d.peso };
  return { nome: 'iguais', valor: () => 1 };
}

// fatia = valor × (6 − conhecimento) ÷ soma. Quem ficaria abaixo do bloco mínimo recebe o
// mínimo e o restante é redividido entre as outras, pela mesma fórmula.
export function metas(discs, total, min = MIN) {
  if (!discs.length) throw new Error('Marque pelo menos uma disciplina.');
  if (total < min * discs.length) {
    throw new Error(`Com ${duracao(total * 60)} por semana cabem no máximo ${Math.floor(total / min)} disciplinas (mínimo de ${min} min cada). Desmarque algumas ou aumente as horas.`);
  }
  const e = escala(discs);
  const linhas = discs.map(d => ({ d, valor: e.valor(d), conhecimento: d.conhecimento || 3 }));
  linhas.forEach(l => { l.nota = l.valor * (6 - l.conhecimento); });
  const soma = linhas.reduce((s, l) => s + l.nota, 0);
  linhas.forEach(l => { l.proporcional = total * l.nota / soma; });

  let livres = linhas, resto = total;
  for (;;) {
    const s = livres.reduce((a, l) => a + l.nota, 0);
    const pequenas = livres.filter(l => resto * l.nota / s < min);
    if (!pequenas.length) { livres.forEach(l => { l.minutos = resto * l.nota / s; }); break; }
    pequenas.forEach(l => { l.minutos = min; });
    resto -= min * pequenas.length;
    livres = livres.filter(l => !pequenas.includes(l));
    if (!livres.length) break;
  }
  return { escala: e.nome, soma, linhas };
}

// Espalha os blocos: agrupa por disciplina (a com mais blocos primeiro) e preenche as
// posições 0, 2, 4... e depois 1, 3, 5... Assim a mesma disciplina não se repete em
// seguida (nem na virada do ciclo) enquanto tiver no máximo metade dos blocos.
function intercalar(linhas, quantos) {
  const fila = linhas.map((l, i) => i)
    .sort((a, b) => quantos[b] - quantos[a] || linhas[b].nota - linhas[a].nota)
    .flatMap(i => Array(quantos[i]).fill(i));
  const saida = Array(fila.length);
  let pos = 0;
  for (const i of fila) {
    saida[pos] = i;
    pos += 2;
    if (pos >= fila.length) pos = 1;
  }
  return saida;
}

const faixa = (m, min, max) => Math.min(max, Math.max(min, Math.round(m / 5) * 5));

export function gerarCiclo(discs, total, { min = MIN, max = MAX } = {}) {
  const r = metas(discs, total, min);
  const quantos = r.linhas.map(l => {
    let q = Math.max(1, Math.ceil(l.minutos / max - 0.01));
    if (q > 1 && l.minutos / q < min && q * min - l.minutos > l.minutos - (q - 1) * max) q--;
    return q;
  });
  const blocos = intercalar(r.linhas, quantos).map((i, ordem) => ({
    disciplina_id: r.linhas[i].d.id, minutos: faixa(r.linhas[i].minutos / quantos[i], min, max), ordem: ordem + 1, dia: null
  }));
  return { ...r, blocos };
}

export function gerarSemana(discs, minutosDias, { min = MIN, max = MAX } = {}) {
  const vagas = minutosDias.flatMap((m, dia) => {
    if (m < min) return [];
    let n = Math.ceil(m / max);
    if (Math.floor(m / n / 5) * 5 < min) n = Math.floor(m / min);
    return Array.from({ length: n }, () => ({ dia, minutos: Math.max(min, Math.min(max, Math.floor(m / n / 5) * 5)) }));
  });
  const total = vagas.reduce((s, v) => s + v.minutos, 0);
  if (!vagas.length) throw new Error(`Informe pelo menos um dia com ${min} minutos ou mais.`);
  if (vagas.length < discs.length) throw new Error(`A semana comporta ${vagas.length} blocos, menos que as ${discs.length} disciplinas marcadas. Desmarque algumas ou aumente as horas.`);
  const r = metas(discs, total, min);
  const media = total / vagas.length;
  const quantos = r.linhas.map(() => 1);
  for (let k = r.linhas.length; k < vagas.length; k++) {
    let melhor = 0;
    r.linhas.forEach((l, i) => {
      if (l.minutos - quantos[i] * media > r.linhas[melhor].minutos - quantos[melhor] * media) melhor = i;
    });
    quantos[melhor]++;
  }
  const blocos = intercalar(r.linhas, quantos).map((i, k) => ({
    disciplina_id: r.linhas[i].d.id, minutos: vagas[k].minutos, ordem: k + 1, dia: vagas[k].dia
  }));
  return { ...r, blocos };
}

// --- ordem do edital ---
export const folhas = tops => {
  const pais = new Set(tops.map(t => t.pai_id).filter(Boolean));
  return tops.filter(t => !pais.has(t.id)).sort((a, b) => a.ordem - b.ordem);
};
export function descendentes(id, tops) {
  return tops.filter(t => t.pai_id === id).sort((a, b) => a.ordem - b.ordem).flatMap(t => [t, ...descendentes(t.id, tops)]);
}
export function folhasDe(t, tops) {
  const d = descendentes(t.id, tops);
  return d.length ? folhas(d) : [t];
}
export const concluido = (t, tops) => !!t.concluido_em || folhasDe(t, tops).every(f => f.concluido_em);

// Próximo tópico do bloco: o escolhido à mão (se não concluído) ou o primeiro pendente.
export function topicoDoBloco(bloco, tops) {
  const escolhido = tops.find(t => t.id === bloco.topico_id && !concluido(t, tops));
  return escolhido || folhas(tops.filter(t => t.disciplina_id === bloco.disciplina_id)).find(t => !t.concluido_em) || null;
}

// Ritmo: quantos tópicos pendentes por semana faltam até a prova.
export function ritmo(fs, dataProva, ref = hoje()) {
  const pendentes = fs.filter(t => !t.concluido_em).length;
  const ultimos7 = fs.filter(t => t.concluido_em && t.concluido_em > somarDias(ref, -7)).length;
  const dias = dataProva ? Math.round((new Date(dataProva + 'T12:00:00') - new Date(ref + 'T12:00:00')) / 864e5) : null;
  const porSemana = dias > 0 ? Math.ceil(pendentes / Math.max(1, dias / 7)) : null;
  return { pendentes, ultimos7, dias, porSemana };
}

// --- ciclo ---
export function estadoCiclo(blocos, anteriores) {
  const ordenados = [...blocos].sort((a, b) => a.ordem - b.ordem);
  const volta = ordenados.length ? Math.min(...ordenados.map(b => b.voltas)) : 0;
  return { ordenados, volta, completos: anteriores + volta, proximo: ordenados.find(b => b.voltas === volta) || null };
}

// --- semana ---
export function estadoSemana(blocos, desde, ref = hoje()) {
  const ini = inicioDaSemana(ref), fim = somarDias(ini, 6);
  return blocos.map(b => {
    const data = b.adiado_para >= ini && b.adiado_para <= fim ? b.adiado_para : somarDias(ini, b.dia);
    const feito = b.feito_na >= ini && b.feito_na <= fim;
    return { ...b, data, feito, atrasado: !feito && data < ref && data >= desde };
  }).sort((a, b) => a.data.localeCompare(b.data) || a.ordem - b.ordem);
}

// Leva cada atrasado ao dia restante (de hoje a domingo) com menos estudo pendente.
export function replanejar(estado, minutosDias, ref = hoje()) {
  const restantes = [];
  for (let d = ref; diaDaSemana(d) >= diaDaSemana(ref); d = somarDias(d, 1)) {
    if (minutosDias[diaDaSemana(d)] > 0) restantes.push(d);
    if (diaDaSemana(d) === 6) break;
  }
  if (!restantes.length) throw new Error('Não há mais dia de estudo nesta semana.');
  const carga = new Map(restantes.map(d => [d, estado.filter(b => b.data === d && !b.feito).reduce((s, b) => s + b.minutos, 0)]));
  const mudancas = estado.filter(b => b.atrasado).map(b => {
    const destino = restantes.reduce((a, d) =>
      minutosDias[diaDaSemana(d)] - carga.get(d) > minutosDias[diaDaSemana(a)] - carga.get(a) ? d : a);
    carga.set(destino, carga.get(destino) + b.minutos);
    return { id: b.id, adiado_para: destino };
  });
  const excesso = restantes.map(d => ({ data: d, minutos: carga.get(d) - minutosDias[diaDaSemana(d)] })).filter(x => x.minutos > 0);
  return { mudancas, excesso };
}

// --- R5: números por conjunto de registros ---
export function resumo(regs) {
  const r = regs.reduce((a, x) => {
    a.segundos += x.segundos; a.acertos += x.acertos; a.erros += x.erros; a.paginas += x.paginas;
    if (!a.ultimo || x.data > a.ultimo) a.ultimo = x.data;
    return a;
  }, { segundos: 0, acertos: 0, erros: 0, paginas: 0, ultimo: null });
  const q = r.acertos + r.erros;
  r.percentual = q ? Math.round(100 * r.acertos / q) : null;
  return r;
}

// --- revisões programadas ---
// A nota é uma HEURÍSTICA (não calibrada): serve para ordenar, não mede memória.
export const REVISAO = { prazos: [1, 7, 30], acertoBaixo: 60, meiaVida: 30, semQuestoes: 70 };

const diasEntre = (de, ate) => Math.round((new Date(ate + 'T12:00:00') - new Date(de + 'T12:00:00')) / 864e5);

// "1, 7, 30" vira [1, 7, 30].
export function lerPrazos(texto) {
  const partes = String(texto).split(/[\s,;]+/).filter(Boolean).map(Number);
  if (!partes.length || partes.some(n => !Number.isInteger(n) || n < 1 || n > 365)) {
    throw new Error('Prazos de revisão: use dias de 1 a 365, separados por vírgula.');
  }
  return [...new Set(partes)].sort((a, b) => a - b);
}

// nota = acerto × 0,5 ^ (dias sem estudar o tópico ÷ 30)
export function notaTopico(regs, ref = hoje()) {
  if (!regs.length) return null;
  const { percentual, ultimo } = resumo(regs);
  const dias = Math.max(0, diasEntre(ultimo, ref));
  const nota = Math.round((percentual ?? REVISAO.semQuestoes) * 0.5 ** (dias / REVISAO.meiaVida));
  return { nota, percentual, dias, ultimo };
}

// Junta cada revisão ao estudo original e calcula data, situação e nota do tópico.
// Acerto baixo: metade do prazo, sem jogar a data para antes do último estudo do tópico.
export function montarRevisoes(revisoes, registros, ref = hoje()) {
  const porId = new Map(registros.map(r => [r.id, r]));
  const porTopico = new Map();
  for (const r of registros) {
    if (!r.topico_id) continue;
    if (!porTopico.has(r.topico_id)) porTopico.set(r.topico_id, []);
    porTopico.get(r.topico_id).push(r);
  }
  return revisoes.filter(v => porId.has(v.registro_id)).map(v => {
    const origem = porId.get(v.registro_id);
    const n = notaTopico(porTopico.get(origem.topico_id) || [], ref);
    const feito = porId.get(v.feito_registro_id) || null;
    const aberta = !v.feito_registro_id && !v.ignorada_em;
    const cheia = somarDias(origem.data, v.dias);
    let data = cheia;
    if (aberta && n && n.percentual !== null && n.percentual < REVISAO.acertoBaixo) {
      const metade = somarDias(origem.data, Math.max(1, Math.floor(v.dias / 2)));
      const cedo = metade > n.ultimo ? metade : n.ultimo;
      if (cedo < cheia) data = cedo;
    }
    const situacao = v.feito_registro_id ? 'concluida' : v.ignorada_em ? 'ignorada' : data < ref ? 'atrasada' : 'programada';
    return { ...v, origem, feito, data, antecipada: data < cheia, hoje: aberta && data === ref, situacao, nota: n };
  }).sort((a, b) => a.data.localeCompare(b.data) || (a.nota?.nota ?? 101) - (b.nota?.nota ?? 101));
}

// --- Início ---
export const INICIO = { minDia: 20, periodo: 30 };

// Fila para estudar agora, na mesma ordem da tela Estudar (sem os dias futuros).
export function estudoDeHoje(programa, blocos, ref = hoje()) {
  if (!programa || !blocos.length) return { plano: null, fila: [], feitos: 0 };
  if (programa.tipo === 'ciclo') {
    const c = estadoCiclo(blocos, programa.ciclos_anteriores);
    return { plano: 'ciclo', fila: c.ordenados.filter(b => b.voltas === c.volta), feitos: 0 };
  }
  const est = estadoSemana(blocos, programa.desde, ref);
  const doDia = est.filter(b => b.data === ref);
  return {
    plano: 'semanal',
    fila: [...doDia.filter(b => !b.feito), ...est.filter(b => b.atrasado)],
    feitos: doDia.filter(b => b.feito).length
  };
}

// No ciclo (ou sem plano) todo dia tem meta. O plano antigo não é guardado: o atual vale para o passado.
const temMeta = (programa, data) =>
  programa?.tipo !== 'semanal' || (programa.minutos_dias?.[diaDaSemana(data)] || 0) >= MIN;

// Dia conta com 20 min ou mais. Dia sem meta não quebra a sequência. Hoje só quebra depois que acaba.
export function constancia(regs, programa, ref = hoje(), janela = INICIO.periodo) {
  const seg = new Map();
  for (const r of regs) seg.set(r.data, (seg.get(r.data) || 0) + r.segundos);
  const feito = d => (seg.get(d) || 0) >= INICIO.minDia * 60;
  const primeiro = [...seg.keys()].filter(d => d <= ref).sort()[0] || ref;
  let atual = 0, recorde = 0;
  for (let d = primeiro; d <= ref; d = somarDias(d, 1)) {
    if (feito(d)) recorde = Math.max(recorde, ++atual);
    else if (d !== ref && temMeta(programa, d)) atual = 0;
  }
  const dias = Array.from({ length: janela }, (_, i) => {
    const data = somarDias(ref, i - janela + 1);
    const estado = feito(data) ? 'feito' : data < primeiro ? 'antes'
      : !temMeta(programa, data) ? 'livre' : data === ref ? 'aberto' : 'falha';
    return { data, estado };
  });
  return { atual, recorde, dias };
}

const entre = (regs, de, ate) => regs.filter(r => r.data >= de && r.data <= ate);

// Últimos 30 dias (com hoje) contra os 30 anteriores.
export function comparar(regs, ref = hoje(), n = INICIO.periodo) {
  return {
    atual: resumo(entre(regs, somarDias(ref, 1 - n), ref)),
    anterior: resumo(entre(regs, somarDias(ref, 1 - 2 * n), somarDias(ref, -n)))
  };
}

// Semana de segunda a domingo: números por dia, total e meta de minutos do plano.
export function semanaAtual(regs, programa, ref = hoje()) {
  const ini = inicioDaSemana(ref);
  const semanal = programa?.tipo === 'semanal';
  const dias = DIAS.map((nome, i) => {
    const data = somarDias(ini, i);
    const m = programa?.minutos_dias?.[i] || 0;
    return { nome, data, planejado: semanal ? (m >= MIN ? m : 0) : null, ...resumo(entre(regs, data, data)) };
  });
  const metaMinutos = semanal ? dias.reduce((s, d) => s + d.planejado, 0) : programa?.minutos_semana || 0;
  return { dias, total: resumo(entre(regs, ini, somarDias(ini, 6))), metaMinutos };
}

export function progressoEdital(tops) {
  const fs = folhas(tops);
  const concluidos = fs.filter(t => t.concluido_em).length;
  return { concluidos, total: fs.length, percentual: fs.length ? Math.floor(100 * concluidos / fs.length) : 0 };
}

// Uma linha por disciplina: edital (tudo) e estudo (últimos 30 dias).
export function porDisciplina(discs, tops, regs, ref = hoje(), n = INICIO.periodo) {
  const recentes = entre(regs, somarDias(ref, 1 - n), ref);
  return [...discs].sort((a, b) => a.ordem - b.ordem).map(d => ({
    id: d.id, nome: d.nome,
    edital: progressoEdital(tops.filter(t => t.disciplina_id === d.id)),
    ...resumo(recentes.filter(r => r.disciplina_id === d.id))
  }));
}
