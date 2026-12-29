import { TroubleshootSymptom } from '../types/tuning';

export const TROUBLESHOOT_SYMPTOMS: TroubleshootSymptom[] = [
  {
    id: 'understeer-entry',
    title: 'Understeer saat masuk tikungan (hidung nyelonong)',
    summary: 'Setir sudah dibelokkan tapi mobil tetap mau lurus waktu ngerem atau masuk apex.',
    commonGoals: ['track', 'rally', 'daily_cargo'],
    steps: [
      {
        label: 'Empukin spring depan sekitar 10–15%',
        detail: 'Bantu bobot pindah lebih halus ke ban depan sehingga grip turn-in naik.',
        fixLabel: 'Turunin Spring Depan (-10%)',
        patch: { suspension: { springFront: 64000, bumpFront: 5600 } },
      },
      {
        label: 'Tambah camber negatif depan',
        detail: 'Camber negatif bikin tapak ban depan rata nempel pas bodi miring di tikungan.',
        fixLabel: 'Set Camber Depan -2.6%',
        patch: { alignment: { camberFront: -2.6 } },
      },
      {
        label: 'Turunin tekanan ban depan 1.5–2 PSI',
        detail: 'Memperluas bidang kontak ban depan saat ban masih agak dingin.',
        fixLabel: 'Turunin Ban Depan ke 26.5 PSI',
        patch: { suspension: { tirePressureFront: 26.5 } },
      },
      {
        label: 'Beri sedikit toe-out depan',
        detail: 'Bantu hidung mobil lebih responsif belok di awal tikungan.',
        fixLabel: 'Set Toe Depan -0.20%',
        patch: { alignment: { toeAdjustFront: -0.2 } },
      },
    ],
  },
  {
    id: 'oversteer-exit',
    title: 'Oversteer saat keluar tikungan (pantat nyapu)',
    summary: 'Mobil stabil masuk tikungan, tapi pas injak gas keluar tikungan buritan langsung ngebuang.',
    commonGoals: ['track', 'drift', 'rally'],
    steps: [
      {
        label: 'Empukin spring & bump belakang',
        detail: 'Supaya suspensi belakang bisa squat menyerap torsi tanpa bikin ban kehilangan grip.',
        fixLabel: 'Empukin Belakang',
        patch: { suspension: { springRear: 52000, bumpRear: 4800 } },
      },
      {
        label: 'Tambah sedikit toe-in di roda belakang',
        detail: 'Bantu arah buritan tetap lurus saat tenaga besar masuk ke roda belakang.',
        fixLabel: 'Set Toe Belakang +0.25%',
        patch: { alignment: { toeAdjustRear: 0.25 } },
      },
      {
        label: 'Turunin boost gigi 1–2 (kalau turbo)',
        detail: 'Cegah lonjakan torsi mendadak pas keluar tikungan sempit.',
        fixLabel: 'Haluskan Boost Cut / Anti-lag',
        patch: { engine: { maxAntiLagPower: 0.25 } },
      },
      {
        label: 'Kurangi tekanan ban belakang',
        detail: 'Traksi longitudinal naik saat akselerasi keluar apex.',
        fixLabel: 'Set Ban Belakang 24 PSI',
        patch: { suspension: { tirePressureRear: 24 } },
      },
    ],
  },
  {
    id: 'launch-wheelspin',
    title: 'Ban selip parah saat launch / start',
    summary: 'Begitu lepas kopling atau launch control, RPM langsung mentok tapi mobil nggak lari.',
    commonGoals: ['drag', 'track'],
    steps: [
      {
        label: 'Atur tekanan ban penggerak lebih rendah',
        detail: 'Dinding ban sedikit melentur biar area tapak lebih lebar pas start.',
        fixLabel: 'Set Ban Drag AWD (23.5 / 20.5)',
        patch: { suspension: { tirePressureFront: 23.5, tirePressureRear: 20.5 } },
      },
      {
        label: 'Luruskan camber mendekati 0°',
        detail: 'Di jalur lurus, camber terlalu negatif malah mengurangi karet yang menyentuh aspal.',
        fixLabel: 'Nolkan Camber (-0.2%)',
        patch: { alignment: { camberFront: -0.2, camberRear: -0.2 } },
      },
      {
        label: 'Set rebound depan agak bebas, belakang kaku',
        detail: 'Bantu transfer beban cepat ke belakang pas start tanpa mantul liar.',
        fixLabel: 'Set Damping Launch',
        patch: { suspension: { reboundFront: 4600, bumpRear: 6600, reboundRear: 9600 } },
      },
      {
        label: 'Tahan boost di gigi 1 lewat Boost-by-Gear',
        detail: 'Jangan langsung kasih boost puncak di gigi 1 kalau aspal licin.',
      },
    ],
  },
  {
    id: 'cargo-body-roll',
    title: 'Limbung parah saat bawa kargo berat',
    summary: 'Bodi mobil/truk terasa goyang kanan-kiri dan pantat ambles waktu penuh muatan.',
    commonGoals: ['daily_cargo'],
    steps: [
      {
        label: 'Keraskan spring belakang untuk menopang beban',
        detail: 'Mencegah suspensi belakang mentok bump-stop pas melewati jalan bergelombang.',
        fixLabel: 'Keraskan Spring Belakang (82.000)',
        patch: { suspension: { springRear: 82000 } },
      },
      {
        label: 'Naikkin rebound damping depan & belakang',
        detail: 'Biar ayunan muatan langsung berhenti dalam 1 gerakan, nggak ngeloyor lama.',
        fixLabel: 'Kencengin Rebound Hauling',
        patch: { suspension: { reboundFront: 9800, reboundRear: 12200 } },
      },
      {
        label: 'Naikkin tekanan ban belakang',
        detail: 'Jaga bentuk ban tetap kokoh memikul beban ekstra di gardan belakang.',
        fixLabel: 'Set Ban 36 / 44 PSI',
        patch: { suspension: { tirePressureFront: 36, tirePressureRear: 44 } },
      },
      {
        label: 'Cek tinggi spring belakang (+m)',
        detail: 'Kasih sedikit rake (+0.02 s/d +0.04 m lebih tinggi) supaya pas dimuat tetap rata.',
        fixLabel: 'Naikkin Tinggi Belakang',
        patch: { suspension: { heightRear: 0.04 } },
      },
    ],
  },
  {
    id: 'braking-instability',
    title: 'Pantat liar / goyang saat ngerem keras',
    summary: 'Waktu injak rem mendadak dari kecepatan tinggi, bagian belakang terasa ringan dan goyang.',
    commonGoals: ['track', 'rally', 'daily_cargo'],
    steps: [
      {
        label: 'Naikkin rebound damping belakang',
        detail: 'Menahan pantat agar nggak cepat naik (lift) ketika bobot pindah ke depan.',
        fixLabel: 'Set Rebound Belakang 11.500',
        patch: { suspension: { reboundRear: 11500 } },
      },
      {
        label: 'Turunin Brake Force kalau roda cepat mengunci',
        detail: 'Jaga roda tetap berputar di ambang grip puncak biar masih bisa dikendalikan.',
        fixLabel: 'Set Brake Force 96%',
        patch: { alignment: { brakeForcePct: 96 } },
      },
      {
        label: 'Pastikan belakang punya sedikit toe-in',
        detail: 'Toe-in (+0.15 s/d +0.30%) bikin roda belakang otomatis meluruskan diri saat ngerem.',
        fixLabel: 'Set Toe Belakang +0.25%',
        patch: { alignment: { toeAdjustRear: 0.25 } },
      },
      {
        label: 'Keraskan bump depan sedikit',
        detail: 'Mengurangi kecepatan hidung menukik (nose dive) ekstrem saat awal pengereman.',
        fixLabel: 'Set Bump Depan 7.800',
        patch: { suspension: { bumpFront: 7800 } },
      },
    ],
  },
];

