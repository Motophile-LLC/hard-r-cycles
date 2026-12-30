/**
 * Exact track centerline & surface geometry matching Blender exports:
 * - 1/4-Mile Dirt Track (`flat_track_env.glb`): closed-form stadium oval from `build_flat_track_master.py`
 * - Nashville GP (`laguna_seca_env.glb`): 318 cleaned stations from `build_laguna_seca_master.py`
 *
 * Coordinate convention: Three.js Y-up (Three.x = Blender.x, Three.y = Blender.z, Three.z = -Blender.y).
 */

export interface TrackGuideSample {
  stationIdx: number;
  centerX: number;
  centerY: number;
  centerZ: number;
  surfaceY: number;
  rightX: number;
  rightZ: number;
  fwdX: number;
  fwdZ: number;
  fwdYaw: number;
  lookaheadYaw: number;
  latOffset: number;
  minLat: number;
  maxLat: number;
  normalX: number;
  normalY: number;
  normalZ: number;
}

export function wrapAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// ---------- 1/4-Mile Banked Clay Dirt Track (Analytic Stadium Oval) ----------
const FT_HALF_STRAIGHT = 33.0;
const FT_R_INNER = 43.0;
const FT_TRACK_WIDTH = 18.0;
const FT_BANK_MIN_RAD = (4.0 * Math.PI) / 180;
const FT_BANK_MAX_RAD = (14.0 * Math.PI) / 180;
const FT_TURN_LEN = Math.PI * FT_R_INNER;
const FT_STRAIGHT_LEN = 2.0 * FT_HALF_STRAIGHT;
const FT_TOTAL_LEN = 2.0 * FT_STRAIGHT_LEN + 2.0 * FT_TURN_LEN;

function ftBankFactorFromTurnT(t: number): number {
  if (t < 0.22) {
    return 0.5 - 0.5 * Math.cos((t / 0.22) * Math.PI);
  }
  if (t > 0.78) {
    return 0.5 - 0.5 * Math.cos(((1.0 - t) / 0.22) * Math.PI);
  }
  return 1.0;
}

/**
 * Evaluate stadium oval frame at arc-length s in [0, FT_TOTAL_LEN), starting at
 * (X=+R_in, Blender Y=-half_s) traveling CCW (+Y on front straight).
 */
function evalFlatTrackArc(sRaw: number): {
  bx: number;
  by: number;
  outX: number;
  outY: number;
  fwdBx: number;
  fwdBy: number;
  bankRad: number;
} {
  let s = sRaw % FT_TOTAL_LEN;
  if (s < 0) s += FT_TOTAL_LEN;

  if (s < FT_STRAIGHT_LEN) {
    // Front straight: X = +R_in, Y = -33 -> +33
    return {
      bx: FT_R_INNER,
      by: -FT_HALF_STRAIGHT + s,
      outX: 1,
      outY: 0,
      fwdBx: 0,
      fwdBy: 1,
      bankRad: FT_BANK_MIN_RAD,
    };
  }
  s -= FT_STRAIGHT_LEN;
  if (s < FT_TURN_LEN) {
    // Turns 1-2: north semicircle centered at (0, +33), angle 0 -> pi
    const t = s / FT_TURN_LEN;
    const ang = t * Math.PI;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const bf = ftBankFactorFromTurnT(t);
    return {
      bx: ca * FT_R_INNER,
      by: FT_HALF_STRAIGHT + sa * FT_R_INNER,
      outX: ca,
      outY: sa,
      fwdBx: -sa,
      fwdBy: ca,
      bankRad: FT_BANK_MIN_RAD + (FT_BANK_MAX_RAD - FT_BANK_MIN_RAD) * bf,
    };
  }
  s -= FT_TURN_LEN;
  if (s < FT_STRAIGHT_LEN) {
    // Backstretch: X = -R_in, Y = +33 -> -33
    return {
      bx: -FT_R_INNER,
      by: FT_HALF_STRAIGHT - s,
      outX: -1,
      outY: 0,
      fwdBx: 0,
      fwdBy: -1,
      bankRad: FT_BANK_MIN_RAD,
    };
  }
  s -= FT_STRAIGHT_LEN;
  // Turns 3-4: south semicircle centered at (0, -33), angle pi -> 2pi
  const t = Math.min(1, s / FT_TURN_LEN);
  const ang = Math.PI + t * Math.PI;
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const bf = ftBankFactorFromTurnT(t);
  return {
    bx: ca * FT_R_INNER,
    by: -FT_HALF_STRAIGHT + sa * FT_R_INNER,
    outX: ca,
    outY: sa,
    fwdBx: -sa,
    fwdBy: ca,
    bankRad: FT_BANK_MIN_RAD + (FT_BANK_MAX_RAD - FT_BANK_MIN_RAD) * bf,
  };
}

