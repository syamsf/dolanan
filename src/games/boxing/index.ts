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
  moves: { how: ['Hold it like a fist. Punch, swing, lift. Tilt it to lean, hold it upright to guard.', 'Genggam seperti tinju. Pukul, ayun, angkat. Miringkan untuk menghindar, tegakkan untuk bertahan.'], leans: true },
  keys: 'arrows for hooks, uppercut and body, Space straight; A and D lean, S guards',
  guide: [{ clip: 'sword', text: 'Hold the phone like a fist. Push ahead for a straight, swing sideways for a hook, up or down for an uppercut or the body. Tilt it to lean away, upright to guard.' }],
  howTo: [
    ['push', ['Punch', 'Pukul'], ['Push ahead for a straight, swing sideways for a hook, up for an uppercut, down for the body.', 'Dorong ke depan untuk pukulan lurus, ke samping untuk hook, naik untuk uppercut, turun untuk badan.']],
    ['tilt', ['Lean away', 'Menghindar'], ['When they swing, an arrow shows where to. Tilt the phone that way, then hit back.', 'Saat lawan memukul, panah menunjukkan arahnya. Miringkan HP ke sana, lalu balas.']],
    ['guard', ['Guard', 'Bertahan'], ['Hold the phone upright to guard.', 'Tegakkan HP untuk bertahan.']],
  ],
}, () => import('./play.ts'));
