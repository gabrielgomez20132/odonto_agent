import "reflect-metadata";
import { config as loadDotenv } from "dotenv";
import { rootEnvFile } from "./database/paths";

// El .env vive en la raiz del monorepo y lo comparten be/ y fe/. En Docker no
// existe: las variables llegan por el entorno y dotenv no pisa lo ya definido.
const envFile = rootEnvFile();
if (envFile) loadDotenv({ path: envFile });

import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module";
import { HttpExceptionFilter } from "./common/filters/http-exception.filter";
import { loadEnv } from "./config/env";

async function bootstrap() {
  const env = loadEnv();
  // rawBody: el webhook de WhatsApp firma el cuerpo tal cual viaja, asi que
  // hay que validarlo sobre los bytes originales y no sobre el JSON reserializado.
  const app = await NestFactory.create(AppModule, { bufferLogs: false, rawBody: true });

  app.setGlobalPrefix("api/v1");
  app.enableShutdownHooks();
  app.useGlobalFilters(new HttpExceptionFilter());
  // La validacion la hace ZodValidationPipe en cada endpoint con los schemas
  // del contrato, asi que no hace falta el ValidationPipe de class-validator.

  app.enableCors({
    origin: env.CORS_ORIGINS.split(",").map((o) => o.trim()),
    credentials: true,
  });

  if (env.SWAGGER_ENABLED) {
    const swagger = new DocumentBuilder()
      .setTitle("Odonto API")
      .setDescription("API REST del sistema de gestion odontologica")
      .setVersion("1.0")
      .addBearerAuth({ type: "http", scheme: "bearer", bearerFormat: "JWT" }, "service-token")
      .build();

    SwaggerModule.setup("docs", app, SwaggerModule.createDocument(app, swagger));
  }

  await app.listen(env.PORT, "0.0.0.0");
  new Logger("Bootstrap").log(
    `API escuchando en http://localhost:${env.PORT}/api/v1${env.SWAGGER_ENABLED ? " (docs en /docs)" : ""}`,
  );
}

bootstrap().catch((error) => {
  console.error("No se pudo levantar la API:", error);
  process.exit(1);
});
