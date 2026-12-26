/**
 * Controls whether the 18+ Front Door attestation modal blocks first-time visitors.
 * Disabled while the shop contains no adult-only content; flip to `true` to restore
 * the FrontDoorGateModal flow later.
 */
export const ENABLE_AGE_GATE: boolean = false;

/**
 * Controls the in-site Selfie Contest Station (HUD button, 3D Winner Board,
 * staff dialogue selfie actions, account opt-in, deep links, and modal).
 * Flip to `true` once the selfie station is ready to re-enable.
 */
export const ENABLE_SELFIE_STATION: boolean = false;

/**
 * Controls the Shop TV & User-Generated Mad-Libs Skit module (HUD button,
 * 3D Shop TV prop, staff episode/skit prompts, deep links, and modal).
 * Flip to `true` once episodes & UGC skits are ready to launch.
 */
export const ENABLE_SKIT_MODULE: boolean = false;
