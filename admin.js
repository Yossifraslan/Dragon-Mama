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
  document.querySelectorAll("[data-lang]").forEach((b) => {
    b.setAttribute("aria-pressed", b.dataset.lang === lang);
  });
  if (!$("app").hidden) {
    render();
    renderUsers();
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
  showPage(location.hash === "#users" ? "users" : "menu");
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
  await sb.auth.signOut();
  location.reload();
};

// ---------- Navigation ----------
function showPage(name) {
  $("page-menu").hidden = name !== "menu";
  $("page-users").hidden = name !== "users";
  document.querySelectorAll(".nav").forEach((b) => {
    if (b.dataset.page === name) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  history.replaceState(null, "", name === "users" ? "#users" : location.pathname);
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
      return `<tr>
        <td>${esc(u.email)}${you ? `<span class="badge">${t("You", "你")}</span>` : ""}</td>
        <td>${fmt(u.created_at)}</td>
        <td>${esc(u.added_by || "—")}</td>
        <td>${you ? "" : `<button class="btn danger small" data-email="${esc(u.email)}">${t("Remove", "移除")}</button>`}</td>
      </tr>`;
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
  loadUsers();
});

$("user-rows").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-email]");
  if (!b) return;
  const email = b.dataset.email;
  if (!confirm(t(`Remove ${email}? They will no longer be able to sign in.`, `确定移除 ${email}？移除后将无法登录。`))) return;
  const { error } = await sb.from("admins").delete().eq("email", email);
  if (error) $("user-err").textContent = error.message;
  loadUsers();
});

// ---------- Data ----------
async function loadItems() {
  $("status").textContent = t("Loading…", "加载中…");
  const { data, error } = await sb
    .from("menu_items")
    .select("*")
    .order("category")
    .order("sort_order");
  if (error) {
    $("status").textContent = "Error: " + error.message;
    return;
  }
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

function render() {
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
    (f === "noshowcase" && !i.is_showcase) ||
    (f === "photo" && i.image_path) ||
    (f === "hidden" && !i.is_available);
  const cats = categoriesInOrder();
  const sorted = cats.flatMap((c) =>
    items.filter((i) => i.category === c).sort((a, b) => a.sort_order - b.sort_order),
  );
  const shown = sorted.filter((i) => match(i) && byFilter(i));
  $("status").textContent = t(`${shown.length} of ${items.length} items`, `共 ${items.length} 项，显示 ${shown.length} 项`);

  $("rows").innerHTML =
    shown
      .map((i) => {
        const group = sorted.filter((x) => x.category === i.category);
        const idx = group.findIndex((x) => x.id === i.id);
        return `<tr class="${i.is_available ? "" : "hidden-item"}">
        <td>${
          i.image_path
            ? `<img class="thumb" src="${esc(photoUrl(i.image_path))}" alt="" loading="lazy">`
            : `<span class="thumb empty">—</span>`
        }</td>
        <td class="name"><strong>${esc(lang === "zh" ? i.name_zh || i.name_en : i.name_en)}${i.tag ? `<span class="tag">${esc(i.tag)}</span>` : ""}</strong></td>
        <td>${esc(i.category)}</td>
        <td>${esc(priceLabel(i))}</td>
        <td><input type="checkbox" data-act="toggle" data-id="${i.id}" ${i.is_available ? "checked" : ""} aria-label="Shown on website"></td>
        <td><input type="checkbox" data-act="showcase" data-id="${i.id}" ${i.is_showcase ? "checked" : ""} ${i.image_path ? "" : `disabled title="${t("Add a photo first", "请先添加图片")}"`} aria-label="${t("Feature in showcase", "加入展示")}"></td>
        <td class="order">
          <button data-act="up" data-id="${i.id}" ${idx === 0 ? "disabled" : ""} aria-label="Move up">▲</button>
          <button data-act="down" data-id="${i.id}" ${idx === group.length - 1 ? "disabled" : ""} aria-label="Move down">▼</button>
        </td>
        <td class="actions">
          <button class="btn ghost small" data-act="edit" data-id="${i.id}">${t("Edit", "编辑")}</button>
          <button class="btn danger small" data-act="del" data-id="${i.id}">${t("Delete", "删除")}</button>
        </td>
      </tr>`;
      })
      .join("") ||
    `<tr><td colspan="8" class="muted">${t("No items found.", "没有找到。")}</td></tr>`;
}

$("search").addEventListener("input", render);
$("filter").addEventListener("change", render);

$("rows").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act]");
  if (!b || b.type === "checkbox") return;
  const item = items.find((i) => i.id === b.dataset.id);
  if (b.dataset.act === "edit") openDialog(item);
  if (b.dataset.act === "del") deleteItem(item);
  if (b.dataset.act === "up") move(item, -1);
  if (b.dataset.act === "down") move(item, 1);
});
$("rows").addEventListener("change", async (e) => {
  const act = e.target.dataset.act;
  if (act !== "toggle" && act !== "showcase") return;
  const field = act === "toggle" ? "is_available" : "is_showcase";
  const item = items.find((i) => i.id === e.target.dataset.id);
  const { error } = await sb
    .from("menu_items")
    .update({ [field]: e.target.checked })
    .eq("id", item.id);
  if (error) {
    alert(error.message);
    e.target.checked = !e.target.checked;
  } else item[field] = e.target.checked;
  render();
});

