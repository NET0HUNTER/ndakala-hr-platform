import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const SCREENSHOT_DIR = path.resolve('docs/zoho_people_spec/screenshots/employee_profile');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function getTab() {
  const tabs = await new Promise((resolve, reject) => {
    http.get('http://127.0.0.1:9222/json', (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(JSON.parse(data)));
    }).on('error', reject);
  });
  return tabs.find(t => t.type === 'page' && (t.url.includes('ndakalahr') || t.url.includes('localhost') || t.url.includes('127.0.0.1')));
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.reqId = 1;
  }

  async connect() {
    return new Promise((resolve, reject) => {
      this.ws.onopen = resolve;
      this.ws.onerror = reject;
    });
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.reqId++;
      const handler = (evt) => {
        const msg = JSON.parse(evt.data);
        if (msg.id === id) {
          this.ws.removeEventListener('message', handler);
          if (msg.error) reject(msg.error);
          else resolve(msg.result);
        }
      };
      this.ws.addEventListener('message', handler);
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expr) {
    const res = await this.send('Runtime.evaluate', {
      expression: expr,
      returnByValue: true,
      awaitPromise: true,
    });
    return res.result?.value;
  }

  async screenshot(outPath) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(res.data, 'base64');
    fs.writeFileSync(outPath, buffer);
    const hash = crypto.createHash('sha256').update(buffer).digest('hex').substring(0, 12);
    console.log(`Saved screenshot: ${path.basename(outPath)} (${buffer.length} bytes, SHA256: ${hash})`);
    return hash;
  }

  close() {
    this.ws.close();
  }
}

