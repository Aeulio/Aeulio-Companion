import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  compareSemver,
  evaluateUpdateAvailability,
  extractInstallerAsset,
  isAllowedGithubUrl,
  parseReleaseMeta,
  stripReleaseMeta,
} from './appUpdate';

test('compareSemver mendeteksi versi lebih baru dengan benar', () => {
  assert.ok(compareSemver('1.0.0', '1.1.0') > 0);
  assert.ok(compareSemver('1.0.0', 'v1.0.1') > 0);
  assert.ok(compareSemver('1.2.0', '2.0.0') > 0);
  assert.equal(compareSemver('1.1.0', '1.1.0'), 0);
  assert.equal(compareSemver('1.1.0', 'v1.1.0-rc1'), 0);
  assert.ok(compareSemver('1.2.0', '1.1.9') < 0);
});

test('parseReleaseMeta membaca rls-meta comment dan fallback release notes lama', () => {
  const body = `<!-- rls-meta: version=1.1.2;sha=a1b2c3d999;run=14;published=2026-12-29T16:00:00Z -->
## BeamNG RLS Mechanic Companion v1.1.2`;
  const meta = parseReleaseMeta(body);
  assert.equal(meta.version, '1.1.2');
  assert.equal(meta.commitSha, 'a1b2c3d');
  assert.equal(meta.runNumber, 14);
  assert.equal(meta.publishedAt, '2026-12-29T16:00:00Z');
  assert.equal(stripReleaseMeta(body), '## BeamNG RLS Mechanic Companion v1.1.2');

  const legacy = 'Build otomatis dari GitHub Actions (run #9, commit `deadbee`).';
  const legacyMeta = parseReleaseMeta(legacy);
  assert.equal(legacyMeta.runNumber, 9);
  assert.equal(legacyMeta.commitSha, 'deadbee');
});

test('evaluateUpdateAvailability mendeteksi update dari commit SHA atau run number meski semver sama', () => {
  assert.deepEqual(
    evaluateUpdateAvailability({
      currentVersion: '1.1.2',
      currentSha: '1111111',
      currentRun: 10,
      latestVersion: '1.1.2',
      latestSha: '2222222',
      latestRun: 11,
    }),
    { isUpdate: true, reason: 'run' }
  );

  assert.deepEqual(
    evaluateUpdateAvailability({
      currentVersion: '1.1.2',
      currentSha: '1111111',
      latestVersion: '1.1.2',
      latestSha: '2222222',
    }),
    { isUpdate: true, reason: 'sha' }
  );

  assert.deepEqual(
    evaluateUpdateAvailability({
      currentVersion: '1.1.2',
      currentSha: '2222222',
      currentRun: 11,
      latestVersion: '1.1.2',
      latestSha: '2222222',
      latestRun: 11,
    }),
    { isUpdate: false, reason: 'none' }
  );

  assert.deepEqual(
    evaluateUpdateAvailability({
      currentVersion: '1.1.1',
      latestVersion: '1.1.2',
    }),
    { isUpdate: true, reason: 'semver' }
  );
});

test('extractInstallerAsset memprioritaskan setup .exe, lalu .exe, lalu .msi', () => {
  const mixed = [
    {
      name: 'version.json',
      browser_download_url: 'https://github.com/Aeulio/Aeulio-Companion/releases/download/latest/version.json',
    },
    {
      name: 'BeamNG-RLS_1.1.0_x64_en-US.msi',
      browser_download_url: 'https://github.com/Aeulio/Aeulio-Companion/releases/download/latest/BeamNG-RLS_1.1.0_x64_en-US.msi',
    },
    {
      name: 'BeamNG-RLS_1.1.0_x64-setup.exe',
      browser_download_url: 'https://github.com/Aeulio/Aeulio-Companion/releases/download/latest/BeamNG-RLS_1.1.0_x64-setup.exe',
      url: 'https://api.github.com/repos/Aeulio/Aeulio-Companion/releases/assets/123',
    },
  ];
  const picked = extractInstallerAsset(mixed);
  assert.ok(picked);
  assert.equal(picked.name, 'BeamNG-RLS_1.1.0_x64-setup.exe');
  assert.equal(
    picked.apiUrl,
    'https://api.github.com/repos/Aeulio/Aeulio-Companion/releases/assets/123'
  );

  const msiOnly = [
    {
      name: 'app.msi',
      browser_download_url: 'https://github.com/Aeulio/Aeulio-Companion/releases/download/latest/app.msi',
    },
  ];
  assert.equal(extractInstallerAsset(msiOnly)?.name, 'app.msi');
  assert.equal(extractInstallerAsset([]), null);
});

test('isAllowedGithubUrl mengizinkan repo resmi & alias lama, menolak URL asing/mirip', () => {
  assert.equal(
    isAllowedGithubUrl(
      'https://github.com/Aeulio/Aeulio-Companion/releases/download/latest/BeamNG.RLS.Mechanic.Companion_1.1.2_x64-setup.exe'
    ),
    true
  );
  assert.equal(
    isAllowedGithubUrl('https://api.github.com/repos/Aeulio/Aeulio-Companion/releases/assets/966429195'),
    true
  );
  assert.equal(
    isAllowedGithubUrl('https://github.com/Aeulio/Companion-BeamNG/releases/tag/latest'),
    true
  );
  assert.equal(
    isAllowedGithubUrl('https://github.com/Aeulio/Aeulio-Companion-evil/releases/download/latest/app.exe'),
    false
  );
  assert.equal(
    isAllowedGithubUrl('https://evil.com/Aeulio/Aeulio-Companion/app.exe'),
    false
  );
});