export const TROUBLESHOOT_SYMPTOMS_EN: TroubleshootSymptom[] = [
  {
    id: 'understeer-entry',
    title: 'Understeer on corner entry',
    summary: 'You turn the wheel but the front tires push straight ahead on braking or turn-in.',
    commonGoals: ['track', 'rally', 'daily_cargo'],
    steps: [
      {
        label: 'Soften front springs by 10–15%',
        detail: 'Helps weight shift smoothly onto the front tires for better turn-in bite.',
        fixLabel: 'Soften Front Springs (-10%)',
        patch: { suspension: { springFront: 64000, bumpFront: 5600 } },
      },
      {
        label: 'Add front negative camber',
        detail: 'Keeps the front contact patch flat as the chassis rolls through corners.',
        fixLabel: 'Set Front Camber -2.6%',
        patch: { alignment: { camberFront: -2.6 } },
      },
      {
        label: 'Drop front tire pressure by 1.5–2 PSI',
        detail: 'Widens the front contact patch when tires are cool.',
        fixLabel: 'Set Front Tires 26.5 PSI',
        patch: { suspension: { tirePressureFront: 26.5 } },
      },
      {
        label: 'Add a touch of front toe-out',
        detail: 'Sharpens initial steering response on corner entry.',
        fixLabel: 'Set Front Toe -0.20%',
        patch: { alignment: { toeAdjustFront: -0.2 } },
      },
    ],
  },
  {
    id: 'oversteer-exit',
    title: 'Oversteer on corner exit',
    summary: 'The car turns in cleanly, then the rear steps out when you get back on the throttle.',
    commonGoals: ['track', 'drift', 'rally'],
    steps: [
      {
        label: 'Soften rear springs and bump',
        detail: 'Lets the rear squat under power so the tires keep biting.',
        fixLabel: 'Soften Rear',
        patch: { suspension: { springRear: 52000, bumpRear: 4800 } },
      },
      {
        label: 'Add slight rear toe-in',
        detail: 'Helps the rear track straight when applying power out of a corner.',
        fixLabel: 'Set Rear Toe +0.25%',
        patch: { alignment: { toeAdjustRear: 0.25 } },
      },
      {
        label: 'Trim 1st–2nd gear boost (turbo)',
        detail: 'Smooths out sudden torque spikes coming out of tight corners.',
        fixLabel: 'Tone Down Anti-lag',
        patch: { engine: { maxAntiLagPower: 0.25 } },
      },
      {
        label: 'Lower rear tire pressure',
        detail: 'Improves forward grip exiting the apex.',
        fixLabel: 'Set Rear Tires 24 PSI',
        patch: { suspension: { tirePressureRear: 24 } },
      },
    ],
  },
  {
    id: 'launch-wheelspin',
    title: 'Wheelspin off the line',
    summary: 'RPM jumps straight to redline on launch while the car barely moves.',
    commonGoals: ['drag', 'track'],
    steps: [
      {
        label: 'Lower driven tire pressures',
        detail: 'Sidewall flex widens the contact patch during hard launches.',
        fixLabel: 'Set AWD Drag Pressures (23.5 / 20.5)',
        patch: { suspension: { tirePressureFront: 23.5, tirePressureRear: 20.5 } },
      },
      {
        label: 'Square up camber near 0°',
        detail: 'Too much negative camber reduces rubber touching the strip in a straight line.',
        fixLabel: 'Set Camber -0.2%',
        patch: { alignment: { camberFront: -0.2, camberRear: -0.2 } },
      },
      {
        label: 'Loosen front rebound, stiffen rear',
        detail: 'Transfers weight cleanly onto the rear axle without bouncing.',
        fixLabel: 'Apply Launch Damping',
        patch: { suspension: { reboundFront: 4600, bumpRear: 6600, reboundRear: 9600 } },
      },
      {
        label: 'Hold back 1st gear boost',
        detail: 'Avoid full peak boost in 1st gear when the surface is slick.',
      },
    ],
  },
  {
    id: 'cargo-body-roll',
    title: 'Heavy body roll while hauling',
    summary: 'The truck sways side to side and the rear sags under full cargo.',
    commonGoals: ['daily_cargo'],
    steps: [
      {
        label: 'Stiffen rear springs for load',
        detail: 'Prevents the rear suspension from riding on the bump stops.',
        fixLabel: 'Stiffen Rear Springs (82,000)',
        patch: { suspension: { springRear: 82000 } },
      },
      {
        label: 'Increase front and rear rebound',
        detail: 'Settles cargo sway quickly in one motion instead of wallowing.',
        fixLabel: 'Apply Hauling Rebound',
        patch: { suspension: { reboundFront: 9800, reboundRear: 12200 } },
      },
      {
        label: 'Raise rear tire pressure',
        detail: 'Keeps the tire sidewalls firm under heavy axle loads.',
        fixLabel: 'Set Tires 36 / 44 PSI',
        patch: { suspension: { tirePressureFront: 36, tirePressureRear: 44 } },
      },
      {
        label: 'Add slight rear rake (+m)',
        detail: 'Raising rear height +0.02 to +0.04 m keeps the chassis level once loaded.',
        fixLabel: 'Raise Rear Height',
        patch: { suspension: { heightRear: 0.04 } },
      },
    ],
  },
  {
    id: 'braking-instability',
    title: 'Rear wobbles under hard braking',
    summary: 'The back end feels light and squirms when braking from high speed.',
    commonGoals: ['track', 'rally', 'daily_cargo'],
    steps: [
      {
        label: 'Raise rear rebound damping',
        detail: 'Controls rear lift as weight shifts forward onto the nose.',
        fixLabel: 'Set Rear Rebound 11,500',
        patch: { suspension: { reboundRear: 11500 } },
      },
      {
        label: 'Lower brake force if locking up',
        detail: 'Keeps wheels turning near peak grip so steering stays responsive.',
        fixLabel: 'Set Brake Force 96%',
        patch: { alignment: { brakeForcePct: 96 } },
      },
      {
        label: 'Add slight rear toe-in',
        detail: 'Toe-in (+0.15% to +0.30%) self-centers the rear wheels under braking.',
        fixLabel: 'Set Rear Toe +0.25%',
        patch: { alignment: { toeAdjustRear: 0.25 } },
      },
      {
        label: 'Firm up front bump slightly',
        detail: 'Reduces sharp nose dive at initial brake bite.',
        fixLabel: 'Set Front Bump 7,800',
        patch: { suspension: { bumpFront: 7800 } },
      },
    ],
  },
];

export function getTroubleshootSymptoms(lang: 'en' | 'id'): TroubleshootSymptom[] {
  return lang === 'en' ? TROUBLESHOOT_SYMPTOMS_EN : TROUBLESHOOT_SYMPTOMS;
}