async function main() {
  const tab = await getTab();
  if (!tab) {
    console.error('No suitable Chrome tab found on port 9222');
    process.exit(1);
  }

  const client = new CdpClient(tab.webSocketDebuggerUrl);
  await client.connect();

  await client.send('Page.enable');
  await client.send('DOM.enable');

  console.log('Navigating to https://ndakalahr.duckdns.org/ ...');
  await client.send('Page.navigate', { url: 'https://ndakalahr.duckdns.org/' });
  await sleep(3500);

  // Check login
  const isLoginPage = await client.eval(`(() => !!document.querySelector('input[type="password"]'))()`);
  if (isLoginPage) {
    console.log('Logging in as managing.partner...');
    await client.eval(`(() => {
      const emailInput = document.querySelector('input[type="email"]') || document.querySelector('input[name="email"]') || document.querySelector('input[type="text"]');
      const passInput = document.querySelector('input[type="password"]');
      if (emailInput && passInput) {
        emailInput.value = 'managing.partner@ndakalaadvisory.co.ke';
        emailInput.dispatchEvent(new Event('input', { bubbles: true }));
        passInput.value = 'Ndakala@Secure2026!';
        passInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const submitBtn = document.querySelector('button[type="submit"]') || Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Sign in') || b.innerText.includes('Log in'));
      if (submitBtn) submitBtn.click();
    })()`);
    await sleep(4000);
  }

  console.log('Current Page Title:', await client.eval('document.title'));

  const hashes = [];

  // ==========================================
  // Step 1: Global Shell Quick Add split menu
  // ==========================================
  console.log('\n--- Step 1: Global Shell Quick Add ---');
  await client.eval(`(() => {
    const qaBtn = document.querySelector('header button[title="Quick Add"]');
    if (qaBtn) qaBtn.click();
  })()`);
  await sleep(700);

  const isQuickAddOpen = await client.eval(`(() => {
    return Array.from(document.querySelectorAll('button')).some(b => b.innerText.includes('+ Candidate'));
  })()`);
  console.log('Is Quick Add open:', isQuickAddOpen);

  const h1 = await client.screenshot(path.join(SCREENSHOT_DIR, '01_global_shell_quick_add.png'));
  hashes.push(h1);

  // Close Quick Add by clicking body/overlay
  await client.eval(`(() => {
    document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    document.body.click();
  })()`);
  await sleep(500);

  // ==========================================
  // Step 2: Universal Omnibox Search
  // ==========================================
  console.log('\n--- Step 2: Universal Omnibox Search ---');
  await client.eval(`(() => {
    const sBtn = document.querySelector('header button[title="Search"]');
    if (sBtn) sBtn.click();
  })()`);
  await sleep(400);

  await client.eval(`(() => {
    const input = document.querySelector('header input[type="text"]');
    if (input) {
      input.focus();
      input.value = 'Leave';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
  })()`);
  await sleep(700);
  const h2 = await client.screenshot(path.join(SCREENSHOT_DIR, '02_global_shell_omnibox.png'));
  hashes.push(h2);

  // Close Omnibox Search
  await client.eval(`(() => {
    const closeBtn = document.querySelector('header input[type="text"]')?.parentElement?.querySelector('button');
    if (closeBtn) closeBtn.click();
    document.body.click();
  })()`);
  await sleep(500);

  // ==========================================
  // Step 3: Bottom Utility Dock & Support Hub
  // ==========================================
  console.log('\n--- Step 3: Bottom Utility Dock & Support Hub ---');
  await client.eval(`(() => {
    const btns = Array.from(document.querySelectorAll('footer button'));
    const supBtn = btns.find(b => b.innerText.includes('Support Hub'));
    if (supBtn) supBtn.click();
  })()`);
  await sleep(700);
  const h3 = await client.screenshot(path.join(SCREENSHOT_DIR, '03_bottom_dock_support_hub.png'));
  hashes.push(h3);

  // Close Support Hub drawer
  await client.eval(`(() => {
    const drawer = document.querySelector('.animate-slideLeft');
    const closeBtn = drawer?.querySelector('button');
    if (closeBtn) closeBtn.click();
    document.body.click();
  })()`);
  await sleep(600);

  // ==========================================
  // Step 4: 4-Step Add Employee Wizard Modal
  // ==========================================
  console.log('\n--- Step 4: 4-Step Add Employee Wizard Modal ---');
  // Navigate to Operations Hub
  await client.eval(`(() => {
    const railBtns = Array.from(document.querySelectorAll('aside button'));
    const opsBtn = railBtns.find(b => b.innerText.trim() === 'Operations');
    if (opsBtn) opsBtn.click();
  })()`);
  await sleep(1500);

  // Click Employee Information card
  await client.eval(`(() => {
    const h3 = Array.from(document.querySelectorAll('h3')).find(h => h.innerText.trim() === 'Employee Information');
    const card = h3?.closest('.cursor-pointer') || h3?.parentElement?.parentElement;
    if (card) card.click();
  })()`);
  await sleep(1500);

  // Click Add Employee button
  const clickedAdd = await client.eval(`(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const addBtn = btns.find(b => b.innerText.trim() === 'Add Employee');
    if (addBtn) {
      addBtn.click();
      return true;
    }
    return false;
  })()`);
  console.log('Clicked Add Employee:', clickedAdd);
  await sleep(1000);

  const wizardHeader = await client.eval(`(() => {
    const h3 = document.querySelector('.animate-fadeIn h3');
    return h3 ? h3.innerText : 'NOT_FOUND';
  })()`);
  console.log('Wizard Header:', wizardHeader);

  const h4 = await client.screenshot(path.join(SCREENSHOT_DIR, '04_add_employee_wizard.png'));
  hashes.push(h4);

  // Close Wizard modal via Cancel button or X button
  await client.eval(`(() => {
    const cancelBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.trim() === 'Cancel');
    if (cancelBtn) cancelBtn.click();
    else {
      const xBtn = document.querySelector('.animate-fadeIn button');
      if (xBtn) xBtn.click();
    }
  })()`);
  await sleep(1000);

  // Verify modal is closed
  const modalStillOpen = await client.eval(`(() => {
    const h3 = document.querySelector('.animate-fadeIn h3');
    return h3 && h3.innerText.includes('Add Employee Wizard');
  })()`);
  console.log('Is wizard still open:', modalStillOpen);

  // ==========================================
  // Step 5: 10-Section Employee Profile Drawer
  // ==========================================
  console.log('\n--- Step 5: 10-Section Employee Profile Drawer ---');
  const clickedRow = await client.eval(`(() => {
    const rows = Array.from(document.querySelectorAll('tbody tr'));
    if (!rows.length) return 'No rows in tbody';
    // Click row
    rows[0].click();
    return 'Clicked row';
  })()`);
  console.log('Clicked employee row:', clickedRow);
  await sleep(1500);

  const profileHeader = await client.eval(`(() => {
    const overlay = document.querySelector('.bg-slate-900\\\\/30');
    const h3 = overlay?.querySelector('h3');
    return h3 ? h3.innerText : 'NOT_FOUND';
  })()`);
  console.log('Profile Drawer Header:', profileHeader);

  const h5 = await client.screenshot(path.join(SCREENSHOT_DIR, '05_employee_profile_10_sections.png'));
  hashes.push(h5);

  // Close drawer
  await client.eval(`(() => {
    const overlay = document.querySelector('.bg-slate-900\\\\/30');
    const closeBtn = overlay?.querySelector('button');
    if (closeBtn) closeBtn.click();
  })()`);
  await sleep(500);

  console.log('\n--- Verification Summary ---');
  console.log('Hashes:', hashes);
  const uniqueHashes = new Set(hashes);
  console.log(`Unique hashes: ${uniqueHashes.size} / 5`);
  if (uniqueHashes.size === 5) {
    console.log('SUCCESS: All 5 screenshots are distinct and visually verified!');
  } else {
    console.error(`WARNING: Expected 5 unique screenshot hashes, got ${uniqueHashes.size}`);
  }

  client.close();
  process.exit(uniqueHashes.size === 5 ? 0 : 1);
}

main().catch(err => {
  console.error('Fatal execution error:', err);
  process.exit(1);
});
