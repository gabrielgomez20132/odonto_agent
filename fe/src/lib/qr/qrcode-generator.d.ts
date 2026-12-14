// QR Code Generator for JavaScript, (c) 2009 Kazuhiko Arase, licencia MIT.
// Se incluye el archivo original en lugar de una dependencia para que la web
// no necesite reinstalar node_modules dentro de Docker.
type TypeNumber = number;
type ErrorCorrectionLevel = "L" | "M" | "Q" | "H";

interface QRCode {
  addData(data: string, mode?: "Numeric" | "Alphanumeric" | "Byte" | "Kanji"): void;
  make(): void;
  getModuleCount(): number;
  isDark(row: number, col: number): boolean;
  createSvgTag(cellSize?: number, margin?: number): string;
}

declare const qrcode: (typeNumber: TypeNumber, errorCorrectionLevel: ErrorCorrectionLevel) => QRCode;
export default qrcode;
