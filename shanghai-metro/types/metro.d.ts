/**
 * Shanghai Metro Simulator — Core State Domains & Engineering Contracts
 * Shared type definitions for JSDoc / jsconfig / static contract verification.
 */

export type GameMode = 'menu' | 'loading' | 'driving' | 'paused' | 'turnback' | 'results';
export type DifficultyLevel = 'easy' | 'normal' | 'hard';
export type SignalControlMode = 'OFF' | 'RM' | 'SM' | 'AM' | 'NRM';
export type SignalInfraMode = 'cbtc' | 'fixed';
export type PlayMode = 'single' | 'day' | 'sandbox';
export type DutyTrack = 'manual_master' | 'standard_duty' | 'sandbox';
export type ElevationType = 'underground_shallow' | 'underground_deep' | 'river_tunnel' | 'at_grade' | 'elevated';
export type PlatformTopology = 'island' | 'side' | 'double_island';
export type ConsistFamily = 'Metro-8A' | 'Metro-6A' | 'Metro-C' | 'Express-16A' | 'APM-Rubber' | 'Suburban-CRHC' | 'Maglev';
export type VvvfProfile = 'SIEMENS_GTO' | 'ALSTOM_ONIX' | 'BOMBARDIER_MITRAC' | 'CRRC_PM' | 'GTO' | 'IGBT' | 'PM';

export interface WorldState {
  mode: GameMode;
  paused: boolean;
  ready: boolean;
  clock: number;
  routeIdx: number;
  tod: string;
  weather: string;
  diff: DifficultyLevel;
  voice: 'on' | 'off';
  timeScale: number;
  quality: 'low' | 'medium' | 'high';
  autoQuality: boolean;
  autoDRS: boolean;
  renderScale: number;
  renderPR: number;
  renderPx: number;
  msaa: number;
  shakeOn: boolean;
  shakeAmp: number;
  hudMinimal: boolean;
  touchMode: boolean;
  onboardOpen: boolean;
  onboardStep: number;
  runSeed: number | null;
  singleSeed: number | null;
  activeService: Record<string, unknown> | null;
  serviceKind: string;
  serviceVariantId: string;
  destZh: string;
  briefVariant: string;
  briefReverse: boolean;
  reverse: boolean;
  stopPlan: number[] | null;
  ttStats: Record<string, unknown> | null;
  aiSched: Record<string, unknown> | null;
  culledCount: number;
  cityStats: Record<string, unknown> | null;
  roadRuns: number;
  roadStats: Record<string, unknown> | null;
  lampCount: number;
  landmarks: number;
  treeCount: number;
  resourceDisposal: Record<string, unknown> | null;
  diagIdx: number;
  fps: number;
  fpsProvisional: boolean;
  frameMs: number;
  gamepad: Record<string, unknown> | null;
}

export interface ConsistState {
  carNo: string;
  consistFamily: ConsistFamily;
  cars: number;
  s: number;
  v: number;
  a: number;
  dir: 1 | -1;
  lateral: number;
  notch: number;
  lever: number;
  notchMode: 'notch' | 'smooth';
  eb: boolean;
  holdingBrake: boolean;
  doorsOpen: boolean;
  doorSide: 'L' | 'R' | 'BOTH';
  doorT: number;
  _doorOpenClock?: number;
  doorWarned: boolean;
  drive: Record<string, unknown> | null;
  slipping: boolean;
  loadAw: number;
  paxCount: number;
  totalMassKg: number;
  energy: number;
  energyTraction: number;
  regen: number;
  regenOn: boolean;
  coupler: Record<string, unknown> | null;
  couplerPeak: { tension: number; compression: number };
  fault: Record<string, unknown> | null;
  faultCount: number;
  speedLog: Array<[number, number]>;
  announced: Record<string, unknown>;
  depFromS: number;
  stopState: 'run' | 'stop' | 'dwell';
  stopErr: number;
  stopScore: number;
  targetIdx: number;
  crowdStatus: Record<string, unknown> | null;
  doorAt: Record<string, boolean>;
  results: Array<Record<string, unknown>>;
  puncDelay: number;
  finishTimer: number;
  autoLimit: boolean;
  reverser: number;
  pantoUp: boolean;
  hscbClosed: boolean;
  catenaryV: number;
  doorBypass: boolean;
  doorBypassCoverOpen: boolean;
  wiperMode: number;
  headlightOn: boolean;
  cabLampOn: boolean;
  tcmsTab: number;
  isolatedDoors: string[];
  radioLog: Record<string, unknown> | null;
}

export interface SignalingState {
  controlMode: SignalControlMode;
  sigMode: SignalInfraMode;
  atpWarn: boolean;
  atpBrake: boolean;
  atpSbi: boolean;
  atpEbi: boolean;
  atpViol: number;
  ebCount: number;
  rollbackRefS: number | null;
  rollbackTriggered: boolean;
  maEndS: number;
  vTarget: number;
  vPermitted: number;
  vWarn: number;
  vSbi: number;
  vEbi: number;
  limit: number;
  leaderGap: number | null;
  leaderNo: string;
  autoEntryGap: number | null;
  ato: boolean;
  atoState: string;
  atoTimer: number;
  aiTakeover: boolean;
  aiTakeoverDelay: number;
  slowzone: { until: number; limit: number } | null;
  interlockLocks: string[];
  occupiedAxles: number[];
  cbtcBadge: string;
  maDist: number;
  logTargetBar: number;
  limitReason: string;
  atpSbiLatch: boolean;
  doorEnable: boolean;
  respotNeeded: boolean;
  reverseAuth: boolean;
  stopStatus: string;
}

export interface DutyState {
  playMode: PlayMode;
  dutyTrack: DutyTrack;
  session: Record<string, unknown> | null;
  sessionSeed: number | null;
  sessionMinutes: number;
  sessionLegs: number | null;
  exam: boolean;
  examTasks: Array<Record<string, unknown>>;
  examDone: number;
  turnback: Record<string, unknown> | null;
  penalties: number;
  atoTime: number;
  driveTime: number;
  dutyLocked: boolean;
  dutyTrackExplicit: string;
  cabCheckConfirmed: boolean;
  wrongDoorSideCount: number;
  turnbackQuickCount: number;
  dutyPaid: boolean;
  lastDutyPay: Record<string, unknown> | null;
}

export interface SandboxState {
  walk: Record<string, unknown> | null;
  freeCam: Record<string, unknown> | null;
  camMode: number;
  yaw: number;
  pitch: number;
  orbit: { az: number; el: number; dist: number };
  dragging: boolean;
  lastX: number;
  lastY: number;
  nextTrainRef: unknown;
  nextTrainNo: string | null;
  nextTrainEta: number | null;
  rideTrainId: string | null;
  transferPending: Record<string, unknown> | null;
  atsActions: Array<Record<string, unknown>>;
  cabHover: Record<string, unknown> | null;
  roamingAutoEnter: boolean;
  fareTrip: Record<string, unknown> | null;
}

export interface MetroStore {
  schema: number;
  world: WorldState;
  consist: ConsistState;
  signaling: SignalingState;
  duty: DutyState;
  sandbox: SandboxState;
}
