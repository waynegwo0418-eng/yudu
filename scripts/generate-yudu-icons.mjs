import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';

const repoRoot = path.resolve(import.meta.dirname, '..');
const appDir = path.join(repoRoot, 'apps', 'readest-app');
const iconsDir = path.join(repoRoot, 'data', 'icons');
const srcArtwork = path.join(iconsDir, 'yudu-artwork-original.jpg');
const paperRgb = { r: 242, g: 239, b: 230 }; // #F2EFE6
const paperBg = { ...paperRgb, alpha: 1 };
const paperHex = '#F2EFE6';

const sharpPath =
  'C:/Users/65252/.gemini/antigravity/scratch/readflow/node_modules/.pnpm/sharp@0.35.5_@types+node@22.19.19/node_modules/sharp';
const require = createRequire(import.meta.url);
const sharp = require(fs.existsSync(sharpPath) ? sharpPath : 'sharp');
const { chromium } = createRequire(path.join(appDir, 'package.json'))('@playwright/test');

const lumaOf = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
const satOf = (r, g, b) => Math.max(r, g, b) - Math.min(r, g, b);

/**
 * Flood-fill outer paper background pixels from the image border so the scan's
 * off-white frame and vertical center fold crease become transparent (or pure
 * `#F2EFE6`), while preserving the bird's crisp inner die-cut white paper rim
 * and yellow chest patch!
 */
function buildPaperAlphaMask(data, w, h, ch) {
  const isPaperLike = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = data[i * ch];
    const g = data[i * ch + 1];
    const b = data[i * ch + 2];
    const l = lumaOf(r, g, b);
    const s = satOf(r, g, b);
    // Warm scan paper is high luminance and low saturation (fold crease dips slightly lower)
    if (l > 206 && s < 34) isPaperLike[i] = 1;
  }

  // BFS from all 4 borders -> marks connected exterior paper
  const exterior = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let qHead = 0;
  let qTail = 0;
  const push = (idx) => {
    if (!exterior[idx] && isPaperLike[idx]) {
      exterior[idx] = 1;
      queue[qTail++] = idx;
    }
  };
  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    push(y * w);
    push(y * w + (w - 1));
  }
  while (qHead < qTail) {
    const idx = queue[qHead++];
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) push(idx - 1);
    if (x + 1 < w) push(idx + 1);
    if (y > 0) push(idx - w);
    if (y + 1 < h) push(idx + w);
  }

  // Any remaining near-paper gap trapped inside outer wing-arrow spaces gets soft feathering
  const alpha = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (exterior[i]) {
      alpha[i] = 0;
    } else {
      alpha[i] = 255;
    }
  }
  return alpha;
}

/**
 * Simple morphological 2D close (dilate then erode) on binary mask (0/1).
 */
function morphClose(mask, w, h, radius) {
  const dil = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let on = 0;
      for (let dy = -radius; dy <= radius && !on; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy > radius * radius) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          if (mask[ny * w + nx]) {
            on = 1;
            break;
          }
        }
      }
      dil[y * w + x] = on;
    }
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let all = 1;
      for (let dy = -radius; dy <= radius && all; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) {
          all = 0;
          break;
        }
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy > radius * radius) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= w || !dil[ny * w + nx]) {
            all = 0;
            break;
          }
        }
      }
      out[y * w + x] = all;
    }
  }
  return out;
}

/**
 * Keep only the single largest connected component (the soaring bird body + wings),
 * discarding all detached arrows, ink splatters, and paint strokes.
 */
function keepLargestComponent(mask, w, h) {
  const visited = new Uint8Array(w * h);
  let bestCount = 0;
  let bestSeed = -1;
  const queue = new Int32Array(w * h);

  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || visited[i]) continue;
    let qHead = 0;
    let qTail = 0;
    visited[i] = 1;
    queue[qTail++] = i;
    while (qHead < qTail) {
      const idx = queue[qHead++];
      const x = idx % w;
      const y = (idx - x) / w;
      const nbs = [];
      if (x > 0) nbs.push(idx - 1);
      if (x + 1 < w) nbs.push(idx + 1);
      if (y > 0) nbs.push(idx - w);
      if (y + 1 < h) nbs.push(idx + w);
      for (const n of nbs) {
        if (mask[n] && !visited[n]) {
          visited[n] = 1;
          queue[qTail++] = n;
        }
      }
    }
    if (qTail > bestCount) {
      bestCount = qTail;
      bestSeed = i;
    }
  }

  const keep = new Uint8Array(w * h);
  if (bestSeed < 0) return keep;
  let qHead = 0;
  let qTail = 0;
  keep[bestSeed] = 1;
  queue[qTail++] = bestSeed;
  while (qHead < qTail) {
    const idx = queue[qHead++];
    const x = idx % w;
    const y = (idx - x) / w;
    const nbs = [];
    if (x > 0) nbs.push(idx - 1);
    if (x + 1 < w) nbs.push(idx + 1);
    if (y > 0) nbs.push(idx - w);
    if (y + 1 < h) nbs.push(idx + w);
    for (const n of nbs) {
      if (mask[n] && !keep[n]) {
        keep[n] = 1;
        queue[qTail++] = n;
      }
    }
  }
  return keep;
}

