import { onDemand } from '../../core/lazy.ts';
import { PLAYER_COLORS } from '../../core/render/player.ts';

/** `cfg.length` is the number of rounds. */
export const gasing = onDemand({
  id: 'gasing',
  name: 'Gasing',
  kind: 'traditional',
  line: 'Four battle tops in one bowl.',
  indonesian: {
    name: 'Gasing', line: 'Empat gasing beradu di satu arena.', keys: 'tekan-tekan Spasi untuk melilit, Spasi untuk melempar, menyeruduk, dan jurus; panah mengarahkan',
    guide: ['Pilih dengan sentuhan. Buat lingkaran dengan jempol untuk melilit tali, dan tekan Lempar saat lingkaran hijau.', 'Arahkan dengan jempol, dan tekan Seruduk. Saat bar jingga penuh, tekan Jurus.'],
  },
  lengths: [{ value: 1, label: '1 round' }, { value: 3, label: '3 rounds' }, { value: 5, label: '5 rounds' }],
  defaultLength: 3,
  lengthTitle: 'Rounds',
  serve: 'swing',
  each: true,
  full: true,
  whole: true,
  colors: PLAYER_COLORS,
  moves: { how: ['Wind the string with your thumb, press Throw, then steer and lunge.', 'Lilit tali dengan jempol, tekan Lempar, lalu arahkan dan seruduk.'] },
  keys: 'tap Space to wind, Space throws, lunges and lets the special go; the arrows steer',
  guide: [
    { clip: 'sword', text: 'Choose with a touch. Draw circles with your thumb to wind the string, and press Throw when the ring is green.' },
    { clip: 'forehand', text: 'Steer with your thumb, and press Lunge to ram the others. When the orange bar is full, press Special.' },
  ],
  howTo: [
    ['cards', ['Choose with a touch', 'Pilih dengan sentuhan'], ['Press a top on your phone, then a charm. Or swing left, right and down.', 'Tekan gasing di HP, lalu jimatnya. Atau ayun kiri, kanan, dan ke bawah.']],
    ['circles', ['Wind, then throw', 'Lilit, lalu lempar'], ['Draw circles with your thumb until Cord is full. Press Throw when the ring is green: it spins longer.', 'Buat lingkaran dengan jempol sampai Tali penuh. Tekan Lempar saat lingkaran hijau: berputar lebih lama.']],
    ['special', ['Lunge, or be broken', 'Seruduk, atau pecah'], ['Every hit cracks your top, the blue bar. Hits hurt less while you lunge. Orange full: press Special.', 'Tiap benturan meretakkan gasingmu, bar biru. Lebih ringan saat menyeruduk. Jingga penuh: tekan Jurus.']],
  ],
}, () => import('./play.ts'));
