// R4: o tempo é calculado por data/hora, então sobrevive a aba em segundo plano,
// tela apagada e recarregamento. Fica só neste aparelho até ser salvo.
const chave = usuario => 'cronometro:' + usuario;

export function ler(usuario) {
  try { return JSON.parse(localStorage.getItem(chave(usuario))); } catch { return null; }
}
export function gravar(usuario, c) {
  try {
    if (c) localStorage.setItem(chave(usuario), JSON.stringify(c));
    else localStorage.removeItem(chave(usuario));
  } catch {}
}

export const decorrido = (c, agora = Date.now()) => c.acumulado + (c.desde ? agora - c.desde : 0);
export const iniciar = (dados, agora = Date.now()) => ({ ...dados, acumulado: 0, desde: agora });
export const pausar = (c, agora = Date.now()) => ({ ...c, acumulado: decorrido(c, agora), desde: null });
export const retomar = (c, agora = Date.now()) => ({ ...c, desde: agora });

// Devolve o que mostrar e quantos segundos contam como estudo (pausa do Pomodoro não conta).
export function leitura(c, agora = Date.now()) {
  const ms = decorrido(c, agora);
  if (c.modo === 'regressivo') {
    const alvo = c.minutos * 60000, estudado = Math.min(ms, alvo);
    return { mostrar: alvo - estudado, estudado: Math.floor(estudado / 1000), fase: estudado >= alvo ? 'fim' : 'foco' };
  }
  if (c.modo === 'pomodoro') {
    const foco = c.foco * 60000, volta = foco + c.pausa * 60000;
    const n = Math.floor(ms / volta), dentro = ms % volta;
    const emFoco = dentro < foco;
    return {
      mostrar: emFoco ? foco - dentro : volta - dentro,
      estudado: Math.floor((n * foco + Math.min(dentro, foco)) / 1000),
      fase: emFoco ? 'foco' : 'pausa', pomodoro: n + 1
    };
  }
  return { mostrar: ms, estudado: Math.floor(ms / 1000), fase: 'foco' };
}

export function relogio(ms) {
  const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
  return (h ? h + ':' : '') + String(m).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}
