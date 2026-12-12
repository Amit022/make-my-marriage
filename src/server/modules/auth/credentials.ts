import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const keyLength = 64;
const options = { N: 32_768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const dummySalt = Buffer.alloc(16);
const dummyKey = Buffer.alloc(keyLength);

function deriveKey(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, keyLength, options, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt);
  return `${salt.toString("hex")}:${key.toString("hex")}`;
}

export async function passwordMatches(password: string, hash?: string) {
  const [salt, expected] = hash?.split(":") ?? [];
  const key = await deriveKey(password, salt ? Buffer.from(salt, "hex") : dummySalt);
  const matches = timingSafeEqual(key, expected ? Buffer.from(expected, "hex") : dummyKey);
  return Boolean(hash) && matches;
}

export function createToken() {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
