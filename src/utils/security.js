import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const HASH_KEY_LENGTH = 64;

export const hashPassword = (plainPassword) => {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(plainPassword, salt, HASH_KEY_LENGTH).toString("hex");
  return `${salt}.${hash}`;
};

export const verifyPassword = (plainPassword, storedHash) => {
  const [salt, originalHash] = storedHash.split(".");
  if (!salt || !originalHash) return false;

  const currentHashBuffer = scryptSync(plainPassword, salt, HASH_KEY_LENGTH);
  const originalHashBuffer = Buffer.from(originalHash, "hex");

  if (currentHashBuffer.length !== originalHashBuffer.length) return false;
  return timingSafeEqual(currentHashBuffer, originalHashBuffer);
};

export const generateVerificationToken = () => randomBytes(32).toString("hex");
export const generateSessionToken = () => randomBytes(48).toString("hex");
export const hashToken = (token) => createHash("sha256").update(token).digest("hex");
