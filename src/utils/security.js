import {
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";

const HASH_KEY_LENGTH = 64;
const DEFAULT_SESSION_SECRET =
  "cambia-este-secreto-por-uno-largo-y-unico-32-chars-min";

const getSessionSecret = () =>
  process.env.SESSION_SECRET || DEFAULT_SESSION_SECRET;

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
export const hashToken = (token) =>
  createHmac("sha256", getSessionSecret()).update(token).digest("hex");
