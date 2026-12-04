/* ------------------------------------------------------------------
   16A02 physical-load compatibility policy.
   This pure counter deliberately retains the pre-migration AC16 22.8 x 3 m
   logical occupancy template. Rendered people in the imported car are visual
   samples only; this is not a claim about measured 16A02 passenger capacity.
   ------------------------------------------------------------------ */
function l16LegacyPassengerLoadCounts(profile, carCount = 6) {
  if (!profile || !Number.isFinite(profile.seatRate) || !Number.isFinite(profile.standRate)
    || profile.seatRate < 0 || profile.seatRate > 1 || profile.standRate < 0 || profile.standRate > 1) {
    throw new TypeError('Passenger load profile rates must be finite values in [0, 1]');
  }
  if (!Number.isInteger(carCount) || carCount < 1 || carCount > 12) {
    throw new RangeError('Passenger load carCount must be an integer in [1, 12]');
  }

  const halfL = 22.8 * 0.5;
  const doorOffsets = [-7.6, 0, 7.6];
  const rawStands = [
    { x: -0.68, z: -6.78 }, { x: 0.68, z: -3.52 }, { x: -0.68, z: 3.52 }, { x: 0.68, z: 6.78 },
    { x: 0.56, z: -9.6 }, { x: -0.54, z: -5.2 }, { x: 0.52, z: -0.4 }, { x: -0.54, z: 0.8 },
    { x: 0.56, z: 5.2 }, { x: -0.52, z: 9.4 }, { x: 0.18, z: -6.1 }, { x: -0.20, z: -2.1 },
    { x: 0.20, z: 2.1 }, { x: -0.18, z: 6.1 }
  ];

  return Array.from({ length: carCount }, (_, carIdx) => {
    const isLead = carIdx === 0;
    const z0 = -(halfL - 0.25);
    const z1 = isLead ? halfL - 4.55 : halfL - 0.85;
    const benchSegs = [];
    let cur = z0 + 0.35;
    for (const door of doorOffsets) {
      const segEnd = Math.min(z1 - 0.25, door - 0.95);
      if (segEnd - cur >= 1.1) benchSegs.push([cur, segEnd]);
      cur = Math.max(cur, door + 0.95);
    }
    if ((z1 - 0.25) - cur >= 1.1) benchSegs.push([cur, z1 - 0.25]);

    let seated = 0;
    let slotIdx = 0;
    for (const side of [-1, 1]) {
      for (const [za, zb] of benchSegs) {
        if (zb > z1 - 0.15) continue;
        const nSlots = Math.max(2, Math.floor((zb - za) / 0.68));
        for (let slot = 0; slot < nSlots; slot++) {
          slotIdx++;
          const hash = ((carIdx * 13 + slotIdx * 7 + (side > 0 ? 3 : 0)) % 20) / 20;
          if (hash < profile.seatRate) seated++;
        }
      }
    }

    let standing = 0;
    for (let k = 0; k < rawStands.length; k++) {
      const spot = rawStands[k];
      if (spot.z > z1 - 0.8) continue;
      if (!doorOffsets.every(door => Math.abs(spot.z - door) > 0.92)) continue;
      const hash = ((carIdx * 7 + k * 11 + 5) % 20) / 20;
      if (hash < profile.standRate) standing++;
    }
    return { seated, standing, total: seated + standing };
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { l16LegacyPassengerLoadCounts };
}
