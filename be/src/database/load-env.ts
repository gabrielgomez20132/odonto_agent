import { config } from "dotenv";
import { rootEnvFile } from "./paths";

/**
 * Carga el .env de la raiz del monorepo para los scripts de linea de comandos.
 * En Docker no hay archivo: las variables llegan por el entorno del contenedor
 * y dotenv nunca pisa lo que ya esta definido.
 */
const envFile = rootEnvFile();
if (envFile) config({ path: envFile });
