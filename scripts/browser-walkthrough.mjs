import fs from 'node:fs';
import path from 'node:path';

const ARTIFACT_DIR = '/Users/abhijain/.gemini/antigravity/brain/60d87d73-869f-42c4-84f6-350945ca0553';

async function cdpSend(ws, method, params = {}) {
  const id = Math.floor(Math.random() * 1000000);
  return new Promise((resolve, reject) => {
    const handler = (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id === id) {
        ws.removeEventListener('message', handler);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    };
    ws.addEventListener('message', handler);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function run() {
  console.log('Creating browser tab for /executive...');
  const newTabRes = await fetch('http://127.0.0.1:9222/json/new?http://127.0.0.1:3088/executive', { method: 'PUT' });
  const tab = await newTabRes.json();
  const wsUrl = tab.webSocketDebuggerUrl;
  console.log('Connected to tab WS:', wsUrl);

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve) => ws.addEventListener('open', resolve));

  await cdpSend(ws, 'Page.enable');
  await cdpSend(ws, 'DOM.enable');
  await cdpSend(ws, 'Runtime.enable');

  // Set sessionStorage activeDatasetId
  console.log('Setting active dataset in sessionStorage...');
  await cdpSend(ws, 'Runtime.evaluate', {
    expression: `
      window.sessionStorage.setItem('processlens.activeDatasetId', 'example-procurement-v1');
      window.location.href = 'http://127.0.0.1:3088/executive';
    `,
  });

  // Wait for navigation and dashboard render
  await sleep(2000);

  // 1. Desktop Viewport (1440 x 900)
  console.log('Configuring Desktop Viewport: 1440x900...');
  await cdpSend(ws, 'Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await sleep(1000);

  // Capture Desktop Screenshot
  const desktopShot = await cdpSend(ws, 'Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const desktopPath = path.join(ARTIFACT_DIR, 'executive-desktop-1440.png');
  fs.writeFileSync(desktopPath, Buffer.from(desktopShot.data, 'base64'));
  console.log('Saved Desktop Screenshot:', desktopPath);

  // 2. Mobile Viewport (375 x 812)
  console.log('Configuring Mobile Viewport: 375x812...');
  await cdpSend(ws, 'Emulation.setDeviceMetricsOverride', {
    width: 375,
    height: 812,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await sleep(1000);

  const mobileShot = await cdpSend(ws, 'Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const mobilePath = path.join(ARTIFACT_DIR, 'executive-mobile-375.png');
  fs.writeFileSync(mobilePath, Buffer.from(mobileShot.data, 'base64'));
  console.log('Saved Mobile Screenshot:', mobilePath);

  // 3. Test Drawer Interaction at 1440px
  console.log('Testing Drilldown Drawer Interaction at 1440px...');
  await cdpSend(ws, 'Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await sleep(500);

  await cdpSend(ws, 'Runtime.evaluate', {
    expression: `
      const btn = document.querySelector('button[class*="takeawayButton"]');
      if (btn) btn.click();
    `,
  });
  await sleep(800);

  const drawerShot = await cdpSend(ws, 'Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const drawerPath = path.join(ARTIFACT_DIR, 'executive-drilldown-drawer.png');
  fs.writeFileSync(drawerPath, Buffer.from(drawerShot.data, 'base64'));
  console.log('Saved Drawer Screenshot:', drawerPath);

  // Verify Rendered DOM elements
  const evalResult = await cdpSend(ws, 'Runtime.evaluate', {
    expression: `
      ({
        title: document.title,
        heading: document.querySelector('h1')?.innerText,
        datasetPill: document.querySelector('div[class*="datasetPill"]')?.innerText,
        takeawaysPresent: Boolean(document.querySelector('[data-testid="executive-key-takeaways"]')),
        healthScore: document.querySelector('[class*="scoreValue"]')?.innerText,
        drawerOpen: Boolean(document.querySelector('[data-testid="case-drilldown-drawer"]')),
        bottlenecksCount: document.querySelectorAll('[data-testid="top-bottlenecks-card"] [class*="itemRow"]').length,
        actionsCount: document.querySelectorAll('[data-testid="recommended-actions-card"] [class*="itemRow"]').length,
      })
    `,
    returnByValue: true,
  });
  console.log('Live DOM Verification Result:', JSON.stringify(evalResult.result.value, null, 2));

  // Close tab
  await fetch(`http://127.0.0.1:9222/json/close/${tab.id}`);
  ws.close();
  console.log('Browser walkthrough completed successfully.');
}

run().catch((err) => {
  console.error('Walkthrough error:', err);
  process.exit(1);
});
