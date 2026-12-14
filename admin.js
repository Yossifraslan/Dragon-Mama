const { SUPABASE_URL, SUPABASE_KEY, BUCKET } = window.DM_CONFIG;
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
// "local/x.jpg" = a photo shipped with the site; anything else is in Supabase Storage
const isLocal = (p) => p && p.startsWith("local/");
const photoUrl = (p) =>
  isLocal(p)
    ? `images/showcase/${p.slice(6)}`
    : `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${p}`;
const removeStored = (p) => (p && !isLocal(p) ? sb.storage.from(BUCKET).remove([p]) : null);
// ---------- Language (English default, remembered) ----------
let lang = localStorage.getItem("dm-admin-lang") === "zh" ? "zh" : "en";
const t = (en, zh) => (lang === "zh" ? zh : en);

function applyLang() {
  document.documentElement.lang = lang === "zh" ? "zh-Hans" : "en";
  document.title = t("Menu Admin · Dragon Mama", "菜单管理 · 龙妈妈");
  document.querySelectorAll("[data-en]").forEach((el) => {
    el.textContent = el.dataset[lang];
  });
  document.querySelectorAll("[data-en-ph]").forEach((el) => {
    el.placeholder = lang === "zh" ? el.dataset.zhPh : el.dataset.enPh;
  });
  document.querySelectorAll("[data-en-label]").forEach((el) => {
    el.setAttribute("aria-label", lang === "zh" ? el.dataset.zhLabel : el.dataset.enLabel);
  });
  document.querySelectorAll("[data-lang]").forEach((b) => {
    b.setAttribute("aria-pressed", b.dataset.lang === lang);
  });
  if (!$("app").hidden) {
    render();
    renderUsers();
    renderVideo();
    renderHours();
  }
  if (dlg.open) $("dlg-title").textContent = editing ? t("Edit item", "编辑菜品") : t("Add item", "新增菜品");
}
document.querySelectorAll("[data-lang]").forEach((b) => {
  b.onclick = () => {
    lang = b.dataset.lang;
    localStorage.setItem("dm-admin-lang", lang);
    applyLang();
  };
});

const DEFAULT_CATEGORIES = ["Rice", "Noodles", "Breakfast", "Drinks"];

let items = [];
let users = [];
let me = "";
let editing = null; // item being edited, or null when adding
let pendingFile = null; // newly chosen photo (compressed Blob)
let removePhoto = false;

// ---------- Feedback ----------
// Saves run one after another, so quick taps can't arrive out of order
let queue = Promise.resolve();
let writes = 0;
function write(request) {
  writes++;
  const result = queue.then(request).catch((error) => ({ error }));
  queue = result;
  return result;
}

function toast(message, { error = false, action, onAction, duration = 3500 } = {}) {
  const el = document.createElement("div");
  el.className = "toast" + (error ? " error" : "");
  if (error) el.setAttribute("role", "alert");
  const text = document.createElement("span");
  text.textContent = message;
  el.append(text);

  let timer = 0;
  const close = () => {
    clearTimeout(timer);
    el.classList.add("leaving");
    setTimeout(() => el.remove(), 250);
  };
  if (action) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = action;
    button.onclick = () => {
      close();
      onAction();
    };
    el.append(button);
  }
  $("toasts").append(el);
  timer = setTimeout(close, error ? 6000 : duration);
  return close;
}

function confirmAction(message, yes, no = t("Cancel", "取消")) {
  const box = $("confirm");
  $("confirm-text").textContent = message;
  $("confirm-yes").textContent = yes;
  $("confirm-no").textContent = no;
  return new Promise((resolve) => {
    box.returnValue = "";
    $("confirm-yes").onclick = () => box.close("yes");
    $("confirm-no").onclick = () => box.close("no");
    box.onclose = () => resolve(box.returnValue === "yes");
    box.showModal();
    $("confirm-no").focus();
  });
}

// ---------- Auth ----------
async function init() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return showLogin();
  const { data: ok, error } = await sb.rpc("is_admin");
  if (error || !ok) {
    $("login-msg").textContent =
      t("This Google account is not authorised.", "此 Google 账户没有权限。");
    await sb.auth.signOut();
    return showLogin();
  }
  me = (data.session.user.email || "").toLowerCase();
  $("who").textContent = me;
  $("login").hidden = true;
  $("app").hidden = false;
  loadItems();
  loadUsers();
  loadVideo();
  loadHours();
  showPage(PAGES.includes(location.hash.slice(1)) ? location.hash.slice(1) : "menu");
}

function showLogin() {
  $("app").hidden = true;
  $("login").hidden = false;
}

$("btn-google").onclick = async () => {
  $("login-msg").textContent = "";
  const { error } = await sb.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: location.origin + location.pathname },
  });
  if (error) $("login-msg").textContent = error.message;
};
$("btn-out").onclick = async () => {
  await flushDeletes();
  await sb.auth.signOut();
  location.reload();
};

