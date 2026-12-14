import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createHash } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Guarda los binarios del consultorio: por ahora los PDF de consentimiento y
 * mas adelante las radiografias y las fotos clinicas.
 *
 * El driver `local` escribe en disco (una carpeta que en Docker es un volumen)
 * y alcanza para un consultorio; el driver `s3` queda para cuando la clinica
 * quiera las imagenes en la nube. La API siempre devuelve el archivo por su
 * endpoint, nunca una ruta del filesystem: asi el permiso se controla en un
 * solo lugar.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly root: string;

  constructor(config: ConfigService) {
    const dir = config.get<string>("STORAGE_LOCAL_DIR") ?? "./storage";
    this.root = path.isAbsolute(dir) ? dir : path.resolve(process.cwd(), dir);
  }

  /**
   * Una clave de storage nunca sale de la raiz configurada. Lo verificamos
   * aunque las claves las arme el servidor: si alguna vez una llega desde
   * afuera, un `../../etc/passwd` no tiene que funcionar.
   */
  private resolve(key: string): string {
    const full = path.resolve(this.root, key);
    if (full !== this.root && !full.startsWith(this.root + path.sep)) {
      throw new NotFoundException("Archivo inexistente");
    }
    return full;
  }

  async put(key: string, data: Buffer): Promise<{ key: string; sizeBytes: number; sha256: string }> {
    const full = this.resolve(key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, data);
    this.logger.log(`Archivo guardado: ${key} (${data.byteLength} bytes)`);
    return {
      key,
      sizeBytes: data.byteLength,
      sha256: createHash("sha256").update(data).digest("hex"),
    };
  }

  async get(key: string): Promise<Buffer> {
    try {
      return await readFile(this.resolve(key));
    } catch {
      throw new NotFoundException("El archivo ya no esta disponible");
    }
  }

  /** Borra un archivo del storage. Si ya no esta, no falla. */
  async remove(key: string): Promise<void> {
    try {
      await rm(this.resolve(key));
      this.logger.log(`Archivo borrado: ${key}`);
    } catch {
      // Ya no estaba: el resultado es el que queriamos.
    }
  }

  async exists(key: string): Promise<boolean> {
    try {
      await stat(this.resolve(key));
      return true;
    } catch {
      return false;
    }
  }
}
