import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareSemver, extractInstallerAsset } from './appUpdate';

test('compareSemver mendeteksi versi lebih baru dengan benar', () => {
  assert.ok(compareSemver('1.0.0', '1.1.0') > 0);
  assert.ok(compareSemver('1.0.0', 'v1.0.1') > 0);
  assert.ok(compareSemver('1.2.0', '2.0.0') > 0);
  assert.equal(compareSemver('1.1.0', '1.1.0'), 0);
  assert.equal(compareSemver('1.1.0', 'v1.1.0-rc1'), 0);
  assert.ok(compareSemver('1.2.0', '1.1.9') < 0);
});

test('extractInstallerAsset memprioritaskan setup .exe, lalu .exe, lalu .msi', () => {
  const mixed = [
    {
      name: 'version.json',
      browser_download_url: 'https://github.com/Aeulio/Companion-BeamNG/releases/download/latest/version.json',
    },
    {
      name: 'BeamNG-RLS_1.1.0_x64_en-US.msi',
      browser_download_url: 'https://github.com/Aeulio/Companion-BeamNG/releases/download/latest/BeamNG-RLS_1.1.0_x64_en-US.msi',
    },
    {
      name: 'BeamNG-RLS_1.1.0_x64-setup.exe',
      browser_download_url: 'https://github.com/Aeulio/Companion-BeamNG/releases/download/latest/BeamNG-RLS_1.1.0_x64-setup.exe',
      url: 'https://api.github.com/repos/Aeulio/Companion-BeamNG/releases/assets/123',
    },
  ];
  const picked = extractInstallerAsset(mixed);
  assert.ok(picked);
  assert.equal(picked.name, 'BeamNG-RLS_1.1.0_x64-setup.exe');
  assert.equal(
    picked.apiUrl,
    'https://api.github.com/repos/Aeulio/Companion-BeamNG/releases/assets/123'
  );

  const msiOnly = [
    {
      name: 'app.msi',
      browser_download_url: 'https://github.com/Aeulio/Companion-BeamNG/releases/download/latest/app.msi',
    },
  ];
  assert.equal(extractInstallerAsset(msiOnly)?.name, 'app.msi');
  assert.equal(extractInstallerAsset([]), null);
});