// ---------- Navigation ----------
const PAGES = ["menu", "users", "video", "hours"];
function showPage(name) {
  PAGES.forEach((p) => ($(`page-${p}`).hidden = name !== p));
  document.querySelectorAll(".nav").forEach((b) => {
    if (b.dataset.page === name) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  history.replaceState(null, "", name === "menu" ? location.pathname : `#${name}`);
}
document.querySelectorAll(".nav").forEach((b) => (b.onclick = () => showPage(b.dataset.page)));

// ---------- Users ----------
async function loadUsers() {
  const { data, error } = await sb.from("admins").select("*").order("created_at");
  if (error) {
    $("user-err").textContent = error.message;
    return;
  }
  users = data;
  renderUsers();
}

function renderUsers() {
  const fmt = (d) => new Date(d).toLocaleDateString(lang === "zh" ? "zh-CN" : "en-GB");
  $("user-rows").innerHTML = users
    .map((u) => {
      const you = u.email === me;
      return `<li class="user">
        <div class="info">
          <strong>${esc(u.email)}${you ? `<span class="badge">${t("You", "你")}</span>` : ""}</strong>
          <span>${t("Added", "添加时间")} ${fmt(u.created_at)} · ${t("by", "添加者")} ${esc(u.added_by || "—")}</span>
        </div>
        ${you ? "" : `<button type="button" class="btn danger small" data-email="${esc(u.email)}">${t("Remove", "移除")}</button>`}
      </li>`;
    })
    .join("");
}

$("user-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = $("user-err");
  err.textContent = "";
  const email = $("u-email").value.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    err.textContent = t("Enter a valid email address.", "请输入有效的邮箱地址。");
    return;
  }
  const { error } = await sb.from("admins").insert({ email, added_by: me });
  if (error) {
    err.textContent =
      error.code === "23505"
        ? t("That user already has access.", "该用户已有权限。")
        : error.message;
    return;
  }
  $("u-email").value = "";
  toast(t(`${email} added`, `已添加 ${email}`));
  loadUsers();
});

$("user-rows").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-email]");
  if (!b) return;
  const email = b.dataset.email;
  const yes = await confirmAction(
    t(`Remove ${email}? They will no longer be able to sign in.`, `确定移除 ${email}？移除后将无法登录。`),
    t("Remove", "移除"),
  );
  if (!yes) return;
  const { error } = await sb.from("admins").delete().eq("email", email);
  if (error) $("user-err").textContent = error.message;
  else toast(t(`${email} removed`, `已移除 ${email}`));
  loadUsers();
});

// ---------- Hero video ----------
const VIDEO_BUCKET = "site-videos";
const VIDEO_MAX_MB = 20;
let heroVideo = ""; // file name in storage
let uploading = false;

function renderVideo() {
  const video = $("v-preview");
  const url = heroVideo ? `${SUPABASE_URL}/storage/v1/object/public/${VIDEO_BUCKET}/${heroVideo}` : "";
  if (video.getAttribute("src") !== url) {
    if (url) video.src = url;
    else video.removeAttribute("src");
  }
  video.hidden = !url;
  $("v-empty").hidden = !!url;
  $("v-remove").hidden = !url;
  $("v-choose").disabled = $("v-remove").disabled = uploading;
  $("v-choose").textContent = uploading
    ? t("Uploading…", "上传中…")
    : url
      ? t("Replace video", "更换视频")
      : t("Choose video", "选择视频");
}

async function loadVideo() {
  const { data, error } = await sb.from("site_settings").select("value").eq("key", "hero_video").maybeSingle();
  if (error) $("v-msg").textContent = error.message;
  else heroVideo = data?.value ?? "";
  renderVideo();
}

$("v-choose").onclick = () => $("v-file").click();

$("v-file").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = ""; // so the same file can be picked again
  if (!file) return;
  const msg = $("v-msg");
  msg.textContent = "";
  const ext = { "video/mp4": "mp4", "video/webm": "webm" }[file.type];
  if (!ext) {
    msg.textContent = t("Please choose an MP4 or WebM video.", "请选择 MP4 或 WebM 视频。");
    return;
  }
  if (file.size > VIDEO_MAX_MB * 1024 * 1024) {
    msg.textContent = t(
      `That video is ${(file.size / 1048576).toFixed(1)} MB. The limit is ${VIDEO_MAX_MB} MB.`,
      `视频为 ${(file.size / 1048576).toFixed(1)} MB，上限为 ${VIDEO_MAX_MB} MB。`,
    );
    return;
  }
  uploading = true;
  renderVideo();
  const path = `hero-${crypto.randomUUID()}.${ext}`;
  const files = sb.storage.from(VIDEO_BUCKET);
  try {
    const up = await files.upload(path, file, { contentType: file.type, cacheControl: "31536000" });
    if (up.error) throw up.error;
    const saved = await sb
      .from("site_settings")
      .upsert({ key: "hero_video", value: path, updated_at: new Date().toISOString() });
    if (saved.error) {
      await files.remove([path]);
      throw saved.error;
    }
    // The old file is only removed once the new one is live
    if (heroVideo) await files.remove([heroVideo]);
    heroVideo = path;
    toast(t("Video is live on your website", "视频已在网站上线"));
  } catch (ex) {
    msg.textContent = t("Upload failed: ", "上传失败：") + (ex.message || ex);
  } finally {
    uploading = false;
    renderVideo();
  }
};