export function sampleFlatTrackGuide(
  x: number,
  z: number,
  lookaheadMeters = 18,
): TrackGuideSample {
  const bx = x;
  const by = -z;

  let s: number;
  let dIn: number;
  let stationIdx: number;

  if (by > FT_HALF_STRAIGHT) {
    // Turns 1-2 north semicircle
    const dy = by - FT_HALF_STRAIGHT;
    const r = Math.hypot(bx, dy);
    let ang = Math.atan2(dy, bx);
    if (ang < 0) ang += Math.PI * 2;
    ang = Math.min(Math.PI, ang);
    s = FT_STRAIGHT_LEN + (ang / Math.PI) * FT_TURN_LEN;
    dIn = r - FT_R_INNER;
    stationIdx = 1;
  } else if (by < -FT_HALF_STRAIGHT) {
    // Turns 3-4 south semicircle
    const dy = by + FT_HALF_STRAIGHT;
    const r = Math.hypot(bx, dy);
    let ang = Math.atan2(dy, bx);
    if (ang < 0) ang += Math.PI * 2;
    ang = Math.max(Math.PI, Math.min(Math.PI * 2, ang));
    s = FT_STRAIGHT_LEN + FT_TURN_LEN + FT_STRAIGHT_LEN + ((ang - Math.PI) / Math.PI) * FT_TURN_LEN;
    dIn = r - FT_R_INNER;
    stationIdx = 3;
  } else if (bx >= 0) {
    // Front straight
    s = by + FT_HALF_STRAIGHT;
    dIn = bx - FT_R_INNER;
    stationIdx = 0;
  } else {
    // Backstretch
    s = FT_STRAIGHT_LEN + FT_TURN_LEN + (FT_HALF_STRAIGHT - by);
    dIn = -bx - FT_R_INNER;
    stationIdx = 2;
  }

  const cur = evalFlatTrackArc(s);
  const ahead = evalFlatTrackArc(s + lookaheadMeters);

  const horizW = FT_TRACK_WIDTH * Math.cos(cur.bankRad);
  const halfHorizW = horizW * 0.5;
  const latOffset = dIn - halfHorizW;
  const centerBx = cur.bx + cur.outX * halfHorizW;
  const centerBy = cur.by + cur.outY * halfHorizW;
  const centerY = halfHorizW * Math.tan(cur.bankRad);
  const surfaceY = Math.max(0, dIn) * Math.tan(cur.bankRad);

  // Convert Blender (bx, by) -> Three (x=bx, z=-by)
  const fwdX = cur.fwdBx;
  const fwdZ = -cur.fwdBy;
  const rightX = cur.outX;
  const rightZ = -cur.outY;

  const aheadDIn = Math.max(1.2, Math.min(horizW - 1.5, dIn));
  const aheadX = ahead.bx + ahead.outX * aheadDIn;
  const aheadZ = -(ahead.by + ahead.outY * aheadDIn);
  const toAheadYaw = Math.atan2(aheadX - x, aheadZ - z);
  const tangentAheadYaw = Math.atan2(ahead.fwdBx, -ahead.fwdBy);
  const lookaheadYaw = tangentAheadYaw + wrapAngleRad(toAheadYaw - tangentAheadYaw) * 0.45;

  const sb = Math.sin(cur.bankRad);
  const cb = Math.cos(cur.bankRad);

  return {
    stationIdx,
    centerX: centerBx,
    centerY,
    centerZ: -centerBy,
    surfaceY,
    rightX,
    rightZ,
    fwdX,
    fwdZ,
    fwdYaw: Math.atan2(fwdX, fwdZ),
    lookaheadYaw,
    latOffset,
    minLat: -halfHorizW + 0.5,
    maxLat: halfHorizW - 0.95,
    normalX: -rightX * sb,
    normalY: cb,
    normalZ: -rightZ * sb,
  };
}