async function move(item, dir) {
  const group = items
    .filter((i) => i.category === item.category)
    .sort((a, b) => a.sort_order - b.sort_order);
  const idx = group.findIndex((i) => i.id === item.id);
  const other = group[idx + dir];
  if (!other) return;
  // Re-number the whole group so equal/odd sort_order values can't break ordering
  group.splice(idx, 1);
  group.splice(idx + dir, 0, item);
  const updates = group
    .map((g, n) => ({ g, order: n + 1 }))
    .filter(({ g, order }) => g.sort_order !== order);
  const results = await Promise.all(
    updates.map(({ g, order }) =>
      sb.from("menu_items").update({ sort_order: order }).eq("id", g.id),
    ),
  );
  const failed = results.find((r) => r.error);
  if (failed) alert(failed.error.message);
  loadItems();
}

async function deleteItem(item) {
  if (
    !confirm(
      t(
        `Delete "${item.name_en}"? This cannot be undone.`,
        `确定删除「${item.name_zh || item.name_en}」？此操作无法撤销。`,
      ),
    )
  )
    return;
  const { error } = await sb.from("menu_items").delete().eq("id", item.id);
  if (error) return alert(error.message);
  await removeStored(item.image_path);
  loadItems();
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

function openDialog(item = null) {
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
  $("f-price").value = item?.price ?? "";
  $("f-ptext").value = item?.price_text ?? "";
  const d = item?.drink_prices ?? [null, null, null, null];
  document.querySelectorAll(".f-d").forEach((el, n) => (el.value = d[n] ?? ""));
  setPtype(item?.drink_prices ? "drink" : item?.price_text ? "text" : "single");
  $("f-file").value = "";
  const wasShowcase = item?.is_showcase ?? false;
  showPreview(item?.image_path ? photoUrl(item.image_path) : "");
  $("f-showcase").checked = wasShowcase && !!item?.image_path;
  dlg.showModal();
}

$("btn-add").onclick = () => openDialog();
$("btn-cancel").onclick = () => dlg.close();

$("f-file").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    pendingFile = await compress(file);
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
  const err = $("form-err");
  err.textContent = "";

  const category = $("f-cat").value.trim();
  const name_en = $("f-en").value.trim();
  if (!category || !name_en) {
    err.textContent = t("Category and English name are required.", "分类和英文名称必填。");
    return;
  }

  const row = {
    category,
    name_en,
    name_zh: $("f-zh").value.trim(),
    tag: $("f-tag").value.trim() || null,
    is_available: $("f-avail").checked,
    is_showcase: $("f-showcase").checked && !$("f-showcase").disabled,
    price: null,
    price_text: null,
    drink_prices: null,
  };
  const type = ptype();
  if (type === "single") {
    const v = $("f-price").value;
    if (v === "" || Number(v) < 0) {
      err.textContent = t("Enter a price.", "请输入价格。");
      return;
    }
    row.price = Number(v);
  } else if (type === "text") {
    row.price_text = $("f-ptext").value.trim();
    if (!row.price_text) {
      err.textContent = t("Enter the price text.", "请输入价格文字。");
      return;
    }
  } else {
    row.drink_prices = [...document.querySelectorAll(".f-d")].map((el) =>
      el.value === "" ? null : Number(el.value),
    );
    if (row.drink_prices.every((p) => p === null)) {
      err.textContent = t("Enter at least one drink price.", "请至少输入一个价格。");
      return;
    }
  }

  $("btn-save").disabled = true;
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

    const res = editing
      ? await sb.from("menu_items").update(row).eq("id", editing.id)
      : await sb.from("menu_items").insert(row);
    if (res.error) throw res.error;

    if (oldPath && (pendingFile || removePhoto)) await removeStored(oldPath);

    dlg.close();
    loadItems();
  } catch (ex) {
    err.textContent = t("Save failed: ", "保存失败：") + (ex.message || ex);
  } finally {
    $("btn-save").disabled = false;
  }
});

applyLang();
sb.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_IN" && $("app").hidden) init();
});
init();
