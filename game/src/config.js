// Tunable flight constants for Merapi Dawn Run. Speeds in m/s, distances in metres.
export const CONFIG = {
  seed: 20261126,
  worldHalf: 6000, // playable map runs -6000..6000 on x and z
  stallSpeed: 28, // m/s, clean configuration
  stallSpeedFlaps: 22, // m/s, flaps down
  maxSpeed: 95, // m/s at full throttle, level
  cruiseSpeed: 62,
  climbRate: 9, // m/s at full power, pitch up
  turnRate: 0.55, // rad/s at 30 degrees bank
  ringRadius: 30, // metres
  fuelCapacity: 100, // percent
  fuelBurnFull: 0.32, // percent per second at full throttle
  gravity: 9.81,
  drag: 0.0038,
  thrust: 34, // m/s^2 at full throttle
  groundEffectAlt: 25,
};
