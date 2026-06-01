declare module "heic-convert" {
  interface HeicConvertOptions {
    buffer: Buffer;
    format: "JPEG" | "PNG";
    quality?: number; // 0..1
  }
  const convert: (opts: HeicConvertOptions) => Promise<ArrayBuffer>;
  export default convert;
}
