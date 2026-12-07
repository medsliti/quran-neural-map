import { readFileSync, writeFileSync } from "node:fs";
import { GifReader } from "omggif";
import { PNG } from "pngjs";
const gif = new GifReader(readFileSync(process.argv[2]));
const n = gif.numFrames();
console.log("frames:", n, gif.width + "x" + gif.height);
// composite up to the requested frame, as a viewer would
const idx = Number(process.argv[4] ?? 70);
const buf = new Uint8Array(gif.width * gif.height * 4).fill(255);
for (let i = 0; i <= idx; i++) gif.decodeAndBlitFrameRGBA(i, buf);
const png = new PNG({ width: gif.width, height: gif.height });
png.data = Buffer.from(buf);
writeFileSync(process.argv[3], PNG.sync.write(png));
console.log("wrote frame", idx, "->", process.argv[3]);
