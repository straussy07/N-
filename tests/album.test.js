import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";
import { readFileSync } from "node:fs";
test("Deux profils, photos, avis, commentaires simultanés et push chiffré", async () => {
  const db = new Map(),
    jobs = [],
    pushes = [];
  const env = {
    LOGIN: { limit: async () => ({ success: true }) },
    NOAH_PASSWORD: crypto.randomUUID(),
    EMILIE_PASSWORD: crypto.randomUUID(),
    ALBUM: {
      async get(k) {
        return db.get(k);
      },
      async delete(k) {
        db.delete(k);
      },
      async put(k, body, opt) {
        if (
          opt &&
          (opt.onlyIf.etagMatches
            ? opt.onlyIf.etagMatches !== db.get(k)?.etag
            : db.has(k))
        )
          return null;
        const file = {
          body,
          etag: crypto.randomUUID(),
          json: async () => JSON.parse(body),
        };
        db.set(k, file);
        return file;
      },
    },
  };
  const origin = "https://album.example.org";
  const call = (cookie = "", body, path = "") =>
    worker.fetch(
      new Request(origin + "/api" + path, {
        method: body ? "POST" : "GET",
        headers: { origin, "x-album": "1", cookie },
        body: body instanceof FormData ? body : JSON.stringify(body),
      }),
      env,
      { waitUntil: (p) => jobs.push(p) },
    );
  assert.equal((await call()).status, 401);
  assert.equal(
    (await call("", { who: 0, password: "bad" }, "/login")).status,
    401,
  );
  const log = async (who, password) =>
    (await call("", { who, password }, "/login")).headers
      .get("set-cookie")
      .split(";")[0];
  const a = await log(0, env.NOAH_PASSWORD),
    b = await log(1, env.EMILIE_PASSWORD);
  const key = await (await call(a, undefined, "/key")).json();
  assert.equal(key.length, 87);
  const client = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );
  const keys = {
    p256dh: Buffer.from(
      await crypto.subtle.exportKey("raw", client.publicKey),
    ).toString("base64url"),
    auth: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString(
      "base64url",
    ),
  };
  for (const [i, c] of [a, b].entries())
    assert.equal(
      (
        await call(
          c,
          { sub: { endpoint: "https://web.push.apple.com/test" + i, keys } },
          "/device",
        )
      ).status,
      200,
    );
  const real = global.fetch;
  global.fetch = async (url, args) => {
    pushes.push({ url, args });
    return new Response("", { status: 201 });
  };
  try {
    let id = "";
    const action = async (cookie, action, data = {}, photo = false) => {
      const f = new FormData();
      for (const [k, v] of Object.entries({ id, action, ...data })) f.set(k, v);
      if (photo)
        f.append(
          "photo",
          new Blob([readFileSync("public/4.jpg")], { type: "image/jpeg" }),
          "photo.jpg",
        );
      const r = await call(cookie, f);
      assert.equal(r.status, 200);
      return r.json();
    };
    id = (
      await action(
        a,
        "create",
        { date: "2026-12-11", place: "Colmar", title: "Marché" },
        true,
      )
    ).id;
    await Promise.all(jobs);
    assert.equal(pushes.length, 1);
    assert.ok(pushes[0].url.endsWith("test1"));
    assert.ok(new Headers(pushes[0].args.headers).has("Authorization"));
    await action(b, "photos", {}, true);
    await Promise.all(jobs);
    assert.ok(pushes.at(-1).url.endsWith("test0"));
    await Promise.all([
      action(a, "comment", { text: "A" }),
      action(b, "comment", { text: "B" }),
    ]);
    await action(a, "rate", { score: 4, note: "Test" });
    await action(b, "rate", { score: 5, note: "Autre" });
    await Promise.all(jobs);
    assert.equal(pushes.length, 6);
    const x = (await (await call(b)).json()).items[0];
    assert.deepEqual(x.scores, [4, 5]);
    assert.equal(x.messages.length, 2);
    assert.equal(x.photos.length, 2);
    assert.equal(
      (await call("", undefined, "?photo=" + x.photos[0])).status,
      401,
    );
    assert.equal(
      (await (await call(b, undefined, "?photo=" + x.photos[0])).arrayBuffer())
        .byteLength,
      readFileSync("public/4.jpg").length,
    );
    await call(a, {}, "/logout");
    assert.equal((await call(a)).status, 401);
  } finally {
    global.fetch = real;
  }
});
