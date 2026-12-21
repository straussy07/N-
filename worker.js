import { buildPushPayload } from "@block65/webcrypto-web-push";
const names = ["Noah", "Émilie"];
const reply = (value, status = 200, headers = {}) =>
  Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
function check(ok, message = "Données incorrectes.", status = 400) {
  if (!ok) throw reply({ error: message }, status);
}
const b64 = (data) =>
  btoa(String.fromCharCode(...new Uint8Array(data)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
const hash = async (s) =>
  b64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const cookie = (token, age) => ({
  "Set-Cookie":
    "ne=" + token + "; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=" + age,
});
async function change(bucket, key, init, modify) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const file = await bucket.get(key),
      data = file ? await file.json() : structuredClone(init);
    modify(data);
    const saved = await bucket.put(key, JSON.stringify(data), {
      onlyIf: file ? { etagMatches: file.etag } : { etagDoesNotMatch: "*" },
    });
    if (saved) return data;
  }
  throw reply({ error: "Deux ajouts simultanés. Réessaie." }, 409);
}
async function keys(bucket) {
  const file = await bucket.get("vapid");
  if (file) return file.json();
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const publicKey = b64(await crypto.subtle.exportKey("raw", pair.publicKey));
  const privateKey = (await crypto.subtle.exportKey("jwk", pair.privateKey)).d;
  return change(bucket, "vapid", { publicKey, privateKey }, () => {});
}
async function notify(bucket, origin, user, body, id) {
  const record = await bucket.get("devices");
  if (!record) return;
  const vapid = { ...(await keys(bucket)), subject: origin + "/" };
  const devices = await record.json();
  await Promise.allSettled(
    devices
      .filter((d) => d.user !== user)
      .map(async (d) => {
        try {
          const payload = await buildPushPayload(
            {
              data: JSON.stringify({ body: names[user] + body, id }),
              options: { ttl: 86400 },
            },
            d.sub,
            vapid,
          );
          const res = await fetch(d.sub.endpoint, {
            ...payload,
            redirect: "manual",
          });
          if ([404, 410].includes(res.status))
            await change(bucket, "devices", [], (list) => {
              const i = list.findIndex(
                (v) => v.sub.endpoint === d.sub.endpoint,
              );
              if (i >= 0) list.splice(i, 1);
            });
          else if (!res.ok) console.warn("Push HTTP", res.status);
        } catch {
          console.warn("Échec Web Push");
        }
      }),
  );
}
function clean(s, max) {
  check(typeof s === "string" && s.length <= max);
  return s.trim();
}
async function verifyPassword(password, record) {
  const enc = new TextEncoder();
  const material = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const result = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: enc.encode(record.salt),
      iterations: 100000,
      hash: "SHA-256",
    },
    material,
    256,
  );
  const expected = Uint8Array.from(
    atob(record.verifier.replaceAll("-", "+").replaceAll("_", "/") + "="),
    (c) => c.charCodeAt(0),
  );
  const actual = new Uint8Array(result);
  let diff = 0;
  for (let i = 0; i < 32; i++) diff |= actual[i] ^ expected[i];
  return diff === 0;
}
async function handle(req, env, ctx) {
  const url = new URL(req.url),
    bucket = env.ALBUM,
    write = req.method === "POST";
  if (!url.pathname.startsWith("/api")) return env.ASSETS.fetch(req);

  check(
    bucket,
    "Stockage JOURNAL absent. Vérifie le fichier wrangler.jsonc sur GitHub.",
    503,
  );
  check(env.LOGIN, "Le réglage LOGIN manque dans wrangler.jsonc.", 503);
  const credentials = [
    {
      salt: "363b8b055a574254a3eaa5706b4bf437",
      verifier: "KUiHDy0eOOmEDY_7hlZiSnu_CSf7dgYVAmM6zOjUI0k",
    },
    {
      salt: "d4d9a0d730039305603b0ace4db14bac",
      verifier: "E7qCdlbzvYymhfry9NLMjCB6E5v6l48cbH5U0bfx-Qs",
    },
  ];
  check(write || req.method === "GET");
  if (write)
    check(
      req.headers.get("Origin") === url.origin &&
        req.headers.get("x-album") === "1",
      "Origine refusée.",
      403,
    );

  if (write && url.pathname === "/api/login") {
    check(
      (
        await env.LOGIN.limit({
          key: req.headers.get("CF-Connecting-IP") || "dev",
        })
      ).success,
      "Attends une minute avant de réessayer.",
      429,
    );
    const { who, password } = await req.json();
    check(
      [0, 1].includes(who) &&
        typeof password === "string" &&
        password.length <= 512 &&
        (await verifyPassword(password, credentials[who])),
      "Mot de passe incorrect. Vérifie le prénom et les majuscules.",
      401,
    );
    const token = crypto.randomUUID(),
      access = crypto.randomUUID(),
      ttl = 86400;
    const previous = req.headers
      .get("cookie")
      ?.match(/(?:^|; *)ne=([a-f0-9-]{36})(?:;|$)/)?.[1];
    if (previous) await bucket.delete("session/" + previous);
    await bucket.put(
      "session/" + token,
      JSON.stringify({
        who,
        access,
        expires: Date.now() + ttl * 1000,
        proof: await hash(token + credentials[who].verifier),
      }),
    );
    return reply({ who, access }, 200, cookie(token, ttl));
  }
  const token = req.headers
    .get("cookie")
    ?.match(/(?:^|; *)ne=([a-f0-9-]{36})(?:;|$)/)?.[1];
  const session =
    token && (await (await bucket.get("session/" + token))?.json());
  check(
    session &&
      session.access &&
      ((!write &&
        (url.pathname === "/api/avatar" ||
          (url.pathname === "/api" && url.searchParams.get("photo")))) ||
        req.headers.get("x-ne-access") === session.access) &&
      session.expires > Date.now() &&
      session.proof === (await hash(token + credentials[session.who].verifier)),
    "Connexion requise.",
    401,
  );
  const who = session.who;
  if (url.pathname === "/api/avatar") {
    if (!write) {
      const i = url.searchParams.get("user");
      check(i === "0" || i === "1");
      const file = await bucket.get("portrait/" + i);
      check(file, "Photo indisponible.", 404);
      return new Response(file.body, {
        headers: {
          "Content-Type": "image/jpeg",
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    const form = await req.formData();
    const key = "portrait/" + who;
    if (form.get("remove") === "yes") await bucket.delete(key);
    else {
      const photo = form.get("photo");
      check(
        photo?.type === "image/jpeg" && photo.size <= 600000,
        "Image trop volumineuse.",
      );
      const bytes = new Uint8Array(await photo.arrayBuffer());
      check(
        bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255,
        "Image invalide.",
      );
      await bucket.put(key, bytes.buffer);
    }
    return reply({ portraits: bucket.portraits() });
  }
  if (!write) {
    if (url.pathname === "/api/key")
      return reply((await keys(bucket)).publicKey);
    const photo = url.searchParams.get("photo");
    if (photo) {
      check(/^[a-f0-9-]{36}$/.test(photo));
      const file = await bucket.get("photo/" + photo);
      check(file, "Photo introuvable.", 404);
      return new Response(file.body, {
        headers: {
          "Content-Type": "image/jpeg",
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, no-store",
        },
      });
    }
    const record = await bucket.get("album");
    return reply({
      who,
      portraits: bucket.portraits(),
      items: record ? await record.json() : [],
    });
  }
  if (url.pathname === "/api/logout") {
    await bucket.delete("session/" + token);
    return reply(true, 200, cookie("", 0));
  }
  if (url.pathname === "/api/device") {
    const { sub, remove } = await req.json();
    const u = new URL(sub.endpoint);
    check(
      u.protocol === "https:" &&
        !u.port &&
        !u.username &&
        !u.password &&
        /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(
          u.hostname,
        ),
    );
    check(
      sub.keys?.auth && sub.keys?.p256dh && JSON.stringify(sub).length < 5000,
    );
    await change(bucket, "devices", [], (list) => {
      const i = list.findIndex((d) => d.sub.endpoint === sub.endpoint);
      if (i >= 0) list.splice(i, 1);
      if (!remove) list.push({ user: who, sub });
      if (list.length > 16) list.shift();
    });
    return reply(true);
  }
  check(url.pathname === "/api");
  const f = await req.formData(),
    act = f.get("action"),
    id = act === "create" ? crypto.randomUUID() : f.get("id");
  const uploads = f.getAll("photo"),
    added = [];
  if (["create", "photos"].includes(act)) {
    check(
      uploads.length > 0 && uploads.length <= 8,
      "Choisis de 1 à 8 photos.",
    );
    for (const file of uploads) {
      check(
        file.type === "image/jpeg" && file.size <= 5000000,
        "Photo trop lourde ou incompatible.",
      );
      const bytes = await file.arrayBuffer();
      check(
        new Uint8Array(bytes)[0] === 255 && new Uint8Array(bytes)[1] === 216,
      );
      const key = crypto.randomUUID();
      await bucket.put("photo/" + key, bytes);
      added.push(key);
    }
  }
  let alert = "",
    deleted = [];
  const items = await change(bucket, "album", [], (list) => {
    deleted = [];
    alert = "";
    if (act === "create")
      list.unshift({
        id,
        owner: who,
        photos: added,
        scores: [0, 0],
        notes: ["", ""],
        messages: [],
      });
    const x = list.find((row) => row.id === id);
    check(x, "Sortie introuvable. Actualise la page.", 404);
    if (act === "create" || act === "edit") {
      x.title = clean(f.get("title"), 55);
      x.place = clean(f.get("place"), 45);
      x.date = clean(f.get("date"), 10);
      check(
        x.title &&
          /^\d{4}-\d\d-\d\d$/.test(x.date) &&
          Number.isFinite(Date.parse(x.date)),
      );
      list.sort((a, b) => b.date.localeCompare(a.date));
    } else if (act === "photos") x.photos.push(...added);
    else if (act === "comment") {
      const text = clean(f.get("text"), 500);
      check(text);
      x.messages.push({ who, text, time: Date.now() });
      alert = " a laissé un commentaire.";
    } else if (act === "rate") {
      const score = Number(f.get("score"));
      check([1, 2, 3, 4, 5].includes(score));
      x.scores[who] = score;
      x.notes[who] = clean(f.get("note"), 300);
      alert = x.notes[who] ? " a laissé un avis." : " a noté la sortie.";
    } else if (act === "delete") {
      deleted = x.photos;
      list.splice(list.indexOf(x), 1);
    } else if (act === "drop") {
      const p = f.get("key");
      check(x.photos.length > 1 && x.photos.includes(p));
      x.photos = x.photos.filter((k) => k !== p);
      deleted = [p];
    } else check(false);
    if (added.length)
      alert =
        added.length === 1
          ? " a ajouté une photo."
          : " a ajouté " + added.length + " photos.";
  });
  if (deleted.length)
    ctx.waitUntil(Promise.all(deleted.map((p) => bucket.delete("photo/" + p))));
  if (alert) ctx.waitUntil(notify(bucket, url.origin, who, alert, id));
  return reply({ items, id });
}
export default {
  async fetch(req, env, ctx) {
    try {
      if (env.JOURNAL) {
        if (!new URL(req.url).pathname.startsWith("/api"))
          return env.ASSETS.fetch(req);
        return await env.JOURNAL.get(env.JOURNAL.idFromName("album")).fetch(
          req,
        );
      }
      return await handle(req, env, ctx);
    } catch (e) {
      if (e instanceof Response) return e;
      console.error(e.name);
      return reply(
        { error: "Action impossible. Vérifie la configuration du Worker." },
        500,
      );
    }
  },
};

// Les données du duo restent dans un seul Durable Object SQLite.
// Des fragments de 512 Kio évitent la limite SQLite par ligne.
class AlbumSQLite {
  constructor(storage) {
    this.storage = storage;
    this.sql = storage.sql;
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS album_parts (k TEXT, part INTEGER, version TEXT, data BLOB, PRIMARY KEY(k,part))",
    );
  }
  portraits() {
    return [0, 1].map(
      (i) =>
        this.sql
          .exec(
            "SELECT version FROM album_parts WHERE k=? AND part=0",
            "portrait/" + i,
          )
          .toArray()[0]?.version || "",
    );
  }
  async get(key) {
    const rows = this.sql
      .exec("SELECT version,data FROM album_parts WHERE k=? ORDER BY part", key)
      .toArray();
    if (!rows.length) return null;
    const bytes = new Uint8Array(
      rows.reduce((n, r) => n + r.data.byteLength, 0),
    );
    let offset = 0;
    for (const row of rows) {
      bytes.set(new Uint8Array(row.data), offset);
      offset += row.data.byteLength;
    }
    return {
      etag: rows[0].version,
      body: bytes.buffer,
      json: () => JSON.parse(new TextDecoder().decode(bytes)),
    };
  }
  async put(key, value, options = {}) {
    const bytes =
      typeof value === "string"
        ? new TextEncoder().encode(value)
        : new Uint8Array(value);
    const size = 524288;
    return this.storage.transactionSync(() => {
      const previous = this.sql
        .exec("SELECT version FROM album_parts WHERE k=? AND part=0", key)
        .toArray()[0];
      const condition = options.onlyIf;
      if (condition?.etagDoesNotMatch === "*" && previous) return null;
      if (condition?.etagMatches && condition.etagMatches !== previous?.version)
        return null;
      const etag = crypto.randomUUID();
      this.sql.exec("DELETE FROM album_parts WHERE k=?", key);
      for (let pos = 0; pos < bytes.length; pos += size) {
        this.sql.exec(
          "INSERT INTO album_parts(k,part,version,data) VALUES(?,?,?,?)",
          key,
          pos / size,
          etag,
          bytes.slice(pos, pos + size).buffer,
        );
      }
      return { etag };
    });
  }
  async delete(key) {
    this.sql.exec("DELETE FROM album_parts WHERE k=?", key);
  }
}
export class Journal {
  constructor(state, env) {
    this.state = state;
    this.env = {
      ALBUM: new AlbumSQLite(state.storage),
      LOGIN: env.LOGIN,
    };
  }
  async fetch(req) {
    try {
      return await handle(req, this.env, this.state);
    } catch (e) {
      if (e instanceof Response) return e;
      console.error(e.name, e.message);
      return reply({ error: "Enregistrement impossible. Réessaie." }, 500);
    }
  }
}
