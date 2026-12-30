export type AspirationType =
  | 'na'
  | 'turbo'
  | 'supercharged'
  | 'diesel'
  | 'ev';

export type DrivetrainType = 'awd' | 'rwd' | 'fwd' | '4wd';

export type BuildGoalType =
  | 'drag'
  | 'track'
  | 'drift'
  | 'rally'
  | 'daily_cargo';

export type DataSourceType = 'manual' | 'import_pc' | 'udp';

export type TransmissionType =
  | 'manual'
  | 'automatic'
  | 'dct'
  | 'sequential'
  | 'cvt'
  | 'heavy_truck';

export type GearCount = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 12 | 14 | 18;

export type MainTabId =
  | 'suspension'
  | 'alignment'
  | 'engine'
  | 'transmission'
  | 'drag_lab'
  | 'troubleshooter'
  | 'telemetry';

export interface DragTimeMetrics {
  quarterMileSec: number; // 1/4 Mile ET (s)
  trapSpeedKmh: number; // 1/4 Mile KM/H (trap speed)
  sixtyFtSec: number; // 60 ft (s)
  eighthMileSec?: number; // 1/8 Mile ET (s)
  eighthSpeedKmh?: number; // 1/8 Mile KM/H
  threeThirtyFtSec?: number; // 330 ft (s)
  thousandFtSec?: number; // 1000 ft (s)
  reactionTimeSec?: number; // R/T (s)
  zeroToHundredSec: number; // Optional legacy 0-100 km/h (0 if unused)
}

export interface TrackBaselineMetrics {
  bestLapSec: number;
  topSpeedKmh: number;
  peakLateralG: number;
  notes: string;
}

export interface DriftBaselineMetrics {
  bestScorePts: number;
  peakAngleDeg: number;
  entrySpeedKmh: number;
  notes: string;
}

export interface RallyBaselineMetrics {
  stageTimeSec: number;
  avgSpeedKmh: number;
  topJumpSpeedKmh: number;
  notes: string;
}

export interface GoalBaselineData {
  track?: TrackBaselineMetrics;
  drift?: DriftBaselineMetrics;
  rally?: RallyBaselineMetrics;
}

export interface DragRunRecord extends DragTimeMetrics {
  id: string;
  label: string;
  notes: string;
  createdAt: number;
}

export interface DragLabState {
  baseline: DragTimeMetrics & { notes: string };
  runs: DragRunRecord[];
  activeRunId: string | null; // null => compare against estimated setup or latest run
  compareMode: 'estimated' | 'manual_run';
}

export interface VehicleSetup {
  carName: string;
  aspiration: AspirationType;
  drivetrain: DrivetrainType;
  goal: BuildGoalType;
  dataSource: DataSourceType;
  dieselHasTurbo?: boolean;
}

export interface SuspensionTune {
  springFront: number; // N/m
  springRear: number; // N/m
  bumpFront: number; // N/m/s
  bumpRear: number; // N/m/s
  reboundFront: number; // N/m/s
  reboundRear: number; // N/m/s
  heightFront: number; // +m
  heightRear: number; // +m
  tirePressureFront: number; // PSI
  tirePressureRear: number; // PSI
  wheelOffsetFront: number; // +m
  wheelOffsetRear: number; // +m
  arbFront: number; // N/m (Anti-Roll Spring Rate Depan)
  arbRear: number; // N/m (Anti-Roll Spring Rate Belakang)
}

export interface AlignmentTune {
  camberFront: number; // %
  camberRear: number; // %
  upperCamberFront: number; // %
  upperCamberRear: number; // %
  upperCasterFront: number; // %
  toeTrimFront: number; // %
  toeTrimRear: number; // %
  toeAdjustFront: number; // %
  toeAdjustRear: number; // %
  brakeBiasFrontPct: number; // % (Front/Rear Bias)
  brakeForcePct: number; // %
  ffbMultiplierPct: number; // % (Setup-Specific Force Feedback Multiplier)
}

