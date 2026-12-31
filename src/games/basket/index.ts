import { onDemand } from '../../core/lazy.ts';

/** `cfg.length` is the number of points to win. */
export const basket = onDemand({
  id: 'basket',
  name: 'Basketball',
  kind: 'sports',
  line: 'Two against two: steal, pass, shoot, dunk.',
  indonesian: {
    name: 'Basket', line: 'Dua lawan dua: rebut, oper, tembak, dunk.', keys: 'panah untuk lari; tahan Spasi dan lepas di puncak untuk menembak, Spasi memblok; A dan D mengecoh atau merebut, S mengoper',
    guide: ['Pegang HP tegak dengan dua tangan: jempol kiri untuk lari, jempol kanan untuk menekan.', 'Ayunan cepat juga bisa: ke atas untuk menembak atau memblok, ke samping untuk mengecoh atau merebut.'],
  },
  lengths: [{ value: 7, label: 'To 7' }, { value: 11, label: 'To 11' }, { value: 21, label: 'To 21' }],
  defaultLength: 11,
  lengthTitle: 'Points',
  serve: 'swing',
  whole: true,
  moves: { how: ['Run with your thumb. Buttons shoot, pass, steal and jump.', 'Lari dengan jempol. Tombolnya untuk menembak, mengoper, merebut, dan melompat.'], leans: true },
  keys: 'arrows run; hold Space and let go at the top to shoot, Space blocks; A and D cross over or steal, S passes',
  guide: [
    { clip: 'overhead', text: 'Hold the phone upright in both hands: the left thumb runs, the right one presses.' },
    { clip: 'forehand', text: 'A quick swing works too: up to shoot or to block, sideways to cross over or to steal.' },
  ],
  howTo: [
    ['stick', ['Run with your thumb', 'Lari dengan jempol'], ['Put your thumb on the phone and slide it to where you want to run.', 'Taruh jempol di HP dan geser ke arah kamu mau lari.']],
    ['button', ['Shoot: hold, let go', 'Tembak: tahan, lepas'], ['Hold Shoot, and let go when the ring is green. Near the hoop it is a dunk. Pass gives it to your partner.', 'Tahan Tembak, lepas saat lingkaran hijau. Dekat ring jadi dunk. Oper untuk memberi ke rekan.']],
    ['block', ['No ball? Steal or jump', 'Tanpa bola? Rebut, lompat'], ['Stay close and press Steal. When they shoot, press Jump.', 'Dekati lalu tekan Rebut. Saat mereka menembak, tekan Lompat.']],
  ],
}, () => import('./play.ts'));
