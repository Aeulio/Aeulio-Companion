import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  AdviceCategory,
  AspirationType,
  BuildGoalType,
  DrivetrainType,
  MainTabId,
} from '../types/tuning';

export type AppLanguage = 'en' | 'id';

export const LANG_STORAGE_KEY = 'beamng_rls_lang_v1';

export function loadSavedLanguage(): AppLanguage {
  if (typeof window === 'undefined') return 'en';
  try {
    const raw = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (raw === 'en' || raw === 'id') return raw;
  } catch {
    // ignore storage errors
  }
  return 'en';
}

export function saveLanguage(lang: AppLanguage): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // ignore storage errors
  }
}

export const COPY = {
  en: {
    appName: 'BeamNG RLS Mechanic Companion',
    offlineMode: '100% offline',
    garage: 'Garage',
    backToGarage: 'Back to Garage',
    backToProject: 'Back to Project',
    update: 'Update',
    settings: 'Settings',
    importPc: 'Import .pc',
    resetDefault: 'Reset',
    setupWizard: 'Setup Wizard',
    newProjectWizard: 'New Project',
    newProjectShort: 'New Project',
    buildMode: 'Build goal',
    checkUpdateAria: 'Check GitHub for updates',
    importPcAria: 'Import BeamNG .pc file',
    resetDefaultAria: 'Reset parameters to preset defaults',
    quickGoalAria: 'Switch build goal',
    menuTuningAria: 'Tuning modules',

    tabs: {
      suspension: 'Suspension & Tires',
      alignment: 'Alignment & Brakes',
      engine: 'Engine & RLS',
      transmission: 'Transmission & Ratios',
      drag_lab: 'Drag Lab',
      troubleshooter: 'Handling Diagnoser',
      telemetry: 'Live Telemetry',
    } as Record<MainTabId, string>,

    goalLabLabels: {
      drag: 'Drag Lab',
      track: 'Track Lab',
      drift: 'Drift Lab',
      rally: 'Rally Lab',
      daily_cargo: 'Hauling Lab',
    } as Record<BuildGoalType, string>,

    categories: {
      suspension: 'Suspension & Tires',
      alignment: 'Alignment & Brakes',
      engine: 'Engine & RLS',
      transmission: 'Transmission',
    } as Record<AdviceCategory, string>,

    aspiration: {
      na: {
        label: 'Naturally Aspirated (NA)',
        short: 'NA',
        desc: 'No turbo or blower. Tune ignition timing, AFR, and close gear ratios.',
      },
      turbo: {
        label: 'Turbocharged',
        short: 'Turbo',
        desc: 'Controls boost-by-gear, wastegate PSI, anti-lag, boost cut, and overrun.',
      },
      supercharged: {
        label: 'Supercharged',
        short: 'Supercharger',
        desc: 'Strong torque right off idle. Watch AFR under load and traction in 1st and 2nd gear.',
      },
      diesel: {
        label: 'Diesel (Turbo / NA)',
        short: 'Diesel',
        desc: 'High low-end torque with a short redline. Built for heavy loads or diesel drag.',
      },
      ev: {
        label: 'Electric / EV',
        short: 'EV',
        desc: 'No fuel or ignition maps. Focus on springs, alignment, tires, and final drive.',
      },
    } as Record<AspirationType, { label: string; short: string; desc: string }>,

    drivetrain: {
      awd: {
        label: 'AWD (All-Wheel Drive)',
        short: 'AWD',
        desc: 'Full-time four-wheel traction with a center diff. Keep front and rear tire pressures close.',
      },
      '4wd': {
        label: '4WD (Transfer Case)',
        short: '4WD',
        desc: '2H / 4H / 4L transfer case with locking diffs for trucks, SUVs, off-road, hauling, and 4H drag.',
      },
      rwd: {
        label: 'RWD (Rear-Wheel Drive)',
        short: 'RWD',
        desc: 'Rear-driven setup suited to drifting, drag slicks, and balanced circuit driving.',
      },
      fwd: {
        label: 'FWD (Front-Wheel Drive)',
        short: 'FWD',
        desc: 'Front-driven setup. Needs anti-understeer balance, extra caster, and gentle launch boost.',
      },
    } as Record<DrivetrainType, { label: string; short: string; desc: string }>,

    goal: {
      drag: {
        label: 'Drag Race',
        short: 'Drag',
        desc: 'Set up for 1/4 and 1/2 mile launches, rear weight transfer, low tire pressure, and anti-lag.',
      },
      track: {
        label: 'Track / Circuit',
        short: 'Track',
        desc: 'Mid-corner grip, steady braking, negative camber, and tight RPM drops between shifts.',
      },
      drift: {
        label: 'Drift',
        short: 'Drift',
        desc: 'More steering angle, front bite, and a rear end that breaks loose predictably.',
      },
      rally: {
        label: 'Rally / Off-Road',
        short: 'Rally',
        desc: 'Softer long-travel springs, taller ride height, and damping tuned for bumps and jumps.',
      },
      daily_cargo: {
        label: 'Daily / Cargo Hauling',
        short: 'Hauling',
        desc: 'Stable with heavy cargo, strong 1st gear for hills, and lower highway RPM.',
      },
    } as Record<BuildGoalType, { label: string; short: string; desc: string }>,

    garageView: {
      title: 'Garage',
      subtitlePrefix: 'Open a saved car to pick up where you left off, import a ',
      subtitleSuffix: ' file, or start a new build.',
      savedProjects: 'Projects',
      storage: 'Storage',
      allFilter: 'All',
      searchPlaceholder: 'Search car, drivetrain, or goal',
      searchAria: 'Search saved projects',
      optimal: 'Target Met',
      inputMode: 'Input Data',
      needsCheck: 'to check',
      springFR: 'Springs F/R',
      transmission: 'Gearbox',
      updated: 'Updated',
      lastOpened: 'Last opened',
      deleteConfirm: 'Delete this project?',
      yes: 'Delete',
      cancel: 'Cancel',
      duplicate: 'Duplicate',
      duplicateAria: 'Duplicate project',
      deleteAria: 'Delete project',
      resume: 'Open',
      addProjectTitle: 'New Project',
      addProjectDesc: 'Four short steps to set up engine, drivetrain, and goal.',
      emptyTitle: 'No saved cars yet',
      emptyDescPrefix: 'Run the setup wizard, import a BeamNG ',
      emptyDescSuffix: ' file, or load a starter template below.',
      startWizardBtn: 'Start Setup Wizard',
      importFileBtn: 'Import .pc File',
      noMatch: 'No saved projects match your search or filter.',
      quickStartTitle: 'Starter templates',
    },

    starterTemplates: {
      awd_drag_turbo: {
        label: 'AWD Drag Turbo',
        subtitle: 'Hirochi Sunburst · Boost and race diff',
      },
      rwd_drift_turbo: {
        label: 'RWD Drift Spec',
        subtitle: 'Ibishu 200BX · Angle and throttle balance',
      },
      awd_rally_4wd: {
        label: '4WD Rally Gravel',
        subtitle: 'Ibishu Covet · Soft travel and locking diffs',
      },
      diesel_hauling: {
        label: 'Diesel Hauling',
        subtitle: 'Gavril T-Series · 18-speed and low-end torque',
      },
    } as Record<string, { label: string; subtitle: string }>,

    wizard: {
      stepTitles: ['Engine', 'Drivetrain', 'Goal', 'Data source'],
      stepOf: (cur: number, total: number, title: string) => `Step ${cur} of ${total} · ${title}`,
      offlineTag: 'Saved locally',
      step0Title: 'What engine are you running?',
      step0Desc:
        'This sets the baseline targets for AFR, boost, ignition, and gear ratios.',
      carNameLabel: 'Car or project name',
      carNamePlaceholder: 'Hirochi Sunburst, Gavril T-Series',
      dieselConfigLabel: 'Diesel setup:',
      turboDiesel: 'Turbo Diesel',
      naDiesel: 'Naturally Aspirated',
      step1Title: 'Which wheels are driven?',
      step1Desc:
        'Drivetrain changes tire pressure balance, spring stiffness split, and launch traction targets.',
      step2Title: 'What are you building this car for?',
      step2Desc:
        'Spring rates, camber, tire pressures, and gear spacing all depend on the job.',
      dragBaselineTitle: 'BeamNG drag timeslip (optional)',
      dragBaselineDesc:
        'Copy your numbers straight from the BeamNG drag strip timeslip, or leave fields at 0 to skip.',
      trackBaselineTitle: 'Current track benchmark (optional)',
      trackBaselineDesc:
        'Optional reference from BeamNG Time Trials so you can track lap gains later in Track Lab (leave at 0 to skip).',
      driftBaselineTitle: 'Current drift benchmark (optional)',
      driftBaselineDesc:
        'Optional starting benchmark from BeamNG drift zones or gymkhana (leave at 0 to skip).',
      rallyBaselineTitle: 'Current rally stage benchmark (optional)',
      rallyBaselineDesc:
        'Optional reference time and gravel pace from a BeamNG rally stage (leave at 0 to skip).',
      step3Title: 'Where should the numbers come from?',
      step3Desc:
        'Start from a preset, drop in a BeamNG .pc file, or open Live Telemetry right away.',
      manualTitle: 'Manual input',
      manualDesc: 'Start with adjustable baseline numbers, enter your own car settings, then ask Mechanic Buddy.',
      importTitle: 'Import .pc file',
      importDesc: 'Drop a BeamNG .pc JSON file to fill springs, camber, pressures, and gears.',
      udpTitle: 'Live telemetry',
      udpDesc: 'Jump straight to OBD readouts and live auto-tune over BeamNG UDP.',
      dropPrefix: 'Drop your ',
      dropSuffix: ' file here, or',
      pickFileBtn: 'Choose File',
      trySampleBtn: 'Load Sample .pc',
      parsedOk: (name: string, count: number) =>
        `Read ${name}: ${count} parameters ready to import.`,
      previous: 'Back',
      next: 'Next',
      saveOpen: 'Create Project',
      saveChanges: 'Save Changes',
    },

    settingsModal: {
      title: 'Settings',
      subtitle: 'Language, telemetry, and updates',
      closeAria: 'Close settings',
      languageLabel: 'Language',
      languageDesc: 'Applies immediately across menus, wizard, and mechanic controls.',
      enTitle: 'English',
      enDesc: 'Standard motorsport tuning copy',
      idTitle: 'Bahasa Indonesia',
      idDesc: 'Everyday Indonesian tuning copy',
      udpTitle: 'Live telemetry engine',
      udpDesktopDesc:
        'The Windows desktop app includes a built-in Rust UDP listener on ports 4444 and 4446. You do not need Python.',
      udpWebDesc:
        'Browser mode cannot open raw UDP sockets. Use the optional Python bridge script in Live Telemetry when running in a browser.',
      desktopReadyBadge: 'Built-in (no Python)',
      webBridgeBadge: 'Python bridge optional',
      versionLabel: 'Version',
      checkUpdatesBtn: 'Check Updates',
      doneBtn: 'Done',
    },

    updateModal: {
      title: 'App updates',
      closeAria: 'Close updates window',
      installedVersion: 'Installed',
      mode: 'Runtime',
      desktopMode: 'Windows Desktop (.exe)',
      webMode: 'Web / PWA',
      introPrefix: 'The app stays offline until you click ',
      introBtn: 'Check for Updates',
      introSuffix: '.',
      checking: 'Checking GitHub Releases...',
      newAvailable: (v: string) => `Version v${v} is available`,
      upToDate: 'Already up to date',
      restricted: 'GitHub Releases access blocked',
      failed: 'Could not check for updates',
      releasedLabel: 'Released',
      installerFile: 'Installer:',
      tipsTitle: 'To enable one-click downloads:',
      tip1Prefix: '1. Run ',
      tip1Suffix: ' once in PowerShell or Terminal, or',
      tip2Prefix: '2. Make the GitHub repo ',
      tip2Bold: 'Public',
      tip2Suffix: ' so the desktop app can download without signing in.',
      openReleasesBtn: 'Open GitHub',
      downloadInstallBtn: 'Update & Restart',
      downloading: 'Updating & restarting...',
      checkNowBtn: 'Check for Updates',
      recheckBtn: 'Check Again',
      checkingBtn: 'Checking...',
    },

    importModal: {
      title: 'Import BeamNG .pc file',
      closeAria: 'Close import dialog',
      dropPrefix: 'Drop a ',
      dropMiddle: ' file from ',
      pickFile: 'Choose File',
      loadSample: 'Load Sample',
      downloadSample: 'Download Sample',
      varsRead: (name: string, count: number) => `${name} · ${count} variables found`,
      cancel: 'Cancel',
      apply: 'Apply Setup',
    },

    mechanic: {
      panelAria: 'Mechanic Buddy panel',
      title: 'Mechanic Buddy',
      allOptimalSub: 'All checked parameters look balanced.',
      issuesSub: (c: number, w: number) => `${c} critical · ${w} suggestions`,
      optimalBadge: 'Balanced',
      checkBadge: 'Needs check',
      feedbackLabel: 'Describe how the car drives (offline)',
      feedbackPlaceholder: 'e.g. body roll in fast corners, wheelspin off the line',
      sendAria: 'Send handling note',
      allTab: (n: number) => `All (${n})`,
      issuesTab: (n: number) => `Check (${n})`,
      applyAll: (n: number) => `Apply All (${n})`,
      applyOne: 'Apply Fix',
      jumpTab: 'Open Tab',
      critical: 'Critical',
      warning: 'Tip',
      info: 'Note',
      current: 'Current',
      target: 'Target',
      autoTuneActive: 'Live auto-tune is on. Telemetry alerts adjust settings automatically.',
      autoTunePaused: 'Live auto-tune is off. Sliders only change when you click Apply Fix.',
      autoTuneTitle: (n: number) => `Live auto-tune log (${n})`,
      undoneLabel: 'Undone',
      autoLabel: 'Auto',
      undoPrevious: 'Restore Previous Values',
      replyHeader: 'Mechanic reply',
      closeReplyAria: 'Dismiss reply',
      recommendationApplied: 'Fix applied',
      applyRecommendation: 'Apply Fix',
      emptyIssues: 'Nothing flagged right now. Take it out for a test run.',
      undo: 'Undo',
      clearLog: 'Clear',
      quickPrompts: {
        drag: ['Optimize for an 8.5s 1/4 mile', 'Wheelspin on launch'],
        track: ['Optimize for faster cornering & lap time', 'Too much body roll in corners'],
        drift: ['Optimize for smooth drift angle', 'Rear snaps too quickly'],
        rally: ['Optimize for bumpy gravel stages', 'Bottoms out after jumps'],
        daily_cargo: ['Optimize for heavy cargo hauling', 'Struggles uphill with cargo'],
      } as Record<BuildGoalType, string[]>,
    },

    pwa: {
      installAria: 'Install app on Windows',
      installTitle: 'Install app for offline desktop use',
      installApp: 'Install App',
      installWindows: 'Desktop App',
      offlineBanner: 'Offline mode. Changes are saved locally.',
      gotIt: 'Done',
      modalTitleDesktop: 'Install on Windows',
      modalTitleIos: 'Install on iPhone or iPad',
      modalSubtitle: 'Runs in its own window and works offline.',
      closeAria: 'Close install guide',
      iosSteps: [
        'Tap Share in the Safari toolbar.',
        'Scroll down and choose Add to Home Screen.',
        'Tap Add to save the icon.',
      ],
      desktopStep1Before: 'Open this page directly in ',
      desktopStep1Mid: ' or ',
      desktopStep1After: ' rather than inside an embedded preview.',
      desktopStep2Before: 'Click ',
      desktopStep2Strong: 'Install App',
      desktopStep2Mid: ' at the right end of the address bar, or open menu ',
      desktopStep2After: '.',
      desktopStep3Before: 'Check ',
      desktopStep3Mid: ' or ',
      desktopStep3After: ' so it launches from Windows directly.',
      tipsHeading: 'What works offline:',
      tipsBodyBefore:
        'All calculators, Mechanic Buddy, and ',
      tipsBodyMid:
        ' imports run locally. For live BeamNG UDP telemetry in the browser, run ',
      tipsBodyAfter: ' from the Live Telemetry tab.',
      nativeTipBefore: 'On Windows, the standalone ',
      nativeTipAfter:
        ' release already listens on UDP ports 4444 and 4446 without Python.',
    },

    toasts: {
      projectCreated: (name: string) => `Created "${name}".`,
      projectDuplicated: (name: string) => `Duplicated "${name}".`,
      projectDeleted: 'Project deleted.',
      pcLoaded: (file: string, count: number) => `Loaded ${file} (${count} parameters).`,
      presetReady: (name: string) => `Preset loaded for ${name}.`,
      applied: (label: string) => `Applied: ${label}`,
      allApplied: 'Applied all Mechanic Buddy suggestions.',
      resetAll: 'Reset all parameters to preset defaults.',
      goalSwitched: (name: string) => `Build goal changed to ${name}.`,
      undone: (title: string) => `Reverted: ${title}`,
      projectFromPc: (file: string, count: number) =>
        `Created project from ${file} (${count} variables).`,
      pcImported: (file: string, count: number) => `Imported ${count} variables from ${file}.`,
      suspReset: 'Suspension and tires reset.',
      alignReset: 'Alignment and brakes reset.',
      engineReset: 'Engine and RLS settings reset.',
      transReset: 'Transmission, ratios, and diffs reset.',
    },
  },

  id: {
    appName: 'BeamNG RLS Mechanic Companion',
    offlineMode: '100% offline',
    garage: 'Garasi',
    backToGarage: 'Kembali ke Garasi',
    backToProject: 'Kembali ke Proyek',
    update: 'Update',
    settings: 'Setelan',
    importPc: 'Import .pc',
    resetDefault: 'Reset',
    setupWizard: 'Setup Wizard',
    newProjectWizard: 'Proyek Baru',
    newProjectShort: 'Proyek Baru',
    buildMode: 'Mode build',
    checkUpdateAria: 'Cek update di GitHub',
    importPcAria: 'Import file .pc BeamNG',
    resetDefaultAria: 'Kembalikan parameter ke bawaan preset',
    quickGoalAria: 'Ganti mode build',
    menuTuningAria: 'Menu tuning',

    tabs: {
      suspension: 'Suspensi & Ban',
      alignment: 'Alignment & Rem',
      engine: 'Mesin & RLS',
      transmission: 'Transmisi & Rasio',
      drag_lab: 'Drag Lab',
      troubleshooter: 'Diagnosa Handling',
      telemetry: 'Live Telemetry',
    } as Record<MainTabId, string>,

    goalLabLabels: {
      drag: 'Drag Lab',
      track: 'Track Lab',
      drift: 'Drift Lab',
      rally: 'Rally Lab',
      daily_cargo: 'Hauling Lab',
    } as Record<BuildGoalType, string>,

    categories: {
      suspension: 'Suspensi & Ban',
      alignment: 'Alignment & Rem',
      engine: 'Mesin & RLS',
      transmission: 'Transmisi',
    } as Record<AdviceCategory, string>,

    aspiration: {
      na: {
        label: 'Naturally Aspirated (NA)',
        short: 'NA',
        desc: 'Tanpa turbo atau blower. Atur timing pengapian, AFR, dan rasio gigi rapat.',
      },
      turbo: {
        label: 'Turbocharged',
        short: 'Turbo',
        desc: 'Atur boost-by-gear, wastegate PSI, anti-lag, boost cut, dan overrun.',
      },
      supercharged: {
        label: 'Supercharged',
        short: 'Supercharger',
        desc: 'Torsi langsung terasa dari putaran bawah. Pantau AFR dan traksi gigi 1 dan 2.',
      },
      diesel: {
        label: 'Diesel (Turbo / NA)',
        short: 'Diesel',
        desc: 'Torsi besar di RPM rendah dengan redline pendek. Pas untuk muatan berat atau drag diesel.',
      },
      ev: {
        label: 'Electric / EV',
        short: 'EV',
        desc: 'Tanpa peta bensin atau pengapian. Fokus di per, alignment, ban, dan final drive.',
      },
    } as Record<AspirationType, { label: string; short: string; desc: string }>,

    drivetrain: {
      awd: {
        label: 'AWD (All-Wheel Drive)',
        short: 'AWD',
        desc: 'Traksi 4 roda permanen dengan center diff. Jaga tekanan ban depan dan belakang seimbang.',
      },
      '4wd': {
        label: '4WD (Transfer Case)',
        short: '4WD',
        desc: 'Transfer case 2H / 4H / 4L dengan diff lock untuk pikap, SUV, off-road, angkut muatan, dan drag 4H.',
      },
      rwd: {
        label: 'RWD (Rear-Wheel Drive)',
        short: 'RWD',
        desc: 'Penggerak belakang. Cocok untuk drift, drag slicks, dan sirkuit.',
      },
      fwd: {
        label: 'FWD (Front-Wheel Drive)',
        short: 'FWD',
        desc: 'Penggerak depan. Perlu setelan anti-understeer, caster cukup, dan boost gigi awal yang halus.',
      },
    } as Record<DrivetrainType, { label: string; short: string; desc: string }>,

    goal: {
      drag: {
        label: 'Drag Race',
        short: 'Drag',
        desc: 'Setelan start 402m/800m, transfer bobot ke belakang, tekanan ban rendah, dan anti-lag.',
      },
      track: {
        label: 'Track / Circuit',
        short: 'Track',
        desc: 'Grip di tikungan cepat, rem stabil, camber negatif, dan jarak RPM antar gigi rapat.',
      },
      drift: {
        label: 'Drift',
        short: 'Drift',
        desc: 'Sudut belok lebar, ban depan menggigit, dan belakang mudah dikontrol saat meluncur.',
      },
      rally: {
        label: 'Rally / Off-Road',
        short: 'Rally',
        desc: 'Suspensi empuk bertravel panjang, bodi lebih tinggi, dan redaman tahan jalan rusak.',
      },
      daily_cargo: {
        label: 'Daily / Angkut Kargo',
        short: 'Kargo',
        desc: 'Stabil bawa beban berat, gigi 1 kuat di tanjakan, dan putaran mesin santai di tol.',
      },
    } as Record<BuildGoalType, { label: string; short: string; desc: string }>,

    garageView: {
      title: 'Garasi',
      subtitlePrefix: 'Pilih mobil untuk lanjut tuning terakhir, impor file ',
      subtitleSuffix: ', atau mulai proyek baru.',
      savedProjects: 'Proyek',
      storage: 'Penyimpanan',
      allFilter: 'Semua',
      searchPlaceholder: 'Cari mobil, drivetrain, atau mode',
      searchAria: 'Cari proyek tersimpan',
      optimal: 'Sesuai Target',
      inputMode: 'Input Data',
      needsCheck: 'perlu cek',
      springFR: 'Spring F/R',
      transmission: 'Transmisi',
      updated: 'Diubah',
      lastOpened: 'Terakhir dibuka',
      deleteConfirm: 'Hapus proyek ini?',
      yes: 'Hapus',
      cancel: 'Batal',
      duplicate: 'Duplikat',
      duplicateAria: 'Duplikat proyek',
      deleteAria: 'Hapus proyek',
      resume: 'Buka',
      addProjectTitle: 'Proyek Baru',
      addProjectDesc: 'Empat langkah singkat untuk pilih mesin, penggerak, dan tujuan.',
      emptyTitle: 'Belum ada mobil tersimpan',
      emptyDescPrefix: 'Mulai dari setup wizard, impor file ',
      emptyDescSuffix: ' dari BeamNG, atau pilih template di bawah.',
      startWizardBtn: 'Mulai Setup Wizard',
      importFileBtn: 'Import File .pc',
      noMatch: 'Tidak ada proyek yang cocok dengan pencarian atau filter.',
      quickStartTitle: 'Template siap pakai',
    },

    starterTemplates: {
      awd_drag_turbo: {
        label: 'AWD Drag Turbo',
        subtitle: 'Hirochi Sunburst · Boost dan race diff',
      },
      rwd_drift_turbo: {
        label: 'RWD Drift Spec',
        subtitle: 'Ibishu 200BX · Sudut belok dan throttle',
      },
      awd_rally_4wd: {
        label: '4WD Rally Gravel',
        subtitle: 'Ibishu Covet · Travel empuk dan locking diff',
      },
      diesel_hauling: {
        label: 'Diesel Hauling',
        subtitle: 'Gavril T-Series · 18-speed dan torsi bawah',
      },
    } as Record<string, { label: string; subtitle: string }>,

    wizard: {
      stepTitles: ['Mesin', 'Penggerak', 'Tujuan', 'Sumber data'],
      stepOf: (cur: number, total: number, title: string) => `Langkah ${cur} dari ${total} · ${title}`,
      offlineTag: 'Tersimpan lokal',
      step0Title: 'Mesin apa yang dipakai?',
      step0Desc:
        'Pilihan ini menentukan target awal AFR, boost, pengapian, dan rasio gigi.',
      carNameLabel: 'Nama mobil atau proyek',
      carNamePlaceholder: 'Hirochi Sunburst, Gavril T-Series',
      dieselConfigLabel: 'Tipe diesel:',
      turboDiesel: 'Turbo Diesel',
      naDiesel: 'Non-Turbo (NA)',
      step1Title: 'Pakai penggerak roda apa?',
      step1Desc:
        'Jenis penggerak mengatur keseimbangan tekanan ban, pembagian per, dan traksi saat start.',
      step2Title: 'Mobil ini dipakai untuk apa?',
      step2Desc:
        'Target kekerasan per, camber, tekanan ban, dan jarak gigi berubah sesuai tujuan.',
      dragBaselineTitle: 'Timeslip drag awal BeamNG (opsional)',
      dragBaselineDesc:
        'Salin langsung dari layar Timeslip drag strip BeamNG, atau isi 0 kalau belum ada patokan.',
      trackBaselineTitle: 'Catatan waktu track awal (opsional)',
      trackBaselineDesc:
        'Opsional: isi patokan lap dari Time Trial BeamNG buat perbandingan nanti di Track Lab (biarkan 0 kalau belum ada).',
      driftBaselineTitle: 'Catatan hasil drift awal (opsional)',
      driftBaselineDesc:
        'Opsional: catat skor drift atau sudut andalan dari BeamNG sekarang (biarkan 0 kalau belum ada).',
      rallyBaselineTitle: 'Catatan stage rally awal (opsional)',
      rallyBaselineDesc:
        'Opsional: catat waktu stage dan kecepatan rata-rata di gravel buat patokan di Rally Lab (biarkan 0 kalau belum ada).',
      step3Title: 'Mau mulai dari data mana?',
      step3Desc:
        'Pakai angka preset, unggah file .pc dari BeamNG, atau langsung buka Live Telemetry.',
      manualTitle: 'Input manual',
      manualDesc: 'Mulai dengan angka awal yang bebas kamu ubah sesuai mobil aslimu, lalu minta racikan ke Teman Mekanik.',
      importTitle: 'Import file .pc',
      importDesc: 'Tarik file JSON .pc untuk mengisi per, camber, tekanan ban, dan gigi otomatis.',
      udpTitle: 'Live telemetry',
      udpDesc: 'Langsung buka pembaca OBD dan auto-tune dari UDP BeamNG.',
      dropPrefix: 'Tarik file ',
      dropSuffix: ' ke sini, atau',
      pickFileBtn: 'Pilih File',
      trySampleBtn: 'Muat Contoh .pc',
      parsedOk: (name: string, count: number) =>
        `${name} terbaca: ${count} parameter siap dimasukkan.`,
      previous: 'Kembali',
      next: 'Lanjut',
      saveOpen: 'Buat Proyek',
      saveChanges: 'Simpan Perubahan',
    },

    settingsModal: {
      title: 'Setelan',
      subtitle: 'Bahasa, telemetri, dan update',
      closeAria: 'Tutup setelan',
      languageLabel: 'Bahasa',
      languageDesc: 'Langsung berlaku di menu, wizard, dan panel mekanik.',
      enTitle: 'English',
      enDesc: 'Istilah tuning standar internasional',
      idTitle: 'Bahasa Indonesia',
      idDesc: 'Bahasa Indonesia sehari-hari',
      udpTitle: 'Mesin live telemetry',
      udpDesktopDesc:
        'Aplikasi Windows ini sudah punya penerima UDP bawaan di Rust (port 4444 dan 4446). Tidak perlu install Python.',
      udpWebDesc:
        'Mode browser tidak bisa membuka port UDP langsung. Gunakan script Python opsional di tab Live Telemetry kalau dipakai lewat browser.',
      desktopReadyBadge: 'Bawaan (tanpa Python)',
      webBridgeBadge: 'Bridge Python opsional',
      versionLabel: 'Versi',
      checkUpdatesBtn: 'Cek Update',
      doneBtn: 'Selesai',
    },

    updateModal: {
      title: 'Update aplikasi',
      closeAria: 'Tutup jendela update',
      installedVersion: 'Terpasang',
      mode: 'Mode',
      desktopMode: 'Windows Desktop (.exe)',
      webMode: 'Web / PWA',
      introPrefix: 'Aplikasi tetap offline sampai kamu menekan ',
      introBtn: 'Cek Update',
      introSuffix: '.',
      checking: 'Mengecek GitHub Releases...',
      newAvailable: (v: string) => `Versi v${v} tersedia`,
      upToDate: 'Sudah versi terbaru',
      restricted: 'Akses GitHub Releases dibatasi',
      failed: 'Gagal mengecek update',
      releasedLabel: 'Dirilis',
      installerFile: 'Installer:',
      tipsTitle: 'Supaya download 1-klik berjalan lancar:',
      tip1Prefix: '1. Jalankan ',
      tip1Suffix: ' sekali di PowerShell atau Terminal, atau',
      tip2Prefix: '2. Ubah repository GitHub menjadi ',
      tip2Bold: 'Public',
      tip2Suffix: ' supaya aplikasi bisa mengunduh tanpa login.',
      openReleasesBtn: 'Buka GitHub',
      downloadInstallBtn: 'Update & Restart',
      downloading: 'Memasang update & restart...',
      checkNowBtn: 'Cek Update',
      recheckBtn: 'Cek Ulang',
      checkingBtn: 'Mengecek...',
    },

    importModal: {
      title: 'Import file .pc BeamNG',
      closeAria: 'Tutup dialog import',
      dropPrefix: 'Tarik file ',
      dropMiddle: ' dari folder ',
      pickFile: 'Pilih File',
      loadSample: 'Muat Contoh',
      downloadSample: 'Unduh Contoh',
      varsRead: (name: string, count: number) => `${name} · ${count} variabel terbaca`,
      cancel: 'Batal',
      apply: 'Terapkan',
    },

    mechanic: {
      panelAria: 'Panel Teman Mekanik',
      title: 'Teman Mekanik',
      allOptimalSub: 'Semua parameter yang dicek sudah seimbang.',
      issuesSub: (c: number, w: number) => `${c} kritis · ${w} saran`,
      optimalBadge: 'Aman',
      checkBadge: 'Perlu cek',
      feedbackLabel: 'Ceritakan rasa mobil di jalan (offline)',
      feedbackPlaceholder: 'Contoh: limbung di tikungan cepat, selip pas start',
      sendAria: 'Kirim catatan handling',
      allTab: (n: number) => `Semua (${n})`,
      issuesTab: (n: number) => `Cek (${n})`,
      applyAll: (n: number) => `Terapkan Semua (${n})`,
      applyOne: 'Terapkan Saran',
      jumpTab: 'Buka Tab',
      critical: 'Kritis',
      warning: 'Saran',
      info: 'Catatan',
      current: 'Saat ini',
      target: 'Target',
      autoTuneActive: 'Auto-tune live aktif. Gejala dari telemetri akan disesuaikan otomatis.',
      autoTunePaused: 'Auto-tune live mati. Slider hanya berubah saat kamu klik Terapkan Saran.',
      autoTuneTitle: (n: number) => `Log auto-tune (${n})`,
      undoneLabel: 'Dibatalkan',
      autoLabel: 'Otomatis',
      undoPrevious: 'Kembalikan Nilai Sebelumnya',
      replyHeader: 'Catatan mekanik',
      closeReplyAria: 'Tutup catatan mekanik',
      recommendationApplied: 'Saran diterapkan',
      applyRecommendation: 'Terapkan Saran',
      emptyIssues: 'Belum ada masalah yang terdeteksi. Coba bawa jalan dulu.',
      undo: 'Batal',
      clearLog: 'Hapus',
      quickPrompts: {
        drag: ['Optimalin dong, mau ngejar 8.5 detik', 'Ban gampang selip pas launch'],
        track: ['Optimalin setup buat lap time lebih kenceng', 'Bodi terlalu limbung di tikungan'],
        drift: ['Optimalin setup buat sudut drift stabil', 'Belakang terlalu cepat melintir'],
        rally: ['Optimalin setup buat stage gravel & loncatan', 'Suspensi mentok saat mendarat'],
        daily_cargo: ['Optimalin setup buat nanjak bawa kargo berat', 'Berat di tanjakan saat muatan penuh'],
      } as Record<BuildGoalType, string[]>,
    },

    pwa: {
      installAria: 'Pasang aplikasi di Windows',
      installTitle: 'Pasang aplikasi untuk dipakai offline',
      installApp: 'Pasang App',
      installWindows: 'App Desktop',
      offlineBanner: 'Mode offline. Semua perubahan tersimpan di perangkat ini.',
      gotIt: 'Selesai',
      modalTitleDesktop: 'Pasang di Windows',
      modalTitleIos: 'Pasang di iPhone atau iPad',
      modalSubtitle: 'Berjalan di jendela terpisah dan tetap bisa dibuka offline.',
      closeAria: 'Tutup panduan pasang',
      iosSteps: [
        'Ketuk Share di toolbar Safari.',
        'Gulir ke bawah lalu pilih Add to Home Screen.',
        'Ketuk Add untuk menaruh ikon di layar utama.',
      ],
      desktopStep1Before: 'Buka alamat aplikasi ini langsung di tab ',
      desktopStep1Mid: ' atau ',
      desktopStep1After: ', bukan di dalam frame preview.',
      desktopStep2Before: 'Klik ',
      desktopStep2Strong: 'Install App',
      desktopStep2Mid: ' di sisi kanan kolom alamat, atau lewat menu ',
      desktopStep2After: '.',
      desktopStep3Before: 'Centang ',
      desktopStep3Mid: ' atau ',
      desktopStep3After: ' supaya bisa dibuka langsung dari Windows.',
      tipsHeading: 'Yang berjalan offline:',
      tipsBodyBefore:
        'Semua hitungan, Teman Mekanik, dan impor file ',
      tipsBodyMid:
        ' diproses lokal. Kalau memakai versi browser dan butuh UDP live dari BeamNG, jalankan ',
      tipsBodyAfter: ' dari tab Live Telemetry.',
      nativeTipBefore: 'Untuk penggunaan paling praktis, rilis ',
      nativeTipAfter:
        ' Windows sudah menerima UDP port 4444 dan 4446 tanpa perlu Python.',
    },

    toasts: {
      projectCreated: (name: string) => `Proyek "${name}" dibuat.`,
      projectDuplicated: (name: string) => `"${name}" diduplikasi.`,
      projectDeleted: 'Proyek dihapus.',
      pcLoaded: (file: string, count: number) => `${file} dimuat (${count} parameter).`,
      presetReady: (name: string) => `Preset awal untuk ${name} siap dipakai.`,
      applied: (label: string) => `Diterapkan: ${label}`,
      allApplied: 'Semua saran Teman Mekanik sudah diterapkan.',
      resetAll: 'Semua parameter dikembalikan ke preset awal.',
      goalSwitched: (name: string) => `Mode build diganti ke ${name}.`,
      undone: (title: string) => `Dibatalkan: ${title}`,
      projectFromPc: (file: string, count: number) =>
        `Proyek dibuat dari ${file} (${count} variabel).`,
      pcImported: (file: string, count: number) => `${count} variabel diimpor dari ${file}.`,
      suspReset: 'Suspensi dan ban direset.',
      alignReset: 'Alignment dan rem direset.',
      engineReset: 'Setelan mesin dan RLS direset.',
      transReset: 'Transmisi, rasio gigi, dan diff direset.',
    },
  },
} as const;

