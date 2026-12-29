"use strict";

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "www");
const filesToCopy = ["index.html", "manifest.webmanifest"];

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

for (const rel of filesToCopy) {
  const src = path.join(root, rel);
  const dst = path.join(outDir, rel);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing required web asset: ${src}`);
  }
  fs.copyFileSync(src, dst);
}

console.log(`Synced ${filesToCopy.length} files to ${path.relative(root, outDir)}/`);
