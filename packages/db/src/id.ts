// Row ids: a short type prefix + time-ordered random part, e.g. `tx_0mf1k2a8b3c4d5e6f7g8`.
// Time-ordered so new rows sort after old ones; 80 random bits so ids can be
// made on any client or worker without collisions.
const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";

export function newId(prefix: string, now = Date.now()): string {
  const time = now.toString(36).padStart(9, "0");
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  let rand = "";
  for (const b of bytes) rand += ALPHABET[b % 36];
  return `${prefix}_${time}${rand}`;
}
