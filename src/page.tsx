"use client";
import { useEffect, useRef, useState } from "react";
import {
  Camera,
  LayoutGrid,
  Plus,
  X,
  Star,
  Send,
  MoreHorizontal,
  Trash2,
  Check,
  ImagePlus,
} from "lucide-react";
const names = ["Noah", "Émilie"];
type Entry = {
  id: string;
  title: string;
  place: string;
  date: string;
  photos: string[];
  scores: number[];
  notes: string[];
  messages: { who: number; text: string }[];
};
const sample: Entry = {
  id: "demo",
  title: "Le bowling",
  place: "Colmar",
  date: "2026-12-19",
  photos: Array.from({ length: 9 }, (_, i) => String(i)),
  scores: [5, 4],
  notes: ["J’ai gagné, ça suffit.", "T’avais les barrières Noah"],
  messages: [],
};
const src = (p: string) =>
  p.length === 1 ? "/" + p + ".jpg" : "/api?photo=" + p;
const dateLabel = (date: string) =>
  new Date(date + "T12:00").toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
async function upload(file: File) {
  const image = new Image(),
    url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    const c = document.createElement("canvas"),
      s = Math.min(1, 1800 / Math.max(image.width, image.height));
    c.width = image.width * s;
    c.height = image.height * s;
    c.getContext("2d")!.drawImage(image, 0, 0, c.width, c.height);
    return await new Promise<Blob>((ok, no) =>
      c.toBlob(
        (b) => (b ? ok(b) : no(Error("Photo illisible"))),
        "image/jpeg",
        0.87,
      ),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
function Album({ who, logout }) {
  const [items, set] = useState<Entry[]>([]),
    [id, I] = useState(""),
    [n, N] = useState(0),
    [mode, M] = useState(""),
    [stars, S] = useState(0),
    [note, T] = useState(""),
    [msg, B] = useState(""),
    [busy, U] = useState(false),
    [error, E] = useState(""),
    [ready, R] = useState(false),
    [demo, D] = useState(sample),
    [files, F] = useState<File[]>([]);
  const start = useRef(0),
    strip = useRef<HTMLDivElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const a = items.find((x) => x.id === id) || items[0] || demo,
    example = a.id === "demo",
    index = Math.min(n, a.photos.length - 1);
  const [alerts, A] = useState(false);
  const serial = useRef(0);
  async function refresh(target = "") {
    const seq = ++serial.current;
    const data = await api();
    if (serial.current !== seq) return;
    if (!ready && !data.items.length) N(4);
    if (!target && data.items.length)
      I((old) =>
        data.items.some((x) => x.id === old) ? old : data.items[0].id,
      );
    set(data.items);
    R(true);
    if (target) {
      I(target);
      N(0);
      M("");
      B("");
    }
  }
  useEffect(() => {
    const target = new URLSearchParams(location.search).get("sortie") || "";
    refresh(target).catch((e) => E(e.message));
    history.replaceState(null, "", "/");
    const onMessage = (e) => refresh(e.data.id).catch((e) => E(e.message));
    navigator.serviceWorker?.addEventListener("message", onMessage);
    reg
      ?.then(async (r) => {
        const sub = await r?.pushManager?.getSubscription();
        if (sub) {
          await api("/device", { sub });
          A(true);
        }
      })
      .catch(() => {});
    return () =>
      navigator.serviceWorker?.removeEventListener("message", onMessage);
  }, []);
  useEffect(() => {
    const update = () => {
      if (!document.hidden && !busy && !mode) refresh().catch(() => {});
    };
    const timer = setInterval(update, 12000);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [busy, mode]);
  async function send(action: string, fields = {}, uploads: File[] = []) {
    const form = new FormData();
    form.set("action", action);
    form.set("id", a.id);
    for (const [k, v] of Object.entries(fields)) form.set(k, String(v));
    if (uploads.length > 8) throw Error("8 photos maximum par envoi.");
    for (const file of uploads)
      form.append("photo", await upload(file), "image.jpg");
    ++serial.current;
    const data = await api("", form);
    ++serial.current;
    set(data.items);
    if (action === "create") select(data.items.find((x) => x.id === data.id));
    if (action === "photos")
      N(data.items.find((x) => x.id === a.id).photos.length - uploads.length);
  }
  useEffect(() => {
    const el = strip.current?.children[index] as HTMLElement;
    if (el)
      strip.current!.scrollTo({
        left:
          el.offsetLeft - strip.current!.clientWidth / 2 + el.clientWidth / 2,
        behavior: "smooth",
      });
  }, [index, a.id]);
  useEffect(() => {
    if (mode) dialog.current?.showModal();
    else dialog.current?.close();
  }, [mode]);
  function open(m: string) {
    F([]);
    E("");
    M(m);
  }
  function select(x: Entry) {
    I(x.id);
    N(0);
    B("");
    M("");
  }
  function rate(i: number, s = a.scores[i]) {
    if (example) {
      open(add);
      return;
    }
    if (i !== who) return;
    S(s);
    T(a.notes[i]);
    open(i ? "Note d’Émilie" : "Note de Noah");
  }
  async function run(fn: () => Promise<void>) {
    if (busy || !ready) return;
    U(true);
    E("");
    try {
      await fn();
      M("");
    } catch (e) {
      E(e instanceof Error ? e.message : "Réessaie.");
    } finally {
      U(false);
    }
  }
  const add = "Nouvelle sortie",
    edit = "Modifier la sortie",
    photos = "Ajouter des photos",
    remove = "Supprimer la sortie ?",
    del = "Supprimer cette photo ?",
    grid = "Nos sorties";
  const avatar = (i: number) => (
    <span
      className="avatar"
      style={{
        backgroundImage:
          "url(" +
          src(example ? (i ? "1" : "7") : a.photos[i % a.photos.length]) +
          ")",
      }}
    >
      {!example && names[i][0]}
    </span>
  );
  const ratings = (
    score: number,
    click: (s: number) => void,
    disabled = false,
  ) => (
    <span className="stars">
      {[1, 2, 3, 4, 5].map((s) => (
        <button
          type="button"
          disabled={disabled}
          aria-label={s + " sur 5"}
          aria-pressed={score === s}
          key={s}
          onClick={() => click(s)}
        >
          <Star fill={s <= score ? "#ffa20a" : "#d7d7da"} stroke="none" />
        </button>
      ))}
    </span>
  );
  const account = "Mon compte";
  if (!ready)
    return (
      <section className="login">
        <div>
          <img src="/logo.svg" alt="N&É" />
          {error && (
            <button className="primary" onClick={() => location.reload()}>
              Réessayer
            </button>
          )}
        </div>
      </section>
    );
  return (
    <main>
      <section
        className="hero"
        onTouchStart={(e) => (start.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          const d = start.current - e.changedTouches[0].clientX;
          if (Math.abs(d) > 45)
            N(Math.max(0, Math.min(index + Math.sign(d), a.photos.length - 1)));
        }}
      >
        <img key={a.photos[index]} src={src(a.photos[index])} alt={a.title} />
        <header>
          <button aria-label={grid} onClick={() => open(grid)}>
            <LayoutGrid />
          </button>
          <img className="brand" src="/logo.svg" alt="Noah &amp; Émilie" />
          <button aria-label={add} onClick={() => open(add)}>
            <Plus size={30} />
          </button>
        </header>
        <footer>
          <div>
            <div className="date">
              {dateLabel(a.date)}
              {a.place && " · " + a.place}
            </div>
            <h1>{a.title}</h1>
          </div>
          <button
            aria-label={photos}
            onClick={() => open(example ? add : photos)}
          >
            <Camera size={28} />
          </button>
        </footer>
      </section>
      <aside>
        <div ref={strip} className="strip">
          {a.photos.map((p, i) => (
            <button
              key={p}
              aria-label={"Photo " + (i + 1)}
              aria-current={index === i}
              onClick={() => N(i)}
            >
              <img src={src(p)} alt="" />
            </button>
          ))}
        </div>
        <div className="tools">
          <button onClick={() => open(grid)}>
            {example
              ? "Exemple · Nos sorties"
              : items.length + " sortie" + (items.length > 1 ? "s" : "")}
          </button>
          <button
            className={alerts ? "active" : ""}
            onClick={() => open(account)}
          >
            {alerts ? <BellRing size={18} /> : <Bell size={18} />} {names[who]}
          </button>
          <button
            onClick={() => open(example ? add : "Options")}
            aria-label={example ? add : "Options"}
          >
            {example ? (
              <>
                <Plus size={16} />
                Créer
              </>
            ) : (
              <MoreHorizontal />
            )}
          </button>
        </div>
        <div className="thread">
          {names.map((name, i) => (
            <article key={i}>
              {avatar(i)}
              <div>
                <div className="line">
                  <button disabled={who !== i} onClick={() => rate(i)}>
                    <b>{name}</b>
                  </button>
                  {ratings(a.scores[i], (s) => rate(i, s), who !== i)}
                </div>
                <button
                  disabled={who !== i}
                  className="note"
                  onClick={() => rate(i)}
                >
                  {a.notes[i] ||
                    (who !== i
                      ? a.scores[i]
                        ? ""
                        : "En attente de sa note"
                      : a.scores[i]
                        ? "Ajouter un avis"
                        : "Donner ma note")}
                </button>
              </div>
            </article>
          ))}
          {a.messages.map((m, i) => (
            <article key={i}>
              {avatar(m.who)}
              <div>
                <b>{names[m.who]}</b>
                <div>{m.text}</div>
              </div>
            </article>
          ))}
        </div>
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            if (example) {
              open(add);
              return;
            }
            if (msg.trim())
              run(async () => {
                await send("comment", { text: msg });
                B("");
                setTimeout(() => {
                  const t = document.querySelector(".thread")!;
                  t.scrollTop = t.scrollHeight;
                }, 50);
              });
          }}
        >
          <button type="button" onClick={() => open(account)}>
            {names[who]}
          </button>
          <input
            aria-label="Commentaire"
            maxLength={500}
            placeholder={
              example ? "Crée ta première sortie" : "Ajouter un commentaire…"
            }
            readOnly={example}
            onClick={() => {
              if (example) open(add);
            }}
            value={msg}
            onChange={(e) => B(e.target.value)}
          />
          <button
            className="send"
            disabled={busy || !msg.trim()}
            aria-label="Envoyer"
          >
            <Send size={17} />
          </button>
        </form>
        {!mode && error && <p role="alert">{error}</p>}
      </aside>
      <dialog
        ref={dialog}
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) M("");
        }}
      >
        <div className="sheet" key={mode}>
          <div className="bar">
            <h2>{mode}</h2>
            <button disabled={busy} onClick={() => M("")} aria-label="Fermer">
              <X />
            </button>
          </div>
          {mode === grid && (
            <>
              <div className="grid">
                {items.map((x) => (
                  <button key={x.id} onClick={() => select(x)}>
                    <img src={src(x.photos[0])} alt="" />
                    <b>{x.title}</b>
                    <small>{dateLabel(x.date)}</small>
                  </button>
                ))}
              </div>
              {example && (
                <p>
                  Le bowling est un exemple. Il disparaîtra dès votre première
                  sortie.
                </p>
              )}
              <button className="primary" onClick={() => open(add)}>
                Nouvelle sortie
              </button>
            </>
          )}
          {mode === account && (
            <>
              <b>{names[who]}</b>
              <p>
                Reçois une alerte quand {names[1 - who]} ajoute des photos, un
                commentaire ou une note.
              </p>
              <button
                className="primary"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await toggle(!alerts);
                    A(!alerts);
                  })
                }
              >
                {alerts
                  ? "Désactiver les notifications"
                  : "Activer les notifications"}
              </button>
              <p>
                Sur iPhone, ouvre le site dans Safari, touche Partager puis «
                Sur l’écran d’accueil ». Active les notifications depuis cette
                icône.
              </p>
              <button
                className="row"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    if (alerts) await toggle(false);
                    await api("/logout", {});
                    logout();
                  })
                }
              >
                Se déconnecter
              </button>
            </>
          )}
          {mode === "Options" &&
            [edit, photos, ...(a.photos.length > 1 ? [del] : []), remove].map(
              (m) => (
                <button className="row" key={m} onClick={() => open(m)}>
                  {m}
                  {m.endsWith("?") && <Trash2 size={18} />}
                </button>
              ),
            )}
          {[del, remove].includes(mode) && (
            <>
              <p>Cette action est définitive.</p>
              <button
                disabled={busy}
                className="primary"
                onClick={() =>
                  run(async () => {
                    if (mode === del) {
                      await send("drop", { key: a.photos[index] });
                      N(0);
                    } else {
                      await send("delete");
                      I("");
                      N(items.length === 1 ? 4 : 0);
                      B("");
                    }
                  })
                }
              >
                Confirmer la suppression
              </button>
            </>
          )}
          {mode.startsWith("Note") && (
            <>
              {ratings(stars, S)}
              <textarea
                placeholder="Un petit mot ?"
                maxLength={300}
                value={note}
                onChange={(e) => T(e.target.value)}
              />
              {example && <p>Essai sur l’exemple, sans sauvegarde.</p>}
              <button
                disabled={!stars || busy}
                className="primary"
                onClick={() =>
                  run(async () => {
                    await send("rate", { score: stars, note });
                  })
                }
              >
                Enregistrer
              </button>
            </>
          )}
          {[add, edit, photos].includes(mode) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                run(async () => {
                  const value = (k: string) => String(f.get(k) || "").trim();
                  if (mode !== photos && !value("title"))
                    throw Error("Ajoute un titre.");
                  if (mode === photos) {
                    await send("photos", {}, files);
                    return;
                  }
                  const fields = {
                    title: value("title"),
                    place: value("place"),
                    date: value("date"),
                  };
                  await send(mode === edit ? "edit" : "create", fields, files);
                });
              }}
            >
              {mode !== photos && (
                <>
                  <label>
                    Titre
                    <input
                      required
                      name="title"
                      maxLength={55}
                      placeholder="Le bowling"
                      defaultValue={mode === edit ? a.title : ""}
                    />
                  </label>
                  <label>
                    Lieu
                    <input
                      name="place"
                      maxLength={45}
                      placeholder="Colmar"
                      defaultValue={mode === edit ? a.place : ""}
                    />
                  </label>
                  <label>
                    Date
                    <input
                      required
                      type="date"
                      name="date"
                      defaultValue={
                        mode === edit
                          ? a.date
                          : new Date().toLocaleDateString("sv-SE")
                      }
                    />
                  </label>
                </>
              )}
              {mode !== edit && (
                <label className="pick">
                  <ImagePlus />
                  {files.length
                    ? files.length + " photo(s) sélectionnée(s)"
                    : "Choisir des photos"}
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    required
                    onChange={(e) => F(Array.from(e.target.files || []))}
                  />
                </label>
              )}
              <button className="primary" disabled={!ready || busy}>
                {busy
                  ? "Enregistrement…"
                  : mode === add
                    ? "Créer la sortie"
                    : "Enregistrer"}
              </button>
            </form>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
      </dialog>
    </main>
  );
}

