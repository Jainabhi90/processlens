/* eslint-disable @typescript-eslint/no-require-imports */
const puppeteer = require('puppeteer');
const path = require('node:path');

async function runBrowserDemo() {
  console.log('Launching Chrome browser...');
  const browser = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,960']
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 960, deviceScaleFactor: 2 });

    console.log('Navigating to http://localhost:3009/copilot ...');
    await page.goto('http://localhost:3009/copilot', { waitUntil: 'networkidle0' });

    // Ensure dataset selector has the official dataset selected
    await page.waitForSelector('select', { timeout: 5000 });
    const selectOptions = await page.$$eval('select option', opts => opts.map(o => ({ value: o.value, text: o.textContent })));
    console.log('Available dataset options:', selectOptions);

    const officialOpt = selectOptions.find(o => o.text.includes('Official') || o.text.includes('125'));
    if (officialOpt) {
      await page.select('select', officialOpt.value);
      console.log('Selected official dataset:', officialOpt.text);
      await new Promise(r => setTimeout(r, 1200));
    }

    // Capture initial welcome state screenshot
    const outDir = '/Users/abhijain/.gemini/antigravity/brain/039e1a70-efad-436d-a027-9cc1b0acb77c';
    const shot1 = path.join(outDir, 'copilot-01-welcome.png');
    await page.screenshot({ path: shot1, fullPage: false });
    console.log('Captured screenshot 1:', shot1);

    // Find and click the bottleneck question button
    console.log('Clicking suggested question: Where are our biggest bottlenecks?');
    const buttons = await page.$$('button');
    let clicked = false;
    for (const btn of buttons) {
      const text = await page.evaluate(el => el.textContent, btn);
      if (text && text.includes('Where are our biggest bottlenecks?')) {
        await btn.click();
        clicked = true;
        break;
      }
    }

    if (!clicked) {
      console.error('Could not find bottleneck button!');
    } else {
      console.log('Clicked question button. Waiting for assistant response...');
      await page.waitForFunction(
        () => document.body.innerText.includes('Payment approval') || document.body.innerText.includes('Bottleneck'),
        { timeout: 10000 }
      );
      await new Promise(r => setTimeout(r, 1500));

      const shot2 = path.join(outDir, 'copilot-02-bottlenecks.png');
      await page.screenshot({ path: shot2, fullPage: false });
      console.log('Captured screenshot 2:', shot2);

      // Now click 'Inspect Evidence' to expand evidence citations
      console.log('Clicking Inspect Evidence button...');
      const inspectButtons = await page.$$('button');
      for (const btn of inspectButtons) {
        const text = await page.evaluate(el => el.textContent, btn);
        if (text && text.includes('Inspect Evidence')) {
          await btn.click();
          await new Promise(r => setTimeout(r, 800));
          break;
        }
      }

      const shot3 = path.join(outDir, 'copilot-03-evidence.png');
      await page.screenshot({ path: shot3, fullPage: false });
      console.log('Captured screenshot 3:', shot3);

      // Now test simulation question: 'What happens if waiting time is reduced by 20%?'
      console.log('Clicking simulation question: What happens if waiting time is reduced by 20%?');
      const simButtons = await page.$$('button');
      for (const btn of simButtons) {
        const text = await page.evaluate(el => el.textContent, btn);
        if (text && text.includes('waiting time is reduced by 20%')) {
          await btn.click();
          break;
        }
      }

      console.log('Waiting for simulation response...');
      await page.waitForFunction(
        () => document.body.innerText.includes('Simulation: 20% Waiting Time Reduction') || document.body.innerText.includes('Net Savings'),
        { timeout: 10000 }
      );
      await new Promise(r => setTimeout(r, 1500));

      const shot4 = path.join(outDir, 'copilot-04-simulation.png');
      await page.screenshot({ path: shot4, fullPage: false });
      console.log('Captured screenshot 4:', shot4);
    }
  } finally {
    await browser.close();
    console.log('Browser closed cleanly.');
  }
}

runBrowserDemo().catch(err => {
  console.error('Browser Demo Error:', err);
  process.exit(1);
});
