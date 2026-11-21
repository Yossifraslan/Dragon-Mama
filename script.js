const M = {
  Rice: [
    ["Today's Special (Pork)", "今日特色饭(猪肉)", 16, "Signature"],
    ["Today's Special (Chicken)", "今日特色饭(鸡肉)", 13, "Signature"],
    ["Ginger and Scallion Chicken with Rice", "姜葱鸡片饭", 12],
    ["Tom Yam Chicken with Rice", "冬炎鸡片饭", 13],
    ["Kung Pao Chicken with Rice", "宫保鸡片饭", 12],
    ["Superior Soup Braised Rice with Chicken", "上汤鸡片烩饭", 12],
    ["Ginger and Scallion Pork with Rice", "姜葱肉片饭", 15],
    ["Chinese Black Pepper Pork with Rice", "黑椒肉片饭", 15],
    ["Kung Pao Pork with Rice", "宫保肉片饭", 15],
    ["Ma Lat Pork with Rice", "麻辣肉片饭", 16],
    ["Rice Fried Egg and Onion", "洋葱煎蛋饭", 11],
    ["Dragon Mama's Signature Fried Rice", "龙妈妈风味炒饭", 11, "Recommended"],
    ["Luncheon Chicken Meat Fried Rice", "鸡肉午餐肉炒饭", 11],
  ],
  Noodles: [
    ["Wine Noodles", "花雕米线", "RM 11 small / 12 big"],
    ["Yee Mee with Soup", "清汤伊面", "RM 9 / 10"],
    ["Pan Mee", "家乡板面", "RM 9 / 10"],
    ["Cantonese Mee Sua", "滑蛋炸面线", "RM 11"],
    ["Tom Yam Yee Mee", "冬炎伊面", "RM 10 / 11"],
    ["Ma Lat Pan Mee", "麻辣板面", "RM 10 / 11"],
    ["Mee Sua with Chicken Slice Soup", "鸡片米线", "RM 9 / 10"],
  ],
  Breakfast: [
    ["Breakfast", "西式早餐", 10.5],
    ["Half Boiled Egg (2 pcs)", "生熟蛋", 4.5],
    ["Toast (Planta Kaya)", "烤面包", 3.5],
    ["Hainanese Toast (Butter Kaya)", "海南面包", 4.5],
    ["Ham and Cheese", "火腿芝士面包", 7.9],
    ["Crispy Fries", "炸薯条", 6],
    ["Deep Fried Tempura Nugget (5 pcs)", "天妇罗炸鸡肉块", 6.9],
  ],
  Drinks: [
    ["Hainanese Coffee", "海南咖啡", [2.8, 3.5, 3.8, 4.2]],
    ["Hainanese Coffee O", "海南咖啡乌", [2.8, 3.5, 3.8, 4.2]],
    ["Hainanese Coffee C", "海南咖啡C", [2.8, 3.5, 3.8, 4.2]],
    ["Teh", "香滑奶茶", [2.8, 3.5, 3.8, 4.2]],
    ["Teh O", "红茶", [2.8, 3.5, 3.8, 4.2]],
    ["Teh C", "香滑奶茶C", [2.8, 3.5, 3.8, 4.2]],
    ["Cham", "鸳鸯奶茶", [2.8, 3.5, 3.8, 4.2]],
    ["Cham C", "鸳鸯奶茶C", [2.8, 3.5, 3.8, 4.2]],
    ["Roasted White Coffee", "炭烧白咖啡", [null, 3.8, 4.1, 4.3]],
    ["Milo", "美禄", [3.4, 3.7, 4.0, 4.4]],
    ["Chrysanthemum Tea", "菊花", [null, 3.0, 3.5, 3.8]],
    ["Winter Melon Luo Han Guo", "冬瓜罗汉果", [null, 3.5, 3.8, 4.0]],
    ["Premium Chinese Tea", "禄保茶", [null, 1.0, 1.0, 1.5]],
    ["Plain Water", "清水", [null, 0.6, 0.6, 1.0]],
    ["Mineral Water", "矿泉水", [null, 2.5, 2.5, 2.5]],
    ["Lemonade", "柠檬水", [null, 4.5, 4.8, 5.3]],
    ["Lemon Tea", "柠檬茶", [null, 4.5, 4.8, 5.3]],
    ["Honey Lemon", "蜂蜜柠檬", [null, 4.5, 4.8, 5.3]],
    ["Sprite Lemonade", "雪碧柠檬", [null, null, 9.9, 9.9]],
    ["Coke Lemonade", "柠檬可乐", [null, null, 9.9, 9.9]],
    ["Blue Pea Flower Honey Lemon", "兰花蜂蜜柠檬", [null, 9.9, 10.5, 10.9]],
    ["100 Plus / Coke", "100号/可乐", [null, null, 4.5, 4.5]],
  ],
};

const f = (v) => (typeof v === "number" ? "RM " + v.toFixed(2) : v);
const tabs = document.getElementById("tabs");
const list = document.getElementById("list");

function drinkRow(item) {
  const cells = item[2]
    .map(
      (p) =>
        `<span class="${p === null ? "none" : ""}">${p === null ? "-" : p.toFixed(2)}</span>`,
    )
    .join("");
  return `<div class="drink-row"><span class="drink-name"><strong>${item[0]}</strong><em>${item[1]}</em></span>${cells}</div>`;
}

function drinkColumn(rows) {
  return `<div class="drink-col">
    <div class="drink-head"><span></span><span>Small</span><span>Hot</span><span>Ice</span><span>T.Away</span></div>
    ${rows.map(drinkRow).join("")}
  </div>`;
}

