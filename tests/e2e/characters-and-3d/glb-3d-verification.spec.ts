import { test, expect } from '@playwright/test';
import * as http from 'http';
import * as fs from 'fs';
import * as path from 'path';

const DIST_DIR = path.resolve(__dirname, '../../../mobile/dist');
const EVIDENCE_DIR = 'C:/Users/uietc/.gemini/antigravity/brain/54983ffd-4da1-45ae-95ba-85c91eb859fa/scratch';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
};

let server: http.Server | null = null;
let BASE_URL = 'http://127.0.0.1:18082';

test.beforeAll(async () => {
  if (!fs.existsSync(DIST_DIR)) {
    throw new Error(`Expo web dist folder not found at ${DIST_DIR}.`);
  }
  if (!fs.existsSync(EVIDENCE_DIR)) {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  }

  server = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    let filePath = path.join(DIST_DIR, urlPath === '/' ? 'index.html' : urlPath);

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      const htmlCandidate = `${filePath}.html`;
      if (fs.existsSync(htmlCandidate)) {
        filePath = htmlCandidate;
      } else {
        filePath = path.join(DIST_DIR, 'index.html');
      }
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise<void>((resolve) => {
    server!.listen(0, '127.0.0.1', () => {
      const addr = server!.address() as any;
      BASE_URL = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.afterAll(async () => {
  if (server) {
    await new Promise<void>((resolve) => server!.close(() => resolve()));
  }
});

test.describe('Genuine Rigged GLB 3D Characters, Orbit & Responsive Stage Suite', () => {
  test('GLB-01: Loads rigged SkinnedMesh GLB character with bones & animations, supports 360° Orbit & Environment switching', async ({ page }) => {
    test.setTimeout(120000);
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });

    const canvas = page.locator('[data-testid="realtime-3d-canvas"]').first();
    await expect(canvas).toBeVisible({ timeout: 25000 });
    await expect(canvas).toHaveAttribute('data-ready', 'true', { timeout: 35000 });

    const bones = Number(await canvas.getAttribute('data-bones'));
    const clips = Number(await canvas.getAttribute('data-clips'));
    expect(bones).toBeGreaterThanOrEqual(43);
    expect(clips).toBeGreaterThanOrEqual(4);

    // Verify Interactive 3D Learning World Map is also rendered with 6 destinations
    const worldCanvas = page.locator('[data-testid="world-map-3d-canvas"]').first();
    await expect(worldCanvas).toBeVisible({ timeout: 20000 });
    await expect(worldCanvas).toHaveAttribute('data-ready', 'true', { timeout: 20000 });
    expect(Number(await worldCanvas.getAttribute('data-destinations'))).toBe(6);

    // Screenshot 1: Front / Classroom + 3D World Map
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'glb-home-mobile-front.png') });
    await worldCanvas.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'glb-home-world-map.png') });
    await canvas.scrollIntoViewIfNeeded();

    // Orbit 360° camera drag across the canvas
    const box = await canvas.boundingBox();
    expect(box).toBeTruthy();
    if (box) {
      await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.45, { steps: 12 });
      await page.mouse.up();
      await page.waitForTimeout(450);
      await page.screenshot({ path: path.join(EVIDENCE_DIR, 'glb-home-mobile-orbited.png') });
    }

    // Switch environment to Café
    const cafeChip = page.getByText('Café', { exact: true }).first();
    await cafeChip.click();
    await expect(canvas).toHaveAttribute('data-ready', 'true', { timeout: 25000 });
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'glb-home-mobile-cafe.png') });

    expect(consoleErrors).toEqual([]);
  });

  test('GLB-02: All 5 characters (Maya, Leo, Elena, Kael, Pip) load genuine rigged GLB skeletons on Profile', async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto(`${BASE_URL}/profile`, { waitUntil: 'networkidle' });

    const canvas = page.locator('[data-testid="realtime-3d-canvas"]').first();
    await expect(canvas).toBeVisible({ timeout: 25000 });

    for (const name of ['Maya', 'Leo', 'Elena', 'Kael', 'Pip']) {
      await page.getByText(name, { exact: true }).first().click();
      await expect(canvas).toHaveAttribute('data-ready', 'true', { timeout: 30000 });
      const bones = Number(await canvas.getAttribute('data-bones'));
      const clips = Number(await canvas.getAttribute('data-clips'));
      expect(bones).toBeGreaterThanOrEqual(43);
      expect(clips).toBeGreaterThanOrEqual(4);
    }

    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'glb-profile-pip.png') });
  });

  test('GLB-03: Responsive 3D & Learning World layout across 360px, 390px, 768px, 1024px, 1366px, 1920px', async ({ page }) => {
    test.setTimeout(120000);
    const viewports = [
      { width: 360, height: 740 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
      { width: 1366, height: 768 },
      { width: 1920, height: 1080 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      await page.goto(BASE_URL, { waitUntil: 'networkidle' });
      const canvas = page.locator('[data-testid="realtime-3d-canvas"]').first();
      await expect(canvas).toBeVisible({ timeout: 25000 });
      await expect(canvas).toHaveAttribute('data-ready', 'true', { timeout: 30000 });

      const overflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth - window.innerWidth;
      });
      expect(overflow).toBeLessThanOrEqual(2);

      if (vp.width === 1366) {
        await page.waitForTimeout(500);
        await page.screenshot({ path: path.join(EVIDENCE_DIR, 'glb-home-desktop-1366.png') });
      }
    }
  });
});
