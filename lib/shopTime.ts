/**
 * The store runs on Algiers time; the server does not. Anything that means "the
 * shop's day" — a date filter, a Session ending at midnight — reads it here.
 */
export const SHOP_TZ = "Africa/Algiers";

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: SHOP_TZ,
  hourCycle: "h23",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** Whole seconds from `now` to the shop's next midnight. Algeria has no DST. */
export function secondsUntilShopMidnight(now: Date = new Date()): number {
  const parts = Object.fromEntries(
    clock.formatToParts(now).map((part) => [part.type, Number(part.value)]),
  );
  const sinceMidnight = parts.hour * 3600 + parts.minute * 60 + parts.second;
  return 24 * 3600 - sinceMidnight;
}

const dayFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: SHOP_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * The shop day an instant falls in: the Algiers calendar date as `YYYY-MM-DD`.
 * It names a Till Sale's day (its Sale Number restarts with it), what "today's
 * sales" are, which sales may still be voided and which Paused Baskets expire.
 * Never the server's own date: Vercel runs on UTC, an hour behind the shop.
 */
export function shopDayOf(instant: Date = new Date()): string {
  return dayFormat.format(instant);
}

/** `2026-11-30` → `30/11/2026`, the way the shop reads a Sale Number's date. */
export function formatShopDay(shopDay: string): string {
  const [year, month, day] = shopDay.split("-");
  return `${day}/${month}/${year}`;
}
