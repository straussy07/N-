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
async function handle(req, env, ctx) {
  const url = new URL(req.url),
    bucket = env.ALBUM,
    write = req.method === "POST";
  if (!url.pathname.startsWith("/api")) return env.ASSETS.fetch(req);
  check(
    bucket &&
      env.NOAH_PASSWORD?.length >= 12 &&
      env.EMILIE_PASSWORD?.length >= 12 &&
      env.NOAH_PASSWORD !== env.EMILIE_PASSWORD,
    "Configure les deux mots de passe distincts dans Cloudflare (12 caractères minimum).",
    503,
  );
  check(write || req.method === "GET");
  if (write)
    check(
      req.headers.get("Origin") === url.origin &&
        req.headers.get("x-album") === "1",
      "Origine refusée.",
      403,
    );
  const pass = [env.NOAH_PASSWORD, env.EMILIE_PASSWORD];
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
        (await hash(password)) === (await hash(pass[who])),
      "Mot de passe incorrect.",
      401,
    );
    const token = crypto.randomUUID(),
      ttl = 90 * 86400;
    await bucket.put(
      "session/" + token,
      JSON.stringify({
        who,
        expires: Date.now() + ttl * 1000,
        proof: await hash(token + pass[who]),
      }),
    );
    return reply({ who }, 200, cookie(token, ttl));
  }
  const token = req.headers
    .get("cookie")
    ?.match(/(?:^|; *)ne=([a-f0-9-]{36})(?:;|$)/)?.[1];
  const session =
    token && (await (await bucket.get("session/" + token))?.json());
  check(
    session &&
      session.expires > Date.now() &&
      session.proof === (await hash(token + pass[session.who])),
    "Connexion requise.",
    401,
  );
  const who = session.who;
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
    return reply({ who, items: record ? await record.json() : [] });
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
