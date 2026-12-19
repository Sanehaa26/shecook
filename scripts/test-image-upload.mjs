import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {
  DISH_UPLOADS_DIR,
  MAX_IMAGE_BYTES,
  detectImageFormatFromBytes,
  readUploadedDishImage,
  saveUploadedDishImage,
} from "../src/lib/imageUpload.ts";

async function main() {
  const createdFiles = [];

  try {
    // 1. Magic-byte detection: valid PNG, JPEG, WebP, GIF
    const pngBuf = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);
    assert.deepEqual(detectImageFormatFromBytes(pngBuf), { ext: "png", mimeType: "image/png" });

    const jpgBuf = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46,
      0x49, 0x46, 0x00, 0x01,
    ]);
    assert.deepEqual(detectImageFormatFromBytes(jpgBuf), { ext: "jpg", mimeType: "image/jpeg" });

    const webpBuf = Buffer.concat([
      Buffer.from("RIFF", "ascii"),
      Buffer.from([0x24, 0x00, 0x00, 0x00]),
      Buffer.from("WEBP", "ascii"),
      Buffer.from("VP8 ", "ascii"),
    ]);
    assert.deepEqual(detectImageFormatFromBytes(webpBuf), { ext: "webp", mimeType: "image/webp" });

    const gifBuf = Buffer.from("GIF89a\x01\x00\x01\x00\x00\x00", "binary");
    assert.deepEqual(detectImageFormatFromBytes(gifBuf), { ext: "gif", mimeType: "image/gif" });

    // 2. Reject spoofed SVG / HTML / plain text
    const svgBuf = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    assert.equal(detectImageFormatFromBytes(svgBuf), null);

    await assert.rejects(
      () => saveUploadedDishImage(svgBuf, "seller123"),
      /Unsupported or invalid image file/
    );

    // 3. Reject empty and oversized buffers
    await assert.rejects(
      () => saveUploadedDishImage(Buffer.alloc(0), "seller123"),
      /empty/
    );
    await assert.rejects(
      () => saveUploadedDishImage(Buffer.alloc(MAX_IMAGE_BYTES + 1), "seller123"),
      /5 MB/
    );

    // 4. Save valid PNG and read it back
    const saved = await saveUploadedDishImage(pngBuf, "sellerABC123");
    createdFiles.push(path.join(DISH_UPLOADS_DIR, saved.filename));
    assert.equal(saved.mimeType, "image/png");
    assert.match(saved.imageUrl, /^\/api\/uploads\/dishes\/sellerABC123-\d+-[a-f0-9]+\.png$/);

    const loaded = await readUploadedDishImage(saved.filename);
    assert.ok(loaded);
    assert.equal(loaded.mimeType, "image/png");
    assert.deepEqual(loaded.buffer, pngBuf);

    // 5. Path traversal protection
    assert.equal(await readUploadedDishImage("../package.json"), null);
    assert.equal(await readUploadedDishImage("..\\..\\secret.png"), null);
    assert.equal(await readUploadedDishImage("evil.svg"), null);

    console.log("All image upload validation & storage checks passed!");
  } finally {
    for (const file of createdFiles) {
      await fs.unlink(file).catch(() => {});
    }
  }
}

main().catch((err) => {
  console.error("Image upload test failed:", err);
  process.exit(1);
});
