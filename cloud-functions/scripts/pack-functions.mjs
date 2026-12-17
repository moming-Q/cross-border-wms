import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

fs.mkdirSync(distDir, { recursive: true });

const functions = ['calc-tax', 'generate-replenishment'];

for (const fnName of functions) {
  const srcDir = path.join(rootDir, fnName);
  const outZip = path.join(distDir, `${fnName}.zip`);
  if (fs.existsSync(outZip)) {
    fs.unlinkSync(outZip);
  }
  // 使用 Windows PowerShell 内置 Compress-Archive 零依赖打包（仅包含 index.js 与 package.json）
  const psCmd = `$ProgressPreference='SilentlyContinue'; Compress-Archive -Path '${path.join(srcDir, 'index.js')}','${path.join(srcDir, 'package.json')}' -DestinationPath '${outZip}' -Force`;
  execFileSync('powershell', ['-NoProfile', '-Command', psCmd], { stdio: 'inherit' });
  const stat = fs.statSync(outZip);
  console.log(`[OK] Packed ${fnName} -> ${outZip} (${stat.size} bytes)`);
}