/**
 * Flood-fill exterior from borders and mark EVERY interior pixel as solid (fills chest patch & feather gaps).
 */
function fillInteriorHoles(mask, w, h) {
  const ext = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let qHead = 0;
  let qTail = 0;
  const push = (idx) => {
    if (!ext[idx] && !mask[idx]) {
      ext[idx] = 1;
      queue[qTail++] = idx;
    }
  };
  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    push(y * w);
    push(y * w + (w - 1));
  }
  while (qHead < qTail) {
    const idx = queue[qHead++];
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) push(idx - 1);
    if (x + 1 < w) push(idx + 1);
    if (y > 0) push(idx - w);
    if (y + 1 < h) push(idx + w);
  }
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    out[i] = ext[i] ? 0 : 1;
  }
  return out;
}

function findMaskBbox(mask, w, h) {
  let xmin = w, ymin = h, xmax = 0, ymax = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (mask[y * w + x]) {
        if (x < xmin) xmin = x;
        if (x > xmax) xmax = x;
        if (y < ymin) ymin = y;
        if (y > ymax) ymax = y;
      }
    }
  }
  return { xmin, ymin, xmax, ymax, bw: xmax - xmin + 1, bh: ymax - ymin + 1 };
}

async function generateBaseAssets() {
  fs.mkdirSync(iconsDir, { recursive: true });

  // Read original artwork (2000x1500)
  const full = await sharp(srcArtwork).raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H, channels: CH } = full.info;

  // 1. Clean transparent cutout of full artwork (removes scan frame & fold crease, keeps die-cut bird + strokes + arrows)
  const fullAlpha = buildPaperAlphaMask(full.data, W, H, CH);
  const cleanFullRgba = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    cleanFullRgba[i * 4] = full.data[i * CH];
    cleanFullRgba[i * 4 + 1] = full.data[i * CH + 1];
    cleanFullRgba[i * 4 + 2] = full.data[i * CH + 2];
    cleanFullRgba[i * 4 + 3] = fullAlpha[i];
  }
  const cleanFullPng = await sharp(cleanFullRgba, {
    raw: { width: W, height: H, channels: 4 },
  })
    .png()
    .toBuffer();

  // 2. Build a working 500x375 mask for precise bird-only component detection (ignores distant arrows/splatters!)
  const mw = 500;
  const mh = 375;
  const small = await sharp(srcArtwork).resize(mw, mh).raw().toBuffer({ resolveWithObject: true });
  const sc = small.info.channels;
  const birdCand = new Uint8Array(mw * mh);
  for (let i = 0; i < mw * mh; i++) {
    const r = small.data[i * sc];
    const g = small.data[i * sc + 1];
    const b = small.data[i * sc + 2];
    const l = lumaOf(r, g, b);
    const isBlue = b - r > 50 && b > 105;
    const isRed = r - g > 70 && r > 140;
    const isYellow = r > 195 && g > 155 && b < 115;
    if (!isBlue && !isRed && (l < 168 || isYellow)) {
      birdCand[i] = 1;
    }
  }
  const closedBird = morphClose(birdCand, mw, mh, 2);
  const largestBird = keepLargestComponent(closedBird, mw, mh);
  const solidBird = fillInteriorHoles(largestBird, mw, mh);
  const birdBoxSmall = findMaskBbox(solidBird, mw, mh);
  const scaleX = W / mw;
  const scaleY = H / mh;
  const birdBox = {
    xmin: Math.round(birdBoxSmall.xmin * scaleX),
    ymin: Math.round(birdBoxSmall.ymin * scaleY),
    xmax: Math.round(birdBoxSmall.xmax * scaleX),
    ymax: Math.round(birdBoxSmall.ymax * scaleY),
  };
  birdBox.bw = birdBox.xmax - birdBox.xmin;
  birdBox.bh = birdBox.ymax - birdBox.ymin;
  birdBox.cx = Math.round((birdBox.xmin + birdBox.xmax) / 2);
  birdBox.cy = Math.round((birdBox.ymin + birdBox.ymax) / 2);
  console.log('Bird true bbox (2000x1500):', birdBox);

  // Build bird + close-inner-rim RGBA cutout (expands the solidBird mask generously by ~18px at 500w
  // to include the die-cut white border hugging the bird and exclude outer arrows/splatters!)
  const dilSmall = new Uint8Array(mw * mh);
  const padR = 7;
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      let on = 0;
      for (let dy = -padR; dy <= padR && !on; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= mh) continue;
        for (let dx = -padR; dx <= padR; dx++) {
          if (dx * dx + dy * dy > padR * padR) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= mw) continue;
          if (solidBird[ny * mw + nx]) {
            on = 1;
            break;
          }
        }
      }
      dilSmall[y * mw + x] = on;
    }
  }
  const birdMaskRes = await sharp(
    Buffer.from(dilSmall.map((v) => v * 255)),
    { raw: { width: mw, height: mh, channels: 1 } },
  )
    .resize(W, H, { kernel: 'lanczos3' })
    .blur(1.5)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const birdMaskFull = birdMaskRes.data;
  const maskCh = birdMaskRes.info.channels;
  console.log('birdMaskFull info:', birdMaskRes.info);

  // Extract CLEAN cropped bird-plus-adjacent-blue/red-strokes image centered tightly around the bird wingspan
  // Keep bird + adjacent blue/red strokes for rich brand character, while ensuring ZERO clipped wingtips!
  const side = Math.max(birdBox.bw, birdBox.bh);
  // Generous square box (+20% margin) so wingtips have generous clearance inside BOTH Squircle AND Circle masks!
  const sqSrc = Math.round(side * 1.2);
  // Place cleaned full collage onto uniform #F2EFE6 square so padding never clips wingtips
  const padCanvas = 2400;
  const pasteLeft = Math.round(padCanvas / 2 - birdBox.cx);
  const pasteTop = Math.round(padCanvas / 2 - birdBox.cy);

  const centeredOnPaper = await sharp({
    create: { width: padCanvas, height: padCanvas, channels: 4, background: paperBg },
  })
    .composite([{ input: cleanFullPng, left: pasteLeft, top: pasteTop }])
    .png()
    .toBuffer();

  // Main Icon (Option A): crop generously so BOTH wingtips have ~9% margin inside squircle AND circle!
  const mainCropLeft = Math.round(padCanvas / 2 - sqSrc / 2);
  const mainCropTop = Math.round(padCanvas / 2 - sqSrc / 2);
  const mainIconPath = path.join(iconsDir, 'yudu-icon.png');
  await sharp(centeredOnPaper)
    .extract({ left: mainCropLeft, top: mainCropTop, width: sqSrc, height: sqSrc })
    .resize(1024, 1024, { fit: 'cover', kernel: 'lanczos3' })
    .flatten({ background: paperRgb })
    .sharpen({ sigma: 0.5 })
    .png()
    .toFile(mainIconPath);

  // Android adaptive background: uniform warm paper #F2EFE6 matching seamlessly
  const bgPath = path.join(iconsDir, 'yudu-android-bg.png');
  await sharp({
    create: { width: 1024, height: 1024, channels: 4, background: paperBg },
  })
    .png()
    .toFile(bgPath);

  // Android adaptive foreground: bird-only (no outer arrows protruding past 66% safe circle!)
  // cleanly centered inside ~58% of the 1024x1024 canvas for generous OEM mask clearance
  const birdOnlyRgba = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    birdOnlyRgba[i * 4] = full.data[i * CH];
    birdOnlyRgba[i * 4 + 1] = full.data[i * CH + 1];
    birdOnlyRgba[i * 4 + 2] = full.data[i * CH + 2];
    const mAlpha = birdMaskFull[i * maskCh];
    // Preserve crisp inner die-cut rim around bird while keeping exterior clean transparent
    birdOnlyRgba[i * 4 + 3] = mAlpha;
  }
  const birdOnlyCrop = await sharp(birdOnlyRgba, { raw: { width: W, height: H, channels: 4 } })
    .extract({
      left: Math.max(0, birdBox.xmin - 40),
      top: Math.max(0, birdBox.ymin - 40),
      width: Math.min(W - Math.max(0, birdBox.xmin - 40), birdBox.bw + 80),
      height: Math.min(H - Math.max(0, birdBox.ymin - 40), birdBox.bh + 80),
    })
    .resize(590, 590, { fit: 'inside', kernel: 'lanczos3' })
    .png()
    .toBuffer();

  const fgPath = path.join(iconsDir, 'yudu-android-fg.png');
  await sharp({
    create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: birdOnlyCrop, gravity: 'center' }])
    .png()
    .toFile(fgPath);

  // Android 13+ Monochrome icon: SOLID crisp white bird silhouette (chest patch filled, zero arrows/splatters!)
  const monoCrop = Buffer.alloc(birdBoxSmall.bw * birdBoxSmall.bh * 4, 0);
  for (let y = 0; y < birdBoxSmall.bh; y++) {
    for (let x = 0; x < birdBoxSmall.bw; x++) {
      const on = solidBird[(birdBoxSmall.ymin + y) * mw + (birdBoxSmall.xmin + x)];
      if (on) {
        const oi = (y * birdBoxSmall.bw + x) * 4;
        monoCrop[oi] = 255;
        monoCrop[oi + 1] = 255;
        monoCrop[oi + 2] = 255;
        monoCrop[oi + 3] = 255;
      }
    }
  }
  const monoSmooth = await sharp(monoCrop, {
    raw: { width: birdBoxSmall.bw, height: birdBoxSmall.bh, channels: 4 },
  })
    .resize(580, 580, { fit: 'inside', kernel: 'lanczos3' })
    .png()
    .toBuffer();

  const monoPath = path.join(iconsDir, 'yudu-monochrome.png');
  await sharp({
    create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: monoSmooth, gravity: 'center' }])
    .png()
    .toFile(monoPath);

  // Splash Icon: clean transparent cutout (NO rectangular paper frame, NO center fold crease!)
  const splashInner = await sharp(birdOnlyRgba, { raw: { width: W, height: H, channels: 4 } })
    .trim({ threshold: 10 })
    .resize(420, 420, { fit: 'inside', kernel: 'lanczos3' })
    .png()
    .toBuffer();
  const splashPath = path.join(iconsDir, 'yudu-splash.png');
  await sharp({
    create: { width: 512, height: 512, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: splashInner, gravity: 'center' }])
    .png()
    .toFile(splashPath);

  // Also generate a clean small-size (16px/32px) icon variant using bird-only centered on warm paper
  const smallIconPath = path.join(iconsDir, 'yudu-icon-small.png');
  const smallBird = await sharp(birdOnlyRgba, { raw: { width: W, height: H, channels: 4 } })
    .extract({
      left: Math.max(0, birdBox.xmin - 30),
      top: Math.max(0, birdBox.ymin - 30),
      width: Math.min(W - Math.max(0, birdBox.xmin - 30), birdBox.bw + 60),
      height: Math.min(H - Math.max(0, birdBox.ymin - 30), birdBox.bh + 60),
    })
    .resize(860, 860, { fit: 'inside', kernel: 'lanczos3' })
    .png()
    .toBuffer();
  await sharp({
    create: { width: 1024, height: 1024, channels: 4, background: paperBg },
  })
    .composite([{ input: smallBird, gravity: 'center' }])
    .flatten({ background: paperRgb })
    .png()
    .toFile(smallIconPath);

  return { mainIconPath, smallIconPath, bgPath, fgPath, monoPath, splashPath };
}

