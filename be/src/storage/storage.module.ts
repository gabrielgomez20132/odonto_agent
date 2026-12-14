import { Global, Module } from "@nestjs/common";
import { StorageService } from "./storage.service";

/** Global: lo usan consentimientos y, mas adelante, imagenes y radiografias. */
@Global()
@Module({
  providers: [StorageService],
  exports: [StorageService],
})
export class StorageModule {}
