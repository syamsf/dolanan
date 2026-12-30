# Badminton with items: how a player learns them

The user played it and found nothing in the game that explains the items. They saw a mockup on 2026-12-30, asked whether its guide would hold more than
20 items, saw one that does, and said to build it like that.

## What is there

1. **A guide in the lobby.** With Items on, a button "How items work" stands under Start, in place of the small lines that were there. It opens a card over the lobby:
   - **Basics**: the box, the button, the hit, with pictures from the game.
   - **Items**: a grid of all of them and, beside it, the chosen one: what it does for you, what to do when the other side uses it, and only the mixes it is part of.
     Large tiles for up to 4, 4 in a row for up to 12, then 6; past 24 the grid scrolls and the chosen one stays in sight. Mouse or arrow keys.
   - **Great shot**: fill the bar, raise the phone, swing.
   - English and Indonesian can be changed in it; it stays where it was.
2. **Tips in the match**, one line and one below it at the bottom, 5 s each, each at most once in a match for a side with people at this screen:
   - the first time it holds each item, and the first time its bar is full: once the shuttle is not on its way to them;
   - the first time the other side uses each item, or the great shot, on them: at once.
   - At the keyboard they name the key; with an app without the button they do not speak of one, and whose partner at another screen has the only one is told so
     (`handsOf`; a friend's screen gets it with `About`). In split screen each half has its own.
   - None during a replay, behind the title or over the results. One fades while the shuttle comes down behind it.
3. **The phone** (app 1.22): the button shows the icons, and what the item or the mix does.

## Approaches

- *A list with all mixes in one table* (the first mockup): full at six items, and 20 items have 210 pairs. No.
- *A page of its own in the web*: away from the lobby, and nobody goes there. No.
- **Tabs, a grid, and the chosen one beside it**, chosen by the user.

## So that more items can come

Everything is made from the list of kinds: `KINDS` and `MIXES` in `src/core/items.ts`, and words by name (`fire`, `fireDoes`, `fireAnswer`, `meteorDoes`). An item without its place or its
words does not compile; one without an icon and a colour (`.item-<kind>` in style.css), or without its words, icon or colour in the app, fails a test; a mix without its words in the app does too.

## Not in it

A set of items chosen for each match, which many more items would need: later, with them.
