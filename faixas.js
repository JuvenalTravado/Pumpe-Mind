// Faixas do "Som para estudar". Para mudar a lista, edite só este arquivo.

// 1) Endereços base (terminam com /). Cada faixa escolhe o seu em "base".
const AUDIO = 'https://juvenaltravado.github.io/Audio/';
// const OUTRO = 'https://usuario.github.io/OutroRepositorio/';

// 2) Faixas, na ordem em que aparecem no player.
//    id: não mude depois de publicar (é o que guarda o "último som" no aparelho)
//    partes: nomes dos arquivos, na ordem de tocar (maiúsculas e minúsculas contam)
//    capa: imagem 16:9 na pasta do site (a segurança do index.html não aceita imagem de outro endereço)
//    repetirUma: true = começa repetindo só a parte escolhida; false = toca em sequência
export const FAIXAS = [
  {
    id: 'lofi', categoria: 'Lofi', nome: 'Lofi 1', capa: 'Lo-fi.jpg', base: AUDIO, repetirUma: false,
    partes: [
      'lofi1-01.mp3', 'lofi1-02.mp3', 'lofi1-03.mp3', 'lofi1-04.mp3',
      'lofi1-05.mp3', 'lofi1-06.mp3', 'lofi1-07.mp3', 'lofi1-08.mp3'
    ]
  },
  { id: 'chuva', categoria: 'Chuva', nome: 'Chuva', capa: 'Rain.jpg', base: AUDIO, repetirUma: true, partes: ['chuva1.mp3', 'chuva2.mp3'] },
  { id: 'ruido-azul', categoria: 'Ruído azul', nome: 'Ruído azul', capa: 'BlueNoise.jpg', base: AUDIO, repetirUma: true, partes: ['BlueNoise1.mp3'] },
  { id: 'ruido-marrom', categoria: 'Ruído marrom', nome: 'Ruído marrom', capa: 'BrownNoise.jpg', base: AUDIO, repetirUma: true, partes: ['BrownNoise1.mp3'] },
  { id: 'ruido-branco', categoria: 'Ruído branco', nome: 'Ruído branco', capa: 'WhiteNoise.jpg', base: AUDIO, repetirUma: true, partes: ['WhiteNoise1.mp3'] }
];

// Endereço completo de uma parte. Uma parte também pode ser um endereço https:// inteiro.
export const endereco = (faixa, i) => new URL(faixa.partes[i], faixa.base).href;
