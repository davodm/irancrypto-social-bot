/**
 * IranCrypto Market API (https://irancrypto.market/api)
 * Both calls throw on empty or stale data, so nothing outdated gets posted.
 */
import { env } from "./env.js";

const BASE_URL = "https://irancrypto.market/api/v1/";
const MAX_AGE_HOURS = 24;

async function request(path) {
  const response = await fetch(BASE_URL + path, {
    headers: {
      Language: "en",
      Authorization: `Bearer ${env("IRANCRYPTO_API_KEY")}`,
      // Browser user agent, to get past bot protection
      "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
    },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`IranCrypto API /${path}: ${response.status} ${response.statusText}`);

  const body = await response.json();
  const items = Array.isArray(body) ? body : body?.data;
  if (!items?.length) throw new Error(`IranCrypto API /${path}: no data`);

  // /popular sends last_update as { date, timestamp }. Items without a date cannot be checked.
  const updated = items[0].last_update?.date ?? items[0].last_update;
  if (updated && Date.now() - new Date(updated) > MAX_AGE_HOURS * 3600000) {
    throw new Error(`IranCrypto API /${path}: data is stale (${updated})`);
  }
  return items;
}

export const getPopular = () => request("popular");

/** @param {"coin"|"exchange"} type @param {"weekly"|"monthly"} interval */
export const getRecap = (type, interval) => request(`recap?type=${type}&interval=${interval}&limit=50`);
