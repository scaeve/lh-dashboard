// Ontsleutelt data.enc.json, de tegenhanger van src/la_haya/publish.py.
//
// AES-256-GCM met een sleutel die PBKDF2-HMAC-SHA256 uit het wachtwoord afleidt,
// allemaal via WebCrypto. Het wachtwoord zelf wordt nergens bewaard; alleen de
// afgeleide sleutel, en die alleen als je dat wilt.

const KEY_STORAGE = "la-haya:key";

/** Het wachtwoord klopt niet (of de data is gewijzigd met een ander wachtwoord). */
export class WrongPasswordError extends Error {
  constructor() {
    super("Wachtwoord klopt niet");
    this.name = "WrongPasswordError";
  }
}

const fromBase64 = (text) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
const toBase64 = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer)));

/** Herkent een bewaarde sleutel: die past alleen bij dezelfde salt en hetzelfde aantal rondes. */
const kdfId = (kdf) => `${kdf.salt}:${kdf.iterations}`;

/** Leid de sleutel af uit het wachtwoord. Duurt bewust even (honderdduizenden rondes). */
export async function deriveKey(password, kdf) {
  if (kdf.name !== "PBKDF2" || kdf.hash !== "SHA-256") throw new Error(`Onbekende sleutelafleiding: ${kdf.name}`);
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: fromBase64(kdf.salt), iterations: kdf.iterations },
    material,
    { name: "AES-GCM", length: 256 },
    true, // exporteerbaar, zodat "Onthoud op dit apparaat" de sleutel kan bewaren
    ["decrypt"],
  );
}

/** Ontsleutel een payload; gooit WrongPasswordError als de sleutel niet past. */
export async function decrypt(payload, key) {
  if (payload.version !== 1 || payload.cipher?.name !== "AES-GCM") throw new Error("Onbekend dataformaat");
  let plaintext;
  try {
    plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(payload.cipher.iv) }, key, fromBase64(payload.data));
  } catch (error) {
    // AES-GCM controleert de data: een verkeerde sleutel geeft een OperationError.
    if (error.name === "OperationError") throw new WrongPasswordError();
    throw error;
  }
  return JSON.parse(new TextDecoder().decode(plaintext));
}

/**
 * Bewaar de sleutel: met `remember` in localStorage (blijft staan), anders in
 * sessionStorage (alleen dit tabblad, overleeft wel een herlaadactie).
 */
export async function saveKey(key, kdf, remember) {
  const value = JSON.stringify({ kdf: kdfId(kdf), key: toBase64(await crypto.subtle.exportKey("raw", key)) });
  forgetKey();
  (remember ? localStorage : sessionStorage).setItem(KEY_STORAGE, value);
}

/** Haal een bewaarde sleutel op die bij deze payload past, of null. */
export async function loadKey(kdf) {
  const stored = sessionStorage.getItem(KEY_STORAGE) ?? localStorage.getItem(KEY_STORAGE);
  if (!stored) return null;
  try {
    const { kdf: id, key } = JSON.parse(stored);
    if (id !== kdfId(kdf)) return null;
    return await crypto.subtle.importKey("raw", fromBase64(key), "AES-GCM", true, ["decrypt"]);
  } catch {
    return null;
  }
}

export function forgetKey() {
  localStorage.removeItem(KEY_STORAGE);
  sessionStorage.removeItem(KEY_STORAGE);
}
