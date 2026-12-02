/**
 * Feel and combat numbers for the Pixel Knight proposal.
 * These are placeholders so the slice is playable, not a locked design.
 */

export const TUNE = {
  step: 1 / 60,
  buffer: 0.14,

  playerHp: 6,
  playerRadius: 0.42,
  playerSpeed: 6.4,
  dodgeSpeed: 12.5,
  dodgeTime: 0.3,
  dodgeIFrame: 0.2,
  dodgeCd: 0.45,
  spinCd: 0.85,
  hurtTime: 0.22,
  hurtIFrame: 0.6,
  knockDecay: 10,

  swing1: 0.38,
  swing2: 0.34,
  spinTime: 0.52,
  lunge: 3.4,

  hitstopLight: 0.055,
  hitstopKill: 0.13,
  hitstopHurt: 0.07,

  shakeHit: 0.2,
  shakeHurt: 0.36,
  shakeSlam: 0.48,
  shakeKill: 0.42,

  pushStep: 1.75,

  camHeight: 9.2,
  camBack: 7.4,
  camFov: 34,
  camDamp: 5.4,
  camPitchLook: 0.9,
};

/**
 * Relics and meta unlocks write these before a room.
 * They are placeholders for this proposal, not a locked combat model.
 */
export const feelBonus = {
  iframe: 0,
  spinCd: 0,
  dodgeCd: 0,
  damage: 0,
  spinDamage: 0,
  glass: 0,
  thorns: 0,
  critEvery: 0,
  emberGain: 1,
  shopCut: 0,
  secondWind: 0,
  magnet: 0,
  greedHp: 0,
};
