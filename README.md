# bunbae-realtime — two phones, one deck

Two people open the same room on their own phones and swipe through the same list of
restaurants. **When both like the same place, it is decided** — instantly, on both screens,
without either person having to be the one who says it out loud.

This is the realtime core of [bunbae.pages.dev](https://bunbae.pages.dev), rewritten clean.
About 200 lines of server. **One Cloudflare Durable Object, no database.**

📖 **Case study and the product thinking: [lucasphuc.pages.dev](https://lucasphuc.pages.dev/)**

![Bunbae](docs/screenshot.png)

---

## Run it

```bash
git clone https://github.com/imnumber1234/bunbae-realtime
cd bunbae-realtime
npm install
npm run dev        # → http://localhost:8787
```

Click **Make a new room**, then open the same `#CODE` in a second window. Swipe with the
buttons or the ← → arrow keys. Both like the same card and both screens flip to *Decided*.

Deploy it for real:

```bash
npm run deploy
```

---

## Why a Durable Object and not a database

The state here is **a decision, not an account**. Two people, five minutes, one answer, and
then it never matters again. Reaching for Postgres would mean a schema, a connection pool,
a migration and a cleanup job — for data with a half-life shorter than a lunch break.

A Durable Object gives you one consistent in-memory object per room code, with WebSockets
attached to it and optional storage when you want the answer to survive a reload. Rooms that
nobody opens cost nothing, because they never exist.

| | Durable Object | Postgres + polling |
|---|---|---|
| Time to a working shared deck | one file | schema, pool, migrations, a cleanup cron |
| Latency between two phones | one hop, push | your polling interval |
| Cost of an abandoned room | zero — it never gets created | a row you must remember to delete |

---

## Three decisions worth stealing

**A match needs every *currently connected* player, not "2".**

```js
const needed = Math.max(2, this.sockets.size);
```

One line, and three friends can use it without a code change. The version that hard-coded
two players had to be rewritten the first time someone brought a friend.

**Four letters, from an alphabet with no lookalikes.** `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` —
no `I`, no `O`, no `0`, no `1`. Room codes get **said out loud across a table**, so the
constraint is not entropy, it is being understood in a noisy restaurant on the first try.

**The deck is shuffled once, per room, and stored.** Both phones see the same card in the
same order. Shuffling per client feels equivalent and produces two people looking at
different food, which is the one thing this app must never do.

---

## The protocol

Client → server:

| Message | Meaning |
|---|---|
| `{type:"swipe", placeId, liked}` | I liked / did not like this one |
| `{type:"reset"}` | Start the deck again |

Server → client:

| Message | Meaning |
|---|---|
| `{type:"hello", playerId, deck, ...}` | Here is the deck and the room state |
| `{type:"presence", players}` | Somebody joined or left |
| `{type:"progress", placeId, likes, needed}` | Somebody liked what you are looking at |
| `{type:"match", placeId, place}` | Decided. Stop swiping. |
| `{type:"reset"}` | Deck restarted |

---

## What the full product added on top

The live version at [bunbae.pages.dev](https://bunbae.pages.dev) is this core plus the
product work: 20 real Đà Nẵng venues, a swipe-first onboarding flow, an in-app map,
add-your-own-place, a chatbot mascot, English and Vietnamese — and **21 named analytics
events with one north-star metric**, with the pass numbers written down *before* launch
rather than discovered afterwards.

That last part is the bit I would argue matters most, and it is nothing to do with the code.

---

MIT licensed. Built by [Lucas — Nguyễn Trần Tiến Phúc](https://lucasphuc.pages.dev).