export interface DifferentialTune {
  hasRaceDiff: boolean; // Aktif hanya jika mobil memakai Race / Adjustable Differential
  centerTorqueSplitPct: number; // % (rear bias di Center Diff, AWD/4WD)
  centerPowerLockPct: number; // %
  centerCoastLockPct: number; // %
  centerPreloadNm: number; // N/m
  frontFinalDrive: number; // :1 (Final Drive Gear Ratio di Front Diff)
  frontPowerLockPct: number; // %
  frontCoastLockPct: number; // %
  frontPreloadNm: number; // N/m
  rearFinalDrive: number; // :1 (Final Drive Gear Ratio di Rear Diff)
  rearPowerLockPct: number; // %
  rearCoastLockPct: number; // %
  rearPreloadNm: number; // N/m
}

export type DecelMode = 'stock' | 'off' | 'custom';
export type BoostControlMode = 'per_gear' | 'rpm_map';
export type FuelGradeType = 'regular_87' | 'premium_93' | 'e85' | 'm100' | 'n90';

export interface EngineTune {
  targetAfr: number; // AFR (Simple Mode)
  fuelGrade: FuelGradeType; // 87, 93, E85, M100, N90 (untuk mesin non-Diesel/EV)
  ignitionTimingDeg: number; // °
  boostOverride: boolean;
  boostControlMode: BoostControlMode;
  boostByGear: number[]; // Bar per gear
  boostByRpm: number[]; // Bar across RPM breakpoints (6 points)
  boostCutBar: number; // Bar
  wastegatePsi: number; // PSI
  turboTargetRpm: number; // RPM (mod Turbo / RLS)
  rpmLimit: number; // RPM
  rpmCutTime: number; // s
  decelMode: DecelMode;
  decelExtraFuelPct: number; // %
  decelCutDelay: number; // s
  decelKeepFueling: boolean;
  decelSparkRetard: number; // °
  afterfireInstantAmt: number; // %
  afterfireSustainedAmt: number; // %
  afterfireTime: number; // s / % (sesuai label UI mod BeamNG)
  afterfireVolume: number; // % (Instant Afterfire Volume)
  afterfireShiftVolume: number; // % (Shift Afterfire Volume)
  afterfireSustainedVolume: number; // % (Sustained Afterfire Volume)
  maxAntiLagPower: number; // 0-1 (skala internal app)
  exhaustMetallicDb: number; // dB
  exhaustResonanceDb: number; // dB
  exhaustTimbreDb: number; // dB
  n2oEnabled: boolean; // Aktif jika mobil dipasang Nitrous Oxide (N2O)
  n2oMinGear: number; // Gear minimum N2O aktif
  n2oBottleLiters: number; // Kapasitas/volume tabung N2O (Liters)
  n2oMinRpm: number; // RPM minimum N2O aktif
}

export interface HeavyTruckOptions {
  rangeMode: 'low' | 'high';
  splitterMode: 'low' | 'high';
  rangeRatio: number; // e.g., 3.15
  splitterRatio: number; // e.g., 1.24
  crawlerRatio: number; // e.g., 14.5
  useCrawler: boolean;
}

export interface TransmissionTune {
  type: TransmissionType;
  gearCount: GearCount;
  finalDrive: number;
  reverseRatio: number; // :1
  tireCircumferenceM: number; // meters
  redlineRpm: number;
  shiftRpm: number;
  cruiseSpeedKmh: number;
  cargoWeightTons: number; // dipakai untuk evaluasi Daily / Hauling Kargo
  gearRatios: number[]; // length === gearCount
  heavyTruck: HeavyTruckOptions;
}

export interface TuningState {
  suspension: SuspensionTune;
  alignment: AlignmentTune;
  differentials: DifferentialTune;
  engine: EngineTune;
  transmission: TransmissionTune;
}

