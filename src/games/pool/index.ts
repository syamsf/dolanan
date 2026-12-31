import { onDemand } from '../../core/lazy.ts';

/** `cfg.length` is how many balls each has to put in before the black one. */
export const pool = onDemand({
  id: 'pool',
  name: 'Billiards',
  kind: 'table',
  line: 'Your balls first, then the black one.',
  indonesian: {
    name: 'Biliar', line: 'Bolamu dulu, lalu bola hitam.', keys: 'kiri dan kanan membidik, atas dan bawah untuk putaran, tahan Spasi untuk tenaga; A dan D putaran samping, S memilih jimat',
    guide: ['Pegang HP seperti tongkat biliar, ujung atasnya ke layar. Putar untuk membidik, lalu dorong lurus ke depan: makin cepat makin keras.', 'Ayun ke atas atau ke bawah untuk memutar bola putih, ke samping untuk memilih jimat.'],
    special: { title: 'Main', off: 'Dengan jimat', on: 'Klasik' },
  },
  lengths: [{ value: 4, label: '4 balls' }, { value: 7, label: '7 balls' }],
  defaultLength: 4,
  lengthTitle: 'Balls each',
  special: { title: 'Play', off: 'With charms', on: 'Classic' },
  serve: 'swing',
  two: true,
  whole: true,
  moves: { how: ['Hold it like a cue. Turn to aim, push ahead to strike. Flick up or down for spin, sideways for a charm.', 'Pegang seperti tongkat biliar. Putar untuk membidik, dorong untuk menyodok. Ayun naik atau turun untuk putaran, ke samping untuk jimat.'], leans: true },
  keys: 'left and right aim, up and down set the spin, hold Space for power; A and D spin it sideways, S picks a charm',
  guide: [
    { clip: 'sword', text: 'Hold the phone like a cue, its top to the screen. Turn to aim, then push straight ahead: the quicker, the harder.' },
    { clip: 'forehand', text: 'Flick up or down to spin the white ball, and sideways to pick a charm.' },
  ],
  howTo: [
    ['stick', ['Slide to aim', 'Geser untuk membidik'], ['Slide your thumb left or right: quickly to turn, slowly for a fine aim.', 'Geser jempol ke kiri atau kanan: cepat untuk memutar, pelan supaya halus.']],
    ['cue', ['Push to strike', 'Dorong untuk menyodok'], ['Push the phone ahead: the quicker, the harder. Or hold Hit, and let go at the power you want.', 'Dorong HP ke depan: makin cepat makin keras. Atau tahan Sodok, lepas di tenaga yang pas.']],
    ['whiteball', ['Spin and charms', 'Putaran dan jimat'], ['Press Spin to choose where the cue meets the white ball, and Charm to play one. Your balls first, then the black one.', 'Tekan Putaran untuk memilih titik sodok, dan Jimat untuk memakainya. Bolamu dulu, lalu bola hitam.']],
  ],
}, () => import('./play.ts'));