$("v-remove").onclick = async () => {
  const yes = await confirmAction(
    t("Remove the video from your website?", "从网站上删除视频？"),
    t("Remove", "删除"),
  );
  if (!yes) return;
  const { error } = await sb.from("site_settings").delete().eq("key", "hero_video");
  if (error) {
    $("v-msg").textContent = error.message;
    return;
  }
  await sb.storage.from(VIDEO_BUCKET).remove([heroVideo]);
  heroVideo = "";
  renderVideo();
  toast(t("Video removed", "视频已删除"));
};

window.addEventListener("beforeunload", (e) => {
  if (uploading) e.preventDefault();
});

// ---------- Opening hours ----------
// Monday first; null means closed
let week = [...Array(6).fill(["08:00", "20:00"]), null];

function renderHours() {
  const days = [
    ["Monday", "星期一"], ["Tuesday", "星期二"], ["Wednesday", "星期三"], ["Thursday", "星期四"],
    ["Friday", "星期五"], ["Saturday", "星期六"], ["Sunday", "星期日"],
  ];
  // Keep anything typed but not yet saved (e.g. when switching language)
  const typed = readHours();
  $("hours-rows").innerHTML = days
    .map(([en, zh], n) => {
      const row = typed?.[n] ?? { open: !!week[n], from: week[n]?.[0] ?? "08:00", to: week[n]?.[1] ?? "20:00" };
      const day = t(en, zh);
      return `<div class="hours-row">
        <strong>${day}</strong>
        <label class="switch"><input type="checkbox" role="switch" ${row.open ? "checked" : ""} aria-label="${day} ${t("open", "营业")}"><span class="track" aria-hidden="true"></span><span>${t("Open", "营业")}</span></label>
        <input type="time" value="${esc(row.from)}" aria-label="${day} ${t("opens", "开门时间")}">
        <input type="time" value="${esc(row.to)}" aria-label="${day} ${t("closes", "关门时间")}">
      </div>`;
    })
    .join("");
  syncHours();
}

function readHours() {
  const rows = [...$("hours-rows").children];
  if (!rows.length) return null;
  return rows.map((row) => {
    const [open, from, to] = row.querySelectorAll("input");
    return { open: open.checked, from: from.value, to: to.value };
  });
}

// Times can't be edited on a closed day
function syncHours() {
  [...$("hours-rows").children].forEach((row) => {
    const [open, ...times] = row.querySelectorAll("input");
    times.forEach((input) => (input.disabled = !open.checked));
  });
}

async function loadHours() {
  const { data, error } = await sb.from("site_settings").select("value").eq("key", "opening_hours").maybeSingle();
  if (error) $("hours-msg").textContent = error.message;
  else if (data?.value) week = JSON.parse(data.value);
  $("hours-rows").innerHTML = "";
  renderHours();
}

$("hours-form").addEventListener("change", syncHours);
$("hours-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = $("hours-msg");
  msg.textContent = "";
  const rows = readHours();
  if (rows.some((r) => r.open && (!r.from || !r.to || r.to <= r.from))) {
    msg.textContent = t(
      "Each open day needs an opening time and a later closing time.",
      "营业日需要填写开门时间，且关门时间要更晚。",
    );
    return;
  }
  const next = rows.map((r) => (r.open ? [r.from, r.to] : null));
  $("hours-save").disabled = true;
  const { error } = await sb
    .from("site_settings")
    .upsert({ key: "opening_hours", value: JSON.stringify(next), updated_at: new Date().toISOString() });
  $("hours-save").disabled = false;
  if (error) {
    msg.textContent = t("Save failed: ", "保存失败：") + error.message;
    return;
  }
  week = next;
  toast(t("Opening hours saved", "营业时间已保存"));
});

// ---------- Data ----------
async function loadItems() {
  if (!items.length) $("status").textContent = t("Loading…", "加载中…");
  await queue;
  const before = writes;
  const { data, error } = await sb
    .from("menu_items")
    .select("*")
    .order("category")
    .order("sort_order");
  if (error) {
    $("status").textContent = "Error: " + error.message;
    return;
  }
  // Something was saved while we were reading: read again
  if (writes !== before) return loadItems();
  items = data;
  render();
}

function categoriesInOrder() {
  const found = [...new Set(items.map((i) => i.category))];
  const known = DEFAULT_CATEGORIES.filter((c) => found.includes(c));
  return [...known, ...found.filter((c) => !DEFAULT_CATEGORIES.includes(c))];
}

function priceLabel(i) {
  if (i.drink_prices)
    return i.drink_prices
      .map((p) => (p === null ? "–" : Number(p).toFixed(2)))
      .join(" / ");
  if (i.price_text) return i.price_text;
  return i.price === null ? "" : "RM " + Number(i.price).toFixed(2);
}

const pendingDeletes = new Map(); // id -> { timer, commit, close }
const visible = () => items.filter((i) => !pendingDeletes.has(i.id));
const groupOf = (category) =>
  visible()
    .filter((i) => i.category === category)
    .sort((a, b) => a.sort_order - b.sort_order);
