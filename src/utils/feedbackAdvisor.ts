import {
  PartialTuningPatch,
  TuningState,
  VehicleSetup,
} from '../types/tuning';

export interface FeedbackChangePreview {
  label: string;
  fromText: string;
  toText: string;
}

export interface FeedbackRecommendation {
  id: string;
  query: string;
  matchedTopics: string[];
  reply: string;
  changes: FeedbackChangePreview[];
  patch?: PartialTuningPatch;
  suggestedTab?: 'suspension' | 'alignment' | 'engine' | 'transmission' | 'drag_lab';
  createdAt: number;
}

export const QUICK_FEEDBACK_PROMPTS = [
  'Mobil terlalu limbung, mau lebih satset pas belok',
  'Ban gampang selip pas launch / start',
  'Suspensi kerasa keras banget & mental-mental',
  'Turbo lag parah, mau lebih responsif',
];

export function getQuickFeedbackPrompts(goal: VehicleSetup['goal']): string[] {
  switch (goal) {
    case 'track':
      return [
        'Mobil terlalu limbung, mau lebih satset pas belok',
        'Rem gampang ngunci pas late braking',
        'Pantat nyapu pas keluar tikungan cepat',
      ];
    case 'rally':
      return [
        'Suspensi kerasa keras banget & mental-mental',
        'Mobil terlalu ceper, sering mentok batu',
        'Pantat liar pas keluar tikungan tanah',
      ];
    case 'drift':
      return [
        'Pantat kurang bebas pas mau masuk drift',
        'Turbo lag parah, mau lebih responsif',
        'Depan kurang gigit pas belok / transisi',
      ];
    case 'daily_cargo':
      return [
        'Gigi 1 berat banget pas start nanjak bawa kargo',
        'Belakang ambles & limbung bawa muatan',
        'RPM tol terlalu tinggi & boros',
      ];
    case 'drag':
    default:
      return [
        'Ban gampang selip pas launch / start',
        'Turbo lag parah, mau lebih responsif',
        'Mobil terlalu limbung, mau lebih satset pas belok',
      ];
  }
}

