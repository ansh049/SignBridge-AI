import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const srcDir = path.join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm");
const destDir = path.join(root, "public", "mediapipe", "wasm");

if (!fs.existsSync(srcDir)) {
  console.error("MediaPipe WASM directory not found:", srcDir);
  process.exit(1);
}

fs.mkdirSync(destDir, { recursive: true });
for (const file of fs.readdirSync(srcDir)) {
  if (file.endsWith(".js") || file.endsWith(".wasm")) {
    fs.copyFileSync(path.join(srcDir, file), path.join(destDir, file));
  }
}

console.log(`Copied MediaPipe WASM assets to ${destDir}`);
console.log(
  "For fully offline kiosks, also place hand_landmarker.task and pose_landmarker_lite.task in frontend/public/mediapipe/models/."
);
