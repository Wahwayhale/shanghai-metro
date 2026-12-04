/* 3 号线材质/LOD/上车补光/重复切线回归；截图写入 shots/，使用实际场景直接渲染读取像素。 */
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');
const T = require('./testenv');

(async () => {
  const browser = await puppeteer.launch({ executablePath: T.CHROME, headless: 'new',
    args: T.launchArgs(), protocolTimeout: 240000, defaultViewport: { width: 960, height: 540 } });
  const errors = [];
  try {
    const page = await browser.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(T.PAGE_URL, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => window.__sim && window.__sim.renderer);
    await page.evaluate(async () => {
      const S = window.__sim, G = S.G;
      G.autoQuality = false; G.autoDRS = false; G.quality = 'medium'; G.singleSeed = 424242;
      G.mode = 'loading'; G.playMode = 'single'; G.dutyLocked = false;
      await S.buildService(S.routes.findIndex(r => r.id === 'full3'), false);
      S.beginDriving(); S.onboardFinish(); G.paused = true;
    });
    await page.waitForFunction(() => {
      const S = window.__sim; let ready = true;
      S.train.group.traverse(o => { if (o.material && o.material.map) {
        const im = o.material.map.image; if (!im || (im.complete === false) || !im.width) ready = false;
      } });
      return ready;
    }, { timeout: 30000 });

    const checks = await page.evaluate(() => {
      const S = window.__sim, tr = S.train;
      const countLights = g => { let n = 0; g.traverse(o => { if (o.isPointLight) n++; }); return n; };
      const shellCount = t => { let n = 0; t.group.traverse(o => { if (o.userData.carShell) n++; }); return n; };
      const expect = (ok, message) => { if (!ok) throw new Error(message); };
      expect(tr.line.model === 'L3', '未加载 3 号线车体');
      const playerLights = countLights(tr.group);
      const sceneLights = countLights(S.scene);
      // 玩家原有司机室另有 1 灯，模型客室 12 灯 + 模型司机室 1 灯。
      expect(playerLights >= 13 && playerLights <= 14, '玩家补光数量异常: ' + playerLights);
      const ai = S.aiTrains.find(a => !a.dead && a.train && a.train._liteInterior);
      expect(!!ai, '没有可验证的轻量 AI 列车');
      expect(S.aiTrains.every(a => !a.train || countLights(a.train.group) === 0), '轻量 AI 车仍在批量创建点光');
      const before = shellCount(ai.train);
      expect(ai.train.ensureFullInterior(), '首次上车未补全客室');
      expect(!ai.train.ensureFullInterior(), '重复上车重复创建内饰');
      expect(countLights(ai.train.group) === 13, 'AI 上车补光数量异常');
      expect(shellCount(ai.train) === before, '上车重建或叠加了模型内饰');
      S.G.paused = false; S.G.dutyLocked = false;
      const second = S.aiTrains.find(a => a !== ai && !a.dead && a.state !== 'turnback' && a.train && a.train._liteInterior);
      expect(!!second && S.takeOverTrain(second), '3 号线接管 AI 失败');
      expect(countLights(S.train.group) >= 13, '接管未恢复客室补光');
      S.G.paused = true;
      // 保留同一列车几何身份，下一次重建时统计共享资产是否被错误释放。
      const resources = new Set();
      tr.group.traverse(o => { if (o.userData.carShell) {
        resources.add(o.geometry); resources.add(o.material);
        if (o.material.map) resources.add(o.material.map);
      } });
      window.__l3Disposed = 0;
      resources.forEach(r => r.addEventListener('dispose', () => window.__l3Disposed++));
      return { playerLights, sceneLights, aiCount: S.aiTrains.length, upgradedLights: countLights(ai.train.group),
        takeoverLights: countLights(S.train.group), shells: before, sharedResources: resources.size };
    });

    // 重复进入同线与切换画质：缓存资产必须保留，不随旧 scene.dispose 销毁。
    const reloads = [];
    for (let i = 0; i < 2; i++) {
      await page.evaluate(async i => {
        const S = window.__sim;
        S.G.mode = 'loading'; S.G.quality = i === 0 ? 'low' : 'medium';
        await S.buildService(S.routes.findIndex(r => r.id === 'full3'), false);
        S.beginDriving(); S.onboardFinish(); S.G.paused = true;
      }, i);
      const data = await page.evaluate(() => ({ disposed: window.__l3Disposed,
        geometry: window.__sim.renderer.info.memory.geometries, textures: window.__sim.renderer.info.memory.textures }));
      assert.equal(data.disposed, 0, '重新进入 3 号线错误释放共享 L3 缓存');
      reloads.push(data);
    }

    const shots = [];
    for (const view of ['platform', 'cab', 'passenger']) {
      const shot = await page.evaluate(view => {
        const S = window.__sim, tr = S.train, V = tr.group.position.constructor;
        const camera = S.camera.clone(), car = tr.cars[view === 'platform' ? 1 : 0].group;
        camera.fov = 60; camera.aspect = 960 / 540; camera.near = 0.05; camera.updateProjectionMatrix();
        if (view === 'cab') {
          S.G.walk = null; S.G.camMode = 0; S.snapCam();
          const front = S.pickCenter(1)[0];
          if (!front || front.d < 0.6) throw new Error('司机视线被座椅或近处车壳挡住: ' + JSON.stringify(front));
          camera.copy(S.camera);
          camera.aspect = 960 / 540; camera.updateProjectionMatrix();
        } else {
          const from = view === 'platform' ? new V(tr.doorSide * 3.6, 2.76, 5.4) : new V(0, 2.65, 4.5);
          const to = view === 'platform' ? new V(0, 2.25, -0.5) : new V(0, 2.5, -8);
          camera.position.copy(car.localToWorld(from)); camera.lookAt(car.localToWorld(to));
        }
        camera.updateMatrixWorld(true); S.scene.updateMatrixWorld(true);
        const r = S.renderer; r.setPixelRatio(1); r.setSize(960, 540, false); r.autoClear = true;
        r.setRenderTarget(null); r.clear(); r.render(S.scene, camera);
        const gl = r.getContext(), pixels = new Uint8Array(960 * 540 * 4);
        gl.readPixels(0, 0, 960, 540, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        const cv = document.createElement('canvas'); cv.width = 960; cv.height = 540;
        const ctx = cv.getContext('2d'), im = ctx.createImageData(960, 540);
        let sum = 0, dark = 0;
        for (let y = 0; y < 540; y++) im.data.set(pixels.subarray((539 - y) * 960 * 4, (540 - y) * 960 * 4), y * 960 * 4);
        for (let i = 0; i < pixels.length; i += 4) {
          const v = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3; sum += v; if (v < 10) dark++;
        }
        ctx.putImageData(im, 0, 0);
        return { mean: +(sum / (960 * 540)).toFixed(2), dark: +(dark / (960 * 540)).toFixed(3), png: cv.toDataURL().split(',')[1] };
      }, view);
      fs.writeFileSync(path.join(T.SHOTS, 'l3_' + view + '_regress.png'), Buffer.from(shot.png, 'base64'));
      assert.ok(shot.mean > 15 && shot.dark < 0.75, view + ' 出现大面积黑屏: ' + JSON.stringify({ mean: shot.mean, dark: shot.dark }));
      shots.push({ view, mean: shot.mean, dark: shot.dark });
    }
    // 黑面也可能来自合成视口错误：验证正常桌面后期在三档动态分辨率下仍完整出图。
    const drs = await page.evaluate(() => {
      const S = window.__sim, result = [];
      S.G.walk = null; S.G.camMode = 0; S.snapCam(); S.G.autoDRS = true;
      for (const scale of [1, 0.82, 0.62]) {
        S.G.renderScale = scale; S.applyRenderScale(true);
        if (S.composer && S.usePostComposer()) S.composer.render(); else S.renderer.render(S.scene, S.camera);
        const gl = S.renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
        const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
        let sum = 0, dark = 0;
        for (let i = 0; i < px.length; i += 4) { const v = (px[i] + px[i+1] + px[i+2]) / 3; sum += v; if (v < 10) dark++; }
        result.push({ scale, composer: S.usePostComposer(), mean: +(sum / (w * h)).toFixed(2), dark: +(dark / (w * h)).toFixed(3) });
      }
      return result;
    });
    for (const frame of drs) assert.ok(frame.mean > 15 && frame.dark < 0.75, '动态分辨率出现大黑面: ' + JSON.stringify(frame));
    // 用户机位：上海南站侧站台近墙平视时黑背板占屏，抬头/低头则越过板边。
    // 注入同版本 Three.js 仅供测试射线使用，不改变游戏代码或材质。
    await page.addScriptTag({ path: path.join(T.SM, 'node_modules/three/build/three.min.js') });
    // 车头零法线在直接渲染时只留下少量坏像素，Bloom 却会扩散成整屏黑。
    // 同时检查源 HDR、Bloom 和实际合成画面，不能只在司机室取一张亮度截图。
    const flicker = await page.evaluate(() => {
      const S = window.__sim, G = S.G, r = S.renderer, c = S.camera, tr = S.train;
      const saved = { s: G.s, v: G.v, autoDRS: G.autoDRS, renderScale: G.renderScale, visible: tr.group.visible };
      G.autoDRS = false; G.renderScale = 1; S.applyRenderScale(true); S.installBloomChain();
      if (!S.composer || !S.bloomPass || !S.bloomPass.enabled) throw new Error('未启用完整后期，闪黑回归无效');
      const source = new THREE.WebGLRenderTarget(960, 540, { type: THREE.HalfFloatType });
      const car = tr.cars[0].group, result = [];
      const nonFinite = target => {
        const px = new Uint16Array(target.width * target.height * 4);
        r.readRenderTargetPixels(target, 0, 0, target.width, target.height, px);
        let count = 0;
        for (let i = 0; i < px.length; i += 4) for (let k = 0; k < 3; k++) {
          if ((px[i + k] & 0x7c00) === 0x7c00) count++;
        }
        if (r.getContext().getError() !== 0) throw new Error('HDR 像素读取失败');
        return count;
      };
      const capture = (label, from, to, screenshot) => {
        c.position.copy(from); c.lookAt(to); c.fov = 60; c.aspect = 960 / 540; c.updateProjectionMatrix();
        c.updateMatrixWorld(true); S.scene.updateMatrixWorld(true);
        r.setRenderTarget(source); r.clear(); r.render(S.scene, c);
        const hdrBad = nonFinite(source);
        r.setRenderTarget(null); S.composer.render();
        const bloomBad = nonFinite(S.bloomPass.renderTargetsHorizontal[0]);
        const gl = r.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
        const px = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
        let sum = 0, black = 0;
        for (let i = 0; i < px.length; i += 4) {
          const value = (px[i] + px[i + 1] + px[i + 2]) / 3; sum += value; if (value < 3) black++;
        }
        const frame = { label, hdrBad, bloomBad, mean: +(sum / (w * h)).toFixed(2), black: +(black / (w * h)).toFixed(3) };
        if (screenshot) {
          const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
          const ctx = cv.getContext('2d'), im = ctx.createImageData(w, h);
          for (let y = 0; y < h; y++) im.data.set(px.subarray((h - y - 1) * w * 4, (h - y) * w * 4), y * w * 4);
          ctx.putImageData(im, 0, 0); frame.png = cv.toDataURL().split(',')[1];
        }
        result.push(frame);
        if (hdrBad || bloomBad || frame.mean < 15 || frame.black > 0.75) {
          throw new Error('车头/进站出现异常 HDR 或闪黑: ' + JSON.stringify({ ...frame, png: undefined }));
        }
      };
      try {
        for (const side of [-1, 1]) for (const z of [11, 13, 16]) {
          capture('nose_' + side + '_' + z, car.localToWorld(new THREE.Vector3(side * 3.5, 2.76, z)),
            car.localToWorld(new THREE.Vector3(0, 2.6, 9.5)), side === 1 && z === 16);
        }
        const from = car.localToWorld(new THREE.Vector3(3.5, 2.76, 16));
        const to = car.localToWorld(new THREE.Vector3(0, 2.6, 9.5));
        const ai = S.aiTrains.find(a => !a.dead && a.dir > 0 && a.train && a.train._liteInterior);
        if (!ai) throw new Error('没有可验证进站的轻量 AI 列车');
        const aiVisible = ai.train.group.visible;
        try {
          for (const kind of ['player', 'ai']) {
            tr.group.visible = kind === 'player';
            if (kind === 'ai') ai.train.group.visible = true;
            for (const delta of [-24, -12, -6, -3, 0, 3]) {
              if (kind === 'player') { G.s = saved.s + delta; S.snapTrain(); }
              else ai.train.update(saved.s + delta, 8, 0);
              capture(kind + '_arrival_' + delta, from, to, delta === 0);
            }
          }
        } finally { ai.train.update(ai.s, ai.v, 0); ai.train.group.visible = aiVisible; }
      } finally {
        r.setRenderTarget(null); source.dispose();
        G.s = saved.s; G.v = saved.v; tr.group.visible = saved.visible; S.snapTrain(); S.snapCam();
        G.autoDRS = saved.autoDRS; G.renderScale = saved.renderScale; S.applyRenderScale(true);
      }
      return result;
    });
    for (const frame of flicker) {
      if (frame.png) fs.writeFileSync(path.join(T.SHOTS, 'l3_flicker_' + frame.label + '.png'), Buffer.from(frame.png, 'base64'));
      delete frame.png;
    }
    await page.evaluate(() => { window.__sim.G.paused = false; });
    await page.keyboard.press('KeyF');
    const wallSigns = await page.evaluate(() => {
      const S = window.__sim, G = S.G, w = G.walk, st = S.path.stations[0], so = S.stationObjs[0];
      if (!w || !w.active || st.zh !== '上海南站') throw new Error('未进入上海南站实际步行模式');
      G.paused = true; S.scene.updateMatrixWorld(true);
      const f = st.frame, rc = new THREE.Raycaster(), hits = [];
      for (const side of [-1, 1]) {
        for (const [z, y, intensity] of [...[-62, -30, 30, 62].map(z => [z, 3.05, 0.58]),
          ...[-18, 20].map(z => [z, 3.15, 0.85])]) {
          const pos = f.pos.clone().addScaledVector(f.right, side * 10.76)
            .addScaledVector(f.up, y).addScaledVector(f.tan, z);
          rc.set(pos, f.right.clone().multiplyScalar(side));
          const h = rc.intersectObject(so.group, true).find(h => !h.object.isInstancedMesh && !h.object.material.transparent);
          if (!h || !h.object.material.map || h.object.material.emissiveIntensity !== intensity) {
            throw new Error('侧墙标牌被背板遮挡: ' + JSON.stringify({ side, z, distance: h && h.distance }));
          }
          hits.push({ side, z, distance: +h.distance.toFixed(3) });
        }
      }
      return hits;
    });
    const wallViews = [];
    for (const side of [-1, 1]) for (const [label, pitch] of [['down', -0.65], ['level', 0], ['up', 0.65]]) {
      const frame = await page.evaluate(({ side, pitch }) => {
        const S = window.__sim, f = S.path.stations[0].frame, w = S.G.walk;
        w.pos.copy(f.pos).addScaledVector(f.right, side * 10.76).addScaledVector(f.up, 2.76).addScaledVector(f.tan, 62);
        w.pitch = pitch; w.yaw = Math.atan2(-side * f.right.x, -side * f.right.z);
        S.snapCam(); S.camera.updateMatrixWorld(true); S.scene.updateMatrixWorld(true);
        const r = S.renderer; r.setPixelRatio(1); r.setSize(960, 540, false);
        r.setRenderTarget(null); r.clear(); r.render(S.scene, S.camera);
        const gl = r.getContext(), px = new Uint8Array(960 * 540 * 4);
        gl.readPixels(0, 0, 960, 540, gl.RGBA, gl.UNSIGNED_BYTE, px);
        let sum = 0, black = 0, count = 0;
        for (let y = 162; y < 378; y++) for (let x = 288; x < 672; x++) {
          const i = (y * 960 + x) * 4, value = (px[i] + px[i + 1] + px[i + 2]) / 3;
          sum += value; if (value < 3) black++; count++;
        }
        const cv = document.createElement('canvas'); cv.width = 960; cv.height = 540;
        const ctx = cv.getContext('2d'), im = ctx.createImageData(960, 540);
        for (let y = 0; y < 540; y++) im.data.set(px.subarray((539 - y) * 960 * 4, (540 - y) * 960 * 4), y * 960 * 4);
        ctx.putImageData(im, 0, 0);
        return { mean: +(sum / count).toFixed(2), black: +(black / count).toFixed(3), png: cv.toDataURL().split(',')[1] };
      }, { side, pitch });
      fs.writeFileSync(path.join(T.SHOTS, `l3_wall_${side < 0 ? 'left' : 'right'}_${label}.png`), Buffer.from(frame.png, 'base64'));
      if (label === 'level') assert.ok(frame.mean > 20 && frame.black < 0.2, '近墙平视仍显示大块黑板: ' + JSON.stringify({ side, mean: frame.mean, black: frame.black }));
      wallViews.push({ side, pitch, mean: frame.mean, black: frame.black });
    }
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ passed: true, checks, reloads, shots, drs, flicker, wallSigns, wallViews, errors }, null, 1));
  } finally { await browser.close(); }
})().catch(e => { console.error(e.stack || e); process.exitCode = 1; });
