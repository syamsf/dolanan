import { iconUrl, wordmarkHtml } from '../src/shared/logo.ts';

/** What a visitor may want to know, in plain sentences: of a match, of the rest, and what is not there at all. */
const EN = {
  title: 'What is kept',
  nothing: ['Nothing about you or your matches is stored on this site.'],
  match: [
    'Of every match we keep what was played: when it was played, the sport, how it was played and at which level, and the scores; of every swing, throw, arrow and shot when it came, how quickly and at what angle, and what became of it; how late the screen was and how many pictures a second it showed; how long messages from a phone took and how often a phone lost its connection; the phone\u2019s model and the versions of the app and the game; and whether the match felt easy, right or hard.',
    'We use it to make the game fairer. There are no names in it, no number of your phone, no internet address, and no recording of the movement itself.',
    'Up to {n} matches are kept; the oldest go first. As nothing in them says whose they are, a single match cannot be found or deleted for anyone who asks.',
  ],
  always: [
    'During a game your name and your swings pass through this site to the screens of that game. They are gone from here when the game ends.',
    'Your phone tells the screens of that game its address on your Wi-Fi, to try whether it is on the same one as the screen in front of you: then they also talk to each other directly. That address passes through this site and is not kept.',
    'When a friend plays at another screen, your two computers talk to each other directly where they can, so that the picture comes sooner. Each then learns the internet address of the other, as in many video calls. It passes through this site and is not kept. It only happens when neither of you has turned it off, under More or in the lobby of the other screen, and not before a match begins.',
    'Internet addresses are only counted, in memory, so that nobody can take all the room.',
    'Your best results, the setting of your screen, which games you played lately and what was learned about your aim stay in your browser. They go when you clear its data.',
  ],
};
const ID: typeof EN = {
  title: 'Apa yang disimpan',
  nothing: ['Tidak ada yang disimpan tentang kamu atau permainanmu di situs ini.'],
  match: [
    'Dari setiap permainan kami menyimpan apa yang dimainkan: kapan dimainkan, olahraganya, cara dan tingkat mainnya, dan skornya; dari setiap ayunan, lemparan, panah, dan tembakan: kapan datangnya, seberapa cepat dan sudutnya, dan apa hasilnya; seberapa terlambat layarnya dan berapa gambar per detik; berapa lama pesan dari ponsel di jalan dan berapa kali sambungan ponsel terputus; model ponsel serta versi aplikasi dan game; dan apakah permainannya terasa mudah, pas, atau sulit.',
    'Kami memakainya supaya game ini lebih adil. Tanpa nama, tanpa nomor ponselmu, tanpa alamat internet, dan tanpa rekaman gerakannya sendiri.',
    'Paling banyak {n} permainan disimpan; yang paling lama dihapus lebih dulu. Karena tidak ada catatan milik siapa, satu permainan tidak bisa dicari atau dihapus atas permintaan.',
  ],
  always: [
    'Selama bermain, nama dan ayunanmu lewat situs ini ke layar-layar permainan itu. Semuanya hilang dari sini begitu permainannya berakhir.',
    'Ponselmu memberi tahu layar-layar permainan itu alamatnya di Wi-Fi-mu, untuk mencoba apakah ia ada di Wi-Fi yang sama dengan layar di depanmu: kalau ya, keduanya juga berbicara langsung. Alamat itu lewat situs ini dan tidak disimpan.',
    'Kalau temanmu main di layar lain, komputer kalian berbicara langsung kalau bisa, supaya gambarnya lebih cepat sampai. Masing-masing jadi tahu alamat internet yang lain, seperti pada banyak panggilan video. Alamat itu lewat situs ini dan tidak disimpan. Ini hanya terjadi kalau tidak ada yang mematikannya, di Lainnya atau di lobi layar yang lain, dan tidak sebelum pertandingan dimulai.',
    'Alamat internet hanya dihitung, di memori, supaya tidak ada yang menghabiskan semua tempat.',
    'Hasil terbaikmu, setelan layarmu, game yang terakhir kamu mainkan, dan yang dipelajari tentang arah pukulanmu tersimpan di browsermu. Semuanya hilang kalau data browser dihapus.',
  ],
};

const part = (lang: string, w: typeof EN, most: number | null): string =>
  `<section lang="${lang}">\n<h2>${w.title}</h2>\n${[...(most !== null ? w.match.map((p) => p.replace('{n}', most.toLocaleString(lang))) : w.nothing), ...w.always].map((p) => `<p>${p}</p>`).join('\n')}\n</section>`;

/** `most`: how many matches this site keeps (siteStore.ts), null for none. What is said here has to be true of it. */
export const keptPageHtml = (most: number | null): string => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Dolanan \u00b7 ${EN.title}</title>
<link rel="icon" href="${iconUrl()}">
<style>
  body { font-family: system-ui, sans-serif; background: #0b1b2b; color: #fff; margin: 0 auto; padding: 24px; max-width: 640px; line-height: 1.5; }
  h1 { font-size: 40px; font-weight: 900; letter-spacing: -.035em; line-height: 1; }
  h2 { font-size: 22px; margin-top: 40px; }
  p { opacity: .9; }
</style>
</head>
<body>
<h1 aria-label="Dolanan">${wordmarkHtml()}</h1>
${part('en', EN, most)}
${part('id', ID, most)}
</body>
</html>
`;
