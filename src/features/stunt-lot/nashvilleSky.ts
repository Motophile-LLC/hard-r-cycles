/**
 * Real-time NOAA/Meeus solar position & atmospheric sky model locked to
 * Nashville, TN (36.1627° N, 86.7816° W).
 */

export type StuntTimeOfDayMode = 'live' | 'day' | 'night';

export type NashvilleSkyPhase = 'day' | 'golden' | 'twilight' | 'night';

export const NASHVILLE_LAT = 36.1627;
export const NASHVILLE_LON = -86.7816;

/**
 * Shared mutable sky runtime read at 60 FPS inside useFrame loops with zero React re-renders.
 */
export const activeSkyRuntime: { nightFactor: number; phase: NashvilleSkyPhase } = {
  nightFactor: 0,
  phase: 'day',
};

export interface NashvilleSolarPosition {
  elevationDeg: number;
  azimuthDeg: number;
  sunDir: [number, number, number];
  moonDir: [number, number, number];
}

export interface NashvilleSkyState {
  mode: StuntTimeOfDayMode;
  phase: NashvilleSkyPhase;
  elevationDeg: number;
  azimuthDeg: number;
  sunDir: [number, number, number];
  moonDir: [number, number, number];
  keyLightDir: [number, number, number];
  zenith: string;
  mid: string;
  horizon: string;
  fogColor: string;
  keyColor: string;
  keyIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  fillColor: string;
  fillIntensity: number;
  rimColor: string;
  rimIntensity: number;
  exposure: number;
  nightFactor: number;
  sunsetWarmth: number;
  sunDiscOpacity: number;
  sunGlowColor: string;
  starOpacity: number;
  moonOpacity: number;
  envBucketKey: string;
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = Number.parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lerpHex(a: string, b: string, t: number): string {
  const k = clamp(t, 0, 1);
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const r = Math.round(lerp(ar, br, k));
  const g = Math.round(lerp(ag, bg, k));
  const bl = Math.round(lerp(ab, bb, k));
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`;
}

/**
 * Maps compass azimuth (0=N, 90=E, 180=S, 270=W) and elevation (deg)
 * to Three.js Y-up unit vector (-Z=N, +X=E, +Y=Up).
 */
function azElToThreeDir(azimuthDeg: number, elevationDeg: number): [number, number, number] {
  const az = azimuthDeg * DEG2RAD;
  const el = elevationDeg * DEG2RAD;
  const cosEl = Math.cos(el);
  return [cosEl * Math.sin(az), Math.sin(el), -cosEl * Math.cos(az)];
}

/**
 * Deterministic NOAA/Meeus solar position algorithm for Nashville, TN.
 */
export function computeNashvilleSolarPosition(date: Date = new Date()): NashvilleSolarPosition {
  // Julian Day from Unix epoch milliseconds
  const jd = date.getTime() / 86400000 + 2440587.5;
  const jc = (jd - 2451545.0) / 36525.0;

  // Geometric Mean Longitude of Sun (deg)
  let l0 = 280.46646 + jc * (36000.76983 + jc * 0.0003032);
  l0 = ((l0 % 360) + 360) % 360;

  // Geometric Mean Anomaly of Sun (deg)
  const m = 357.52911 + jc * (35999.05029 - 0.0001537 * jc);
  const mRad = m * DEG2RAD;

  // Eccentricity of Earth Orbit
  const e = 0.016708634 - jc * (0.000042037 + 0.0000001267 * jc);

  // Sun Equation of Center (deg)
  const c =
    Math.sin(mRad) * (1.914602 - jc * (0.004817 + 0.000014 * jc)) +
    Math.sin(2 * mRad) * (0.019993 - 0.000101 * jc) +
    Math.sin(3 * mRad) * 0.000289;

  // True & Apparent Longitude (deg)
  const sunTrueLong = l0 + c;
  const omega = 125.04 - 1934.136 * jc;
  const sunAppLong = sunTrueLong - 0.00569 - 0.00478 * Math.sin(omega * DEG2RAD);

  // Mean & Corrected Obliquity of Ecliptic (deg)
  const meanObliq =
    23 + (26 + (21.448 - jc * (46.815 + jc * (0.00059 - jc * 0.001813))) / 60) / 60;
  const obliqCorr = meanObliq + 0.00256 * Math.cos(omega * DEG2RAD);
  const obliqRad = obliqCorr * DEG2RAD;

  // Solar Declination (deg)
  const sinDecl = Math.sin(obliqRad) * Math.sin(sunAppLong * DEG2RAD);
  const declRad = Math.asin(clamp(sinDecl, -1, 1));

  // Equation of Time (minutes)
  const y = Math.pow(Math.tan(obliqRad * 0.5), 2);
  const l0Rad = l0 * DEG2RAD;
  const eqOfTime =
    4 *
    RAD2DEG *
    (y * Math.sin(2 * l0Rad) -
      2 * e * Math.sin(mRad) +
      4 * e * y * Math.sin(mRad) * Math.cos(2 * l0Rad) -
      0.5 * y * y * Math.sin(4 * l0Rad) -
      1.25 * e * e * Math.sin(2 * mRad));

  // True Solar Time (minutes) using UTC minutes + Nashville longitude offset
  const utcMinutes =
    date.getUTCHours() * 60 +
    date.getUTCMinutes() +
    date.getUTCSeconds() / 60;
  let trueSolarTime = utcMinutes + eqOfTime + 4 * NASHVILLE_LON;
  trueSolarTime = ((trueSolarTime % 1440) + 1440) % 1440;

  // Hour Angle (deg)
  const haDeg = trueSolarTime / 4 < 0 ? trueSolarTime / 4 + 180 : trueSolarTime / 4 - 180;
  const haRad = haDeg * DEG2RAD;
  const latRad = NASHVILLE_LAT * DEG2RAD;

  // Solar Zenith & Geometric Elevation
  const cosZenith = clamp(
    Math.sin(latRad) * Math.sin(declRad) + Math.cos(latRad) * Math.cos(declRad) * Math.cos(haRad),
    -1,
    1,
  );
  const zenithDeg = Math.acos(cosZenith) * RAD2DEG;
  const geomElev = 90 - zenithDeg;

  // Atmospheric refraction correction (deg)
  let refraction = 0;
  if (geomElev > 85) {
    refraction = 0;
  } else if (geomElev > 5) {
    const t = Math.tan(geomElev * DEG2RAD);
    refraction =
      (58.1 / t - 0.07 / Math.pow(t, 3) + 0.000086 / Math.pow(t, 5)) / 3600;
  } else if (geomElev > -0.575) {
    refraction =
      (1735 + geomElev * (-518.2 + geomElev * (103.4 + geomElev * (-12.79 + geomElev * 0.711)))) /
      3600;
  } else {
    refraction = -20.772 / Math.tan(geomElev * DEG2RAD) / 3600;
  }
  const elevationDeg = geomElev + clamp(refraction, -0.5, 1.0);

  // Solar Azimuth (clockwise from North: 0=N, 90=E, 180=S, 270=W)
  const denom = Math.max(1e-5, Math.cos(latRad) * Math.sin(zenithDeg * DEG2RAD));
  const cosAz = clamp(
    (Math.sin(latRad) * Math.cos(zenithDeg * DEG2RAD) - Math.sin(declRad)) / denom,
    -1,
    1,
  );
  let azimuthDeg = Math.acos(cosAz) * RAD2DEG;
  azimuthDeg = haDeg > 0 ? (azimuthDeg + 180) % 360 : (540 - azimuthDeg) % 360;

  // Opposite moon direction clamped to [26°, 58°] so night shadows stay clean
  const moonAz = (azimuthDeg + 165) % 360;
  const moonEl = clamp(30 + Math.max(0, -elevationDeg) * 0.45, 26, 58);

  return {
    elevationDeg,
    azimuthDeg,
    sunDir: azElToThreeDir(azimuthDeg, elevationDeg),
    moonDir: azElToThreeDir(moonAz, moonEl),
  };
}

interface SkyKeyframe {
  el: number;
  zenith: string;
  mid: string;
  horizon: string;
  fogColor: string;
  keyColor: string;
  keyIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  fillColor: string;
  fillIntensity: number;
  rimColor: string;
  rimIntensity: number;
  exposure: number;
}

const SKY_KEYFRAMES: readonly SkyKeyframe[] = [
  // Deep clear night (el <= -12)
  {
    el: -12,
    zenith: '#040814',
    mid: '#091326',
    horizon: '#142138',
    fogColor: '#0d1628',
    keyColor: '#adc8f5',
    keyIntensity: 1.05,
    hemiSky: '#4b6ba8',
    hemiGround: '#252c3d',
    hemiIntensity: 0.95,
    fillColor: '#5a80bd',
    fillIntensity: 0.48,
    rimColor: '#7ca4e0',
    rimIntensity: 0.42,
    exposure: 1.12,
  },
  // Civil twilight (el = -6)
  {
    el: -6,
    zenith: '#0c1733',
    mid: '#1c2d54',
    horizon: '#4c3e5a',
    fogColor: '#222d46',
    keyColor: '#9bb8e8',
    keyIntensity: 0.95,
    hemiSky: '#5874ad',
    hemiGround: '#293245',
    hemiIntensity: 0.85,
    fillColor: '#4c6ea8',
    fillIntensity: 0.42,
    rimColor: '#6d91cc',
    rimIntensity: 0.38,
    exposure: 1.1,
  },
  // Sunrise / Sunset (el = 2)
  {
    el: 2,
    zenith: '#22437a',
    mid: '#87677c',
    horizon: '#eda668',
    fogColor: '#cfa085',
    keyColor: '#ffbe78',
    keyIntensity: 1.85,
    hemiSky: '#ffd9bc',
    hemiGround: '#2d354a',
    hemiIntensity: 0.64,
    fillColor: '#7ea2db',
    fillIntensity: 0.34,
    rimColor: '#ffb77a',
    rimIntensity: 0.42,
    exposure: 1.05,
  },
  // Crisp daytime (el >= 20)
  {
    el: 20,
    zenith: '#1d5bbf',
    mid: '#5ba3e8',
    horizon: '#c9e4fb',
    fogColor: '#bfdcf5',
    keyColor: '#fffaf2',
    keyIntensity: 2.45,
    hemiSky: '#c7e2ff',
    hemiGround: '#4a5260',
    hemiIntensity: 0.78,
    fillColor: '#9fc5f8',
    fillIntensity: 0.38,
    rimColor: '#e8f2ff',
    rimIntensity: 0.28,
    exposure: 1.04,
  },
];

function interpolateKeyframes(elDeg: number): SkyKeyframe {
  if (elDeg <= SKY_KEYFRAMES[0].el) return SKY_KEYFRAMES[0];
  const last = SKY_KEYFRAMES[SKY_KEYFRAMES.length - 1];
  if (elDeg >= last.el) {
    // Slightly brighter neutral sun high overhead
    const highBoost = smoothstep(20, 60, elDeg) * 0.1;
    return { ...last, keyIntensity: 2.35 + highBoost + 0.1 };
  }
  for (let i = 0; i < SKY_KEYFRAMES.length - 1; i++) {
    const a = SKY_KEYFRAMES[i];
    const b = SKY_KEYFRAMES[i + 1];
    if (elDeg >= a.el && elDeg <= b.el) {
      const t = smoothstep(a.el, b.el, elDeg);
      return {
        el: elDeg,
        zenith: lerpHex(a.zenith, b.zenith, t),
        mid: lerpHex(a.mid, b.mid, t),
        horizon: lerpHex(a.horizon, b.horizon, t),
        fogColor: lerpHex(a.fogColor, b.fogColor, t),
        keyColor: lerpHex(a.keyColor, b.keyColor, t),
        keyIntensity: lerp(a.keyIntensity, b.keyIntensity, t),
        hemiSky: lerpHex(a.hemiSky, b.hemiSky, t),
        hemiGround: lerpHex(a.hemiGround, b.hemiGround, t),
        hemiIntensity: lerp(a.hemiIntensity, b.hemiIntensity, t),
        fillColor: lerpHex(a.fillColor, b.fillColor, t),
        fillIntensity: lerp(a.fillIntensity, b.fillIntensity, t),
        rimColor: lerpHex(a.rimColor, b.rimColor, t),
        rimIntensity: lerp(a.rimIntensity, b.rimIntensity, t),
        exposure: lerp(a.exposure, b.exposure, t),
      };
    }
  }
  return last;
}

function clampKeyLightDir(dir: [number, number, number]): [number, number, number] {
  const minY = 0.28;
  const y = Math.max(minY, dir[1]);
  const horiz = Math.hypot(dir[0], dir[2]);
  if (horiz < 1e-4) return [0, 1, 0];
  const scale = Math.sqrt(Math.max(0, 1 - y * y)) / horiz;
  return [dir[0] * scale, y, dir[2] * scale];
}

export function computeNashvilleSkyState(
  mode: StuntTimeOfDayMode,
  date: Date = new Date(),
): NashvilleSkyState {
  let elevationDeg: number;
  let azimuthDeg: number;
  let sunDir: [number, number, number];
  let moonDir: [number, number, number];

  if (mode === 'day') {
    elevationDeg = 52;
    azimuthDeg = 205;
    sunDir = azElToThreeDir(azimuthDeg, elevationDeg);
    moonDir = azElToThreeDir(25, -30);
  } else if (mode === 'night') {
    elevationDeg = -28;
    azimuthDeg = 350;
    sunDir = azElToThreeDir(azimuthDeg, elevationDeg);
    moonDir = azElToThreeDir(145, 38);
  } else {
    const pos = computeNashvilleSolarPosition(date);
    elevationDeg = pos.elevationDeg;
    azimuthDeg = pos.azimuthDeg;
    sunDir = pos.sunDir;
    moonDir = pos.moonDir;
  }

  const kf = interpolateKeyframes(elevationDeg);
  const nightFactor = smoothstep(4, -7, elevationDeg);
  const sunsetWarmth =
    smoothstep(-5, 2, elevationDeg) * (1 - smoothstep(4, 16, elevationDeg));
  const sunDiscOpacity = smoothstep(-2, 1, elevationDeg);
  const starOpacity = smoothstep(-2, -12, elevationDeg);
  const moonOpacity = smoothstep(2, -8, elevationDeg);
  const sunGlowColor = lerpHex('#fff6e0', '#ff9b42', sunsetWarmth);

  let phase: NashvilleSkyPhase;
  if (elevationDeg >= 12) {
    phase = 'day';
  } else if (elevationDeg >= -2) {
    phase = 'golden';
  } else if (elevationDeg >= -10) {
    phase = 'twilight';
  } else {
    phase = 'night';
  }

  const keyLightDir = clampKeyLightDir(elevationDeg > -2 ? sunDir : moonDir);
  const envBucketKey = `${phase}:${Math.round(nightFactor * 5)}:${Math.round(sunsetWarmth * 4)}`;

  return {
    mode,
    phase,
    elevationDeg,
    azimuthDeg,
    sunDir,
    moonDir,
    keyLightDir,
    zenith: kf.zenith,
    mid: kf.mid,
    horizon: kf.horizon,
    fogColor: kf.fogColor,
    keyColor: kf.keyColor,
    keyIntensity: kf.keyIntensity,
    hemiSky: kf.hemiSky,
    hemiGround: kf.hemiGround,
    hemiIntensity: kf.hemiIntensity,
    fillColor: kf.fillColor,
    fillIntensity: kf.fillIntensity,
    rimColor: kf.rimColor,
    rimIntensity: kf.rimIntensity,
    exposure: kf.exposure,
    nightFactor,
    sunsetWarmth,
    sunDiscOpacity,
    sunGlowColor,
    starOpacity,
    moonOpacity,
    envBucketKey,
  };
}

export function resolveEffectiveTimeOfDay(
  race: { phase: string; joined: boolean; timeOfDay?: StuntTimeOfDayMode } | null,
  roomCode: string,
  roomTimeOfDay: StuntTimeOfDayMode,
): StuntTimeOfDayMode {
  if (race && race.joined && race.timeOfDay) {
    return race.timeOfDay;
  }
  if (roomCode.trim() !== '') {
    return roomTimeOfDay;
  }
  return 'live';
}

export function formatNashvilleTimeLabel(
  mode: StuntTimeOfDayMode,
  date: Date = new Date(),
): string {
  if (mode === 'day') return 'Day Sky';
  if (mode === 'night') return 'Night Sky';

  const sky = computeNashvilleSkyState('live', date);
  const phaseLabel =
    sky.phase === 'day'
      ? 'Day'
      : sky.phase === 'golden'
        ? sky.azimuthDeg < 180
          ? 'Sunrise'
          : 'Sunset'
        : sky.phase === 'twilight'
          ? 'Twilight'
          : 'Night';

  let timeStr = '';
  try {
    timeStr = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Chicago',
      hour: 'numeric',
      minute: '2-digit',
    }).format(date);
  } catch {
    timeStr = date.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
  }
  return `Nashville ${timeStr} • ${phaseLabel}`;
}