async function generateAllPlatformIcons(assets) {
  console.log('Running pnpm tauri icon...');
  execSync(`pnpm.cmd tauri icon ../../data/icons/yudu-icon.png`, {
    cwd: appDir,
    stdio: 'inherit',
  });

  // Override small desktop icons (32x32) with cleaner bird-only variant
  await sharp(assets.smallIconPath)
    .resize(32, 32)
    .png()
    .toFile(path.join(appDir, 'src-tauri', 'icons', '32x32.png'));

  const androidDensities = [
    ['mdpi', 48, 108],
    ['hdpi', 72, 162],
    ['xhdpi', 96, 216],
    ['xxhdpi', 144, 324],
    ['xxxhdpi', 192, 432],
  ];
  const androidRoots = [
    path.join(appDir, 'src-tauri', 'icons', 'android'),
    path.join(appDir, 'src-tauri', 'gen', 'android', 'app', 'src', 'main', 'res'),
  ];
  for (const aRoot of androidRoots) {
    for (const [density, legacySize, adaptiveSize] of androidDensities) {
      const dir = path.join(aRoot, `mipmap-${density}`);
      if (!fs.existsSync(dir)) continue;
      const srcForLegacy = legacySize <= 48 ? assets.smallIconPath : assets.mainIconPath;
      const sqMask = Buffer.from(
        `<svg width="${legacySize}" height="${legacySize}"><rect width="${legacySize}" height="${legacySize}" rx="${Math.round(legacySize * 0.2)}" ry="${Math.round(legacySize * 0.2)}" fill="#fff"/></svg>`,
      );
      await sharp(srcForLegacy)
        .resize(legacySize, legacySize)
        .ensureAlpha()
        .composite([{ input: sqMask, blend: 'dest-in' }])
        .png()
        .toFile(path.join(dir, 'ic_launcher.png'));

      const cMask = Buffer.from(
        `<svg width="${legacySize}" height="${legacySize}"><circle cx="${legacySize / 2}" cy="${legacySize / 2}" r="${legacySize / 2}" fill="#fff"/></svg>`,
      );
      await sharp(srcForLegacy)
        .resize(legacySize, legacySize)
        .ensureAlpha()
        .composite([{ input: cMask, blend: 'dest-in' }])
        .png()
        .toFile(path.join(dir, 'ic_launcher_round.png'));

      await sharp(assets.bgPath).resize(adaptiveSize, adaptiveSize).png().toFile(path.join(dir, 'ic_launcher_background.png'));
      await sharp(assets.fgPath).resize(adaptiveSize, adaptiveSize).png().toFile(path.join(dir, 'ic_launcher_foreground.png'));
      await sharp(assets.monoPath).resize(adaptiveSize, adaptiveSize).png().toFile(path.join(dir, 'ic_launcher_monochrome.png'));
    }
  }

  const anydpiDir = path.join(appDir, 'src-tauri', 'gen', 'android', 'app', 'src', 'main', 'res', 'mipmap-anydpi-v26');
  fs.mkdirSync(anydpiDir, { recursive: true });
  const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome"/>
</adaptive-icon>
`;
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher.xml'), adaptiveXml, 'utf8');
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher_round.xml'), adaptiveXml, 'utf8');

  fs.copyFileSync(
    assets.splashPath,
    path.join(appDir, 'src-tauri', 'gen', 'android', 'app', 'src', 'main', 'res', 'drawable', 'splash_icon.png'),
  );

  const ttsNotif = path.join(
    appDir,
    'src-tauri',
    'plugins',
    'tauri-plugin-native-tts',
    'android',
    'src',
    'main',
    'res',
    'drawable',
    'notification_icon.png',
  );
  if (fs.existsSync(path.dirname(ttsNotif))) {
    await sharp(assets.monoPath).resize(96, 96).png().toFile(ttsNotif);
  }

  const iosIconsSrc = path.join(appDir, 'src-tauri', 'icons', 'ios');
  const iosAssetSet = path.join(appDir, 'src-tauri', 'gen', 'apple', 'Assets.xcassets', 'AppIcon.appiconset');
  if (fs.existsSync(iosIconsSrc) && fs.existsSync(iosAssetSet)) {
    for (const file of fs.readdirSync(iosIconsSrc)) {
      if (file.endsWith('.png')) {
        fs.copyFileSync(path.join(iosIconsSrc, file), path.join(iosAssetSet, file));
      }
    }
    await sharp(assets.mainIconPath).resize(1024, 1024).png().toFile(path.join(iosAssetSet, 'AppIcon-512@2x.png'));
  }

  await sharp(assets.mainIconPath).resize(512, 512).png().toFile(path.join(appDir, 'public', 'icon.png'));
  await sharp(assets.mainIconPath).resize(192, 192).png().toFile(path.join(appDir, 'public', 'icon-192.png'));
  await sharp(assets.smallIconPath).resize(128, 128).png().toFile(path.join(appDir, 'public', 'icon-tiny.png'));
  await sharp(assets.mainIconPath).resize(180, 180).png().toFile(path.join(appDir, 'public', 'apple-touch-icon.png'));
  fs.copyFileSync(path.join(appDir, 'src-tauri', 'icons', 'icon.ico'), path.join(appDir, 'public', 'favicon.ico'));
}

async function renderPreviewSheet(assets) {
  const candidates = [
    'C:/Program Files/Google/Chrome Beta/Application/chrome.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ];
  const exe = candidates.find((c) => fs.existsSync(c));
  const browser = await chromium.launch({ executablePath: exe, headless: true });
  const page = await browser.newPage({ viewport: { width: 1240, height: 640 }, deviceScaleFactor: 1 });
  const b64 = (p) => `data:image/png;base64,${fs.readFileSync(p).toString('base64')}`;
  const iconUri = b64(assets.mainIconPath);
  const smallUri = b64(assets.smallIconPath);
  const fgUri = b64(assets.fgPath);
  const monoUri = b64(assets.monoPath);
  const splashUri = b64(assets.splashPath);

  await page.setContent(`<!DOCTYPE html>
<html>
<head><style>
  * { margin: 0; padding: 0; box-sizing: border-box; font-family: system-ui, sans-serif; }
  body { background: #E9E4D8; padding: 32px; display: flex; flex-direction: column; gap: 28px; }
  .row { display: flex; align-items: center; gap: 32px; }
  .card { display: flex; flex-direction: column; align-items: center; gap: 8px; font-size: 12px; color: #3A342E; font-weight: 600; }
  .squircle { border-radius: 22.37%; overflow: hidden; box-shadow: 0 10px 26px rgba(0,0,0,0.16); background: ${paperHex}; }
  .circle { border-radius: 50%; overflow: hidden; box-shadow: 0 10px 24px rgba(0,0,0,0.16); background: ${paperHex}; }
  .safe { border-radius: 50%; overflow: hidden; box-shadow: 0 8px 20px rgba(0,0,0,0.16); background: ${paperHex}; position: relative; }
  .safe::after { content: ''; position: absolute; inset: 17%; border: 1.5px dashed rgba(210,45,35,0.55); border-radius: 50%; }
  .dark-band { background: #141312; border-radius: 20px; padding: 24px 32px; display: flex; align-items: center; gap: 38px; color: #ECE7DF; }
  .dark-band .card { color: #ECE7DF; }
</style></head>
<body>
  <div class="row">
    <div class="card"><div class="squircle" style="width:200px;height:200px"><img src="${iconUri}" width="200" height="200"/></div><span>200px Squircle (iOS/Win)</span></div>
    <div class="card"><div class="safe" style="width:168px;height:168px"><img src="${fgUri}" width="168" height="168"/></div><span>Adaptive Safe Zone (66%)</span></div>
    <div class="card"><div class="circle" style="width:136px;height:136px"><img src="${iconUri}" width="136" height="136"/></div><span>136px Circle</span></div>
    <div class="card"><div class="squircle" style="width:64px;height:64px"><img src="${iconUri}" width="64" height="64"/></div><span>64px</span></div>
    <div class="card"><div class="squircle" style="width:48px;height:48px"><img src="${smallUri}" width="48" height="48"/></div><span>48px (clean)</span></div>
    <div class="card"><div class="squircle" style="width:32px;height:32px"><img src="${smallUri}" width="32" height="32"/></div><span>32px (clean)</span></div>
    <div class="card"><div class="squircle" style="width:16px;height:16px"><img src="${smallUri}" width="16" height="16"/></div><span>16px (clean)</span></div>
  </div>
  <div class="dark-band">
    <div class="card"><div class="squircle" style="width:150px;height:150px"><img src="${iconUri}" width="150" height="150"/></div><span>Dark Launcher</span></div>
    <div class="card"><div class="circle" style="width:150px;height:150px;background:#3B5998;display:flex;align-items:center;justify-content:center"><img src="${monoUri}" width="150" height="150"/></div><span>Android 13+ Monochrome</span></div>
    <div class="card"><div style="width:200px;height:200px;border-radius:16px;background:${paperHex};display:flex;align-items:center;justify-content:center"><img src="${splashUri}" width="180" height="180" style="object-fit:contain"/></div><span>Light Splash (Cutout)</span></div>
    <div class="card"><div style="width:200px;height:200px;border-radius:16px;background:#141312;display:flex;align-items:center;justify-content:center"><img src="${splashUri}" width="180" height="180" style="object-fit:contain"/></div><span>Dark Splash (Cutout)</span></div>
  </div>
</body>
</html>`, { waitUntil: 'load' });
  await page.screenshot({ path: path.join(iconsDir, 'yudu-icon-preview-sheet.png') });
  await browser.close();
}

const assets = await generateBaseAssets();
await generateAllPlatformIcons(assets);
await renderPreviewSheet(assets);
console.log('ALL_YUDU_ICONS_V2_GENERATED_SUCCESSFULLY');
