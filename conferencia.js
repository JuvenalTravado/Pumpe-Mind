// Heurística contra invenção e omissão: compara o resultado da IA com o texto original.
// Só alerta; não prova que está certo. Compara pares de palavras seguidas.
const normalizar = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').trim();

function pares(s) {
  const p = normalizar(s).split(' ').filter(Boolean);
  return p.length < 2 ? p : p.slice(1).map((w, i) => p[i] + ' ' + w);
}

const cobertura = (trecho, base) => {
  const p = pares(trecho);
  return p.length ? p.filter(x => base.includes(' ' + x + ' ')).length / p.length : 1;
};

export function conferirComOriginal(original, disciplinas) {
  const semRotulos = original
    .replace(/(?<![\p{L}])(ALTA|MÉDIA|BAIXA)(?![\p{L}])/gu, ' ')  // coluna de prioridade
    .replace(/-\n\s*/g, '-');
  const base = ` ${normalizar(semRotulos)} `;
  const resultado = ` ${normalizar(disciplinas.map(d => d.nome + ' ' + d.topicos.map(t => t.titulo).join(' ')).join(' '))} `;

  const suspeitos = [];
  for (const d of disciplinas) {
    for (const t of d.topicos) {
      if (cobertura(t.titulo, base) < 0.6) suspeitos.push(`${d.nome} ${t.codigo}: ${t.titulo}`);
    }
  }
  // linhas com marcador ou número no original que não aparecem no resultado
  const omitidos = semRotulos.split('\n').map(l => l.trim())
    .filter(l => /^([•○▪◦–-]|o\s|\d+(\.\d+)*[.)]\s)/.test(l))
    .map(l => l.replace(/^([•○▪◦–-]|o|\d+(\.\d+)*[.)])\s*/, ''))
    .filter(l => normalizar(l).length > 3 && cobertura(l, resultado) < 0.5);

  return { suspeitos, omitidos };
}