// ---------- Nashville GP / Laguna Seca (318 Exact Centerline Stations) ----------
// Tuple format: [threeX, threeY, threeZ, bankRad]
const LAGUNA_STATIONS: ReadonlyArray<readonly [number, number, number, number]> = [
  [0.12,23.22,-0.07,0.026], [-3.84,23.71,9.9,0.036], [-6.97,23.9,19.62,0.042], [-9.77,23.94,29.98,0.045],
  [-12.12,23.88,40.98,0.044], [-13.7,23.7,52.22,0.04], [-14.6,23.39,63.55,0.031], [-15.01,23,74.92,0.02],
  [-15.17,22.61,86.29,0.011], [-15.24,22.3,97.67,0.006], [-15.26,22.1,109.05,0.005], [-15.23,21.93,120.43,0.005],
  [-15.14,21.65,131.81,0.006], [-14.93,21.1,143.16,0.007], [-14.57,20.18,154.49,0.005], [-14.12,19,165.84,0.003],
  [-13.67,17.82,177.21,0.001], [-13.21,16.91,188.59,0.001], [-12.76,16.36,199.96,0.007], [-12.32,16.1,211.33,0.024],
  [-11.81,15.97,222.69,0.061], [-10.81,15.77,233.97,0.096], [-8.28,15.23,244.8,0.096], [-3.15,14.04,254.43,0.096],
  [4.67,12.05,261.93,0.096], [14.52,9.5,266.5,0.096], [25.4,6.95,267.89,0.096], [36.4,4.96,266.42,0.096],
  [46.73,3.77,262.44,0.096], [55.48,3.23,255.9,0.096], [61.68,3.05,247,0.096], [64.67,3.01,236.58,0.096],
  [64.35,3.01,225.65,0.096], [61.72,3.03,214.74,0.077], [58.31,3.12,203.91,0.021], [54.98,3.3,193.03,-0.011],
  [52.06,3.61,182.05,-0.025], [49.59,4,170.95,-0.03], [47.56,4.39,159.76,-0.031], [46.02,4.7,148.5,-0.032],
  [44.98,4.91,137.17,-0.031], [44.4,5.09,125.82,-0.03], [44.28,5.41,114.44,-0.03], [44.61,6.06,103.08,-0.03],
  [45.39,7.13,91.75,-0.028], [46.68,8.5,80.45,-0.024], [48.39,9.87,69.21,-0.018], [50.32,10.94,57.99,-0.018],
  [52.34,11.54,46.8,-0.033], [54.5,11.68,35.63,-0.067], [57.32,11.32,24.7,-0.096], [61.78,10.34,14.49,-0.096],
  [68.48,8.66,5.71,-0.096], [77.21,6.5,-1.07,-0.096], [87.37,4.32,-5.41,-0.096], [98.31,2.61,-7.04,-0.096],
  [109.47,1.59,-6.24,-0.096], [120.59,1.14,-4.08,-0.051], [131.67,1.02,-1.5,-0.02], [142.74,1,1.13,-0.006],
  [153.81,1,3.76,-0.001], [164.88,1,6.4,0], [175.95,1,9.04,0], [187.02,1,11.68,0],
  [198.09,0.98,14.32,0], [209.16,0.94,16.96,0], [220.23,0.85,19.6,0], [231.3,0.7,22.24,0],
  [242.37,0.5,24.88,0], [253.44,0.31,27.52,-0.001], [264.51,0.17,30.14,-0.007], [275.58,0.12,32.76,-0.021],
  [286.62,0.17,35.49,-0.045], [297.5,0.31,38.72,-0.075], [307.92,0.5,43.04,-0.096], [317.52,0.69,48.89,-0.096],
  [325.89,0.83,56.34,-0.096], [332.64,0.88,65,-0.096], [337.39,0.83,73.65,-0.096], [340.16,0.69,81.87,-0.096],
  [341.63,0.5,91.65,-0.068], [342.64,0.3,102.74,-0.031], [343.59,0.15,114.08,-0.01], [344.52,0.06,125.42,-0.002],
  [345.44,0.02,136.76,0], [346.36,0,148.11,0], [347.28,0,159.45,0], [348.2,0,170.79,-0.001],
  [349.11,0,182.13,-0.003], [350.01,0,193.48,-0.008], [350.87,0,204.77,-0.016], [351.5,0,215.79,-0.024],
  [351.67,0.02,226.54,-0.028], [351.38,0.06,237.57,-0.028], [350.67,0.15,248.86,-0.027], [349.58,0.3,260.19,-0.027],
  [348.08,0.5,271.46,-0.027], [346.14,0.7,282.66,-0.026], [343.77,0.85,293.78,-0.022], [341.03,0.94,304.83,-0.016],
  [338.06,1,315.81,-0.009], [334.99,1.06,326.77,-0.004], [331.9,1.15,337.72,-0.002], [328.8,1.3,348.67,-0.001],
  [325.69,1.5,359.62,0], [322.57,1.69,370.56,0], [319.46,1.82,381.51,0], [316.34,1.83,392.45,0],
  [313.23,1.72,403.4,0], [310.12,1.51,414.34,0], [307.01,1.3,425.29,0], [303.91,1.22,436.24,0],
  [300.8,1.3,447.19,0.001], [297.69,1.51,458.13,0.008], [294.57,1.73,469.08,0.025], [291.53,1.89,480.04,0.056],
  [289.08,1.97,491.08,0.095], [288.21,2.01,502.26,0.096], [289.55,2.09,513.33,0.096], [293.15,2.3,523.9,0.096],
  [298.9,2.76,533.43,0.096], [306.66,3.52,541.4,0.096], [316,4.5,547.54,0.096], [326.34,5.49,551.99,0.096],
  [337.22,6.28,554.98,0.095], [348.41,6.82,556.59,0.078], [359.73,7.21,556.97,0.059], [371.07,7.59,556.4,0.041],
  [382.4,8,555.34,0.028], [393.69,8.41,553.97,0.02], [404.94,8.79,552.3,0.014], [416.16,9.18,550.41,0.009],
  [427.36,9.72,548.39,0.005], [438.55,10.51,546.31,0.003], [449.74,11.5,544.21,0.001], [460.92,12.48,542.1,-0.001],
  [472.1,13.25,540.01,-0.002], [483.29,13.74,537.94,-0.003], [494.49,14.1,535.91,-0.004], [505.7,14.63,533.96,-0.005],
  [516.93,15.66,532.08,-0.005], [528.16,17.34,530.29,-0.004], [539.41,19.51,528.56,-0.003], [550.67,21.71,526.89,-0.002],
  [561.93,23.57,525.26,0], [573.2,25.12,523.65,0.002], [584.46,26.77,522.01,0.004], [595.71,28.91,520.31,0.005],
  [606.94,31.49,518.48,0.005], [618.16,34.02,516.55,0.003], [629.36,35.88,514.58,0.003], [640.57,36.7,512.6,0.007],
  [651.77,36.41,510.62,0.027], [662.97,35.22,508.63,0.069], [673.97,33.5,506.17,0.096], [684.04,31.79,502.03,0.096],
  [692.19,30.62,495.17,0.096], [698.43,30.42,486.14,0.096], [703.88,31.42,476.27,0.05], [709.21,33.59,466.22,0.02],
  [714.46,36.5,456.13,0.012], [719.62,39.45,445.98,0.015], [724.64,41.73,435.78,0.024], [729.38,43.1,425.44,0.032],
  [733.55,43.68,414.88,0.037], [737.1,43.77,404.08,0.037], [740.09,43.54,393.11,0.034], [742.54,43.09,382.01,0.03],
  [744.59,42.5,370.82,0.028], [746.27,41.91,359.57,0.026], [747.54,41.45,348.27,0.025], [748.36,41.18,336.93,0.021],
  [748.86,41.05,325.57,0.016], [749.14,41.01,314.19,0.011], [749.27,40.97,302.81,0.007], [749.28,40.88,291.43,0.002],
  [749.27,40.7,280.05,-0.003], [749.27,40.39,268.67,-0.007], [749.39,40,257.29,-0.011], [749.73,39.61,245.92,-0.01],
  [750.33,39.31,234.56,-0.006], [751.01,39.15,223.2,0], [751.68,39.16,211.84,0.005], [752.26,39.42,200.48,0.01],
  [752.69,40.06,189.11,0.014], [752.88,41.13,177.73,0.016], [752.79,42.5,166.35,0.015], [752.43,43.87,154.98,0.012],
  [751.85,44.95,143.62,0.005], [751.17,45.61,132.26,-0.006], [750.49,45.98,120.9,-0.021], [750.03,46.33,109.54,-0.037],
  [750.2,46.9,98.19,-0.048], [751.34,47.82,86.91,-0.049], [753.37,49,75.74,-0.041], [756,50.18,64.68,-0.028],
  [759,51.09,53.71,-0.008], [762.29,51.64,42.81,0.032], [765.68,51.85,31.98,0.096], [768.21,51.83,21.11,0.096],
  [767.84,51.57,10.55,0.096], [763,50.98,1.91,0.096], [754.13,49.94,-3.19,0.096], [743.46,48.48,-5.91,-0.011],
  [733.11,46.8,-9.4,-0.096], [724.81,45.24,-15.9,-0.096], [719.46,44.08,-25.24,-0.096], [716.44,43.36,-36,-0.096],
  [714.57,42.84,-47.2,-0.069], [713.23,42.08,-58.49,-0.047], [712.38,40.59,-69.83,-0.042], [712.18,38.14,-81.18,-0.037],
  [712.79,35,-92.52,-0.022], [714.02,31.86,-103.81,0.004], [715.17,29.41,-115.11,0.03], [715.61,27.95,-126.45,0.046],
  [715.13,27.28,-137.79,0.051], [713.83,27.07,-149.07,0.053], [711.89,27.06,-160.27,0.059], [709.23,27.16,-171.3,0.073],
  [705.57,27.36,-182,0.088], [700.54,27.61,-192.09,0.096], [694.12,27.74,-201.37,0.096], [686.55,27.57,-209.76,0.096],
  [678,27.04,-217.14,0.096], [668.5,26.32,-223.15,0.096], [658.12,25.6,-227.33,0.096], [647.17,24.93,-229.37,0.096],
  [636.03,24.18,-229.06,0.096], [624.96,23.2,-226.95,0.065], [613.96,22,-224.1,0.032], [602.98,20.82,-221.11,0.014],
  [592.02,19.9,-218.06,0.007], [581.08,19.32,-214.91,0.006], [570.18,18.95,-211.63,0.004], [559.3,18.49,-208.3,0.002],
  [548.42,17.64,-204.97,0.001], [537.54,16.27,-201.64,0], [526.66,14.5,-198.3,0], [515.78,12.72,-194.97,0],
  [504.9,11.31,-191.63,0], [494.02,10.36,-188.3,-0.002], [483.14,9.71,-184.96,-0.009], [472.25,9.12,-181.65,-0.028],
  [461.33,8.51,-178.47,-0.062], [450.31,7.91,-175.93,-0.096], [439.17,7.47,-175.03,-0.096], [428.22,7.24,-176.63,-0.096],
  [418.02,7.2,-180.89,-0.096], [409.21,7.3,-187.51,-0.096], [402.09,7.45,-195.79,-0.096], [396.3,7.52,-204.93,-0.065],
  [391,7.4,-214.69,-0.031], [385.75,7.03,-224.74,-0.011], [380.49,6.48,-234.83,-0.002], [375.22,5.91,-244.92,0],
  [369.95,5.47,-255,0], [364.67,5.24,-265.08,0], [359.38,5.2,-275.16,0], [354.09,5.31,-285.23,0],
  [348.79,5.5,-295.31,0], [343.5,5.7,-305.38,0], [338.21,5.85,-315.46,0], [332.92,5.93,-325.53,0],
  [327.64,5.95,-335.61,0], [322.36,5.88,-345.69,0], [317.07,5.7,-355.77,0], [311.78,5.39,-365.84,0.001],
  [306.48,5,-375.91,0.007], [301.19,4.61,-385.99,0.031], [295.86,4.3,-396.05,0.094], [290.21,4.12,-405.8,0.096],
  [283.27,4.04,-413.85,0.096], [274.37,4.03,-417.45,0.096], [265.13,4.11,-414.94,0.096], [257.46,4.36,-407.71,0.096],
  [251.09,4.91,-398.5,0.09], [244.81,5.82,-389.07,0.021], [238.26,7,-379.77,-0.003], [231.6,8.18,-370.54,-0.005],
  [224.91,9.09,-361.33,-0.003], [218.2,9.64,-352.14,-0.001], [211.48,9.89,-342.96,-0.001], [204.75,9.96,-333.78,0],
  [198.01,9.91,-324.61,0], [191.27,9.72,-315.44,0], [184.53,9.35,-306.27,0], [177.79,8.84,-297.1,0],
  [171.05,8.41,-287.93,0], [164.3,8.34,-278.77,0], [157.56,8.75,-269.61,0], [150.81,9.47,-260.44,0],
  [144.06,10.18,-251.28,0], [137.31,10.65,-242.12,0], [130.56,10.83,-232.95,0], [123.81,10.78,-223.79,0],
  [117.06,10.59,-214.63,0], [110.31,10.44,-205.47,0], [103.56,10.66,-196.31,-0.001], [96.81,11.57,-187.14,-0.002],
  [90.09,13.18,-178.01,-0.002], [83.51,15.1,-169.19,0.006], [77.34,16.7,-161.22,0.024], [71.6,17.61,-153.61,0.04],
  [66.13,17.92,-144.74,0.042], [60.96,17.94,-134.78,0.031], [56.06,17.82,-124.52,0.017], [51.27,17.55,-114.19,0.008],
  [46.53,17.09,-103.85,0.003], [41.83,16.5,-93.49,0.002], [37.14,15.94,-83.12,0.001], [32.46,15.59,-72.74,0.001],
  [27.8,15.66,-62.36,0.001], [23.15,16.28,-51.98,0.001], [18.51,17.5,-41.59,0.001], [13.87,19.15,-31.19,0.002],
  [9.24,20.87,-20.8,0.005], [4.62,22.29,-10.4,0.014],
];