// Reordering only makes sense when the whole category is on screen
const canReorder = () => !$("search").value.trim() && $("filter").value === "all";

const SIGNATURE_LIMIT = 3;
const signatureFull = (except) =>
  visible().filter((i) => i.is_signature && i.id !== except?.id).length >= SIGNATURE_LIMIT;
const signatureMessage = () =>
  t(
    "Only 3 signatures can be shown. Turn one off first.",
    "最多只能设置 3 个招牌菜，请先取消一个。",
  );

function switchHtml(item, field, label, disabled) {
  return `<label class="switch"${disabled ? ` title="${t("Add a photo first", "请先添加图片")}"` : ""}>
    <input type="checkbox" role="switch" data-field="${field}" ${item[field] ? "checked" : ""} ${disabled ? "disabled" : ""}>
    <span class="track" aria-hidden="true"></span>
    <span>${label}</span>
  </label>`;
}

function itemHtml(i, idx, count, reorder) {
  const name = lang === "zh" ? i.name_zh || i.name_en : i.name_en;
  const grip = t("Drag to reorder", "拖动排序");
  return `<li class="item${i.is_available ? "" : " off"}" data-id="${esc(i.id)}">
    ${reorder ? `<span class="grip" title="${grip}" aria-hidden="true">⠿</span>` : ""}
    ${
      i.image_path
        ? `<img class="thumb" src="${esc(photoUrl(i.image_path))}" alt="" loading="lazy" draggable="false">`
        : `<span class="thumb empty">—</span>`
    }
    <div class="info">
      <strong>${esc(name)}${i.tag ? `<span class="tag">${esc(i.tag)}</span>` : ""}</strong>
      <span>${esc(priceLabel(i))}</span>
    </div>
    <div class="switches">
      ${switchHtml(i, "is_available", t("Shown", "显示"))}
      ${switchHtml(i, "is_showcase", t("Showcase", "展示"), !i.image_path)}
      ${switchHtml(i, "is_signature", t("★ Signature", "★ 招牌"))}
    </div>
    <div class="order">${
      reorder
        ? `<button type="button" data-act="up" ${idx === 0 ? "disabled" : ""} aria-label="${t("Move up", "上移")}">▲</button><button type="button" data-act="down" ${idx === count - 1 ? "disabled" : ""} aria-label="${t("Move down", "下移")}">▼</button>`
        : ""
    }</div>
    <div class="actions">
      <button type="button" class="btn ghost small" data-act="edit">${t("Edit", "编辑")}</button>
      <button type="button" class="btn danger small" data-act="del">${t("Delete", "删除")}</button>
    </div>
  </li>`;
}

const rowEl = (id) => $("rows").querySelector(`.item[data-id="${CSS.escape(String(id))}"]`);

// Slide a row from where it was to where it is now
function slide(el, dy) {
  const spring = Fluid.spring({
    response: 0.4,
    precision: 0.5,
    onUpdate: (y) => (el.style.transform = y ? `translateY(${y}px)` : ""),
  });
  el.slide = spring;
  spring.jump(dy);
  spring.to(0);
}

let drag = null;

function render() {
  if (drag) return; // redrawn when the drag ends
  const q = $("search").value.trim().toLowerCase();
  const match = (i) =>
    !q ||
    [i.name_en, i.name_zh, i.category, i.tag].some((v) =>
      (v || "").toLowerCase().includes(q),
    );
  const f = $("filter").value;
  const byFilter = (i) =>
    f === "all" ||
    (f === "showcase" && i.is_showcase) ||
    (f === "signature" && i.is_signature) ||
    (f === "noshowcase" && !i.is_showcase) ||
    (f === "photo" && i.image_path) ||
    (f === "hidden" && !i.is_available);

  const reorder = canReorder();
  // Where each row is right now, so it can slide from there
  const before = new Map(
    [...$("rows").querySelectorAll(".item")].map((el) => [el.dataset.id, el.getBoundingClientRect().top]),
  );
  const focused = document.activeElement?.closest?.("#rows .item");
  const focus = focused && {
    id: focused.dataset.id,
    selector: document.activeElement.dataset.act
      ? `[data-act="${document.activeElement.dataset.act}"]`
      : `[data-field="${document.activeElement.dataset.field}"]`,
  };

  let count = 0;
  const html = categoriesInOrder()
    .map((c) => {
      const group = groupOf(c);
      const shown = group.filter((i) => match(i) && byFilter(i));
      if (!shown.length) return "";
      count += shown.length;
      return `<section>
        <h3>${esc(c)} <span>${shown.length}</span></h3>
        <ul class="group">${shown
          .map((i) => itemHtml(i, group.indexOf(i), group.length, reorder))
          .join("")}</ul>
      </section>`;
    })
    .join("");

  const total = visible().length;
  $("status").textContent =
    t(`${count} of ${total} items`, `共 ${total} 项，显示 ${count} 项`) +
    (reorder ? "" : t(" · Clear search and filter to reorder", " · 清除搜索和筛选后可排序"));
  $("rows").innerHTML = html || `<p class="muted empty-note">${t("No items found.", "没有找到。")}</p>`;

  $("rows")
    .querySelectorAll(".item")
    .forEach((el) => {
      if (!before.has(el.dataset.id)) return;
      const dy = before.get(el.dataset.id) - el.getBoundingClientRect().top;
      if (Math.abs(dy) > 1) slide(el, dy);
    });
  if (focus) {
    const el = rowEl(focus.id);
    const target = el?.querySelector(`${focus.selector}:not(:disabled)`) || el?.querySelector("button:not(:disabled)");
    target?.focus({ preventScroll: true });
  }
}

