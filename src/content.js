/**
 * One builder per job. Each returns { images: string[], texts: { channel: text } }.
 * All numbers come from these templates; AI only writes the opening line.
 */
import { openingLine } from "./ai.js";
import { getPopular, getRecap } from "./api.js";
import { abbreviateNumber, numFormat } from "./number.js";
import { createImage } from "./html.js";

const SITE = "https://irancrypto.market";
const DARK = { fg: "#FFF", sub: "#DCDCDC", pill: "rgba(217,217,217,0.1)", logo: "logo-footer-light.png" };
const THEMES = [
  { ...DARK, bg: "#003940", border: "#003940" },
  { ...DARK, bg: "#141823", border: "#141823" },
  { bg: "#FFF", fg: "#003940", sub: "#016A77", pill: "transparent", border: "#DCDCDC", logo: "logo-footer-dark.png" },
];

const tehranDate = (daysAgo = 0) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(Date.now() - daysAgo * 86400000);

const irr = (value, decimals = 1) => `${abbreviateNumber(Math.round(value), decimals, true)} IRR`;
const sum = (items, pick) => items.reduce((total, item) => total + pick(item), 0);
const asset = (path) => new URL(path, SITE).href;
const rank = (lines) => lines.map((line, i) => `${i + 1}. ${line}`).join("\n");
const join = (...blocks) => blocks.filter(Boolean).join("\n\n");

/** Coins traded in Iran, highest IRR volume first */
function byVolume(data, label) {
  const coins = data.filter((c) => c.has_iran && c.irr?.volume > 0).sort((a, b) => b.irr.volume - a.irr.volume);
  if (!coins.length) throw new Error(`${label}: no coins traded in Iran`);
  return coins;
}

const coinRow = (coin) => ({
  name: coin.name_en,
  price: "$" + numFormat(coin.usd?.price_avg ?? coin.usd?.price ?? 0),
  volume: irr(coin.irr.volume),
  icon: asset(coin.icon),
});

const coinTable = (title, subtitle, coins, file) =>
  createImage(
    "table-coin",
    {
      theme: THEMES[Math.floor(Math.random() * THEMES.length)],
      title,
      subtitle,
      tokens: coins.slice(0, 10).map(coinRow),
      lastUpdate: tehranDate(1),
    },
    file
  );

async function daily() {
  const coins = byVolume(await getPopular(), "popular");
  const total = sum(coins, (c) => c.irr.volume);
  const top = rank(coins.slice(0, 3).map((c) => `${c.name_en}: ${irr(c.irr.volume)}`));
  const image = await coinTable("Daily Recap", `Total traded volume (24h): ${irr(total)}`, coins, "daily.jpg");
  const hook = await openingLine(`Daily trading volume recap. Most traded: ${coins[0].name_en}.`);

  return {
    images: [image],
    texts: {
      x: join(hook, `Iran crypto volume (24h): ${irr(total)}`, top, "#Crypto #Iran"),
      telegram: join(
        hook,
        `📈 Crypto Market Recap | ${tehranDate(1)}`,
        `📊 Total traded volume (24h): ${irr(total)}\n${top}`,
        `🖥 ${SITE}/popular/`,
        "🛎 Follow us\nhttps://instagram.com/irancryptomarket\nhttps://x.com/ircryptomarket"
      ),
    },
  };
}

/** Rial price of one dollar as implied by each coin: IRR price / USD price */
async function rate() {
  const rates = byVolume(await getPopular(), "popular")
    .filter((c) => c.irr.price > 0 && c.usd?.price > 0)
    .slice(0, 8)
    .map((c) => ({
      symbol: c.symbol,
      name: c.name_en,
      icon: asset(c.icon),
      usd: "$" + numFormat(c.usd.price),
      rate: Math.round(c.irr.price / c.usd.price).toLocaleString("en-US"),
    }));
  if (!rates.length) throw new Error("rate: no coin has both IRR and USD prices");

  const main = rates.find((r) => r.symbol === "USDT") ?? rates[0];
  const headline = `1 USD = ${main.rate} IRR via ${main.name}`;
  const image = await createImage(
    "table-rate",
    { rates, headline, lastUpdate: tehranDate() },
    "rate.jpg"
  );
  const hook = await openingLine("What the rial price of each major coin implies for the dollar exchange rate in Iran.");
  const list = rates.slice(0, 4).map((r) => `${r.symbol}: ${r.rate}`).join("\n");

  return {
    images: [image],
    texts: {
      x: join(hook, `Implied rial per dollar\n${list}`, "#Crypto #Iran"),
      telegram: join(hook, `💵 Implied rial per dollar | ${tehranDate()}`, list, `🖥 ${SITE}`),
    },
  };
}