const LAGUNA_N = LAGUNA_STATIONS.length;
const LAGUNA_MIN_LAT = -9.35; // Matches widened half_w=8.80m tarmac (+30%) + inner rumble curb
const LAGUNA_MAX_LAT = 9.35;

// Precompute cumulative arc lengths along the closed loop
const LAGUNA_SEG_LEN = new Float32Array(LAGUNA_N);
const LAGUNA_CUM_S = new Float32Array(LAGUNA_N + 1);
for (let i = 0; i < LAGUNA_N; i++) {
  const a = LAGUNA_STATIONS[i];
  const b = LAGUNA_STATIONS[(i + 1) % LAGUNA_N];
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
  LAGUNA_SEG_LEN[i] = len;
  LAGUNA_CUM_S[i + 1] = LAGUNA_CUM_S[i] + len;
}
const LAGUNA_TOTAL_LEN = LAGUNA_CUM_S[LAGUNA_N];

function projectOntoSegment(
  px: number,
  pz: number,
  idx: number,
): { t: number; cx: number; cy: number; cz: number; bank: number; distSq: number } {
  const a = LAGUNA_STATIONS[idx];
  const b = LAGUNA_STATIONS[(idx + 1) % LAGUNA_N];
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const lenSq = dx * dx + dz * dz;
  let t = 0;
  if (lenSq > 1e-6) {
    t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[2]) * dz) / lenSq));
  }
  const cx = a[0] + dx * t;
  const cy = a[1] + (b[1] - a[1]) * t;
  const cz = a[2] + dz * t;
  const bank = a[3] + (b[3] - a[3]) * t;
  const ex = px - cx;
  const ez = pz - cz;
  return { t, cx, cy, cz, bank, distSq: ex * ex + ez * ez };
}