$("search").addEventListener("input", render);
$("filter").addEventListener("change", render);

const findItem = (el) => items.find((i) => String(i.id) === el.closest(".item")?.dataset.id);

$("rows").addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const item = findItem(b);
  if (!item) return;
  if (b.dataset.act === "edit") openDialog(item, b);
  if (b.dataset.act === "del") deleteItem(item);
  if (b.dataset.act === "up") move(item, -1);
  if (b.dataset.act === "down") move(item, 1);
});

// Switches change at once, then save; a failed save puts them back
$("rows").addEventListener("change", async (e) => {
  const input = e.target;
  const field = input.dataset.field;
  const item = field && findItem(input);
  if (!item) return;
  const value = input.checked;
  if (field === "is_signature" && value && signatureFull(item)) {
    input.checked = false;
    toast(signatureMessage(), { error: true });
    return;
  }
  const previous = item[field];
  item[field] = value;
  if ($("filter").value === "all") input.closest(".item").classList.toggle("off", !item.is_available);
  else render();

  const { error } = await write(() =>
    sb.from("menu_items").update({ [field]: value }).eq("id", item.id),
  );
  if (error) {
    toast(t("Couldn't save: ", "保存失败：") + error.message, { error: true });
    if (item[field] === value) item[field] = previous;
    render();
    loadItems();
  }
});

// ---------- Reorder ----------
function move(item, dir) {
  const group = groupOf(item.category);
  const idx = group.indexOf(item);
  if (!group[idx + dir]) return;
  group.splice(idx, 1);
  group.splice(idx + dir, 0, item);
  saveOrder(group);
}

// Re-number the whole group so equal/odd sort_order values can't break ordering
async function saveOrder(group) {
  const updates = group
    .map((g, n) => ({ g, order: n + 1 }))
    .filter(({ g, order }) => g.sort_order !== order);
  updates.forEach(({ g, order }) => (g.sort_order = order));
  render();
  if (!updates.length) return;
  const { error } = await write(async () => {
    const results = await Promise.all(
      updates.map(({ g, order }) =>
        sb.from("menu_items").update({ sort_order: order }).eq("id", g.id),
      ),
    );
    return { error: results.find((r) => r.error)?.error };
  });
  if (error) {
    toast(t("Couldn't save the order: ", "顺序保存失败：") + error.message, { error: true });
    loadItems();
  }
}