export type TranslationDict = (typeof COPY)['en'] | (typeof COPY)['id'];

interface I18nContextValue {
  lang: AppLanguage;
  setLang: (next: AppLanguage) => void;
  t: TranslationDict;
  formatRelativeTime: (iso: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'en',
  setLang: () => undefined,
  t: COPY.en,
  formatRelativeTime: () => '',
});

export function formatRelativeTimeLocalized(iso: string, lang: AppLanguage): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return lang === 'en' ? 'recently' : 'baru saja';
  const diffSec = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (diffSec < 60) return lang === 'en' ? 'just now' : 'baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return lang === 'en' ? `${diffMin}m ago` : `${diffMin} mnt lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return lang === 'en' ? `${diffHr}h ago` : `${diffHr} jam lalu`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return lang === 'en' ? `${diffDay}d ago` : `${diffDay} hari lalu`;
  try {
    return new Date(then).toLocaleDateString(lang === 'en' ? 'en-US' : 'id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return lang === 'en' ? 'earlier' : 'sebelumnya';
  }
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<AppLanguage>(() => loadSavedLanguage());

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = (next: AppLanguage) => {
    setLangState(next);
    saveLanguage(next);
  };

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      setLang,
      t: COPY[lang],
      formatRelativeTime: (iso: string) => formatRelativeTimeLocalized(iso, lang),
    }),
    [lang]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
