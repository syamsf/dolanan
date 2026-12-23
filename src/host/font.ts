const WEIGHTS = [600, 700, 800, 900];
const GIVE_UP_MS = 1500;

/** Wait for the game's font (style.css), but never for long: without it, text falls back to a system font. */
export async function loadFont(): Promise<void> {
  const loaded = Promise.all(WEIGHTS.map((w) => document.fonts.load(`${w} 20px "Barlow Condensed"`)));
  const tooLong = new Promise((done) => setTimeout(done, GIVE_UP_MS));
  await Promise.race([loaded, tooLong]).catch((err: unknown) => console.warn('The game font did not load; using a system font', err));
}