$("rows").addEventListener("pointerdown", (e) => {
  const grip = e.target.closest(".grip");
  if (!grip || e.button !== 0 || !e.isPrimary) return;
  e.preventDefault();
  if (drag) {
    drag.finish(); // grabbed again while the last one was settling
    return;
  }

  const el = grip.closest(".item");
  const list = el.parentElement;
  const rows = [...list.children];
  rows.forEach((r) => {
    r.slide?.jump(0);
    r.slide = null;
  });
  const tops = rows.map((r) => r.offsetTop);
  const heights = rows.map((r) => r.offsetHeight);
  const from = rows.indexOf(el);
  const startY = e.clientY + window.scrollY;
  const velocity = Fluid.tracker();
  let to = from;
  let y = 0;
  let pointerY = e.clientY;
  let lifted = false;
  let released = false;
  let frame = 0;

  const others = rows.map((r) =>
    r === el
      ? null
      : Fluid.spring({
          response: 0.3,
          precision: 0.5,
          onUpdate: (v) => (r.style.transform = v ? `translateY(${v}px)` : ""),
        }),
  );
  const own = Fluid.spring({
    response: 0.3,
    precision: 0.5,
    onUpdate: (v) => (el.style.transform = v ? `translateY(${v}px)` : ""),
  });

  function update() {
    if (!lifted) return;
    const raw = pointerY + window.scrollY - startY;
    const min = tops[0] - tops[from];
    const max = tops.at(-1) + heights.at(-1) - tops[from] - heights[from];
    y = raw;
    if (raw < min) y = min + Fluid.rubberband(raw - min, 200);
    if (raw > max) y = max + Fluid.rubberband(raw - max, 200);
    own.jump(y);

    // The new slot: how far our leading edge has passed the other rows' middles
    const top = tops[from] + y;
    const bottom = top + heights[from];
    const next = rows.filter((r, n) => {
      if (n === from) return false;
      const middle = tops[n] + heights[n] / 2;
      return n < from ? middle < top : middle < bottom;
    }).length;
    if (next === to) return;
    to = next;
    others.forEach((s, n) => {
      if (!s) return;
      let shift = 0;
      if (n > from && n <= to) shift = -heights[from];
      if (n < from && n >= to) shift = heights[from];
      s.to(shift);
    });
  }

  // Scroll the page when the row is held near the top or bottom edge
  function autoScroll() {
    const edge = 90;
    const speed =
      pointerY < edge ? pointerY - edge : pointerY > innerHeight - edge ? pointerY - (innerHeight - edge) : 0;
    if (lifted && speed) {
      window.scrollBy(0, speed / 6);
      update();
    }
    frame = requestAnimationFrame(autoScroll);
  }

  function onMove(ev) {
    if (ev.pointerId !== e.pointerId) return;
    pointerY = ev.clientY;
    velocity.add(ev.clientY);
    if (!lifted && Math.abs(ev.clientY + window.scrollY - startY) > 4) {
      lifted = true;
      el.classList.add("dragging");
    }
    update();
  }

  function detach() {
    cancelAnimationFrame(frame);
    grip.removeEventListener("pointermove", onMove);
    grip.removeEventListener("pointerup", onUp);
    grip.removeEventListener("pointercancel", onCancel);
    grip.removeEventListener("lostpointercapture", onCancel);
    document.removeEventListener("keydown", onKey);
  }

  function finish() {
    if (drag?.finish !== finish) return;
    drag = null;
    detach();
    others.forEach((s) => s?.jump(0));
    own.jump(0);
    el.classList.remove("dragging");
    const group = rows.map((r) => findItem(r)).filter(Boolean);
    if (to !== from) {
      const [moved] = group.splice(from, 1);
      group.splice(to, 0, moved);
      list.insertBefore(el, rows[to > from ? to + 1 : to] || null);
    }
    saveOrder(group);
  }

  // Settle into the slot, carrying the finger's speed
  function release(speed) {
    if (released) return;
    released = true;
    detach();
    let slot = 0;
    if (to > from) for (let n = from + 1; n <= to; n++) slot += heights[n];
    if (to < from) for (let n = to; n < from; n++) slot -= heights[n];
    if (lifted) own.to(slot, { velocity: speed, onRest: finish });
    else finish();
  }

  function onUp() {
    release(velocity.velocity());
  }
  function onCancel() {
    if (released) return;
    to = from;
    others.forEach((s) => s?.to(0));
    release(0);
  }
  function onKey(ev) {
    if (ev.key === "Escape") onCancel();
  }

  drag = { finish };
  grip.setPointerCapture(e.pointerId);
  grip.addEventListener("pointermove", onMove);
  grip.addEventListener("pointerup", onUp);
  grip.addEventListener("pointercancel", onCancel);
  grip.addEventListener("lostpointercapture", onCancel);
  document.addEventListener("keydown", onKey);
  frame = requestAnimationFrame(autoScroll);
});

// ---------- Delete (with a few seconds to undo) ----------
function deleteItem(item) {
  const name = lang === "zh" ? item.name_zh || item.name_en : item.name_en;
  const entry = {};
  entry.commit = () => {
    if (entry.running) return entry.running;
    clearTimeout(entry.timer);
    entry.close();
    entry.running = (async () => {
      const { error } = await write(() => sb.from("menu_items").delete().eq("id", item.id));
      if (error) {
        toast(t("Couldn't delete: ", "删除失败：") + error.message, { error: true });
      } else {
        items = items.filter((i) => i.id !== item.id);
        await removeStored(item.image_path);
      }
      pendingDeletes.delete(item.id);
      render();
    })();
    return entry.running;
  };
  pendingDeletes.set(item.id, entry);
  entry.close = toast(t(`Deleted “${name}”`, `已删除「${name}」`), {
    action: t("Undo", "撤销"),
    duration: 6000,
    onAction: () => {
      if (entry.running) return;
      clearTimeout(entry.timer);
      pendingDeletes.delete(item.id);
      render();
      flash(item.id);
    },
  });
  entry.timer = setTimeout(entry.commit, 6000);
  render();
}

const flushDeletes = () => Promise.all([...pendingDeletes.values()].map((d) => d.commit()));

// Leaving now would cancel a delete that is still waiting
window.addEventListener("beforeunload", (e) => {
  if (pendingDeletes.size) e.preventDefault();
});

function flash(id) {
  const el = rowEl(id);
  if (!el) return;
  el.classList.add("flash");
  el.scrollIntoView({ block: "nearest", behavior: Fluid.reduced ? "auto" : "smooth" });
  setTimeout(() => el.classList.remove("flash"), 1600);
}

// ---------- Dialog ----------
const dlg = $("dlg");
const ptypeEls = () => [...document.querySelectorAll('input[name="ptype"]')];
const ptype = () => ptypeEls().find((r) => r.checked).value;

function setPtype(v) {
  ptypeEls().forEach((r) => (r.checked = r.value === v));
  $("p-single").hidden = v !== "single";
  $("p-text").hidden = v !== "text";
  $("p-drink").hidden = v !== "drink";
}
ptypeEls().forEach((r) => (r.onchange = () => setPtype(r.value)));
$("f-cat").addEventListener("change", () => {
  if (!editing && $("f-cat").value.trim().toLowerCase() === "drinks") setPtype("drink");
});

