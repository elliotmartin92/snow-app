"use strict";

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "www");
const filesToCopy = ["index.html", "manifest.webmanifest", "sw.js"];

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

let copiedCount = 0;

for (const rel of filesToCopy) {
  const src = path.join(root, rel);
  const dst = path.join(outDir, rel);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing required web asset: ${src}`);
  }
  fs.copyFileSync(src, dst);
  copiedCount++;
}

const jsSrcDir = path.join(root, "js");
if (!fs.existsSync(jsSrcDir) || !fs.statSync(jsSrcDir).isDirectory()) {
  throw new Error(`Missing required web directory: ${jsSrcDir}`);
}

function copyJsDir(srcDir, dstDir) {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyJsDir(srcPath, dstPath);
    } else if (entry.isFile() && entry.name.endsWith(".js")) {
      fs.copyFileSync(srcPath, dstPath);
      copiedCount++;
    }
  }
}

copyJsDir(jsSrcDir, path.join(outDir, "js"));

console.log(`Synced ${copiedCount} files to ${path.relative(root, outDir)}/`);
