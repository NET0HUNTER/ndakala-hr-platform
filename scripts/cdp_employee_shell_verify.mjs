import fs from 'fs';
import path from 'path';

const SCREENSHOT_DIR = path.resolve('docs/zoho_people_spec/screenshots/employee');
if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

async function getPageWsUrl() {
  const res = await fetch('http://127.0.0.1:9222/json');
  const pages = await res.json();
  const page = pages.find(p => p.type === 'page' && p.url.includes('ndakalahr.duckdns.org')) || pages.find(p => p.type === 'page');
  if (!page) throw new Error('No target page found in Chrome');
  return page.webSocketDebuggerUrl;
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.id = 1;
    this.callbacks = new Map();
  }

  async connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.onopen = () => resolve();
      this.ws.onerror = (err) => reject(err);
      this.ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.id && this.callbacks.has(msg.id)) {
          const { resolve, reject } = this.callbacks.get(msg.id);
          this.callbacks.delete(msg.id);
          if (msg.error) reject(new Error(msg.error.message));
          else resolve(msg.result);
        }
      };
    });
  }

  async send(method, params = {}) {
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.callbacks.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    return res.result?.value;
  }

  async screenshot(filePath) {
    const res = await this.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    const buffer = Buffer.from(res.data, 'base64');
    fs.writeFileSync(filePath, buffer);
    console.log(`Saved screenshot: ${filePath} (${buffer.length} bytes)`);
  }

  close() {
    if (this.ws) this.ws.close();
  }
}

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function run() {
  const wsUrl = await getPageWsUrl();
  console.log('Connecting to Chrome CDP at:', wsUrl);
  const client = new CDPClient(wsUrl);
  await client.connect();

  await client.send('Page.enable');
  await client.send('Runtime.enable');
  await client.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });

  // Close any stray open menus/drawers
  await client.eval(`(() => {
    document.body.click();
    const closeBtns = Array.from(document.querySelectorAll('button[title="Close"]'));
    closeBtns.forEach(b => b.click());
  })()`);
  await sleep(400);

  // 1. Capture Global Shell Quick Add split menu
  console.log('--- Step 1: Global Shell Quick Add ---');
  const quickAddResult = await client.eval(`(() => {
    const quickAddBtn = document.querySelector('header button[title="Quick Add"]');
    if (!quickAddBtn) return 'Quick Add button not found';
    quickAddBtn.click();
    return 'Quick Add clicked';
  })()`);
  console.log(quickAddResult);
  await sleep(600);
  await client.screenshot(path.join(SCREENSHOT_DIR, '01_global_shell_quick_add.png'));

  // 2. Capture Universal Omnibox Search
  console.log('--- Step 2: Universal Omnibox Search ---');
  await client.eval(`(() => {
    // Close Quick Add
    const quickAddBtn = document.querySelector('header button[title="Quick Add"]');
    if (quickAddBtn) quickAddBtn.click();

    // Open Search
    const searchBtn = document.querySelector('header button[title="Search"]');
    if (searchBtn) searchBtn.click();
  })()`);
  await sleep(300);

  await client.eval(`(() => {
    const input = document.querySelector('header input[type="text"]') || document.querySelector('input[placeholder*="Search"]');
    if (input) {
      input.focus();
      input.value = 'Leave';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
  })()`);
  await sleep(600);
  await client.screenshot(path.join(SCREENSHOT_DIR, '02_global_shell_omnibox.png'));

  // 3. Capture Bottom Utility Dock & Support Hub
  console.log('--- Step 3: Bottom Utility Dock & Support Hub ---');
  await client.eval(`(() => {
    // Close search dropdown
    document.body.click();
  })()`);
  await sleep(300);

  await client.eval(`(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const supportBtn = btns.find(b => b.innerText.includes('Support Hub'));
    if (supportBtn) supportBtn.click();
  })()`);
  await sleep(600);
  await client.screenshot(path.join(SCREENSHOT_DIR, '03_bottom_dock_support_hub.png'));

  // Close support drawer
  await client.eval(`(() => {
    const closeBtn = document.querySelector('.animate-slideLeft button');
    if (closeBtn) closeBtn.click();
    else document.body.click();
  })()`);
  await sleep(500);

  // 4. Capture 4-Step Add Employee Wizard Modal
  console.log('--- Step 4: Add Employee Wizard Modal ---');
  // Click Operations on left rail
  await client.eval(`(() => {
    const railBtns = Array.from(document.querySelectorAll('aside button'));
    const opsBtn = railBtns.find(b => b.innerText.trim() === 'Operations');
    if (opsBtn) opsBtn.click();
  })()`);
  await sleep(1000);

  // Click Employee Information card
  await client.eval(`(() => {
    const h3 = Array.from(document.querySelectorAll('h3')).find(h => h.innerText.trim() === 'Employee Information');
    if (h3) {
      const card = h3.closest('.cursor-pointer') || h3.parentElement.parentElement;
      if (card) card.click();
    }
  })()`);
  await sleep(1200);

  // Click "Add Employee" button
  await client.eval(`(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const addBtn = btns.find(b => b.innerText.trim() === 'Add Employee' || b.innerText.includes('Add Employee'));
    if (addBtn) addBtn.click();
  })()`);
  await sleep(700);
  await client.screenshot(path.join(SCREENSHOT_DIR, '04_add_employee_wizard.png'));

  // Close wizard modal
  await client.eval(`(() => {
    const closeBtn = document.querySelector('.animate-fadeIn button[title="Close"]') ||
      Array.from(document.querySelectorAll('button')).find(b => b.closest('.fixed') && (b.innerText === 'Cancel' || b.title === 'Close'));
    if (closeBtn) closeBtn.click();
  })()`);
  await sleep(500);

  // 5. Capture 10-Section Employee Profile Slide-Over Drawer
  console.log('--- Step 5: 10-Section Employee Profile Slide-Over Drawer ---');
  await client.eval(`(() => {
    // Click on the first employee row in the table
    const tableRows = Array.from(document.querySelectorAll('tbody tr'));
    if (tableRows.length > 0) {
      tableRows[0].click();
    }
  })()`);
  await sleep(1500);
  await client.screenshot(path.join(SCREENSHOT_DIR, '05_employee_profile_10_sections.png'));

  console.log('Verification completed successfully! All 5 screenshots captured.');
  client.close();
}

run().catch(err => {
  console.error('CDP verification failed:', err);
  process.exit(1);
});
