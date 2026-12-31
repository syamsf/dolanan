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
    guide: ['Pegang HP seperti stik golf, ujung atasnya ke bola. Tahan tombol di HP saat mengayun ke belakang, lalu cepat ke depan.', 'Geser jempol untuk membidik, pelan supaya halus. Garis di bar adalah tenaga yang pas tanpa angin.'],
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
  moves: { how: ['Slide your thumb to aim. Hold the button, swing back until the bar is at the line, and swing through.', 'Geser jempol untuk membidik. Tahan tombolnya, ayun ke belakang sampai bar di garis, lalu pukul.'], leans: true },
  keys: 'left and right aim, up and down change the club, hold Space and let go to hit; S for back spin',
  guide: [
    { clip: 'forehand', text: 'Hold the phone like a club, its top end to the ball. Hold the button on it while you swing back, and quickly through.' },
    { clip: 'sword', text: 'Slide your thumb to aim, slowly for a fine aim. The line on the bar is how hard it takes without wind.' },
  ],
  howTo: [
    ['stick', ['Slide to aim', 'Geser untuk membidik'], ['Slide your thumb left or right, slowly for a fine aim. Mind the wind.', 'Geser jempol ke kiri atau kanan, pelan supaya halus. Perhatikan angin.']],
    ['club', ['Hold, back, and through', 'Tahan, mundur, pukul'], ['Point at the ball and hold the button. Swing back until the bar is at the line, then quickly through.', 'Arahkan ke bola dan tahan tombolnya. Ayun ke belakang sampai bar di garis, lalu cepat ke depan.']],
    ['button', ['Changed your mind?', 'Berubah pikiran?'], ['Let go of the button before you swing through: nothing happens. Club takes another one.', 'Lepas tombol sebelum mengayun: tidak terjadi apa-apa. Stik untuk mengganti stik.']],
  ],
}, () => import('./play.ts'));
