/**
 * bunbae-realtime — two phones, one shared deck.
 *
 * The mechanic: two people open the same room on their own phones and swipe through the
 * same list of restaurants. When both swipe right on the same one, it is decided —
 * instantly, on both screens, without either person saying anything out loud.
 *
 * The whole server is one Durable Object. There is no database, because the state only
 * has to outlive a five-minute decision, not a user account.
 */

const ROOM_TTL_MS = 1000 * 60 * 60 * 6;   // a room is a decision, not an account

export class Room {
  constructor(state) {
    this.state = state;
    this.sockets = new Set();                       // live connections
    this.votes = new Map();                         // placeId -> Set(playerId)
    this.match = null;
    this.deck = null;
  }

  broadcast(msg) {
    const text = JSON.stringify(msg);
    for (const ws of this.sockets) {
      try { ws.send(text); } catch { this.sockets.delete(ws); }
    }
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname.endsWith("/state")) {
      return new Response(JSON.stringify(this.snapshot()), {
        headers: { "content-type": "application/json" },
      });
    }

    if (request.headers.get("upgrade") !== "websocket") {
      return new Response("Expected a websocket", { status: 426 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const playerId = url.searchParams.get("player") || crypto.randomUUID().slice(0, 8);

    server.accept();
    this.sockets.add(server);
    this.deck ??= await this.loadDeck();

    server.send(JSON.stringify({ type: "hello", playerId, deck: this.deck, ...this.snapshot() }));
    this.broadcast({ type: "presence", players: this.sockets.size });

    server.addEventListener("message", (event) => {
      let msg;
      try { msg = JSON.parse(event.data); } catch { return; }
      if (msg.type === "swipe") this.onSwipe(playerId, msg);
      if (msg.type === "reset") this.onReset();
    });

    const drop = () => {
      this.sockets.delete(server);
      this.broadcast({ type: "presence", players: this.sockets.size });
    };
    server.addEventListener("close", drop);
    server.addEventListener("error", drop);

    return new Response(null, { status: 101, webSocket: client });
  }

  onSwipe(playerId, { placeId, liked }) {
    if (this.match) return;                          // decided; stop counting
    if (!placeId) return;
    const voters = this.votes.get(placeId) ?? new Set();
    liked ? voters.add(playerId) : voters.delete(playerId);
    this.votes.set(placeId, voters);

    // A match needs every *currently connected* player to have liked it.
    // Deliberately not "2", so three friends can use it without a code change.
    const needed = Math.max(2, this.sockets.size);
    if (voters.size >= needed) {
      this.match = { placeId, at: Date.now() };
      this.state.storage.put("match", this.match);
      this.broadcast({ type: "match", placeId, place: this.deck?.find(p => p.id === placeId) });
      return;
    }
    this.broadcast({ type: "progress", placeId, likes: voters.size, needed });
  }

  onReset() {
    this.votes.clear();
    this.match = null;
    this.state.storage.deleteAll();
    this.broadcast({ type: "reset" });
  }

  snapshot() {
    return {
      players: this.sockets.size,
      match: this.match,
      liked: Object.fromEntries([...this.votes].map(([k, v]) => [k, v.size])),
      expiresIn: ROOM_TTL_MS,
    };
  }

  async loadDeck() {
    const stored = await this.state.storage.get("deck");
    if (stored) return stored;
    const deck = shuffle(PLACES).slice(0, 20);
    await this.state.storage.put("deck", deck);
    return deck;
  }
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Sample deck. Swap this for your own list, or load it from KV. */
const PLACES = [
  { id: "p1",  name: "Bún chả cá 109",      kind: "Bún",        price: "30–50k" },
  { id: "p2",  name: "Mì Quảng bà Mua",     kind: "Mì Quảng",   price: "35–60k" },
  { id: "p3",  name: "Bánh xèo bà Dưỡng",   kind: "Bánh xèo",   price: "60–90k" },
  { id: "p4",  name: "Cơm gà A. Hải",       kind: "Cơm gà",     price: "40–70k" },
  { id: "p5",  name: "Bún bò bà Thương",    kind: "Bún bò",     price: "35–55k" },
  { id: "p6",  name: "Ốc hút Bé Bảy",       kind: "Ốc",         price: "50–100k" },
  { id: "p7",  name: "Lẩu bò Bảy Cường",    kind: "Lẩu",        price: "150–250k" },
  { id: "p8",  name: "Bánh mì Bà Lan",      kind: "Bánh mì",    price: "20–35k" },
  { id: "p9",  name: "Cháo vịt Cô Ba",      kind: "Cháo",       price: "40–60k" },
  { id: "p10", name: "Nem lụi Bà Thu",      kind: "Nem",        price: "45–70k" },
  { id: "p11", name: "Hải sản Bé Mặn",      kind: "Hải sản",    price: "200–400k" },
  { id: "p12", name: "Bún mắm Vân",         kind: "Bún mắm",    price: "25–40k" },
  { id: "p13", name: "Gỏi cá Nam Ô",        kind: "Gỏi cá",     price: "80–150k" },
  { id: "p14", name: "Bánh canh ruộng",     kind: "Bánh canh",  price: "25–40k" },
  { id: "p15", name: "Chè Xuân Trang",      kind: "Chè",        price: "15–30k" },
  { id: "p16", name: "Cơm tấm Sài Gòn",     kind: "Cơm tấm",    price: "40–65k" },
  { id: "p17", name: "Phở Hồng",            kind: "Phở",        price: "40–60k" },
  { id: "p18", name: "Bò né 3 Cô",          kind: "Bò né",      price: "50–80k" },
  { id: "p19", name: "Mít trộn Bà Già",     kind: "Mít trộn",   price: "20–35k" },
  { id: "p20", name: "Xôi gà Cô Tư",        kind: "Xôi",        price: "25–40k" },
];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/room/")) {
      const code = url.pathname.split("/")[2]?.toUpperCase().slice(0, 8);
      if (!code) return new Response("Room code required", { status: 400 });
      const id = env.ROOM.idFromName(code);
      return env.ROOM.get(id).fetch(request);
    }

    if (url.pathname === "/api/new-room") {
      // Four letters. Short enough to say out loud across a table.
      const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      let code = "";
      for (let i = 0; i < 4; i++) code += letters[Math.floor(Math.random() * letters.length)];
      return new Response(JSON.stringify({ code }), {
        headers: { "content-type": "application/json" },
      });
    }

    return env.ASSETS ? env.ASSETS.fetch(request) : new Response("Not found", { status: 404 });
  },
};
