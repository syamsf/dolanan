import { onDemand } from '../../core/lazy.ts';

/** `cfg.length` is the number of kicks each, before it goes on one by one. */
export const penalty = onDemand({
  id: 'penalty',
  name: 'Penalty shoot-out',
  kind: 'sports',
  line: 'The keeper sees where you look: fool them!',
  indonesian: {
    name: 'Adu penalti', line: 'Kiper melihat arah matamu: tipu dia!', keys: 'panah membidik, tahan Spasi lalu lepas untuk menendang; sebagai kiper panah untuk terbang, A dan D bergeser',
    guide: ['Menendang: pegang HP tegak, punggungnya menghadap layar. Taruh jari di titik, putar HP untuk membidik, geser ke bawah untuk tenaga, lalu angkat.', 'Sebagai kiper: genggam HP dan ayun ke arah bola, ke kiri, ke kanan, atau ke atas.'],
  },
  lengths: [{ value: 3, label: '3 kicks' }, { value: 5, label: '5 kicks' }],
  defaultLength: 5,
  lengthTitle: 'Kicks',
  serve: 'swing',
  two: true,
  moves: { quick: 320, how: ['Finger on the dot, turn to aim, slide down, lift to shoot. As keeper: swing to the ball.', 'Jari di titik, putar, geser ke bawah, angkat untuk menendang. Sebagai kiper: ayun ke arah bola.'], leans: true },
  keys: 'arrows aim, hold Space and let go to shoot; as keeper an arrow dives, A and D step aside',
  guide: [
    { clip: 'bow', text: 'To shoot, hold the phone upright, its back to the screen. Put a finger on the dot, turn with the phone to aim, slide the finger down for power, and lift.' },
    { clip: 'sword', text: 'As keeper, hold it in your fist and swing to the side of the ball: left, right, or up.' },
  ],
  howTo: [
    ['pull', ['Aim, pull, let go', 'Bidik, tarik, lepas'], ['Turn the phone to aim anywhere in the goal. The further you slide down, the harder the shot, and the wilder.', 'Putar HP untuk membidik ke mana saja di gawang. Makin jauh digeser, makin keras, tapi makin liar.']],
    ['fool', ['Fool the keeper', 'Tipu kipernya'], ['The keeper sees where you look. Look one way, and change your aim at the last moment.', 'Kiper melihat arah matamu. Lihat ke satu sisi, lalu ubah arahnya di saat terakhir.']],
    ['dive', ['Then you keep', 'Lalu jadi kiper'], ['A ring shows where the ball goes. Swing the phone that way at once: left, right, or up.', 'Lingkaran menunjukkan arah bola. Langsung ayun HP ke sana: kiri, kanan, atau atas.']],
  ],
}, () => import('./play.ts'));