function showPreview(src) {
  $("f-preview").hidden = !src;
  if (src) $("f-preview").src = src;
  $("f-rmphoto").hidden = !src;
  // Showcase needs a photo
  $("f-showcase").disabled = !src;
  if (!src) $("f-showcase").checked = false;
}

// ---------- Sheet motion ----------
const phone = window.matchMedia("(max-width: 640px)");
let session = 0; // changes each time the sheet opens
let closing = false;
let saving = false;
let initialForm = "";

// progress: 0 = closed, 1 = open
const sheet = Fluid.spring({
  response: 0.3,
  precision: 0.002,
  onUpdate: (p) => {
    if (Fluid.reduced) {
      dlg.style.transform = "";
      dlg.style.opacity = p;
    } else if (phone.matches) {
      dlg.style.transform = `translateY(${(1 - p) * dlg.offsetHeight}px)`;
      dlg.style.opacity = 1;
    } else {
      dlg.style.transform = `scale(${0.92 + 0.08 * p})`;
      dlg.style.opacity = Math.max(0, Math.min(1, p));
    }
  },
});

function showSheet(source) {
  closing = false;
  if (!dlg.open) {
    dlg.style.transform = "";
    dlg.style.transformOrigin = "";
    dlg.showModal();
    // Grow out of the button that opened it
    if (source && !phone.matches) {
      const from = source.getBoundingClientRect();
      const to = dlg.getBoundingClientRect();
      dlg.style.transformOrigin = `${from.left + from.width / 2 - to.left}px ${from.top + from.height / 2 - to.top}px`;
    }
    dlg.scrollTop = 0;
    sheet.jump(0);
  }
  dlg.classList.add("open");
  sheet.to(1);
}

function hideSheet(velocity) {
  closing = true;
  dlg.classList.remove("open");
  sheet.to(0, {
    velocity,
    onRest: () => {
      closing = false;
      dlg.close();
    },
  });
}

const snapshot = () =>
  JSON.stringify([
    [...$("form").querySelectorAll("input:not([type=file])")].map((el) =>
      el.type === "checkbox" || el.type === "radio" ? el.checked : el.value,
    ),
    !!pendingFile,
    removePhoto,
  ]);

// Close, but never throw away typing without asking
async function requestClose(velocity) {
  if (closing || $("confirm").open) return;
  if (saving) return sheet.to(1);
  if (snapshot() !== initialForm) {
    sheet.to(1);
    const discard = await confirmAction(
      t("Discard your changes?", "放弃未保存的更改？"),
      t("Discard", "放弃"),
      t("Keep editing", "继续编辑"),
    );
    if (!discard) return;
  }
  hideSheet(velocity);
}

dlg.addEventListener("cancel", (e) => {
  e.preventDefault();
  requestClose();
});
// A click on the dimmed area (outside the sheet's box) closes it
dlg.addEventListener("pointerdown", (e) => {
  if (e.target !== dlg) return;
  const r = dlg.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) requestClose();
});

// Phone: drag the top of the sheet down to dismiss
const head = dlg.querySelector(".sheet-head");
head.addEventListener("pointerdown", (e) => {
  if (!phone.matches || !e.isPrimary || saving) return;
  const grab = e.clientY;
  const height = dlg.offsetHeight;
  const start = (1 - sheet.value) * height; // may still be moving
  const velocity = Fluid.tracker();
  let offset = start;
  closing = false;
  dlg.classList.add("open");
  sheet.jump(sheet.value);
  head.setPointerCapture(e.pointerId);

  const onMove = (ev) => {
    offset = start + ev.clientY - grab;
    if (offset < 0) offset = Fluid.rubberband(offset, height);
    velocity.add(ev.clientY);
    sheet.jump(1 - offset / height);
  };
  const onEnd = (ev) => {
    head.removeEventListener("pointermove", onMove);
    head.removeEventListener("pointerup", onEnd);
    head.removeEventListener("pointercancel", onEnd);
    const speed = ev.type === "pointerup" ? velocity.velocity() : 0;
    // Decide from where the flick is heading, not where it was let go
    if (offset + Fluid.project(speed, 0.99) > height / 2) requestClose(-speed / height);
    else sheet.to(1, { velocity: -speed / height });
  };
  head.addEventListener("pointermove", onMove);
  head.addEventListener("pointerup", onEnd);
  head.addEventListener("pointercancel", onEnd);
});

