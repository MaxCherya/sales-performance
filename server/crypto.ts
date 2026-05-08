import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "./env.js";

const ALGO = "aes-256-gcm";
const IV_LEN = 12; // GCM standard
const TAG_LEN = 16;

const masterKey = Buffer.from(env.ENCRYPTION_KEY, "base64");
if (masterKey.length !== 32) {
  // Should never happen given env validation, but defense-in-depth.
  throw new Error("ENCRYPTION_KEY must decode to exactly 32 bytes");
}

/**
 * Encrypt a UTF-8 string with AES-256-GCM.
 * Output layout: [12-byte IV][ciphertext][16-byte auth tag] — single Buffer.
 *
 * Each call generates a fresh IV. Never reuse an IV with the same key.
 */
export function encryptString(plaintext: string): Buffer {
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv(ALGO, masterKey, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, ciphertext, tag]);
}

/**
 * Decrypt a Buffer produced by `encryptString`. Throws on tamper / bad key.
 */
export function decryptString(blob: Buffer): string {
  if (blob.length < IV_LEN + TAG_LEN) {
    throw new Error("ciphertext too short");
  }
  const iv = blob.subarray(0, IV_LEN);
  const tag = blob.subarray(blob.length - TAG_LEN);
  const ciphertext = blob.subarray(IV_LEN, blob.length - TAG_LEN);
  const decipher = createDecipheriv(ALGO, masterKey, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

export function encryptJson<T>(value: T): Buffer {
  return encryptString(JSON.stringify(value));
}

export function decryptJson<T>(blob: Buffer): T {
  return JSON.parse(decryptString(blob)) as T;
}
