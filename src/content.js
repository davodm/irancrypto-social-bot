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

/** Exchanges with a reported volume. A null volume means no data, never zero. */
async function exchangeRanking(interval) {
  const data = await getRecap("exchange", interval);
  const exchanges = data.filter((e) => e.volume != null).sort((a, b) => b.volume - a.volume);
  const total = sum(exchanges, (e) => e.volume);
  if (!total) throw new Error(`${interval} exchange recap: no volume reported`);
  return { exchanges: exchanges.slice(0, 5), total };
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
  const image = await coinTable("Daily Recap", `Total traded volume (24h): ${irr(total, 0)}`, coins, "daily.jpg");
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

async function weekly() {
  const coins = byVolume(await getRecap("coin", "weekly"), "weekly coin recap");
  const { exchanges, total } = await exchangeRanking("weekly");
  const share = (e) => `${((e.volume / total) * 100).toFixed(1)}%`;
  const coinTotal = sum(coins, (c) => c.irr.volume);

  const images = [
    await coinTable("Weekly Recap", `Total traded volume in past week: ${irr(coinTotal, 0)}`, coins, "weekly-coins.jpg"),
    await createImage(
      "table-exchange-dark",
      {
        title: "Exchange Market Share",
        subtitle: "Past week, by traded volume",
        exchanges: exchanges.map((e) => ({ name: e.name_en, volume: share(e), logo: asset(e.logo) })),
        lastUpdate: tehranDate(1),
      },
      "weekly-share.jpg"
    ),
  ];
  const hook = await openingLine(`Weekly recap. Top coin: ${coins[0].name_en}. Top exchange: ${exchanges[0].name_en}.`);
  const text = join(
    hook,
    `📈 This week in Iran's crypto market`,
    `Most traded\n${rank(coins.slice(0, 3).map((c) => `${c.name_en}: ${irr(c.irr.volume)}`))}`,
    `Exchange share\n${rank(exchanges.slice(0, 3).map((e) => `${e.name_en}: ${share(e)}`))}`
  );

  return {
    images,
    texts: {
      instagram: join(text, "#Crypto #Iran #Bitcoin"),
      telegram: join(text, `🖥 ${SITE}`),
    },
  };
}

async function monthly() {
  const { exchanges, total } = await exchangeRanking("monthly");
  const image = await createImage(
    "table-exchange-dark",
    {
      title: "Exchanges Monthly Recap",
      subtitle: `Total traded volume in past month: ${irr(total, 0)}`,
      exchanges: exchanges.map((e) => ({ name: e.name_en, volume: irr(e.volume), logo: asset(e.logo) })),
      lastUpdate: tehranDate(1),
    },
    "monthly-exchanges.jpg"
  );
  const hook = await openingLine(`Monthly exchange leaderboard. Leader: ${exchanges[0].name_en}.`);
  const text = join(
    hook,
    "🏆 Iran's exchange leaderboard, past month",
    rank(exchanges.map((e) => `${e.name_en}: ${irr(e.volume)}`)),
    `Total: ${irr(total)}`
  );

  return {
    images: [image],
    texts: {
      instagram: join(text, "#Crypto #Iran #Exchange"),
      telegram: join(text, `🖥 ${SITE}`),
    },
  };
}

export const JOBS = { daily, rate, weekly, monthly };
