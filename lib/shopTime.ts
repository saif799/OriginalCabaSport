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
