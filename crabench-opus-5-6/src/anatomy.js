// Joint positions and proportions of the sculpted shore crab, in centimetres.
// Body frame: +x is the crab's left, +y up, +z the way it faces. Limbs are described for the
// left side; the right side is the same thing mirrored.

export const COXA = [
  // where each limb leaves the body, and the direction it naturally points
  { p: [1.42, -0.78, 1.36], yaw: 0.86 },
  { p: [1.86, -0.88, 0.52], yaw: 0.46 },
  { p: [1.98, -0.9, -0.34], yaw: 0.06 },
  { p: [1.84, -0.86, -1.16], yaw: -0.38 },
  { p: [1.5, -0.7, -1.92], yaw: -0.86 },
];

// base (coxa + ischium), merus, carpus, propodus, dactylus
export const LEGS = [
  { id: 2, len: [0.95, 3.1, 1.42, 2.15, 2.1], reach: 6.35, yaw: 0.5, tip: 0.0 },
  { id: 3, len: [1.0, 3.45, 1.55, 2.45, 2.4], reach: 7.2, yaw: 0.12, tip: 0.0 },
  { id: 4, len: [0.95, 3.2, 1.45, 2.3, 2.2], reach: 6.6, yaw: -0.34, tip: 0.0 },
  { id: 5, len: [0.85, 2.45, 1.2, 1.55, 1.85], reach: 5.0, yaw: -0.86, tip: 0.0 },
];

export const CLAW = {
  base: 1.15,
  merus: 2.3,
  carpus: 1.55,
  crusher: { hinge: [2.42, 0.5], palm: 4.62, shut: -0.3 },
  cutter: { hinge: [2.38, 0.42], palm: 4.78, shut: -0.27 },
};

export const HEAD = {
  eye: [1.3, 0.24, 2.44],
  antenna: [1.09, 0.15, 2.78],
  antennule: [0.36, 0.2, 2.92],
  maxilliped: [0.3, -1.13, 1.88],
  palp: [-0.17, 1.17, 0.13],
  mouth: [0, -0.75, 2.75],
};

export const STANCE = 2.12; // height of the body frame above the sand when standing
