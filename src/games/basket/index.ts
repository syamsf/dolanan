import { onDemand } from '../../core/lazy.ts';

/** `cfg.length` is the number of points to win. */
export const basket = onDemand({
  id: 'basket',
  name: 'Basketball',
  kind: 'sports',
  line: 'Two against two: steal, pass, shoot, dunk.',
  indonesian: {
    name: 'Basket', line: 'Dua lawan dua: rebut, oper, tembak, dunk.', keys: 'panah untuk lari; tahan Spasi dan lepas di puncak untuk menembak, Spasi memblok; A dan D mengecoh atau merebut, S mengoper',
    guide: ['Miringkan HP untuk berlari, atau biarkan pemainmu berlari sendiri. Angkat untuk melompat, ayun ke bawah saat lingkaran menutup untuk menembak.', 'Ayun ke samping untuk mengecoh atau merebut bola, ke bawah untuk mengoper. Angkat saat lawan menembak untuk memblok.'],
  },
  lengths: [{ value: 7, label: 'To 7' }, { value: 11, label: 'To 11' }, { value: 21, label: 'To 21' }],
  defaultLength: 11,
  lengthTitle: 'Points',
  serve: 'swing',
  whole: true,
  moves: { how: ['Tilt to run. Lift to jump, swing down to shoot. Sideways to cross over or steal, down to pass.', 'Miringkan untuk lari. Angkat untuk lompat, ayun turun untuk menembak. Ke samping mengecoh atau merebut, turun mengoper.'], leans: true },
  keys: 'arrows run; hold Space and let go at the top to shoot, Space blocks; A and D cross over or steal, S passes',
  guide: [
    { clip: 'overhead', text: 'Tilt to run, or let your player run alone. Lift to jump, then swing down as the ring closes to shoot. Near the hoop it is a dunk.' },
    { clip: 'forehand', text: 'Swing sideways to cross over or to steal, down to pass. Lift when they shoot, to block.' },
  ],
  howTo: [
    ['tilt', ['Tilt to run', 'Miringkan untuk lari'], ['Or keep it level: then your player runs alone.', 'Atau pegang rata: pemainmu berlari sendiri.']],
    ['jump', ['Lift, then shoot', 'Angkat, lalu tembak'], ['Lift to jump, then swing down when the ring turns yellow. Near the hoop it is a dunk.', 'Angkat untuk melompat, lalu ayun turun saat lingkaran kuning. Dekat ring jadi dunk.']],
    ['sides', ['Steal, dodge, pass', 'Rebut, kecoh, oper'], ['Swing sideways to steal, or to get past them with the ball. Down is a pass. Lift to block a shot.', 'Ayun ke samping untuk merebut, atau melewati lawan saat membawa bola. Turun untuk mengoper. Angkat untuk memblok.']],
  ],
}, () => import('./play.ts'));
