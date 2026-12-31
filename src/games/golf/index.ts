import { onDemand } from '../../core/lazy.ts';
import { PLAYER_COLORS } from '../../core/render/player.ts';

/** `cfg.length` is how many balls each has at nearest the pin, or how many holes. */
export const golf = onDemand({
  id: 'golf',
  name: 'Golf',
  kind: 'sports',
  line: 'Read the wind, swing back, swing through.',
  indonesian: {
    name: 'Golf', line: 'Baca angin, ayun ke belakang, lalu pukul.', keys: 'kiri dan kanan membidik, atas dan bawah mengganti stik, tahan Spasi lalu lepas untuk memukul, S untuk putaran balik',
    guide: ['Putar badan dengan HP untuk membidik. Ayun HP ke belakang sampai bar mencapai garis, lalu ayun kembali dengan cepat untuk memukul.', 'Dorong HP ke depan untuk mengganti stik. Garis di bar adalah tenaga yang pas tanpa angin.'],
    special: { title: 'Main', off: 'Terdekat ke bendera', on: 'Tiga hole' },
  },
  lengths: [{ value: 3, label: '3 balls' }, { value: 5, label: '5 balls' }, { value: 8, label: '8 balls' }],
  defaultLength: 5,
  lengthTitle: 'Balls each',
  special: { title: 'Play', off: 'Nearest the pin', on: 'Three holes', length: 3 },
  serve: 'swing',
  each: true,
  full: 'usual',
  whole: true,
  colors: PLAYER_COLORS,
  moves: { how: ['Turn to aim. Swing back until the bar is at the line, then swing through. Push ahead for another club.', 'Putar untuk membidik. Ayun ke belakang sampai bar di garis, lalu pukul. Dorong ke depan untuk ganti stik.'], leans: true },
  keys: 'left and right aim, up and down change the club, hold Space and let go to hit; S for back spin',
  guide: [
    { clip: 'forehand', text: 'Turn with the phone to aim. Swing it back until the bar is at the line, then quickly through.' },
    { clip: 'sword', text: 'Push the phone ahead for another club. The line on the bar is how hard it takes without wind.' },
  ],
  howTo: [
    ['stick', ['Slide to aim', 'Geser untuk membidik'], ['Slide your thumb left or right, slowly for a fine aim. Mind the wind.', 'Geser jempol ke kiri atau kanan, pelan supaya halus. Perhatikan angin.']],
    ['club', ['Hold, back, and through', 'Tahan, mundur, pukul'], ['Point at the ball and hold the button. Swing back until the bar is at the line, then quickly through.', 'Arahkan ke bola dan tahan tombolnya. Ayun ke belakang sampai bar di garis, lalu cepat ke depan.']],
    ['button', ['Changed your mind?', 'Berubah pikiran?'], ['Let go of the button before you swing through: nothing happens. Club takes another one.', 'Lepas tombol sebelum mengayun: tidak terjadi apa-apa. Stik untuk mengganti stik.']],
  ],
}, () => import('./play.ts'));
