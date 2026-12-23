const GIVE_UP_MS = 1500;

/** Wait for the game's font (style.css), but never for long: without it, text falls back to a system font. */
export async function loadFont(): Promise<void> {
  const loaded = document.fonts.load('700 20px "Figtree"'); // one file holds every weight
  const tooLong = new Promise((done) => setTimeout(done, GIVE_UP_MS));
  await Promise.race([loaded, tooLong]).catch((err: unknown) => console.warn('The game font did not load; using a system font', err));
}
