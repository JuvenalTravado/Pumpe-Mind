// Som para estudar: bolinha de música montada no body, então o som não reinicia ao trocar de tela.
import { el, aviso, preferencia } from './ui.js';
import { FAIXAS, endereco } from './faixas.js';

// --- último som usado neste aparelho ---
let salvo = {};
try { salvo = JSON.parse(preferencia.ler('som', '{}')) || {}; } catch {}
let faixa = FAIXAS.find(f => f.id === salvo.id) || FAIXAS[0];
let parte = faixa.partes[salvo.parte] ? salvo.parte : 0;
let volume = salvo.volume >= 0 && salvo.volume <= 1 ? salvo.volume : 1;
const repetir = { ...salvo.repetir };   // escolha por faixa
const repete = () => faixa.partes.length === 1 || (repetir[faixa.id] ?? faixa.repetirUma);
const salvar = () => preferencia.gravar('som', JSON.stringify({ id: faixa.id, parte, repetir, volume }));

// --- áudio ---
const audio = new Audio();
audio.preload = 'none';   // nada é baixado antes de tocar
audio.volume = volume;
// No iPhone o volume é só pelos botões do aparelho: a escrita é ignorada.
const podeVolume = (() => { const t = new Audio(); t.volume = 0.5; return t.volume === 0.5; })();
const ms = navigator.mediaSession;

function tocar() {
  if (!audio.getAttribute('src') || audio.error) audio.src = endereco(faixa, parte);
  audio.loop = repete();
  audio.play().catch(e => { if (e.name === 'NotAllowedError') aviso('O navegador bloqueou o som. Toque em "Tocar".', true); });
  salvar();
}

function escolher(novaFaixa, i, comSom = !audio.paused) {
  faixa = novaFaixa;
  parte = (i + faixa.partes.length) % faixa.partes.length;
  audio.src = endereco(faixa, parte);
  audio.loop = repete();
  if (comSom) tocar(); else salvar();
  pintar();
}

// --- tela do player ---
const botao = (rotulo, fn, classe = 'secundario', extra = {}) =>
  el('button', { type: 'button', class: classe, onclick: fn, ...extra }, rotulo);

// Capas: o endereço só é colocado quando o painel abre pela primeira vez.
const capas = FAIXAS.map(f => {
  const imagem = f.capa ? el('img', { alt: f.nome, 'data-capa': f.capa, width: 1344, height: 756 }) : f.nome;
  return botao(imagem, () => (f === faixa ? tocar() : escolher(f, 0, true)), 'som-capa', { 'data-id': f.id, title: f.nome });
});

const alternar = botao('Tocar', () => (audio.paused ? tocar() : audio.pause()), 'som-tocar');
const anterior = botao('Anterior', () => escolher(faixa, parte - 1));
const proxima = botao('Próxima', () => escolher(faixa, parte + 1));
const seletor = el('select', { onchange: () => escolher(faixa, Number(seletor.value), true) });
const caixa = el('input', {
  type: 'checkbox', class: 'marca-caixa',
  onchange: () => { repetir[faixa.id] = caixa.checked; audio.loop = repete(); salvar(); }
});
const partes = el('div', { class: 'som-partes' },
  el('label', {}, 'Parte', seletor),
  el('label', { class: 'marcar' }, caixa, 'Repetir só esta parte'));
const controleVolume = podeVolume ? el('label', {}, 'Volume', el('input', {
  type: 'range', min: 0, max: 1, step: 0.05, value: volume,
  oninput: ev => { volume = audio.volume = Number(ev.target.value); salvar(); }
})) : null;

const painel = el('div', { id: 'som-painel', class: 'som-painel', role: 'region', 'aria-label': 'Música para estudar', hidden: true },
  el('div', { class: 'som-capas', role: 'group', 'aria-label': 'Sons' }, capas),
  el('div', { class: 'som-controles' }, anterior, alternar, proxima),
  partes, controleVolume);

// --- a bolinha ---
const nota = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
nota.setAttribute('viewBox', '0 0 24 24');
nota.setAttribute('class', 'icone');
nota.setAttribute('aria-hidden', 'true');
const traco = document.createElementNS('http://www.w3.org/2000/svg', 'path');
traco.setAttribute('d', 'M9 18V5l10-2v13M9 18a3 3 0 1 1-6 0a3 3 0 0 1 6 0M19 16a3 3 0 1 1-6 0a3 3 0 0 1 6 0');
nota.append(traco);
const bola = botao(nota, () => abrir(painel.hidden), 'som-bola',
  { 'aria-label': 'Música', 'aria-expanded': 'false', 'aria-controls': 'som-painel' });
const caixaSom = el('div', { id: 'som' }, painel, bola);

function abrir(sim) {
  painel.hidden = !sim;
  bola.setAttribute('aria-expanded', String(sim));
  if (sim) painel.querySelectorAll('img[data-capa]').forEach(i => { if (!i.getAttribute('src')) i.src = i.dataset.capa; });
}

function pintar() {
  const n = faixa.partes.length;
  alternar.textContent = audio.paused ? 'Tocar' : 'Pausar';
  bola.classList.toggle('tocando', !audio.paused);
  bola.setAttribute('aria-label', audio.paused ? 'Música' : `Música tocando: ${faixa.nome}`);
  capas.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === faixa.id)));
  if (seletor.dataset.faixa !== faixa.id) {
    seletor.replaceChildren(...faixa.partes.map((_, i) => el('option', { value: i }, `${i + 1} de ${n}`)));
    seletor.dataset.faixa = faixa.id;
  }
  seletor.value = String(parte);
  caixa.checked = repete();
  partes.hidden = anterior.hidden = proxima.hidden = n === 1;
  if (ms && audio.getAttribute('src')) {
    ms.metadata = new MediaMetadata({
      title: n > 1 ? `${faixa.nome}, parte ${parte + 1}` : faixa.nome, artist: 'Caderno de estudos',
      artwork: faixa.capa ? [{ src: new URL(faixa.capa, location.href).href, sizes: '1344x756' }] : []
    });   // a capa aparece também na tela bloqueada
    ms.playbackState = audio.paused ? 'paused' : 'playing';
  }
}

audio.addEventListener('play', pintar);
audio.addEventListener('pause', pintar);
audio.addEventListener('ended', () => escolher(faixa, parte + 1, true));   // não dispara com repetição ligada
audio.addEventListener('error', () => aviso(`Não foi possível carregar o som (${faixa.nome}). Confira a internet.`, true));
if (ms) {
  const acoes = {
    play: tocar, pause: () => audio.pause(), stop: () => audio.pause(),
    previoustrack: () => escolher(faixa, parte - 1), nexttrack: () => escolher(faixa, parte + 1)
  };
  for (const [acao, fn] of Object.entries(acoes)) { try { ms.setActionHandler(acao, fn); } catch {} }
}
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') abrir(false); });
// Toque fora fecha o painel.
document.addEventListener('pointerdown', ev => { if (!caixaSom.contains(ev.target)) abrir(false); });

document.body.append(caixaSom);
pintar();