function fmt(val: number, decimals = 0): string {
  return val.toLocaleString('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function roundTo(val: number, step: number): number {
  return Math.round(val / step) * step;
}

/**
 * Mesin analisa keluhan bebas berbahasa Indonesia (100% offline, tanpa API/internet).
 * Mendeteksi multi-keluhan sekaligus (mis. "limbung + mau lebih satset pas belok")
 * dan menghitung saran angka konkret langsung dari nilai slider saat ini.
 */
export function analyzeUserFeedback(
  rawQuery: string,
  setup: VehicleSetup,
  tune: TuningState
): FeedbackRecommendation {
  const query = rawQuery.trim();
  const q = query.toLowerCase();
  const { suspension: sus, alignment: aln, engine: eng, transmission: tr } = tune;

  const isBoosted =
    setup.aspiration === 'turbo' ||
    setup.aspiration === 'supercharged' ||
    (setup.aspiration === 'diesel' && setup.dieselHasTurbo !== false);

  const nextSus: Partial<TuningState['suspension']> = {};
  const nextAln: Partial<TuningState['alignment']> = {};
  const nextEng: Partial<TuningState['engine']> = {};
  const nextTr: Partial<TuningState['transmission']> = {};
  const changes: FeedbackChangePreview[] = [];
  const matchedTopics: string[] = [];
  const replyParts: string[] = [];
  let suggestedTab: FeedbackRecommendation['suggestedTab'] = 'suspension';

  const setSus = (
    key: keyof TuningState['suspension'],
    val: number,
    label: string,
    unit: string,
    decimals = 0
  ) => {
    if (nextSus[key] !== undefined) return;
    if (Math.abs(val - sus[key]) < (decimals === 0 ? 1 : 0.004)) return;
    nextSus[key] = val;
    changes.push({
      label,
      fromText: `${fmt(sus[key], decimals)} ${unit}`,
      toText: `${fmt(val, decimals)} ${unit}`,
    });
  };

  const setAln = (
    key: keyof TuningState['alignment'],
    val: number,
    label: string,
    unit: string,
    decimals = 2
  ) => {
    if (nextAln[key] !== undefined) return;
    if (Math.abs(val - aln[key]) < 0.02) return;
    nextAln[key] = val;
    changes.push({
      label,
      fromText: `${fmt(aln[key], decimals)}${unit}`,
      toText: `${fmt(val, decimals)}${unit}`,
    });
  };

  const setEng = (
    key: 'targetAfr' | 'ignitionTimingDeg' | 'maxAntiLagPower' | 'decelExtraFuelPct' | 'decelSparkRetard' | 'afterfireInstantAmt' | 'boostCutBar',
    val: number,
    label: string,
    unit: string,
    decimals = 1
  ) => {
    if (nextEng[key] !== undefined) return;
    if (Math.abs(val - eng[key]) < 0.02) return;
    nextEng[key] = val;
    changes.push({
      label,
      fromText: `${fmt(eng[key], decimals)}${unit}`,
      toText: `${fmt(val, decimals)}${unit}`,
    });
  };

  // 1. LIMBUNG / BODY ROLL (menyesuaikan mode Hauling vs Track/Umum)
  if (/limbung|goyang|miring|ayun|ngelo?yor|body\s*roll|empuk|lemas|ambles/.test(q)) {
    matchedTopics.push(setup.goal === 'daily_cargo' ? 'Topangan Kargo Anti-Limbung' : 'Anti-Limbung');
    const sf = clamp(roundTo(sus.springFront * (setup.goal === 'daily_cargo' ? 1.12 : 1.18), 1000), 20000, 160000);
    const sr = clamp(roundTo(sus.springRear * (setup.goal === 'daily_cargo' ? 1.24 : 1.18), 1000), 20000, 180000);
    const bf = clamp(roundTo(sus.bumpFront * 1.16, 100), 2000, 16000);
    const rf = clamp(roundTo(sus.reboundFront * 1.18, 100), 3000, 22000);
    setSus('springFront', sf, 'Spring Depan', 'N/m');
    setSus('springRear', sr, 'Spring Belakang', 'N/m');
    setSus('bumpFront', bf, 'Bump Depan', 'N/m/s');
    setSus('reboundFront', rf, 'Rebound Depan', 'N/m/s');
    if (setup.goal === 'daily_cargo') {
      const hr = Number(clamp(sus.heightRear + 0.02, -0.05, 0.16).toFixed(3));
      setSus('heightRear', hr, 'Tinggi Belakang', 'm', 3);
      replyParts.push(
        `Buat hauling kargo biar nggak ambles & goyang, kita kencengin spring belakang +24%, naikin sedikit tinggi belakang biar nggak nungging bawa beban, dan tambah redaman depan supaya bodi stabil.`
      );
    } else if (setup.goal === 'rally') {
      replyParts.push(
        `Untuk rally, kita kencengin spring & redaman secukupnya supaya nggak gampang limbung tapi tetap mempertahankan ground clearance aman buat tanah/batu.`
      );
    } else {
      const hf = Number(clamp(sus.heightFront - 0.015, -0.08, 0.14).toFixed(3));
      setSus('heightFront', hf, 'Tinggi Depan', 'm', 3);
      replyParts.push(
        `Biar nggak limbung & gampang miring, kita kencengin spring depan-belakang ~18%, naikin redaman bump/rebound biar ayunan langsung berhenti, dan turunin sedikit tinggi depan biar center of gravity lebih rendah.`
      );
    }
  }

  // 2. SATSET BELOK / RESPONSIF / UNDERSTEER (bukan keluhan 'keluar tikungan' yang fokus traksi)
  const isTurnInComplaint =
    /sat\s*set|satset|belok|turn\s*in|understeer|nyelonong|lincah|agresif|responsif\s*setir/.test(q) ||
    (/(nikung|tikung)/.test(q) && !/keluar\s*tikung/.test(q));
  if (isTurnInComplaint) {
    matchedTopics.push('Belok Satset');
    const cf = Number(clamp(Math.min(aln.camberFront - 0.8, -1.6), -4.5, 0).toFixed(2));
    const tf = Number(clamp(aln.toeAdjustFront - 0.15, -0.8, 0.2).toFixed(2));
    const caster = Number(clamp(aln.upperCasterFront + 0.8, 0, 5.5).toFixed(2));
    const pf = Number(clamp(sus.tirePressureFront - 1.5, 16, 40).toFixed(1));
    setAln('camberFront', cf, 'Camber Depan', '%', 2);
    setAln('toeAdjustFront', tf, 'Toe Depan (Sedikit Toe-Out)', '%', 2);
    setAln('upperCasterFront', caster, 'Caster Depan', '%', 2);
    setSus('tirePressureFront', pf, 'Tekanan Ban Depan', 'PSI', 1);
    if (!matchedTopics.includes('Anti-Limbung')) suggestedTab = 'alignment';
    replyParts.push(
      `Supaya hidung mobil lebih satset masuk tikungan, tambah camber negatif depan, kasih sedikit toe-out, tambah caster biar balik setir mantap, dan turunin sedikit PSI ban depan biar tapak karet lebih menggigit.`
    );
  }

  // 3. TERLALU KERAS / MENTAL / STIFF
  if (/keras|kaku|mental|loncat|mantul|sakit\s*pinggang|kasar|stiff/.test(q)) {
    matchedTopics.push('Lebih Empuk');
    const sf = clamp(roundTo(sus.springFront * 0.82, 1000), 18000, 140000);
    const sr = clamp(roundTo(sus.springRear * 0.82, 1000), 18000, 140000);
    const bf = clamp(roundTo(sus.bumpFront * 0.84, 100), 1800, 14000);
    const br = clamp(roundTo(sus.bumpRear * 0.84, 100), 1800, 14000);
    setSus('springFront', sf, 'Spring Depan', 'N/m');
    setSus('springRear', sr, 'Spring Belakang', 'N/m');
    setSus('bumpFront', bf, 'Bump Depan', 'N/m/s');
    setSus('bumpRear', br, 'Bump Belakang', 'N/m/s');
    replyParts.push(
      `Kalau rasanya terlalu keras & mental-mental di jalan nggak rata, kita empukin spring & bump damping sekitar 16–18% biar ban tetap nempel aspal/tanah tanpa loncat.`
    );
  }

  // 4. OVERSTEER / PANTAT NYAPU / NGEPOT
  if (/oversteer|pantat\s*(nyapu|buang|liar|geser)|ngepot|melintir|ekor/.test(q)) {
    matchedTopics.push('Stabilkan Belakang');
    const sr = clamp(roundTo(sus.springRear * 0.88, 1000), 18000, 140000);
    const trRear = Number(clamp(Math.max(aln.toeAdjustRear + 0.15, 0.2), -0.5, 0.6).toFixed(2));
    const pr = Number(clamp(sus.tirePressureRear - 2, 15, 45).toFixed(1));
    const rbRear = clamp(roundTo(sus.reboundRear * 1.12, 100), 3000, 22000);
    setSus('springRear', sr, 'Spring Belakang', 'N/m');
    setSus('reboundRear', rbRear, 'Rebound Belakang', 'N/m/s');
    setAln('toeAdjustRear', trRear, 'Toe Belakang (Toe-In)', '%', 2);
    setSus('tirePressureRear', pr, 'Tekanan Ban Belakang', 'PSI', 1);
    replyParts.push(
      `Biar pantat nggak gampang nyapu, kita kasih sedikit toe-in belakang (+0.20%), empukin spring belakang, dan turunin sedikit tekanan ban belakang biar grip belakang makin nempel.`
    );
  }

  // 5. SELIP SAAT LAUNCH / KURANG SLIDE DRIFT (sadar mode goal!)
  if (/kurang\s*(bebas|ngepot|slide|buang)|susah\s*(drift|nyamping)/.test(q)) {
    matchedTopics.push('Drift Rear Slide');
    setSus('tirePressureRear', Number(clamp(Math.max(sus.tirePressureRear + 5, 38), 28, 50).toFixed(1)), 'Tekanan Ban Belakang', 'PSI', 1);
    setAln('camberRear', -0.3, 'Camber Belakang', '%', 2);
    setAln('upperCasterFront', Number(clamp(Math.max(aln.upperCasterFront + 0.8, 4.0), 1, 5.8).toFixed(2)), 'Caster Depan', '%', 2);
    replyParts.push(
      `Biar pantat lebih gampang lepas & sudut drift tahan lama, kita naikin PSI ban belakang ke zona 38 PSI, tegakin camber belakang ke -0.3%, dan tambah caster depan biar self-steer lancar.`
    );
  } else if (/selip|slip|spin|launch|start\s*(licin|lambat|berat)|wheelspin|60\s*ft/.test(q)) {
    matchedTopics.push(setup.goal === 'drag' ? 'Grip Launch' : 'Traksi Roda Penggerak');
    if (setup.goal === 'drag') {
      if (setup.drivetrain === 'awd') {
        setSus('tirePressureFront', 23.5, 'Tekanan Ban Depan', 'PSI', 1);
        setSus('tirePressureRear', 20.5, 'Tekanan Ban Belakang', 'PSI', 1);
      } else if (setup.drivetrain === '4wd') {
        setSus('tirePressureFront', 23.0, 'Tekanan Ban Depan', 'PSI', 1);
        setSus('tirePressureRear', 21.0, 'Tekanan Ban Belakang', 'PSI', 1);
      } else if (setup.drivetrain === 'rwd') {
        setSus('tirePressureRear', 16.5, 'Tekanan Ban Belakang', 'PSI', 1);
      } else {
        setSus('tirePressureFront', 18.5, 'Tekanan Ban Depan', 'PSI', 1);
      }
      setAln('camberFront', -0.2, 'Camber Depan', '%', 2);
      setAln('camberRear', -0.2, 'Camber Belakang', '%', 2);
      setSus('reboundFront', clamp(roundTo(Math.min(sus.reboundFront, 5000), 100), 2500, 12000), 'Rebound Depan', 'N/m/s');
      replyParts.push(
        `Supaya nggak wheelspin pas start drag, kita lurusin camber mendekati -0.2% biar seluruh tapak ban nempel aspal lurus, ratakan tekanan ban traksi buat ${setup.drivetrain.toUpperCase()}, dan buka sedikit rebound depan biar bobot gampang pindah.`
      );
    } else {
      const targetRearPsi = setup.goal === 'rally' ? 23.5 : 27.0;
      if (setup.drivetrain !== 'fwd') {
        setSus('tirePressureRear', Number(clamp(sus.tirePressureRear - 2.5, 21, targetRearPsi).toFixed(1)), 'Tekanan Ban Belakang', 'PSI', 1);
      }
      if (setup.drivetrain !== 'rwd') {
        setSus('tirePressureFront', Number(clamp(sus.tirePressureFront - 2.0, 22, 28.5).toFixed(1)), 'Tekanan Ban Depan', 'PSI', 1);
      }
      if (isBoosted && eng.boostByGear.length > 0) {
        const tamed = eng.boostByGear.map((b, i) => (i === 0 ? Number(clamp(b * 0.82, 0.4, 3.2).toFixed(2)) : b));
        nextEng.boostByGear = tamed;
        changes.push({
          label: 'Boost Gigi 1 (Anti-Spin)',
          fromText: `${eng.boostByGear[0].toFixed(2)} Bar`,
          toText: `${tamed[0].toFixed(2)} Bar`,
        });
      }
      replyParts.push(
        `Untuk ngurangin ban selip di mode ${setup.goal.replace('_', ' ')} tanpa ngorbanin camber tikungan, kita turunin dikit PSI ban penggerak${isBoosted ? ' dan jinakkan sedikit boost gigi 1' : ''}.`
      );
    }
  }

  // 6. CEPER / MENTOK / OFF-ROAD
  if (/ceper|mentok|gesrot|nyangkut|batu|tanah|lubang|ground\s*clearance|pendek/.test(q)) {
    matchedTopics.push('Naikkan Tinggi Mobil');
    const hf = Number(clamp(sus.heightFront + 0.035, -0.05, 0.16).toFixed(3));
    const hr = Number(clamp(sus.heightRear + 0.035, -0.05, 0.16).toFixed(3));
    setSus('heightFront', hf, 'Tinggi Depan', 'm', 3);
    setSus('heightRear', hr, 'Tinggi Belakang', 'm', 3);
    replyParts.push(
      `Biar nggak mentok & gesrot lagi, kita naikkin tinggi suspensi depan-belakang sekitar +0.035 m untuk nambah ground clearance dan travel shock.`
    );
  }

  // 7. REM KURANG PAKEM / NGUNCI
  if (/rem|ngerem|lock|ngunci|pakem|blong/.test(q)) {
    matchedTopics.push('Setelan Rem');
    suggestedTab = 'alignment';
    if (/ngunci|lock|liar/.test(q)) {
      const bf = clamp(aln.brakeForcePct - 10, 70, 115);
      setAln('brakeForcePct', bf, 'Brake Force', '%', 0);
      setSus('reboundRear', clamp(roundTo(sus.reboundRear * 1.15, 100), 3000, 22000), 'Rebound Belakang', 'N/m/s');
      replyParts.push(
        `Kalau roda gampang ngunci pas ngerem keras, turunin Brake Force sedikit dan kencengin rebound belakang biar bobot nggak langsung pindah liar ke depan.`
      );
    } else {
      const bf = clamp(Math.min(aln.brakeForcePct + 8, 112), 80, 115);
      setAln('brakeForcePct', bf, 'Brake Force', '%', 0);
      replyParts.push(
        `Untuk nambah gigitan rem tanpa bikin gampang lock-up, kita naikkin Brake Force Multiplier ke zona aman (${bf}%).`
      );
    }
  }

  // 8. TURBO LAG / KURANG RESPONSIF / LETUPAN
  if (/lag|loyo|jambak|ngos|lemot|lambat\s*naik|boost|turbo|tenaga/.test(q) && isBoosted) {
    matchedTopics.push('Respon Turbo & Boost');
    suggestedTab = 'engine';
    const nextAl = Number(clamp(Math.max(eng.maxAntiLagPower, 0.58), 0, 0.9).toFixed(2));
    setEng('maxAntiLagPower', nextAl, 'Max Anti-lag Power', '', 2);
    const boosted = eng.boostByGear.map((b, i) =>
      i === 0 ? Number(clamp(b + 0.1, 0, 3.6).toFixed(2)) : Number(clamp(b + 0.18, 0, 3.6).toFixed(2))
    );
    const maxB = Math.max(...boosted);
    nextEng.boostByGear = boosted;
    nextEng.boostOverride = true;
    changes.push({
      label: 'Boost-by-Gear (Puncak)',
      fromText: `${Math.max(...eng.boostByGear).toFixed(2)} Bar`,
      toText: `${maxB.toFixed(2)} Bar`,
    });
    if (maxB >= eng.boostCutBar - 0.25) {
      setEng('boostCutBar', Number((maxB + 0.35).toFixed(2)), 'Boost Cut Limit', ' Bar', 2);
    }
    replyParts.push(
      `Buat ngilangin turbo lag dan nambah jambakan, kita naikkin Anti-lag biar spool turbo selalu siap, geser naik Boost-by-Gear sedikit, dan pastikan Boost Cut aman di atas puncak boost.`
    );
  }

  // 9. POPS & BANGS / MELETUP / OVERRUN
  if (/letup|meletup|pop|bang|overrun|backfire|knalpot|api/.test(q) && setup.aspiration !== 'ev') {
    matchedTopics.push('Pops & Bangs');
    suggestedTab = 'engine';
    setEng('decelExtraFuelPct', clamp(Math.max(eng.decelExtraFuelPct, 28), 0, 60), 'Decel Extra Fuel', '%', 0);
    setEng('decelSparkRetard', clamp(Math.min(eng.decelSparkRetard, -20), -40, 5), 'Decel Spark Retard', '°', 0);
    setEng('afterfireInstantAmt', clamp(Math.max(eng.afterfireInstantAmt, 60), 0, 100), 'Instant Afterfire', '%', 0);
    replyParts.push(
      `Siap! Untuk suara knalpot lebih meletup pas lepas gas, kita tambah ekstra fuel overrun, mundurin spark retard lebih negatif, dan gedein Instant Afterfire.`
    );
  }

  // 10. TOP SPEED / GIGI PENDEK / GIGI PANJANG / NANJAK KARGO
  if (/top\s*speed|mentok|napas|gigi\s*(pendek|panjang)|nanjak|tanjak|kargo|berat|hemat|boros/.test(q)) {
    matchedTopics.push('Rasio Gigi');
    suggestedTab = 'transmission';
    if (/nanjak|tanjak|kargo|berat|gigi\s*panjang/.test(q)) {
      const nextFd = Number(clamp(tr.finalDrive + 0.3, 1.5, 7.2).toFixed(2));
      nextTr.finalDrive = nextFd;
      changes.push({
        label: 'Final Drive (Lebih Pendek)',
        fromText: tr.finalDrive.toFixed(2),
        toText: nextFd.toFixed(2),
      });
      replyParts.push(
        `Biar enteng start di tanjakan dan narik beban nggak ngos-ngosan, kita pendekin Final Drive sedikit supaya torsi roda naik di tiap gigi.`
      );
    } else {
      const nextFd = Number(clamp(tr.finalDrive - 0.25, 1.5, 7.2).toFixed(2));
      nextTr.finalDrive = nextFd;
      changes.push({
        label: 'Final Drive (Lebih Panjang)',
        fromText: tr.finalDrive.toFixed(2),
        toText: nextFd.toFixed(2),
      });
      replyParts.push(
        `Kalau RPM cepet mentok atau kurang hemat/top speed, kita panjangin Final Drive sedikit biar napas tiap gigi lebih lega.`
      );
    }
  }

  const hasPatch =
    Object.keys(nextSus).length > 0 ||
    Object.keys(nextAln).length > 0 ||
    Object.keys(nextEng).length > 0 ||
    Object.keys(nextTr).length > 0;

  if (!hasPatch) {
    return {
      id: `fb-${Date.now()}`,
      query,
      matchedTopics: [],
      reply:
        'Aku belum nangkep keluhan spesifiknya nih, bro. Coba sebutin gejala yang dirasa, misal: "limbung pas belok", "ban selip pas launch", "suspensi terlalu keras", "pantat nyapu", "turbo lag", atau "gigi kurang panjang".',
      changes: [],
      createdAt: Date.now(),
    };
  }

  const patch: PartialTuningPatch = {};
  if (Object.keys(nextSus).length > 0) patch.suspension = nextSus;
  if (Object.keys(nextAln).length > 0) patch.alignment = nextAln;
  if (Object.keys(nextEng).length > 0) patch.engine = nextEng;
  if (Object.keys(nextTr).length > 0) patch.transmission = nextTr;

  return {
    id: `fb-${Date.now()}`,
    query,
    matchedTopics,
    reply: replyParts.join(' '),
    changes,
    patch,
    suggestedTab,
    createdAt: Date.now(),
  };
}
