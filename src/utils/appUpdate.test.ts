import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canInstallSignedDesktopUpdate,
  checkGithubUpdateWeb,
  compareSemver,
  evaluateUpdateAvailability,
  extractInstallerAsset,
  isAllowedGithubUrl,
  localizeUpdateMessage,
  parseReleaseMeta,
  stripReleaseMeta,
} from './appUpdate';

test('compareSemver mendeteksi versi lebih baru dengan benar', () => {
  assert.ok(compareSemver('1.0.0', '1.1.0') > 0);
  assert.ok(compareSemver('1.0.0', 'v1.0.1') > 0);
  assert.ok(compareSemver('1.2.0', '2.0.0') > 0);
  assert.equal(compareSemver('1.1.0', '1.1.0'), 0);
  assert.ok(compareSemver('1.2.0-rc.1', '1.2.0') > 0);
  assert.ok(compareSemver('1.2.0', '1.2.0-rc.1') < 0);
  assert.ok(compareSemver('1.2.0-rc.1', '1.2.0-rc.2') > 0);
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

test('extractInstallerAsset menolak URL non-resmi', () => {
  const spoofed = [
    {
      name: 'BeamNG-RLS_1.2.0_x64-setup.exe',
      browser_download_url: 'https://evil.example/BeamNG-RLS_1.2.0_x64-setup.exe',
      url: 'https://evil.example/api/asset/1',
    },
  ];
  assert.equal(extractInstallerAsset(spoofed), null);
});

test('isAllowedGithubUrl mengizinkan hanya repo resmi dan menolak alias lama serta URL asing', () => {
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
    false
  );
  assert.equal(
    isAllowedGithubUrl('https://github.com/Aeulio/Aeulio-Companion-evil/releases/download/latest/app.exe'),
    false
  );
  assert.equal(
    isAllowedGithubUrl('https://evil.com/Aeulio/Aeulio-Companion/app.exe'),
    false
  );
  assert.equal(
    isAllowedGithubUrl('https://github.com/Aeulio/Aeulio-Companion/../../other/repo'),
    false
  );
  assert.equal(
    isAllowedGithubUrl('https://github.com/Aeulio/Aeulio-Companion/%2e%2e/other/repo'),
    false
  );
  assert.equal(
    isAllowedGithubUrl('https://github.com/Aeulio/Aeulio-Companion/%2fother'),
    false
  );
  assert.equal(
    isAllowedGithubUrl('https://user:pass@github.com/Aeulio/Aeulio-Companion/releases'),
    false
  );
  assert.equal(
    isAllowedGithubUrl('https://github.com:443/Aeulio/Aeulio-Companion/releases'),
    false
  );
  assert.equal(
    isAllowedGithubUrl('http://github.com/Aeulio/Aeulio-Companion/releases'),
    false
  );
  assert.equal(
    isAllowedGithubUrl('https://github.com/Aeulio/Aeulio-Companion\\evil'),
    false
  );
  assert.equal(
    isAllowedGithubUrl(`https://github.com/Aeulio/Aeulio-Companion/releases/${'a'.repeat(2048)}`),
    false
  );
});

test('localizeUpdateMessage & checkGithubUpdateWeb mengikuti bahasa EN vs ID', async () => {
  const sampleAvailable = {
    status: 'update_available' as const,
    currentVersion: '1.1.3',
    latestVersion: '1.1.4',
    commitSha: '627e32c',
    runNumber: 16,
    message: 'Update baru tersedia: v1.1.4 (build #16 · 627e32c)',
  };
  assert.equal(
    localizeUpdateMessage(sampleAvailable, 'en'),
    'New update available: v1.1.4 (build #16 · 627e32c)!'
  );
  assert.equal(
    localizeUpdateMessage(sampleAvailable, 'id'),
    'Update baru tersedia: v1.1.4 (build #16 · 627e32c)!'
  );

  const sampleUpToDate = {
    status: 'up_to_date' as const,
    currentVersion: '1.1.3',
    message: 'Aplikasi sudah versi paling baru (v1.1.3).',
  };
  assert.equal(
    localizeUpdateMessage(sampleUpToDate, 'en'),
    'App is already up to date (v1.1.3).'
  );

  const origFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        tag_name: 'latest',
        name: 'BeamNG RLS Mechanic Companion v1.1.3',
        body: '<!-- rls-meta: version=1.1.3;sha=627e32c;run=16 -->',
        assets: [
          {
            name: 'BeamNG.RLS.Mechanic.Companion_1.1.3_x64-setup.exe',
            browser_download_url:
              'https://github.com/Aeulio/Aeulio-Companion/releases/download/latest/BeamNG.RLS.Mechanic.Companion_1.1.3_x64-setup.exe',
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;
  try {
    const enRes = await checkGithubUpdateWeb('1.1.3', '0c9e99a', 14, 'en');
    assert.equal(enRes.status, 'update_available');
    assert.equal(enRes.message, 'New update available: v1.1.3 (build #16 · 627e32c)!');

    const idRes = await checkGithubUpdateWeb('1.1.3', '0c9e99a', 14, 'id');
    assert.equal(idRes.status, 'update_available');
    assert.equal(idRes.message, 'Update baru tersedia: v1.1.3 (build #16 · 627e32c)!');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('checkGithubUpdateWeb menolak html_url dan assetUrl di luar repository resmi', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        tag_name: 'v1.2.1',
        name: 'v1.2.1',
        html_url: 'https://evil.example/fake-release',
        body: '',
        assets: [
          {
            name: 'BeamNG-RLS_1.2.1_x64-setup.exe',
            browser_download_url: 'https://evil.example/malware.exe',
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;
  try {
    const res = await checkGithubUpdateWeb('1.2.0', '', 0, 'en');
    assert.equal(res.status, 'update_available');
    assert.equal(res.assetName, null);
    assert.equal(res.releasePageUrl, 'https://github.com/Aeulio/Aeulio-Companion/releases');
    assert.equal(res.assetUrl, 'https://github.com/Aeulio/Aeulio-Companion/releases');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('localizeUpdateMessage preserves pre-install signature wording for signed updates', () => {
  const signedAvailable = {
    status: 'update_available' as const,
    currentVersion: '1.2.0',
    latestVersion: '1.2.1',
    signed: true,
    message: 'Update available: v1.2.1. Signature will be verified before installation.',
  };

  assert.equal(
    localizeUpdateMessage(signedAvailable, 'en'),
    'Update available: v1.2.1. Signature will be verified before installation.'
  );
  assert.equal(
    localizeUpdateMessage(signedAvailable, 'id'),
    'Update tersedia: v1.2.1. Tanda tangan akan diverifikasi sebelum instalasi.'
  );
  assert.ok(!localizeUpdateMessage(signedAvailable, 'en').toLowerCase().includes('verified signed'));
});

test('canInstallSignedDesktopUpdate blocks unsigned, web, and consumed update states', () => {
  const signedUpdate = {
    status: 'update_available' as const,
    currentVersion: '1.2.0',
    latestVersion: '1.2.1',
    signed: true,
    message: 'Update available: v1.2.1.',
  };
  const unsignedUpdate = { ...signedUpdate, signed: false };
  const missingSignedFlag = {
    status: 'update_available' as const,
    currentVersion: '1.2.0',
    latestVersion: '1.2.1',
    message: 'Update available: v1.2.1.',
  };

  assert.equal(
    canInstallSignedDesktopUpdate({
      updateResult: signedUpdate,
      inDesktopApp: true,
      installAttemptConsumed: false,
    }),
    true
  );
  assert.equal(
    canInstallSignedDesktopUpdate({
      updateResult: signedUpdate,
      inDesktopApp: true,
      installAttemptConsumed: true,
    }),
    false
  );
  assert.equal(
    canInstallSignedDesktopUpdate({
      updateResult: unsignedUpdate,
      inDesktopApp: true,
      installAttemptConsumed: false,
    }),
    false
  );
  assert.equal(
    canInstallSignedDesktopUpdate({
      updateResult: missingSignedFlag,
      inDesktopApp: true,
      installAttemptConsumed: false,
    }),
    false
  );
  assert.equal(
    canInstallSignedDesktopUpdate({
      updateResult: signedUpdate,
      inDesktopApp: false,
      installAttemptConsumed: false,
    }),
    false
  );
  assert.equal(
    canInstallSignedDesktopUpdate({
      updateResult: { ...signedUpdate, status: 'up_to_date' },
      inDesktopApp: true,
      installAttemptConsumed: false,
    }),
    false
  );
});
