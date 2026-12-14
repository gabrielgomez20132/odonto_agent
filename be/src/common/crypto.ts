import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Cifrado simetrico para los secretos que el sistema guarda por cuenta de
 * otro: hoy, los tokens de Google Calendar.
 *
 * AES-256-GCM: ademas de cifrar, autentica, asi que un token adulterado en la
 * base falla al descifrar en vez de usarse. El formato es
 * `v1.<iv>.<tag>.<datos>` en base64url, para poder cambiar de esquema mas
 * adelante sin adivinar que hay guardado.
 *
 * La clave sale de ENCRYPTION_KEY. Si falta, cifrar tira error a proposito:
 * es preferible que la conexion del calendario no se pueda crear a guardar un
 * refresh token en claro, que da acceso permanente al calendario del
 * profesional.
 */
const PREFIX = "v1";

function key(): Buffer {
  const secret = process.env.ENCRYPTION_KEY;
  if (!secret || secret.length < 32) {
    throw new Error(
      "Falta ENCRYPTION_KEY (32 caracteres o mas) para guardar secretos cifrados. " +
        "Generala con: openssl rand -base64 48",
    );
  }
  // Derivamos 32 bytes exactos de lo que haya en la variable.
  return createHash("sha256").update(secret).digest();
}

export function hasEncryptionKey(): boolean {
  const secret = process.env.ENCRYPTION_KEY;
  return typeof secret === "string" && secret.length >= 32;
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [PREFIX, iv.toString("base64url"), tag.toString("base64url"), data.toString("base64url")].join(
    ".",
  );
}

export function decryptSecret(stored: string): string {
  const [version, iv, tag, data] = stored.split(".");
  if (version !== PREFIX || !iv || !tag || !data) {
    throw new Error("El secreto guardado tiene un formato que no reconocemos.");
  }

  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString(
    "utf8",
  );
}
