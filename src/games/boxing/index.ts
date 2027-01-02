import { onDemand } from '../../core/lazy.ts';
import { FOES, RUN } from './foes.ts';
import { PUSH_MOST } from './strength.ts';

/** `cfg.length` is the number of rounds. */
export const boxing = onDemand({
  id: 'boxing',
  name: 'Boxing',
  kind: 'sports',
  line: 'See the gloves, hit where they are not.',
  indonesian: {
    name: 'Tinju', line: 'Lihat sarung tinjunya, pukul yang terbuka.', keys: 'tahan panah untuk hook, uppercut, dan perut, Spasi lurus, lalu lepas; A dan D menghindar, S menunduk',
    special: { title: 'Lawan', off: 'Biasa', more: RUN.name[1] },
    guide: ['Genggam HP seperti tinju. Dorong ke depan untuk lurus, ke bawah untuk perut. Ke samping hook, ke atas uppercut. Makin keras makin sakit. Miringkan untuk menghindar, tahan tombolnya untuk menunduk.'],
  },
  lengths: [{ value: 1, label: '1 round' }, { value: 2, label: '2 rounds' }, { value: 3, label: '3 rounds' }],
  defaultLength: 2,
  lengthTitle: 'Rounds',
  special: { title: 'Rival', off: 'Basic', foes: FOES.map(({ id, name, line }) => ({ id, name, line })), more: RUN.name[0], runLine: RUN.line, solo: true },
  serve: 'swing',
  two: true,
  moves: { quick: 290, push: PUSH_MOST, how: ['Push: straight. Sideways: hook. Up: uppercut. Down: stomach. Tilt or hold to dodge.', 'Dorong: lurus. Samping: hook. Naik: uppercut. Turun: perut. Miringkan atau tahan: hindar.'], leans: true, winds: true },
  keys: 'hold an arrow for a hook, uppercut or stomach punch, Space for a straight, and let go; A and D slip, S ducks',
  guide: [{ clip: 'sword', text: 'Hold the phone like a fist. Push ahead for a straight, downwards for the stomach. Sideways is a hook, up an uppercut. Harder hurts more. Tilt it to slip aside, hold the button to duck.' }],
  howTo: [
    ['push', ['Hit what is not covered', 'Pukul yang terbuka'], ['Push: straight. Sideways: hook. Up: uppercut. Down: stomach. Swing harder and it hurts more.', 'Dorong: lurus. Samping: hook. Naik: uppercut. Turun: perut. Makin keras, makin sakit.']],
    ['tilt', ['Dodge, then hit back', 'Hindari, lalu balas'], ['Light punches you guard by yourself. For a hard one, tilt where the arrow points, or hold to duck. Never duck an uppercut.', 'Pukulan ringan tertahan sendiri. Yang keras: miringkan ke arah panah, atau tahan untuk menunduk. Uppercut: miringkan.']],
    ['breath', ['Mind your breath', 'Jaga napasmu'], ['Hard punches take more breath, the yellow bar. When it is empty you hit softly: wait a moment.', 'Pukulan keras memakai lebih banyak napas, bar kuning. Kalau habis, pukulanmu lemah: tunggu.']],
  ],
}, () => import('./play.ts'));