function evalLagunaAtArc(sRaw: number): {
  x: number;
  y: number;
  z: number;
  fwdX: number;
  fwdZ: number;
} {
  let s = sRaw % LAGUNA_TOTAL_LEN;
  if (s < 0) s += LAGUNA_TOTAL_LEN;
  let lo = 0;
  let hi = LAGUNA_N - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (LAGUNA_CUM_S[mid] <= s) lo = mid;
    else hi = mid - 1;
  }
  const a = LAGUNA_STATIONS[lo];
  const b = LAGUNA_STATIONS[(lo + 1) % LAGUNA_N];
  const segLen = Math.max(1e-5, LAGUNA_SEG_LEN[lo]);
  const t = Math.max(0, Math.min(1, (s - LAGUNA_CUM_S[lo]) / segLen));
  const fx = (b[0] - a[0]) / segLen;
  const fz = (b[2] - a[2]) / segLen;
  return {
    x: a[0] + (b[0] - a[0]) * t,
    y: a[1] + (b[1] - a[1]) * t,
    z: a[2] + (b[2] - a[2]) * t,
    fwdX: fx,
    fwdZ: fz,
  };
}

export function sampleLagunaGuide(
  x: number,
  z: number,
  lookaheadMeters = 20,
  hintIdx?: number,
): TrackGuideSample {
  let bestIdx = 0;
  let bestProj = projectOntoSegment(x, z, 0);

  if (hintIdx !== undefined && hintIdx >= 0 && hintIdx < LAGUNA_N) {
    const window = 24;
    for (let offset = -window; offset <= window; offset++) {
      const idx = (hintIdx + offset + LAGUNA_N) % LAGUNA_N;
      const proj = projectOntoSegment(x, z, idx);
      if (offset === -window || proj.distSq < bestProj.distSq) {
        bestProj = proj;
        bestIdx = idx;
      }
    }
  } else {
    bestProj.distSq = Infinity;
  }

  // Fallback to full-loop scan if far from hint or no hint provided
  if (bestProj.distSq > 24 * 24) {
    for (let i = 0; i < LAGUNA_N; i++) {
      const proj = projectOntoSegment(x, z, i);
      if (proj.distSq < bestProj.distSq) {
        bestProj = proj;
        bestIdx = i;
      }
    }
  }

  const a = LAGUNA_STATIONS[bestIdx];
  const b = LAGUNA_STATIONS[(bestIdx + 1) % LAGUNA_N];
  const segLen = Math.max(1e-5, LAGUNA_SEG_LEN[bestIdx]);
  const fwdX = (b[0] - a[0]) / segLen;
  const fwdZ = (b[2] - a[2]) / segLen;
  const dy = b[1] - a[1];

  // Right-hand side of travel in Three.js Y-up matches Blender (rx=ty, ry=-tx) -> Three (ty, tx)
  const rightX = -fwdZ;
  const rightZ = fwdX;

  const latOffset = (x - bestProj.cx) * rightX + (z - bestProj.cz) * rightZ;
  const surfaceY = bestProj.cy + latOffset * Math.tan(bestProj.bank);

  // Lookahead point along centerline for smooth corner turn-in assist
  const sNow = LAGUNA_CUM_S[bestIdx] + bestProj.t * segLen;
  const ahead = evalLagunaAtArc(sNow + lookaheadMeters);
  const toAheadYaw = Math.atan2(ahead.x - x, ahead.z - z);
  const aheadTangentYaw = Math.atan2(ahead.fwdX, ahead.fwdZ);
  const lookaheadYaw = aheadTangentYaw + wrapAngleRad(toAheadYaw - aheadTangentYaw) * 0.55;

  // Approximate unit surface normal combining longitudinal slope and lateral banking
  const sb = Math.sin(bestProj.bank);
  const cb = Math.cos(bestProj.bank);
  const pitchSlope = dy / segLen;
  let nx = -rightX * sb - fwdX * pitchSlope;
  let ny = cb;
  let nz = -rightZ * sb - fwdZ * pitchSlope;
  const nl = Math.max(1e-5, Math.hypot(nx, ny, nz));
  nx /= nl;
  ny /= nl;
  nz /= nl;

  return {
    stationIdx: bestIdx,
    centerX: bestProj.cx,
    centerY: bestProj.cy,
    centerZ: bestProj.cz,
    surfaceY,
    rightX,
    rightZ,
    fwdX,
    fwdZ,
    fwdYaw: Math.atan2(fwdX, fwdZ),
    lookaheadYaw,
    latOffset,
    minLat: LAGUNA_MIN_LAT,
    maxLat: LAGUNA_MAX_LAT,
    normalX: nx,
    normalY: ny,
    normalZ: nz,
  };
}

