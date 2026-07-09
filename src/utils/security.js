import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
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

const pickRandom = (values) => values[randomInt(values.length)];

const shuffleCharacters = (characters) => {
  const items = [...characters];

  for (let index = items.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [items[index], items[swapIndex]] = [items[swapIndex], items[index]];
  }

  return items.join("");
};

export const generateTemporaryPassword = () => {
  const uppercase = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lowercase = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#$%";
  const allCharacters = `${uppercase}${lowercase}${digits}${symbols}`;
  const characters = [
    pickRandom(uppercase),
    pickRandom(lowercase),
    pickRandom(digits),
    pickRandom(symbols),
  ];

  while (characters.length < 12) {
    characters.push(pickRandom(allCharacters));
  }

  return shuffleCharacters(characters);
};