export type PartialTuningPatch = {
  suspension?: Partial<SuspensionTune>;
  alignment?: Partial<AlignmentTune>;
  differentials?: Partial<DifferentialTune>;
  engine?: Partial<EngineTune>;
  transmission?: Partial<Omit<TransmissionTune, 'heavyTruck'>> & {
    heavyTruck?: Partial<HeavyTruckOptions>;
  };
};

export type AdviceSeverity = 'critical' | 'warning' | 'optimal';

export type AdviceCategory =
  | 'suspension'
  | 'alignment'
  | 'engine'
  | 'transmission';

export interface MechanicAdvice {
  id: string;
  severity: AdviceSeverity;
  category: AdviceCategory;
  title: string;
  message: string;
  currentText: string;
  targetText: string;
  fixLabel?: string;
  patch?: PartialTuningPatch;
}

export interface RangeBand {
  min: number;
  max: number;
  idealMin: number;
  idealMax: number;
}

export interface GoalTargetBands {
  springFront: RangeBand;
  springRear: RangeBand;
  bumpFront: RangeBand;
  bumpRear: RangeBand;
  reboundFront: RangeBand;
  reboundRear: RangeBand;
  heightFront: RangeBand;
  heightRear: RangeBand;
  tirePressureFront: RangeBand;
  tirePressureRear: RangeBand;
  camberFront: RangeBand;
  camberRear: RangeBand;
  casterFront: RangeBand;
  toeAdjustFront: RangeBand;
  toeAdjustRear: RangeBand;
  brakeBiasFrontPct: RangeBand;
  brakeForcePct: RangeBand;
}

export type OptimizationBandKey =
  | keyof GoalTargetBands
  | 'targetAfr'
  | 'ignitionTimingDeg'
  | 'centerTorqueSplitPct'
  | 'centerPowerLockPct'
  | 'rearPowerLockPct';

export interface CarOptimizationBand {
  idealMin: number;
  idealMax: number;
}

export type CustomOptimizationBands = Partial<
  Record<OptimizationBandKey, CarOptimizationBand>
>;

export interface OptimizationState {
  requested: boolean;
  targetSummary?: string;
  targetQuarterMileSec?: number;
  customBands?: CustomOptimizationBands;
  updatedAt?: string;
}

export interface GearCalcRow {
  gearLabel: string;
  gearNumber: number;
  isCrawler?: boolean;
  ratio: number;
  effectiveRatio: number;
  maxSpeedKmh: number;
  maxSpeedMph: number;
  upshiftDropRpm: number | null; // RPM landing after upshift to next gear
  rpmDelta: number | null; // RPM drop amount
  wheelSpeedAtCruiseKmh?: number;
}

export interface TroubleshootAction {
  label: string;
  detail: string;
  fixLabel?: string;
  patch?: PartialTuningPatch;
}

export interface TroubleshootSymptom {
  id: string;
  title: string;
  summary: string;
  commonGoals: BuildGoalType[];
  steps: TroubleshootAction[];
}

export type TelemetrySourceType = 'idle' | 'demo' | 'outgauge' | 'extended';

export interface WheelTelemetry {
  suspensionPosMm: number; // + kompres / bump, - turun / rebound
  suspensionPct: number; // 0..100% dari stroke normal
  suspensionVelMs: number; // m/s (+ kompres cepat, - membal cepat)
  bottomedOut: boolean;
  wheelSpeedKmh: number;
  slipRatio: number; // 0..1+ (0.15+ mulai selip)
  tireTempC: number;
}

export interface WheelTelemetrySet {
  fl: WheelTelemetry;
  fr: WheelTelemetry;
  rl: WheelTelemetry;
  rr: WheelTelemetry;
}

export interface ObdEngineSpec {
  engineName?: string;
  forcedInduction?: string;
  targetIdleRpm?: number;
  revLimiterRpm?: number;
  limiterStrategy?: string;
  cutDurationMs?: number;
  wastegateBar?: number;
  fuelSystem?: string;
  fuelInUse?: string;
  fuelRequirement?: string;
  fuelOctane?: string;
}

