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
const src = (p: string) => "/api?photo=" + p;
function PortraitEditor({ save, busy }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [zoom, Z] = useState(1),
    [pos, P] = useState([0.5, 0.5]),
    [warning, W] = useState("");
  const drag = useRef<number[] | null>(null);
  const w = image?.naturalWidth || 1,
    h = image?.naturalHeight || 1;
  const size = Math.min(w, h) / zoom;
  useEffect(() => {
    if (!image || !ref.current) return;
    const c = ref.current.getContext("2d")!;
    c.fillStyle = "#151515";
    c.fillRect(0, 0, 512, 512);
    c.drawImage(
      image,
      (w - size) * pos[0],
      (h - size) * pos[1],
      size,
      size,
      0,
      0,
      512,
      512,
    );
  }, [image, pos, zoom]);
  async function pick(file: File) {
    const url = URL.createObjectURL(file);
    try {
      W("");
      const img = new Image();
      img.src = url;
      await img.decode();
      Z(1);
      P([0.5, 0.5]);
      setImage(img);
    } catch {
      W("Image illisible. Essaie un JPEG ou un PNG.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return (
    <div className="editor">
      {image && (
        <>
          <canvas
            ref={ref}
            width={512}
            height={512}
            onPointerDown={(e) => {
              drag.current = [e.clientX, e.clientY, ...pos];
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!drag.current) return;
              const [x, y, a, b] = drag.current,
                ratio = size / e.currentTarget.clientWidth,
                clamp = (n) => Math.max(0, Math.min(n, 1));
              P([
                w > size
                  ? clamp(a - ((e.clientX - x) * ratio) / (w - size))
                  : a,
                h > size
                  ? clamp(b - ((e.clientY - y) * ratio) / (h - size))
                  : b,
              ]);
            }}
            onLostPointerCapture={() => (drag.current = null)}
          />
          <p>Fais glisser la photo pour la recadrer.</p>
          <label>
            Zoom
            <input
              type="range"
              min="1"
              max="4"
              step=".01"
              value={zoom}
              onChange={(e) => Z(+e.target.value)}
            />
          </label>
        </>
      )}
      <label className="pick">
        <ImagePlus />
        {image ? "Choisir une autre photo" : "Choisir une photo"}
        <input
          type="file"
          accept="image/*"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) pick(f);
            e.target.value = "";
          }}
        />
      </label>
      {warning && <p role="alert">{warning}</p>}
      {image && (
        <button
          className="primary"
          disabled={busy}
          onClick={() =>
            ref.current?.toBlob(
              (b) => (b ? save(b) : W("Impossible de convertir cette photo.")),
              "image/jpeg",
              0.9,
            )
          }
        >
          {busy ? "Enregistrement…" : "Enregistrer ma photo"}
        </button>
      )}
    </div>
  );
}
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
    [portraits, portraitsSet] = useState(["", ""]),
    [files, F] = useState<File[]>([]);
  const start = useRef(0),
    strip = useRef<HTMLDivElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const a = items.find((x) => x.id === id) || items[0];
  const index = a ? Math.min(n, a.photos.length - 1) : 0;
  const [alerts, A] = useState(false);
  const serial = useRef(0);
  async function refresh(target = "") {
    const seq = ++serial.current;
    const data = await api();
    if (serial.current !== seq) return;
    portraitsSet(data.portraits || ["", ""]);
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
    form.set("id", a?.id || "");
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
  }, [index, a?.id]);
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
    <span className={"avatar person" + i}>
      {portraits[i] ? (
        <img
          src={"/api/avatar?user=" + i + "&v=" + portraits[i]}
          alt={names[i]}
        />
      ) : (
        names[i][0]
      )}
    </span>
  );
  const changePortrait = (blob?: Blob) =>
    run(async () => {
      const fd = new FormData();
      if (blob) fd.set("photo", blob, "portrait.jpg");
      else fd.set("remove", "yes");
      ++serial.current;
      const data = await api("/avatar", fd);
      if (!data.portraits) throw Error("Mets à jour worker.js.");
      portraitsSet(data.portraits);
    });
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
    <main className={a ? "" : "waiting"}>
      {!a ? (
        <section className="first">
          <header>
            <img className="brand" src="/logo.svg" alt="Noah & Émilie" />
            <button
              onClick={() => open(account)}
              aria-label="Mon compte et notifications"
            >
              {alerts ? <BellRing /> : <Bell />}
            </button>
          </header>
          <div className="invitation">
            <div className="duo">
              {names.map((name, i) => (
                <div key={i}>
                  {who === i ? (
                    <button
                      className="myFace"
                      aria-label="Modifier ma photo de profil"
                      onClick={() => open("Ma photo de profil")}
                    >
                      {avatar(i)}
                      <span>
                        <Camera size={17} />
                      </span>
                    </button>
                  ) : (
                    avatar(i)
                  )}
                  <b>{name}</b>
                </div>
              ))}
            </div>
            <h1>En attente de notre première sortie</h1>
            <button className="primary" onClick={() => open(add)}>
              <Plus />
              Ajouter une sortie
            </button>
            <button
              className="profileLink"
              onClick={() =>
                open(portraits[who] ? account : "Ma photo de profil")
              }
            >
              {portraits[who] ? "Mon profil" : "Ajouter ma photo de profil"}
            </button>
          </div>
        </section>
      ) : (
        <>
          <section
            className="hero"
            onTouchStart={(e) => (start.current = e.touches[0].clientX)}
            onTouchEnd={(e) => {
              const d = start.current - e.changedTouches[0].clientX;
              if (Math.abs(d) > 45)
                N(
                  Math.max(
                    0,
                    Math.min(index + Math.sign(d), a.photos.length - 1),
                  ),
                );
            }}
          >
            <img
              key={a.photos[index]}
              src={src(a.photos[index])}
              alt={a.title}
            />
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
              <button aria-label={photos} onClick={() => open(photos)}>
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
                {items.length + " sortie" + (items.length > 1 ? "s" : "")}
              </button>
              <button className="accountLink" onClick={() => open(account)}>
                {avatar(who)}
                {names[who]}
                {alerts ? <BellRing size={16} /> : <Bell size={16} />}
              </button>
              <button onClick={() => open("Options")} aria-label="Options">
                <MoreHorizontal />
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
                placeholder="Ajouter un commentaire…"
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
        </>
      )}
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
              <button className="primary" onClick={() => open(add)}>
                Nouvelle sortie
              </button>
            </>
          )}
          {mode === account && (
            <>
              <div className="profileHead">
                {avatar(who)}
                <b>{names[who]}</b>
              </div>
              <button
                className="row"
                onClick={() => open("Ma photo de profil")}
              >
                <Camera size={20} />
                {portraits[who]
                  ? "Modifier ma photo"
                  : "Ajouter une photo de profil"}
              </button>
              {portraits[who] && (
                <button
                  className="row"
                  onClick={() => open("Retirer ma photo ?")}
                >
                  Retirer ma photo
                </button>
              )}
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
          {mode === "Ma photo de profil" && (
            <PortraitEditor save={changePortrait} busy={busy} />
          )}
          {mode === "Retirer ma photo ?" && (
            <button
              className="primary"
              disabled={busy}
              onClick={() => changePortrait()}
            >
              Confirmer
            </button>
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
                      N(0);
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
                      placeholder="Nom de la sortie"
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
let access = "";
async function api(path = "", data?: any) {
  const r = await fetch(
    "/api" + path,
    data
      ? {
          method: "POST",
          headers: { "x-album": "1", "x-ne-access": access },
          body: data instanceof FormData ? data : JSON.stringify(data),
        }
      : { cache: "no-store", headers: { "x-ne-access": access } },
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
  const [user, setUser] = useState(-1),
    [profile, P] = useState(-1),
    [err, E] = useState(""),
    [busy, U] = useState(false);
  function reset() {
    access = "";
    setUser(-1);
    P(-1);
    E("");
    U(false);
  }
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) reset();
    };
    window.addEventListener("expired", reset);
    window.addEventListener("pageshow", restore);
    return () => {
      window.removeEventListener("expired", reset);
      window.removeEventListener("pageshow", restore);
    };
  }, []);
  if (user >= 0) return <Album who={user} logout={reset} />;
  return (
    <section className="login">
      <div>
        <img src="/logo.svg" alt="Noah & Émilie" />
        {profile < 0 ? (
          <section className="choose">
            <h1>Qui se connecte ?</h1>
            <div className="duo">
              {names.map((name, i) => (
                <button type="button" key={name} onClick={() => P(i)}>
                  <span aria-hidden="true" className={"avatar person" + i}>
                    {name[0]}
                  </span>
                  <b>{name}</b>
                </button>
              ))}
            </div>
          </section>
        ) : (
          <form
            key={profile}
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              const password = new FormData(e.currentTarget).get("pass");
              U(true);
              E("");
              try {
                const out = await api("/login", { who: profile, password });
                if (out.who !== profile || !out.access)
                  throw Error(
                    "La mise à jour du serveur est incomplète. Vérifie worker.js.",
                  );
                access = out.access;
                setUser(out.who);
              } catch (e) {
                E(
                  e instanceof Error
                    ? e.message
                    : "Connexion impossible. Réessaie.",
                );
              } finally {
                U(false);
              }
            }}
          >
            <span
              aria-hidden="true"
              className={"avatar loginFace person" + profile}
            >
              {names[profile][0]}
            </span>
            <h1>{names[profile]}</h1>
            <input
              type="hidden"
              name="username"
              value={names[profile]}
              autoComplete="username"
            />
            <label>
              Mot de passe
              <input
                required
                autoFocus
                name="pass"
                type="password"
                autoComplete="current-password"
                placeholder="Ton mot de passe"
              />
            </label>
            {err && <p role="alert">{err}</p>}
            <button disabled={busy} className="primary">
              {busy ? "Connexion…" : "Ouvrir l’album"}
            </button>
            <button
              className="switchUser"
              type="button"
              disabled={busy}
              onClick={reset}
            >
              Changer de profil
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
createRoot(document.getElementById("root")!).render(<Root />);
