import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { BEAMNG_LUA_TELEMETRY_SCRIPT } from '../data/telemetryScripts';
import { openExternalUrl } from './tauriBridge';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');

function readText(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

function parseCspDirectives(csp: string): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  for (const part of csp.split(';')) {
    const tokens = part.trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    map[tokens[0].toLowerCase()] = tokens.slice(1);
  }
  return map;
}

test('tauri.conf.json defines strict production CSP without unsafe-eval or wildcards', () => {
  const conf = JSON.parse(readText('src-tauri/tauri.conf.json')) as {
    app?: { security?: { csp?: string | null; devCsp?: string | null } };
  };
  const csp = conf.app?.security?.csp;
  assert.equal(typeof csp, 'string', 'CSP must be a non-null string');
  assert.ok(csp && csp.length > 0);
  assert.ok(!csp.includes('unsafe-eval'), 'Production CSP must not allow unsafe-eval');

  const directives = parseCspDirectives(csp);
  assert.deepEqual(directives['default-src'], ["'self'"]);
  assert.deepEqual(directives['script-src'], ["'self'"]);
  assert.deepEqual(directives['object-src'], ["'none'"]);
  assert.deepEqual(directives['media-src'], ["'none'"]);
  assert.deepEqual(directives['frame-src'], ["'none'"]);
  assert.deepEqual(directives['base-uri'], ["'self'"]);
  assert.deepEqual(directives['form-action'], ["'none'"]);
  assert.ok(directives['connect-src']?.includes("'self'"));
  assert.ok(directives['connect-src']?.includes('ipc:'));
  assert.ok(directives['connect-src']?.includes('http://ipc.localhost'));
  for (const src of directives['connect-src'] ?? []) {
    assert.ok(!src.includes('*'), `Production connect-src must not contain wildcard: ${src}`);
  }
});

test('capabilities/default.json uses least-privilege event permissions without wildcards', () => {
  const cap = JSON.parse(readText('src-tauri/capabilities/default.json')) as {
    windows?: string[];
    permissions?: string[];
  };
  assert.deepEqual(cap.windows, ['main']);
  assert.ok(Array.isArray(cap.permissions) && cap.permissions.length > 0);
  assert.ok(!cap.permissions.includes('core:default'), 'core:default grants excessive permissions');
  for (const perm of cap.permissions) {
    assert.ok(!perm.includes('*'), `Capability permission must not use wildcard: ${perm}`);
  }
  assert.ok(cap.permissions.includes('core:event:allow-listen'));
  assert.ok(cap.permissions.includes('core:event:allow-unlisten'));
});

test('embedded Rust Lua resource matches BEAMNG_LUA_TELEMETRY_SCRIPT byte-for-byte', () => {
  const embedded = readText('src-tauri/resources/rls_telemetry_sender.lua');
  assert.equal(embedded, BEAMNG_LUA_TELEMETRY_SCRIPT);
});