export interface ObdDrivetrainSpec {
  forwardGears?: number;
  transferCase?: string;
  shiftResponse?: string;
  clutchCondition?: string;
  clutchTempC?: number;
  fluidQualityPct?: number;
  fluidLevelPct?: number;
  frontDiff?: string;
  frontFinalDrive?: number;
  rearDiff?: string;
  rearFinalDrive?: number;
  rearPreloadNm?: number;
  transmissionCondition?: string;
}

export interface ObdDiagnosticsStatus {
  outputRestriction?: string;
  forcedInduction?: string;
  combustionStability?: string;
  idleStability?: string;
  misfireRisk?: string;
  mixture?: string;
  knock?: string;
  fuelDelivery?: string;
  engineCondition?: string;
}

export interface AutoTuneChangeItem {
  label: string;
  fromText: string;
  toText: string;
}

export interface AutoTuneEvent {
  id: string;
  ruleKey: string;
  title: string;
  message: string;
  changes: AutoTuneChangeItem[];
  patch: PartialTuningPatch;
  undoPatch: PartialTuningPatch;
  createdAt: number;
  undone?: boolean;
}

export interface TelemetryPacket {
  rpm: number;
  maxRpm: number;
  speedKmh: number;
  gear: number; // -1 = R, 0 = N, 1..N = forward
  gearLabel: string;
  boostBar: number;
  engineTempC: number;
  oilTempC: number;
  fuelPct: number;
  throttle: number; // 0..1
  brake: number; // 0..1
  clutch: number; // 0..1
  timestamp: number;
  source?: TelemetrySourceType;
  vehicleName?: string | null;
  engineRunning?: boolean;
  engineLoadPct?: number | null;
  // Extended fields (OutGauge oilPressure + BeamNG Lua JSON UDP)
  oilPressureBar?: number | null;
  afr?: number | null;
  afrEstimated?: boolean;
  ignitionTimingDeg?: number | null;
  fuelFlowLph?: number | null;
  intakeTempC?: number | null;
  exhaustTempC?: number | null;
  steering?: number | null; // -1..1
  gLat?: number | null;
  gLong?: number | null;
  gVert?: number | null;
  pitchDeg?: number | null;
  rollDeg?: number | null;
  wheels?: WheelTelemetrySet | null;
  engineSpec?: ObdEngineSpec | null;
  drivetrainSpec?: ObdDrivetrainSpec | null;
  diagnostics?: ObdDiagnosticsStatus | null;
}

export interface ParsedPcResult {
  success: boolean;
  fileName: string;
  modelName?: string;
  matchedFields: { label: string; rawKey: string; rawValue: number; mappedValue: string }[];
  ignoredVarsCount: number;
  patch: PartialTuningPatch;
  error?: string;
}

export type TelemetryWatchMode = 'idle' | 'watching' | 'completed';

export interface TelemetrySessionSummary {
  sampleCount: number;
  durationSec: number;
  maxSpeedKmh: number;
  maxRpm: number;
  maxBoostBar: number;
  minBoostBar: number;
  maxEngineTempC: number;
  maxOilTempC: number;
  minOilPressureBar: number | null;
  maxWotAfr: number | null;
  minWotAfr: number | null;
  boostCutHits: number;
  maxRollDeg: number;
  maxPitchDeg: number;
  maxLatG: number;
  maxLongG: number;
  maxFrontSlipPct: number;
  maxRearSlipPct: number;
  launchSlipPct: number;
  frontBottomOuts: number;
  rearBottomOuts: number;
  maxShockVelMs: number;
  runActive: boolean;
  runCompleted: boolean;
  runElapsedSec: number;
  runDistanceM: number;
  zeroToHundredSec: number | null;
  sixtyFtSec: number | null;
  eighthMileSec: number | null;
  quarterMileSec: number | null;
  quarterTrapKmh: number | null;
}

