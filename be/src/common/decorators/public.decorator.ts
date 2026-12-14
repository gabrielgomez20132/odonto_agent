import { SetMetadata } from "@nestjs/common";

export const IS_PUBLIC_KEY = "isPublic";

/** Marca un endpoint como accesible sin token de servicio. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
