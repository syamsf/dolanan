import { onDemand } from '../../core/lazy.ts';

/** `cfg.length` is the number of pulls there are at most; whoever wins more than half of them wins. */
export const tambang = onDemand({
  id: 'tambang',
  name: 'Tarik tambang',
  kind: 'traditional',
  line: 'Dig in, wait, and pull when they are open.',
  indonesian: {
    name: 'Tarik tambang', line: 'Bertahan, tunggu, tarik saat lawan lengah.', keys: 'panah bawah atau Spasi menarik, tahan S untuk bertahan',
    guide: ['Genggam HP seperti memegang tali. Tahan tombolnya dengan jempol untuk bertahan, dan ayun HP ke belakang, ke bahumu, untuk menarik.'],
  },
  lengths: [{ value: 1, label: '1 pull' }, { value: 3, label: 'Best of 3' }, { value: 5, label: 'Best of 5' }],
  defaultLength: 3,
  lengthTitle: 'Pulls',
  serve: 'swing',
  soloPair: true,
  whole: true,
  moves: { quick: 290, how: ['Swing the phone back to your shoulder to pull. Hold the button to dig in.', 'Ayun HP ke belakang, ke bahumu, untuk menarik. Tahan tombol untuk bertahan.'], leans: true },
  keys: 'down arrow or Space pulls, hold S to dig in',
  guide: [{ clip: 'sword', text: 'Hold the phone in your fist, like a rope. Hold the button with your thumb to dig in, and swing the phone back to your shoulder to pull.' }],
  howTo: [
    ['button', ['Hold to dig in', 'Tahan untuk bertahan'], ['When they lean in, they are going to pull. Hold the button, and they cannot move you.', 'Saat mereka membungkuk, mereka mau menarik. Tahan tombolnya, dan kamu tidak bergeser.']],
    ['rope', ['Then pull', 'Lalu tarik'], ['Whoever has pulled is open for a moment. When the ring is green, swing the phone back to your shoulder.', 'Siapa pun yang baru menarik lengah sesaat. Saat lingkaran hijau, ayun HP ke belakang, ke bahumu.']],
    ['breath', ['Mind your breath', 'Jaga napasmu'], ['Pulling and digging in cost breath. Let go of both for a moment to get it back.', 'Menarik dan bertahan memakai napas. Lepas dua-duanya sebentar untuk memulihkannya.']],
  ],
}, () => import('./play.ts'));