test('frontend invoke() commands match Rust #[tauri::command] and generate_handler![] exactly', () => {
  const bridge = readText('src/utils/tauriBridge.ts');
  const rust = readText('src-tauri/src/main.rs');

  const invokedCommands = new Set(
    [...bridge.matchAll(/invoke(?:<[^>]+>)?\(\s*'([a-z0-9_]+)'/g)].map((m) => m[1])
  );
  const definedCommands = new Set(
    [...rust.matchAll(/#\[tauri::command\]\s*(?:async\s+)?fn\s+([a-z0-9_]+)/g)].map((m) => m[1])
  );

  const handlerBlock = rust.match(/tauri::generate_handler!\[([\s\S]*?)\]/)?.[1] ?? '';
  const registeredCommands = new Set(
    handlerBlock
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );

  assert.ok(invokedCommands.size > 0);
  assert.deepEqual(definedCommands, registeredCommands);
  assert.deepEqual(invokedCommands, registeredCommands);

  // Confirm install_beamng_lua no longer accepts arbitrary lua_content from WebView
  const installSig = rust.match(/#\[tauri::command\]\s*fn\s+install_beamng_lua\(([\s\S]*?)\)/)?.[1] ?? '';
  assert.ok(!installSig.includes('lua_content'), 'install_beamng_lua must not accept lua_content');
  assert.ok(rust.includes('include_str!("../resources/rls_telemetry_sender.lua")'));
  assert.ok(!bridge.includes('luaContent,'), 'tauriBridge must not send luaContent to Rust');
});

test('openExternalUrl rejects non-allowlisted URLs even outside Tauri runtime', async () => {
  assert.equal(await openExternalUrl('https://evil.example/malware.exe'), false);
  assert.equal(await openExternalUrl('javascript:alert(1)'), false);
  assert.equal(
    await openExternalUrl('https://github.com/Aeulio/Aeulio-Companion/%2e%2e/other/repo'),
    false
  );
  assert.equal(
    await openExternalUrl('https://github.com/Aeulio/Companion-BeamNG/releases/tag/latest'),
    false
  );
});

test('Stage 3B-1 updater config, version consistency, and legacy updater removal hold', () => {
  const pkg = JSON.parse(readText('package.json')) as { version?: string };
  const cargoToml = readText('src-tauri/Cargo.toml');
  const conf = JSON.parse(readText('src-tauri/tauri.conf.json')) as {
    version?: string;
    identifier?: string;
    bundle?: { createUpdaterArtifacts?: boolean; targets?: string[] };
    plugins?: {
      updater?: {
        pubkey?: string;
        endpoints?: string[];
        requireSignedVersion?: boolean;
        windows?: { installMode?: string };
      };
    };
  };
  const appUpdate = readText('src/utils/appUpdate.ts');
  const rust = readText('src-tauri/src/main.rs');
  const bridge = readText('src/utils/tauriBridge.ts');

  assert.equal(pkg.version, '1.2.0');
  assert.equal(conf.version, '1.2.0');
  assert.match(cargoToml, /^version\s*=\s*"1\.2\.0"/m);
  assert.match(appUpdate, /export const APP_VERSION = '1\.2\.0';/);
  assert.equal(conf.identifier, 'com.beamngrls.mechaniccompanion');
  assert.equal(conf.bundle?.createUpdaterArtifacts, true);
  assert.deepEqual(conf.bundle?.targets, ['nsis', 'msi']);

  const updater = conf.plugins?.updater;
  assert.ok(updater?.pubkey && updater.pubkey.length > 0);
  const decodedPub = Buffer.from(updater.pubkey, 'base64').toString('utf8');
  assert.ok(decodedPub.includes('B083B72BE9DAC34D'));
  assert.deepEqual(updater.endpoints, [
    'https://github.com/Aeulio/Aeulio-Companion/releases/latest/download/latest.json',
  ]);
  assert.equal(updater.requireSignedVersion, true);
  assert.equal(updater.windows?.installMode, 'passive');

  assert.match(cargoToml, /tauri-plugin-updater\s*=\s*"2"/);
  assert.ok(rust.includes('tauri_plugin_updater::Builder::new().build()'));
  assert.ok(!rust.includes('try_get_gh_token'));
  assert.ok(!rust.includes('RLS_GH_TOKEN'));
  assert.ok(!rust.includes('Unblock-File'));
  assert.ok(!rust.includes('spawn_silent_update_helper'));
  assert.ok(!rust.includes('fetch_github_json'));
  assert.ok(!rust.includes('download_file_ps'));
  assert.ok(!appUpdate.includes('Companion-BeamNG'));

  const dlSig =
    rust.match(/#\[tauri::command\]\s*async\s+fn\s+download_and_install_update\(([\s\S]*?)\)/)?.[1] ??
    '';
  assert.ok(!dlSig.includes('asset_url'));
  assert.ok(!dlSig.includes('asset_api_url'));
  assert.ok(!dlSig.includes('file_name'));
  assert.ok(!bridge.includes('assetApiUrl: assetApiUrl'));

  assert.ok(!rust.includes('Verified signed update available'));
  assert.ok(!rust.includes('No verified update is queued'));
  assert.ok(rust.includes('Signature will be verified before installation.'));
  assert.ok(rust.includes('Check for updates again before retrying.'));

  const settingsPage = readText('src/components/SettingsPage.tsx');
  assert.ok(settingsPage.includes('canInstallSignedDesktopUpdate'));
  assert.ok(settingsPage.includes('{canInstallUpdate && ('));
  assert.ok(settingsPage.includes('setUpdateInstallConsumed(true)'));
  assert.ok(settingsPage.includes('setUpdateInstallConsumed(false)'));
});
