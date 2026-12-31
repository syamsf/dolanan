import { onDemand } from '../../core/lazy.ts';

/** `cfg.length` is the number of rounds. */
export const boxing = onDemand({
  id: 'boxing',
  name: 'Boxing',
  kind: 'sports',
  line: 'Soft gloves. Lean away, then hit back.',
  indonesian: {
    name: 'Tinju', line: 'Sarung tinju empuk. Menghindar, lalu balas.', keys: 'panah untuk hook, uppercut, dan pukulan badan, Spasi lurus; A dan D menghindar, S bertahan',
    guide: ['Genggam HP seperti tinju. Dorong ke depan untuk pukulan lurus, ayun ke samping untuk hook, naik untuk uppercut, turun untuk badan. Miringkan untuk menghindar, tegakkan untuk bertahan.'],
  },
  lengths: [{ value: 1, label: '1 round' }, { value: 3, label: '3 rounds' }],
  defaultLength: 3,
  lengthTitle: 'Rounds',
  serve: 'swing',
  two: true,
  moves: { quick: 290, how: ['Push: jab. Down: stomach. Sideways: hook. Up: uppercut. Tilt away from their punch.', 'Dorong: jab. Turun: perut. Samping: hook. Naik: uppercut. Miringkan untuk menghindar.'], leans: true },
  keys: 'arrows for hooks, uppercut and body, Space straight; A and D lean, S guards',
  guide: [{ clip: 'sword', text: 'Hold the phone like a fist. Push ahead for a straight, swing sideways for a hook, up or down for an uppercut or the body. Tilt it to lean away, upright to guard.' }],
  howTo: [
    ['push', ['Punch', 'Pukul'], ['Push ahead for a jab, down for the stomach, sideways for a hook, up for an uppercut.', 'Dorong ke depan untuk jab, turun untuk perut, ke samping untuk hook, naik untuk uppercut.']],
    ['tilt', ['Lean away, then hit back', 'Hindari, lalu balas'], ['When they swing, an arrow shows where to. Tilt the phone that way. Upright is your guard.', 'Saat lawan memukul, panah menunjukkan arahnya. Miringkan HP ke sana. Tegak untuk bertahan.']],
    ['breath', ['Mind your breath', 'Jaga napasmu'], ['Each punch takes breath, the yellow bar. When it is empty, wait a moment or press Clinch to hold on.', 'Tiap pukulan memakai napas, bar kuning. Kalau habis, tunggu sebentar atau tekan Rangkul.']],
  ],
}, () => import('./play.ts'));