import { createRoot } from "react-dom/client";
import "./globals.css";
import { Bell, BellRing } from "lucide-react";
const reg =
  "serviceWorker" in navigator
    ? navigator.serviceWorker.register("/sw.js").catch(() => null)
    : null;
async function api(path = "", data?: any) {
  const r = await fetch(
    "/api" + path,
    data
      ? {
          method: "POST",
          headers: { "x-album": "1" },
          body: data instanceof FormData ? data : JSON.stringify(data),
        }
      : { cache: "no-store" },
  );
  const out = await r.json();
  if (!r.ok) {
    if (r.status === 401 && path !== "/login")
      window.dispatchEvent(new Event("expired"));
    throw Error(out.error);
  }
  return out;
}
async function toggle(enable: boolean) {
  if (!reg || !("PushManager" in window) || !("Notification" in window))
    throw Error(
      "Sur iPhone, ajoute le site à l’écran d’accueil via Safari et ouvre son icône. Sinon, utilise un navigateur compatible.",
    );
  if (enable && (await Notification.requestPermission()) !== "granted")
    throw Error(
      "Autorise les notifications dans les réglages de ton appareil.",
    );
  const r = await reg;
  if (!r) throw Error("Recharge la page en HTTPS.");
  const manager = (await navigator.serviceWorker.ready).pushManager;
  let sub = await manager.getSubscription();
  if (enable) {
    const k = await api("/key");
    const key = Uint8Array.from(
      atob(k.replaceAll("-", "+").replaceAll("_", "/")),
      (c) => c.charCodeAt(0),
    );
    if (
      sub &&
      String(new Uint8Array(sub.options.applicationServerKey!)) !== String(key)
    ) {
      await sub.unsubscribe();
      sub = null;
    }
    sub ??= await manager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    });
  }
  if (sub) {
    await api("/device", { sub, remove: !enable });
    if (!enable) await sub.unsubscribe();
  }
}
function Root() {
  const [user, setUser] = useState(-2),
    [profile, P] = useState(0),
    [err, E] = useState(""),
    [busy, U] = useState(false);
  useEffect(() => {
    const expired = () => setUser(-1);
    window.addEventListener("expired", expired);
    api()
      .then((x) => setUser(x.who))
      .catch((e) => {
        if (e.message !== "Connexion requise.") E(e.message);
        expired();
      });
    return () => window.removeEventListener("expired", expired);
  }, []);
  if (user >= 0) return <Album who={user} logout={() => setUser(-1)} />;
  return (
    <section className="login">
      <div>
        <img src="/logo.svg" alt="Noah & Émilie" />
        {user === -1 && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              U(true);
              E("");
              try {
                const password = new FormData(e.currentTarget).get("pass");
                const out = await api("/login", { who: profile, password });
                setUser(out.who);
              } catch (e) {
                E(e.message);
              } finally {
                U(false);
              }
            }}
          >
            <h1>Notre album</h1>
            <div className="profiles">
              {names.map((name, i) => (
                <button
                  type="button"
                  aria-pressed={i === profile}
                  key={i}
                  onClick={() => P(i)}
                >
                  {name}
                </button>
              ))}
            </div>
            <input
              type="hidden"
              name="username"
              value={names[profile]}
              autoComplete="username"
            />
            <input
              aria-label="Mot de passe"
              required
              name="pass"
              type="password"
              autoComplete="current-password"
              placeholder="Ton mot de passe"
            />
            <button disabled={busy} className="primary">
              {busy ? "Connexion…" : "Ouvrir l’album"}
            </button>
            {err && <p role="alert">{err}</p>}
          </form>
        )}
      </div>
    </section>
  );
}
createRoot(document.getElementById("root")!).render(<Root />);