/** Swing between the period low and high, in percent */
const swing = (p) => ((p.price_max - p.price_min) / p.price_min) * 100;
const percent = (value) => `${value.toFixed(1)}%`;

/** Bar rows scaled to the first (largest) item */
const toBars = (items, pick, text) =>
  items.slice(0, 7).map((item) => ({
    name: item.name_en,
    icon: asset(item.icon ?? item.logo),
    text: text(item),
    width: (pick(item) / pick(items[0])) * 100,
  }));

/** Three-slide carousel (exchanges, coins, price range) for "weekly" or "monthly" */
async function recap(interval, label, days) {
  const coins = byVolume(await getRecap("coin", interval), `${interval} coin recap`);
  // A null volume means no data, never zero
  const exchanges = (await getRecap("exchange", interval)).filter((e) => e.volume > 0).sort((a, b) => b.volume - a.volume);
  const total = sum(exchanges, (e) => e.volume);
  if (!total) throw new Error(`${interval} exchange recap: no volume reported`);
  const share = (e) => percent((e.volume / total) * 100);

  const usdt = coins.find((c) => c.symbol === "USDT")?.irr;
  const tether = usdt?.price_min > 0 && {
    low: Math.round(usdt.price_min).toLocaleString("en-US"),
    high: Math.round(usdt.price_max).toLocaleString("en-US"),
    range: percent(swing(usdt)),
  };
  const movers = coins
    .slice(0, 10)
    .filter((c) => c.symbol !== "USDT" && c.usd?.price_min > 0)
    .sort((a, b) => swing(b.usd) - swing(a.usd))
    .slice(0, 7);

  const slides = [
    {
      title: `${label} on Exchanges`,
      subtitle: `${irr(total)} traded in ${days} days`,
      bars: toBars(exchanges, (e) => e.volume, (e) => `${irr(e.volume)} · ${share(e)}`),
    },
    {
      title: "Most Traded Coins",
      subtitle: `IRR volume, past ${days} days`,
      bars: toBars(coins, (c) => c.irr.volume, (c) => irr(c.irr.volume)),
    },
    {
      title: "Price Range",
      subtitle: `Low and high, past ${days} days`,
      tether,
      prices: movers.map((c) => ({
        name: c.name_en,
        icon: asset(c.icon),
        low: "$" + numFormat(c.usd.price_min),
        high: "$" + numFormat(c.usd.price_max),
        range: percent(swing(c.usd)),
      })),
    },
  ];

  const images = [];
  for (const [i, slide] of slides.entries()) {
    const data = { ...slide, page: i + 1, lastUpdate: tehranDate(1) };
    images.push(await createImage("slide", data, `${interval}-${i + 1}.jpg`));
  }

  const hook = await openingLine(`${label}ly recap. Top coin: ${coins[0].name_en}. Top exchange: ${exchanges[0].name_en}.`);
  const text = join(
    hook,
    `📈 This ${label.toLowerCase()} in Iran's crypto market\nExchange volume: ${irr(total)}`,
    `Top exchanges\n${rank(exchanges.slice(0, 3).map((e) => `${e.name_en}: ${irr(e.volume)} (${share(e)})`))}`,
    `Most traded\n${rank(coins.slice(0, 3).map((c) => `${c.name_en}: ${irr(c.irr.volume)}`))}`,
    tether && `Tether: ${tether.low} to ${tether.high} IRR`
  );

  return {
    images,
    texts: {
      instagram: join(text, "#Crypto #Iran #Bitcoin"),
      telegram: join(text, `🖥 ${SITE}`),
    },
  };
}

const weekly = () => recap("weekly", "Week", 7);
const monthly = () => recap("monthly", "Month", 30);

export const JOBS = { daily, rate, weekly, monthly };