function show(category) {
  [...tabs.children].forEach((b) =>
    b.setAttribute("aria-selected", b.textContent === category),
  );

  if (category === "Drinks") {
    const half = Math.ceil(M.Drinks.length / 2);
    list.innerHTML =
      drinkColumn(M.Drinks.slice(0, half)) +
      drinkColumn(M.Drinks.slice(half)) +
      `<p class="drink-note">Prices in RM. Small, Hot and Ice are dine-in prices; T.Away is take-away. A dash means not offered.</p>`;
    return;
  }

  list.innerHTML = M[category]
    .map(
      (item) => `
    <div class="item">
      <span>
        <strong>${item[0]}${item[3] ? `<span class="tag">${item[3]}</span>` : ""}</strong>
        <em>${item[1]}</em>
      </span>
      <b>${f(item[2])}</b>
    </div>`,
    )
    .join("");
}

// Build the category tabs
Object.keys(M).forEach((category) => {
  const btn = document.createElement("button");
  btn.textContent = category;
  btn.setAttribute("role", "tab");
  btn.onclick = () => show(category);
  tabs.appendChild(btn);
});
show("Rice");

// Guest count dropdown
const guestSelect = document.getElementById("g");
for (let i = 1; i <= 12; i++) {
  guestSelect.add(new Option(i + (i === 1 ? " guest" : " guests"), i));
}
guestSelect.value = 2;

// Don't allow booking a date in the past
document.getElementById("d").min = new Date().toISOString().slice(0, 10);

// Reservation form -> WhatsApp message
document.getElementById("rf").addEventListener("submit", (e) => {
  e.preventDefault();
  const val = (id) => document.getElementById(id).value.trim();
  const err = document.getElementById("e");

  if (!val("n") || !val("p") || !val("d") || !val("t")) {
    err.textContent = "Please fill in your name, phone, date and time.";
    return;
  }
  err.textContent = "";

  const message =
    `Hi Dragon Mama, I'd like to reserve a table.\n` +
    `Name: ${val("n")}\n` +
    `Phone: ${val("p")}\n` +
    `Date: ${val("d")}\n` +
    `Time: ${val("t")}\n` +
    `Guests: ${val("g")}` +
    (val("x") ? `\nNotes: ${val("x")}` : "");

  window.open(
    "https://wa.me/60163624260?text=" + encodeURIComponent(message),
    "_blank",
  );
});

// ===== Dish showcase =====
// To add a dish: add its photo to images.js, then add a line to DISHES.
(function () {
  const DISHES = [
    {
      img: IMAGES.signatureFriedRice,
      name: "Dragon Mama's Signature Fried Rice",
      zh: "龙妈妈风味炒饭",
      price: "RM 11.00",
      tag: "Recommended",
    },
    {
      img: IMAGES.riceFriedEgg,
      name: "Rice, Fried Egg and Onion",
      zh: "洋葱煎蛋饭",
      price: "RM 11.00",
    },
    {
      img: IMAGES.gingerScallionChicken,
      name: "Ginger & Scallion Chicken with Rice",
      zh: "姜葱鸡片饭",
      price: "RM 12.00",
    },
    { img: IMAGES.panMee, name: "Pan Mee", zh: "家乡板面", price: "RM 9 / 10" },
    {
      img: IMAGES.meeSuaSoup,
      name: "Mee Sua with Chicken Slice Soup",
      zh: "鸡片米线",
      price: "RM 9 / 10",
    },
    {
      img: IMAGES.westernBreakfast,
      name: "Breakfast",
      zh: "西式早餐",
      price: "RM 10.50",
    },
    {
      img: IMAGES.hamCheeseToast,
      name: "Ham and Cheese",
      zh: "火腿芝士面包",
      price: "RM 7.90",
    },
  ];

  const TILT_DEGREES = 20;
  const dishGrid = document.getElementById("dish-grid");
  const reduceMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;

  function buildCard(dish) {
    const scene = document.createElement("div");
    scene.className = "dish-scene";
    scene.innerHTML = `
      <div class="dish-card" tabindex="0" role="button" aria-pressed="false" aria-label="${dish.name}, tap to flip">
        <div class="dish-face dish-front">
          <img src="${dish.img}" alt="${dish.name}">
          ${dish.tag ? `<span class="tag">${dish.tag}</span>` : ""}
          <div class="dish-label">${dish.name}</div>
        </div>
        <div class="dish-face dish-back">
          <h3>${dish.name}</h3>
          <div class="dish-zh">${dish.zh}</div>
          <div class="dish-price">${dish.price}</div>
          <div class="dish-hint">Tap to flip back</div>
        </div>
      </div>`;
    return scene;
  }

  function setupCard(scene) {
    const card = scene.querySelector(".dish-card");
    let flipped = false;

    function toggle() {
      flipped = !flipped;
      card.classList.toggle("flipped", flipped);
      card.setAttribute("aria-pressed", String(flipped));
      card.style.transform = "";
    }

    // 3D tilt follows the pointer (mouse or finger) while the card is face-up
    scene.addEventListener("pointermove", (e) => {
      if (flipped || reduceMotion) return;
      const r = scene.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      card.style.transform = `rotateY(${x * TILT_DEGREES}deg) rotateX(${-y * TILT_DEGREES}deg)`;
    });
    scene.addEventListener("pointerleave", () => {
      if (!flipped) card.style.transform = "";
    });

    scene.addEventListener("click", toggle);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        toggle();
      }
    });
  }

  DISHES.forEach((dish) => {
    const scene = buildCard(dish);
    dishGrid.appendChild(scene);
    setupCard(scene);
  });
})();
