#!/usr/bin/env node
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline/promises';

const scriptPath = fileURLToPath(import.meta.url);
const projectDir = path.resolve(path.dirname(scriptPath), '..');
const appUrl = process.env.OLLAMA_STUDIO_APP_URL ?? 'http://127.0.0.1:5173/';
const ollamaUrl = process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434';
const requiredModels = ['deepseek-coder-v2', 'nomic-embed-text'];
const isWindows = process.platform === 'win32';
const npmCommand = isWindows ? 'npm.cmd' : 'npm';
const npmCliPath = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');

const color = {
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  bold: '\x1b[1m',
  reset: '\x1b[0m'
};

function log(message) {
  console.log(`${color.green}${message}${color.reset}`);
}

function warn(message) {
  console.log(`${color.yellow}${message}${color.reset}`);
}

function fail(message) {
  console.error(`${color.red}${message}${color.reset}`);
  process.exit(1);
}

function run(command, args, options = {}) {
  return new Promise((resolve) => {
    const needsShell = isWindows && /\.(cmd|bat)$/i.test(command);
    let settled = false;
    const child = spawn(command, args, {
      cwd: options.cwd ?? projectDir,
      env: options.env ?? process.env,
      shell: needsShell,
      stdio: options.stdio ?? 'pipe',
      windowsHide: true
    });
    const timer =
      typeof options.timeoutMs === 'number'
        ? setTimeout(() => {
            if (settled) return;
            settled = true;
            child.kill('SIGTERM');
            resolve({ code: null, stdout, stderr: `${command} timed out after ${options.timeoutMs} ms` });
          }, options.timeoutMs)
        : null;
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr?.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve({ code: null, stdout, stderr: error.message });
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

async function commandExists(command, args = ['--version']) {
  const result = await run(command, args);
  return result.code === 0;
}

async function waitForUrl(url, attempts = 60, delayMs = 1000) {
  for (let index = 0; index < attempts; index += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return true;
    } catch {
      // Keep polling until the service is ready or attempts are exhausted.
    }
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return false;
}

async function askYesNo(question) {
  if (!process.stdin.isTTY) return false;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(`${question} [y/N]: `);
    return /^(y|yes)$/i.test(answer.trim());
  } finally {
    rl.close();
  }
}

async function ensureNode() {
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 22) {
    fail(`Node.js 22+ is required. Current version: ${process.version}. Download: https://nodejs.org/`);
  }
  log(`Node.js found: ${process.version}`);
  const npm = await runNpm(['--version']);
  if (npm.code !== 0) {
    fail(`npm was not found. Install Node.js 22+ from https://nodejs.org/\n${npm.stderr}`);
  }
  log(`npm found: ${npm.stdout.trim()}`);
}

function runNpm(args, options = {}) {
  if (isWindows && fs.existsSync(npmCliPath)) {
    return run(process.execPath, [npmCliPath, ...args], options);
  }
  return run(npmCommand, args, options);
}

async function ensureDependencies() {
  const nodeModulesPath = path.join(projectDir, 'node_modules');
  const packageLockPath = path.join(projectDir, 'package-lock.json');
  const installedLockPath = path.join(nodeModulesPath, '.package-lock.json');
  const hasNodeModules = fs.existsSync(nodeModulesPath);
  let shouldInstall = !hasNodeModules;
  const requiredPackages = ['tsx', 'vite', 'typescript'];

  if (!shouldInstall && fs.existsSync(packageLockPath) && fs.existsSync(installedLockPath)) {
    const packageLock = await fsp.stat(packageLockPath);
    const installedLock = await fsp.stat(installedLockPath);
    shouldInstall = packageLock.mtimeMs > installedLock.mtimeMs;
  }

  if (!shouldInstall) {
    shouldInstall = requiredPackages.some((packageName) => !fs.existsSync(path.join(nodeModulesPath, packageName, 'package.json')));
  }

  if (!shouldInstall) {
    log('npm dependencies are already installed.');
    return;
  }

  log('Installing npm dependencies...');
  const install = await runNpm(['install'], { stdio: 'inherit' });
  if (install.code !== 0) fail(`npm install failed with code ${install.code}`);
}

function rolldownBindingCandidates() {
  if (process.platform === 'win32') {
    if (process.arch === 'x64') return ['@rolldown/binding-win32-x64-msvc'];
    if (process.arch === 'arm64') return ['@rolldown/binding-win32-arm64-msvc'];
  }
  if (process.platform === 'darwin') {
    if (process.arch === 'x64') return ['@rolldown/binding-darwin-x64'];
    if (process.arch === 'arm64') return ['@rolldown/binding-darwin-arm64'];
  }
  if (process.platform === 'linux') {
    if (process.arch === 'x64') return ['@rolldown/binding-linux-x64-gnu', '@rolldown/binding-linux-x64-musl'];
    if (process.arch === 'arm64') return ['@rolldown/binding-linux-arm64-gnu', '@rolldown/binding-linux-arm64-musl'];
    if (process.arch === 'arm') return ['@rolldown/binding-linux-arm-gnueabihf'];
  }
  return [];
}

function esbuildBindingCandidates() {
  if (process.platform === 'win32') {
    if (process.arch === 'x64') return ['@esbuild/win32-x64'];
    if (process.arch === 'arm64') return ['@esbuild/win32-arm64'];
    if (process.arch === 'ia32') return ['@esbuild/win32-ia32'];
  }
  if (process.platform === 'darwin') {
    if (process.arch === 'x64') return ['@esbuild/darwin-x64'];
    if (process.arch === 'arm64') return ['@esbuild/darwin-arm64'];
  }
  if (process.platform === 'linux') {
    if (process.arch === 'x64') return ['@esbuild/linux-x64'];
    if (process.arch === 'arm64') return ['@esbuild/linux-arm64'];
    if (process.arch === 'arm') return ['@esbuild/linux-arm'];
    if (process.arch === 'ia32') return ['@esbuild/linux-ia32'];
    if (process.arch === 'ppc64') return ['@esbuild/linux-ppc64'];
    if (process.arch === 's390x') return ['@esbuild/linux-s390x'];
  }
  return [];
}

function canvasBindingCandidates() {
  if (process.platform === 'win32') {
    if (process.arch === 'x64') return ['@napi-rs/canvas-win32-x64-msvc'];
  }
  if (process.platform === 'darwin') {
    if (process.arch === 'x64') return ['@napi-rs/canvas-darwin-x64'];
    if (process.arch === 'arm64') return ['@napi-rs/canvas-darwin-arm64'];
  }
  if (process.platform === 'linux') {
    if (process.arch === 'x64') return ['@napi-rs/canvas-linux-x64-gnu', '@napi-rs/canvas-linux-x64-musl'];
    if (process.arch === 'arm64') return ['@napi-rs/canvas-linux-arm64-gnu', '@napi-rs/canvas-linux-arm64-musl'];
    if (process.arch === 'arm') return ['@napi-rs/canvas-linux-arm-gnueabihf'];
    if (process.arch === 'riscv64') return ['@napi-rs/canvas-linux-riscv64-gnu'];
  }
  return [];
}

function lightningCssBindingCandidates() {
  if (process.platform === 'win32') {
    if (process.arch === 'x64') return ['lightningcss-win32-x64-msvc'];
    if (process.arch === 'arm64') return ['lightningcss-win32-arm64-msvc'];
  }
  if (process.platform === 'darwin') {
    if (process.arch === 'x64') return ['lightningcss-darwin-x64'];
    if (process.arch === 'arm64') return ['lightningcss-darwin-arm64'];
  }
  if (process.platform === 'linux') {
    if (process.arch === 'x64') return ['lightningcss-linux-x64-gnu', 'lightningcss-linux-x64-musl'];
    if (process.arch === 'arm64') return ['lightningcss-linux-arm64-gnu', 'lightningcss-linux-arm64-musl'];
    if (process.arch === 'arm') return ['lightningcss-linux-arm-gnueabihf'];
  }
  return [];
}

async function ensurePlatformDependencies() {
  await ensureNativePackage(rolldownBindingCandidates(), '1.0.3');
  await ensureNativePackage(esbuildBindingCandidates(), '0.28.0');
  await ensureNativePackage(canvasBindingCandidates(), '0.1.80');
  await ensureNativePackage(lightningCssBindingCandidates(), '1.32.0');
}

async function ensureNativePackage(candidates, version) {
  if (candidates.length === 0) return;

  const hasBinding = candidates.some((packageName) => packageInstalled(packageName));
  if (hasBinding) return;

  warn(`Missing platform package: ${candidates.join(' or ')}`);
  log('Installing optional native dependencies...');
  const packageName = candidates[0];
  const install = await runNpm(['install', '--no-save', `${packageName}@${version}`, '--fetch-retries=0', '--fetch-timeout=20000'], {
    stdio: 'inherit',
    timeoutMs: 120000
  });
  if (install.code === 0 && packageInstalled(packageName)) return;

  warn('npm could not install the native package. Trying direct registry download...');
  if (await installPackageFromRegistry(packageName, version)) {
    log(`Installed ${packageName}@${version}.`);
    return;
  }

  fail(`Could not install ${packageName}. Check npm registry/proxy settings, then run npm install --no-save ${packageName}@${version}.`);
}

function packageInstalled(packageName) {
  return fs.existsSync(path.join(projectDir, 'node_modules', ...packageName.split('/'), 'package.json'));
}

function packageTarballUrl(packageName, version) {
  const parts = packageName.split('/');
  const fileName = `${parts.at(-1)}-${version}.tgz`;
  return `https://registry.npmjs.org/${parts.map(encodeURIComponent).join('/')}/-/${fileName}`;
}

async function installPackageFromRegistry(packageName, version) {
  const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'ollama-studio-package-'));
  const tarballPath = path.join(tempDir, 'package.tgz');
  const unpackDir = path.join(tempDir, 'unpack');
  const targetDir = path.join(projectDir, 'node_modules', ...packageName.split('/'));

  try {
    const response = await fetch(packageTarballUrl(packageName, version));
    if (!response.ok || !response.body) {
      warn(`Registry download failed: HTTP ${response.status}`);
      return false;
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    await fsp.writeFile(tarballPath, bytes);
    await fsp.mkdir(unpackDir, { recursive: true });

    const extract = await run('tar', ['-xzf', tarballPath, '-C', unpackDir], { timeoutMs: 60000 });
    if (extract.code !== 0) {
      warn(extract.stderr || 'Could not extract package tarball.');
      return false;
    }

    await fsp.rm(targetDir, { recursive: true, force: true });
    await fsp.mkdir(path.dirname(targetDir), { recursive: true });
    await fsp.rename(path.join(unpackDir, 'package'), targetDir);
    return packageInstalled(packageName);
  } catch (error) {
    warn(error instanceof Error ? error.message : String(error));
    return false;
  } finally {
    await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

function spawnDetached(command, args, logFileName) {
  const logDir = path.join(projectDir, '.ollama-studio', 'logs');
  fs.mkdirSync(logDir, { recursive: true });
  const out = fs.openSync(path.join(logDir, logFileName), 'a');
  const child = spawn(command, args, {
    cwd: projectDir,
    detached: true,
    shell: false,
    stdio: ['ignore', out, out],
    windowsHide: true
  });
  child.unref();
}

async function startOllamaIfNeeded() {
  if (await waitForUrl(ollamaUrl, 2, 500)) {
    log(`Ollama is already running: ${ollamaUrl}`);
    return;
  }

  if (!(await commandExists('ollama'))) {
    warn('Ollama CLI was not found. Install it manually: https://ollama.com/download');
    return;
  }

  if (process.platform === 'darwin') {
    await run('open', ['-a', 'Ollama']);
    if (await waitForUrl(ollamaUrl, 30, 1000)) {
      log('Ollama started.');
      return;
    }
  }

  warn('Starting Ollama with `ollama serve`...');
  spawnDetached('ollama', ['serve'], 'ollama-serve.log');
  if (await waitForUrl(ollamaUrl, 30, 1000)) {
    log('Ollama serve started.');
    return;
  }

  warn(`Ollama is not responding at ${ollamaUrl}. The UI will still start.`);
}

async function ensureRequiredModels() {
  if (!(await commandExists('ollama'))) return;
  const result = await run('ollama', ['list']);
  if (result.code !== 0) {
    warn('Could not read the Ollama model list.');
    return;
  }

  const installed = new Set(
    result.stdout
      .split(/\r?\n/)
      .slice(1)
      .map((line) => line.trim().split(/\s+/)[0])
      .filter(Boolean)
  );

  for (const model of requiredModels) {
    const exists = [...installed].some((item) => item === model || item.startsWith(`${model}:`));
    if (exists) {
      log(`Model found: ${model}`);
      continue;
    }

    warn(`Model is missing: ${model}`);
    if (await askYesNo(`Pull ${model} now?`)) {
      const pull = await run('ollama', ['pull', model], { stdio: 'inherit' });
      if (pull.code !== 0) warn(`Could not pull ${model}.`);
    }
  }
}

function openUrl(url) {
  if (process.env.OLLAMA_STUDIO_NO_BROWSER === '1') return;
  if (process.platform === 'darwin') {
    spawnDetached('open', [url], 'open-browser.log');
    return;
  }
  if (isWindows) {
    spawnDetached('cmd', ['/c', 'start', '', url], 'open-browser.log');
    return;
  }
  spawnDetached('xdg-open', [url], 'open-browser.log');
}

async function openBrowserWhenReady() {
  if (await waitForUrl(appUrl, 90, 1000)) {
    log(`Opening browser: ${appUrl}`);
    openUrl(appUrl);
    return;
  }
  warn(`Could not wait for the UI at ${appUrl}`);
}

async function main() {
  console.log(`${color.bold}Ollama Studio${color.reset}`);
  log(`Project folder: ${projectDir}`);

  await ensureNode();
  await ensureDependencies();
  await ensurePlatformDependencies();
  await startOllamaIfNeeded();
  await ensureRequiredModels();

  void openBrowserWhenReady();

  log('Starting frontend and backend...');
  const env = { ...process.env, OLLAMA_STUDIO_PROJECT_ROOT: projectDir };

  const server = spawn(process.execPath, [path.join(projectDir, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'watch', 'server/index.ts'], {
    cwd: projectDir,
    env,
    stdio: 'inherit',
    windowsHide: true
  });

  const web = spawn(process.execPath, [path.join(projectDir, 'node_modules', 'vite', 'bin', 'vite.js'), '--host', '127.0.0.1', '--port', '5173'], {
    cwd: projectDir,
    env,
    stdio: 'inherit',
    windowsHide: true
  });

  const stopAll = (signal) => {
    server.kill(signal);
    web.kill(signal);
  };

  process.on('SIGINT', () => stopAll('SIGINT'));
  process.on('SIGTERM', () => stopAll('SIGTERM'));
  server.on('error', (error) => fail(error.message));
  web.on('error', (error) => fail(error.message));
  server.on('close', (code) => {
    web.kill('SIGTERM');
    process.exit(code ?? 0);
  });
  web.on('close', (code) => {
    server.kill('SIGTERM');
    process.exit(code ?? 0);
  });
}

main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