function openDialog(item = null, source = null) {
  session++;
  editing = item;
  pendingFile = null;
  removePhoto = false;
  $("form-err").textContent = "";
  $("dlg-title").textContent = item ? t("Edit item", "编辑菜品") : t("Add item", "新增菜品");
  $("cat-list").innerHTML = [
    ...new Set([...DEFAULT_CATEGORIES, ...items.map((i) => i.category)]),
  ]
    .map((c) => `<option value="${esc(c)}">`)
    .join("");

  $("f-cat").value = item?.category ?? "";
  $("f-en").value = item?.name_en ?? "";
  $("f-zh").value = item?.name_zh ?? "";
  $("f-tag").value = item?.tag ?? "";
  $("f-avail").checked = item?.is_available ?? true;
  $("f-showcase").checked = item?.is_showcase ?? false;
  $("f-signature").checked = item?.is_signature ?? false;
  $("f-price").value = item?.price ?? "";
  $("f-ptext").value = item?.price_text ?? "";
  const d = item?.drink_prices ?? [null, null, null, null];
  document.querySelectorAll(".f-d").forEach((el, n) => (el.value = d[n] ?? ""));
  setPtype(item?.drink_prices ? "drink" : item?.price_text ? "text" : "single");
  $("f-file").value = "";
  const wasShowcase = item?.is_showcase ?? false;
  showPreview(item?.image_path ? photoUrl(item.image_path) : "");
  $("f-showcase").checked = wasShowcase && !!item?.image_path;
  $("form").querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
  initialForm = snapshot();
  showSheet(source);
}

$("btn-add").onclick = (e) => openDialog(null, e.currentTarget);
$("btn-cancel").onclick = () => requestClose();
$("form").addEventListener("input", (e) => e.target.removeAttribute("aria-invalid"));

$("f-file").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const opened = session;
  try {
    const blob = await compress(file);
    if (opened !== session) return; // a different item is open now
    pendingFile = blob;
    removePhoto = false;
    showPreview(URL.createObjectURL(pendingFile));
  } catch {
    $("form-err").textContent = t("Could not read that image.", "无法读取此图片。");
  }
};
$("f-rmphoto").onclick = () => {
  pendingFile = null;
  removePhoto = true;
  $("f-file").value = "";
  showPreview("");
};

// Resize to max 1000px and convert to WebP so uploads stay small
function compress(file, max = 1000) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? resolve(b) : reject()), "image/webp", 0.82);
    };
    img.onerror = reject;
    img.src = url;
  });
}

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (saving || closing) return;
  const err = $("form-err");
  err.textContent = "";
  const invalid = (field, message) => {
    err.textContent = message;
    field.setAttribute("aria-invalid", "true");
    field.focus();
  };

  const category = $("f-cat").value.trim();
  const name_en = $("f-en").value.trim();
  if (!category || !name_en) {
    return invalid(
      $(category ? "f-en" : "f-cat"),
      t("Category and English name are required.", "分类和英文名称必填。"),
    );
  }

  const row = {
    category,
    name_en,
    name_zh: $("f-zh").value.trim(),
    tag: $("f-tag").value.trim() || null,
    is_available: $("f-avail").checked,
    is_showcase: $("f-showcase").checked && !$("f-showcase").disabled,
    is_signature: $("f-signature").checked,
    price: null,
    price_text: null,
    drink_prices: null,
  };
  if (row.is_signature && signatureFull(editing)) {
    return invalid($("f-signature"), signatureMessage());
  }
  const type = ptype();
  if (type === "single") {
    const v = $("f-price").value;
    if (v === "" || Number(v) < 0) {
      return invalid($("f-price"), t("Enter a price.", "请输入价格。"));
    }
    row.price = Number(v);
  } else if (type === "text") {
    row.price_text = $("f-ptext").value.trim();
    if (!row.price_text) {
      return invalid($("f-ptext"), t("Enter the price text.", "请输入价格文字。"));
    }
  } else {
    row.drink_prices = [...document.querySelectorAll(".f-d")].map((el) =>
      el.value === "" ? null : Number(el.value),
    );
    if (row.drink_prices.every((p) => p === null)) {
      return invalid(
        document.querySelector(".f-d"),
        t("Enter at least one drink price.", "请至少输入一个价格。"),
      );
    }
  }

  saving = true;
  $("btn-save").disabled = true;
  $("btn-save").textContent = t("Saving…", "保存中…");
  try {
    // New items go to the end of their category
    if (!editing || editing.category !== category) {
      const inCat = items.filter((i) => i.category === category);
      row.sort_order = inCat.length ? Math.max(...inCat.map((i) => i.sort_order)) + 1 : 1;
    }

    // Photo
    const oldPath = editing?.image_path ?? null;
    if (pendingFile) {
      const path = `items/${crypto.randomUUID()}.webp`;
      const up = await sb.storage
        .from(BUCKET)
        .upload(path, pendingFile, { contentType: "image/webp" });
      if (up.error) throw up.error;
      row.image_path = path;
    } else if (removePhoto) {
      row.image_path = null;
    }

    const res = await write(() =>
      (editing
        ? sb.from("menu_items").update(row).eq("id", editing.id)
        : sb.from("menu_items").insert(row)
      )
        .select("id")
        .single(),
    );
    if (res.error) throw res.error;

    if (oldPath && (pendingFile || removePhoto)) await removeStored(oldPath);

    hideSheet();
    await loadItems();
    toast(t("Saved", "已保存"));
    flash(res.data.id);
  } catch (ex) {
    err.textContent = t("Save failed: ", "保存失败：") + (ex.message || ex);
  } finally {
    saving = false;
    $("btn-save").disabled = false;
    $("btn-save").textContent = t("Save", "保存");
  }
});

applyLang();
sb.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_IN" && $("app").hidden) init();
});
init();
