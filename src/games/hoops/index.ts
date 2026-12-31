import { onDemand } from '../../core/lazy.ts';
import { PLAYER_COLORS } from '../../core/render/player.ts';

/** `cfg.length` is how long everyone stays at one place, s. */
export const hoops = onDemand({
  id: 'hoops',
  name: 'Hoop shoot-out',
  kind: 'sports',
  line: 'Four at one hoop, against the clock.',
  indonesian: {
    name: 'Adu Basket', line: 'Berempat di satu ring, melawan waktu.', keys: 'tahan Spasi (atau panah bawah), lepas di puncak lompatan',
    guide: ['Turunkan HP untuk ancang-ancang, lalu ayun ke atas saat lingkaran menutup.', 'Bola emas bernilai dua kali. Tiga masuk berturut-turut, dan kamu membara.'],
  },
  lengths: [{ value: 10, label: '10 s' }, { value: 15, label: '15 s' }, { value: 25, label: '25 s' }],
  defaultLength: 15,
  lengthTitle: 'Time at each place',
  serve: 'swing',
  each: true,
  full: true,
  whole: true,
  colors: PLAYER_COLORS,
  moves: { how: ['Lower the phone to gather, then flick it up when the ring closes.', 'Turunkan HP untuk ancang-ancang, lalu ayun ke atas saat lingkaran menutup.'] },
  keys: 'hold Space (or the down arrow), and let go at the top of the jump',
  guide: [
    { clip: 'forehand', text: 'Lower the phone to gather, then flick it up as the ring closes.' },
    { clip: 'overhead', text: 'A golden ball counts double. Three in a row, and you are on fire.' },
  ],
  howTo: [
    ['gather', ['Lower, then flick up', 'Turunkan, lalu ayun naik'], ['Lower the phone to gather, then flick it up to shoot.', 'Turunkan HP untuk ancang-ancang, lalu ayun ke atas untuk menembak.']],
    ['ring', ['Shoot at yellow', 'Tembak saat kuning'], ['The ring closes while you jump. The nearer to yellow, the surer it goes in.', 'Lingkaran menutup saat kamu melompat. Makin pas dengan kuning, makin pasti masuk.']],
    ['fire', ['Gold and fire', 'Emas dan api'], ['A golden ball counts double. Three in a row, and you are on fire.', 'Bola emas bernilai dua kali. Tiga masuk berturut-turut, dan kamu membara.']],
  ],
}, () => import('./play.ts'));
