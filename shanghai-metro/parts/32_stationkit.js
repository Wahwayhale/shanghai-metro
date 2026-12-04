const STATION_KIT_CACHE = new Map();

function stationKitGeometry(name) {
  if (STATION_KIT_CACHE.has(name)) return STATION_KIT_CACHE.get(name);
  const source = STATION_KIT_DATA.meshes[name];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(source.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(source.normals, 3));
  geometry.computeBoundingSphere();
  STATION_KIT_CACHE.set(name, geometry);
  return geometry;
}

function addStationKitFacilities(group, platformY, ceilingY, underground, opts = {}) {
  const outer = !!opts.outerPlat;
  const ph = opts.platHalf || 70;
  const seating = [];
  for (const platformZ of [-28, 28]) {
    for (const side of [-1, 1]) {
      const sx = outer ? (side * 9.32) : (side * 1.30);
      seating.push({ x: sx, y: platformY, z: platformZ, rotationY: side * Math.PI / 2 });
    }
  }
  addFacilityInstances(group, stationKitGeometry('bench_seats'), MAT.metal, seating).name = 'station-kit:bench_seats';
  addFacilityInstances(group, stationKitGeometry('bench_frame'), MAT.darkMetal, seating).name = 'station-kit:bench_frame';
  if (underground) {
    const baffles = [];
    for (const platformZ of [-60, -54, -30, -24, 24, 30, 54, 60]) {
      for (let offset = -2; offset <= 2; offset++) {
        baffles.push({ x: 0, y: ceilingY - 0.32, z: platformZ + offset * 0.28, rotationY: Math.PI / 2 });
      }
    }
    addFacilityInstances(group, stationKitGeometry('ceiling_baffle'), MAT.darkMetal, baffles).name = 'station-kit:ceiling_baffle';
  }
  // 扩充 Blender 精细建筑构件（不复用 station-kit: 前缀，保持地下站 4 件基线合同）
  const meshes = typeof STATION_KIT_DATA !== 'undefined' && STATION_KIT_DATA && STATION_KIT_DATA.meshes ? STATION_KIT_DATA.meshes : {};
  if (meshes.plat_curb) {
    const curbPs = [];
    const platEdgeIn = (opts.platHalfW || 4.0) - 0.18;
    const sideEdgeOut = (opts.sidePsdX || 7.38) + 0.04;
    const edges = outer ? [-sideEdgeOut, sideEdgeOut] : [-platEdgeIn, platEdgeIn];
    for (const cx of edges) {
      for (let z = -(ph - 4); z <= ph - 4; z += 4.2) {
        curbPs.push({ x: cx, y: platformY + 0.01, z, scaleZ: 2.0 });
      }
    }
    const cm = addFacilityInstances(group, stationKitGeometry('plat_curb'), MAT.concreteDark, curbPs);
    if (cm) cm.name = 'kit-plat-curb';
  }
  if (meshes.arch_canopy_rib && opts.templateId !== 'open_cut_sunken' && (!underground || opts.templateId === 'underground_vault' || opts.templateId === 'maglev_capsule')) {
    const ribPs = [];
    const spanScale = opts.templateId === 'double_island_passing' ? 28 : outer ? 24 : 18.5;
    for (let z = -(ph - 6); z <= ph - 6; z += 12) {
      ribPs.push({ x: 0, y: ceilingY - 0.06, z, scaleX: spanScale, scaleY: 3.1, scaleZ: 1.3 });
    }
    const rm = addFacilityInstances(group, stationKitGeometry('arch_canopy_rib'), MAT.darkMetal, ribPs);
    if (rm) rm.name = 'kit-arch-rib';
  }
  if (meshes.rigid_catenary && underground && !opts.thirdRail && !opts.maglev && !opts.apm) {
    const catPs = [];
    const tx = typeof TRACK_LAT === 'number' ? TRACK_LAT : 2.86;
    for (const sx of [-1, 1]) {
      for (let z = -(ph - 2); z <= ph - 2; z += 2.4) {
        catPs.push({ x: sx * tx, y: 4.58, z });
      }
    }
    const cm = addFacilityInstances(group, stationKitGeometry('rigid_catenary'), MAT.metal, catPs);
    if (cm) cm.name = 'kit-rigid-catenary';
  }
  if (meshes.gantry_arm && !underground && !opts.thirdRail && !opts.maglev && !opts.apm && opts.templateId !== 'maglev_capsule') {
    const ganPs = [];
    const mx = outer ? 10.75 : 3.95;
    for (let z = -(ph - 10); z <= ph - 10; z += 24) {
      ganPs.push({ x: -mx, y: platformY, z });
      ganPs.push({ x: mx, y: platformY, z, rotationY: PI });
    }
    const gm = addFacilityInstances(group, stationKitGeometry('gantry_arm'), MAT.metal, ganPs);
    if (gm) gm.name = 'kit-gantry-arm';
  }
}