export function sampleTrackGuide(
  arenaId: 'flat_track' | 'laguna_seca',
  x: number,
  z: number,
  lookaheadMeters = 18,
  hintIdx?: number,
): TrackGuideSample {
  if (arenaId === 'flat_track') {
    return sampleFlatTrackGuide(x, z, lookaheadMeters);
  }
  return sampleLagunaGuide(x, z, lookaheadMeters, hintIdx);
}

export interface LagunaLightTowerPlacement {
  pos: [number, number, number];
  headPos: [number, number, number];
  aimYaw: number;
  trackPoolPos: [number, number, number];
}

let cachedLagunaTowers: LagunaLightTowerPlacement[] | null = null;

/**
 * Generates instanced trackside light tower placements ringing the 2.2-mile
 * Nashville GP circuit outside the existing downtown Broadway streetlight corridor.
 */
export function getLagunaLightTowerPlacements(): LagunaLightTowerPlacement[] {
  if (cachedLagunaTowers) return cachedLagunaTowers;

  const placements: LagunaLightTowerPlacement[] = [];
  const lateralOffset = 12.2;
  const poleHeight = 11.4;

  for (let i = 0; i < LAGUNA_N; i += 12) {
    const a = LAGUNA_STATIONS[i];
    const b = LAGUNA_STATIONS[(i + 1) % LAGUNA_N];
    const cx = a[0];
    const cy = a[1];
    const cz = a[2];
    const bank = a[3];

    // Skip downtown Broadway / existing streetlight corridor
    if (cz >= -95 && cz <= 95 && Math.abs(cx) < 62) {
      continue;
    }

    const dx = b[0] - cx;
    const dz = b[2] - cz;
    const len = Math.max(1e-5, Math.hypot(dx, dz));
    const fwdX = dx / len;
    const fwdZ = dz / len;
    const rightX = -fwdZ;
    const rightZ = fwdX;

    const px = cx + rightX * lateralOffset;
    const pz = cz + rightZ * lateralOffset;
    const py = cy + lateralOffset * Math.tan(bank) - 0.35;

    placements.push({
      pos: [px, py, pz],
      headPos: [px - rightX * 1.2, py + poleHeight, pz - rightZ * 1.2],
      aimYaw: Math.atan2(-rightX, -rightZ),
      trackPoolPos: [cx, cy + 9.5, cz],
    });
  }

  cachedLagunaTowers = placements;
  return placements;
}
