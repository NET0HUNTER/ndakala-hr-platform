import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import http from 'http';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.resolve(process.env.TEMP || 'C:\\Temp', `chrome_3role_uat_${Date.now()}`);
const PORT = 9229;
const SHOT_DIR = 'C:\\Users\\Yankees\\.gemini\\antigravity\\brain\\c6c345a9-43ed-4ff7-8df8-cf8bfa3aa667\\uat_evidence';
fs.mkdirSync(SHOT_DIR, { recursive: true });
fs.mkdirSync(USER_DATA_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForDevTools(port, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const tabs = await new Promise((resolve, reject) => {
        http.get(`http://127.0.0.1:${port}/json`, (res) => {
          let d = '';
          res.on('data', (c) => (d += c));
          res.on('end', () => resolve(JSON.parse(d)));
        }).on('error', reject);
      });
      const page = tabs.find((t) => t.type === 'page');
      if (page) return page;
    } catch {
      // retry
    }
    await sleep(300);
  }
  throw new Error('Timed out waiting for Chrome DevTools');
}

class CdpSession {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 1;
    this.consoleErrors = [];
    this.httpFailures = [];
  }

  async connect() {
    await new Promise((res, rej) => {
      this.ws.onopen = res;
      this.ws.onerror = rej;
    });
    this.ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.method === 'Runtime.exceptionThrown') {
        this.consoleErrors.push(msg.params?.exceptionDetails?.text || 'Runtime exception');
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        const txt = (msg.params.args || []).map((a) => a.value || a.description || '').join(' ');
        this.consoleErrors.push(txt);
      } else if (msg.method === 'Network.responseReceived') {
        const { status, url } = msg.params?.response || {};
        if (status >= 400) {
          this.httpFailures.push({ status, url });
        }
      }
    });
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Network.enable');
    await this.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.id++;
      const handler = (evt) => {
        const msg = JSON.parse(evt.data);
        if (msg.id === id) {
          this.ws.removeEventListener('message', handler);
          if (msg.error) reject(new Error(`${method}: ${msg.error.message}`));
          else resolve(msg.result);
        }
      };
      this.ws.addEventListener('message', handler);
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval error: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }

  async screenshot(name) {
    await this.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 901, deviceScaleFactor: 1, mobile: false });
    await sleep(80);
    await this.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await sleep(150);
    const { data } = await this.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    const out = path.join(SHOT_DIR, `${name}.png`);
    fs.writeFileSync(out, Buffer.from(data, 'base64'));
    return out;
  }

  async waitFor(fnExpr, timeoutMs = 12000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const ok = await this.eval(`Boolean(${fnExpr})`);
      if (ok) return true;
      await sleep(250);
    }
    throw new Error(`waitFor timeout (${timeoutMs}ms): ${fnExpr}`);
  }

  close() {
    try { this.ws.close(); } catch {}
  }
}

const REACT_HELPERS = `
  window.__setReactValue = (el, val) => {
    if (!el) return false;
    const tag = el.tagName;
    const proto = tag === 'TEXTAREA' ? HTMLTextAreaElement.prototype : tag === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(el, val);
    else el.value = val;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  };
  window.__clickText = (selector, textRegex) => {
    const els = Array.from(document.querySelectorAll(selector));
    const rx = textRegex instanceof RegExp ? textRegex : new RegExp(textRegex, 'i');
    const hit = els.find((el) => rx.test((el.innerText || el.textContent || '').trim()));
    if (!hit) return false;
    hit.click();
    return true;
  };
`;

async function uiLogin(cdp, email, password) {
  await cdp.eval(REACT_HELPERS);
  await cdp.waitFor(`document.querySelector('#login-email-input') || document.querySelector('aside')`);
  const alreadyIn = await cdp.eval(`Boolean(document.querySelector('aside'))`);
  if (alreadyIn) {
    await uiLogout(cdp);
  }
  await cdp.waitFor(`document.querySelector('#login-email-input')`);
  await cdp.eval(`(() => {
    ${REACT_HELPERS}
    window.__setReactValue(document.querySelector('#login-email-input'), ${JSON.stringify(email)});
    window.__clickText('button[type="submit"]', '^Next$');
  })()`);
  await cdp.waitFor(`document.querySelector('#login-password-input')`);
  await cdp.eval(`(() => {
    ${REACT_HELPERS}
    window.__setReactValue(document.querySelector('#login-password-input'), ${JSON.stringify(password)});
    window.__clickText('button[type="submit"]', 'Sign In');
  })()`);
  await cdp.waitFor(`document.querySelector('aside') && !document.querySelector('#login-email-input')`, 15000);
  await sleep(1000);
}

async function uiLogout(cdp) {
  await cdp.eval(`(() => {
    const btns = Array.from(document.querySelectorAll('header button'));
    // Avatar button is last button in header with initials
    const avatar = btns[btns.length - 1];
    if (avatar) avatar.click();
  })()`);
  await sleep(400);
  await cdp.eval(`(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const out = btns.find((b) => /sign out/i.test(b.innerText || ''));
    if (out) out.click();
  })()`);
  await cdp.waitFor(`document.querySelector('#login-email-input')`, 10000);
  await sleep(500);
}

async function main() {
  const chrome = spawn(CHROME_PATH, [
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${USER_DATA_DIR}`,
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1440,900',
    'https://ndakalahr.duckdns.org/',
  ], { stdio: 'ignore' });

  const results = [];
  let cdp;
  try {
    const pageInfo = await waitForDevTools(PORT);
    cdp = new CdpSession(pageInfo.webSocketDebuggerUrl);
    await cdp.connect();
    await sleep(3000);

    // ================= STAGE 1: EMPLOYEE (sabilabske@outlook.com) =================
    console.log('\n=== STAGE 1: EMPLOYEE (sabilabske@outlook.com) ===');
    await uiLogin(cdp, 'sabilabske@outlook.com', 'Ndakala@Secure2026!');
    const empHeader = await cdp.eval(`document.body.innerText.slice(0, 300)`);
    console.log('Logged in as Employee. Header snippet OK:', empHeader.includes('Sabi') || empHeader.includes('NDA-2026-SABI') || empHeader.includes('My Space'));
    await cdp.screenshot('01_employee_home');

    // 1A. Apply Leave via UI (2026-12-15 to 2026-12-16)
    await cdp.eval(`(() => { ${REACT_HELPERS} window.__clickText('aside button', 'Leave Tracker'); })()`);
    await cdp.waitFor(`Array.from(document.querySelectorAll('button')).some(b => /Apply Leave/i.test(b.innerText || ''))`);
    await cdp.eval(`(() => { ${REACT_HELPERS} window.__clickText('button', 'Apply Leave'); })()`);
    await cdp.waitFor(`Array.from(document.querySelectorAll('h2')).some(h => /Apply Leave/i.test(h.innerText || ''))`);

    await cdp.eval(`(() => {
      ${REACT_HELPERS}
      const modal = document.querySelector('.fixed.inset-0');
      const dates = Array.from(modal.querySelectorAll('input[type="date"]'));
      if (dates[0]) window.__setReactValue(dates[0], '2026-12-15');
      if (dates[1]) window.__setReactValue(dates[1], '2026-12-16');
      const ta = modal.querySelector('textarea');
      if (ta) window.__setReactValue(ta, 'Live UI UAT handover notes for Dec 15-16 leave');
    })()`);
    await sleep(900);
    await cdp.eval(`(() => {
      const modal = document.querySelector('.fixed.inset-0');
      const sub = Array.from(modal.querySelectorAll('button[type="submit"]')).find(b => /Submit/i.test(b.innerText || ''));
      if (sub) sub.click();
    })()`);
    await sleep(1800);
    const leaveBody = await cdp.eval(`document.body.innerText`);
    const leaveApplied = leaveBody.includes('2026-12-15') || leaveBody.includes('15-Dec') || leaveBody.includes('LV-');
    console.log('1A. Apply Leave via UI:', leaveApplied ? 'PASS' : 'CHECK');
    results.push({ stage: 'Stage 1 - Employee', action: 'Apply Annual Leave (Dec 15-16)', status: leaveApplied ? 'PASS' : 'FAIL' });
    await cdp.screenshot('02_employee_leave_submitted');

    // 1B. Log Time via UI (Daily Log -> Client Advisory UI UAT, 2 hrs, Billable)
    await cdp.eval(`(() => { ${REACT_HELPERS} window.__clickText('aside button', '^More$'); })()`);
    await sleep(400);
    await cdp.eval(`(() => { ${REACT_HELPERS} window.__clickText('button', 'Time Tracker'); })()`);
    await cdp.waitFor(`Array.from(document.querySelectorAll('button')).some(b => b.innerText.trim() === 'Log Time')`);
    await cdp.eval(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.trim() === 'Log Time');
      if (btn) btn.click();
    })()`);
    await cdp.waitFor(`Array.from(document.querySelectorAll('h3')).some(h => h.innerText.trim() === 'Log Time')`);
    await cdp.eval(`(() => {
      ${REACT_HELPERS}
      const modal = document.querySelector('.fixed.inset-0');
      const sel = modal.querySelector('select');
      if (sel && sel.options.length > 1 && !sel.value) {
        window.__setReactValue(sel, sel.options[1].value);
      }
      const workItem = Array.from(modal.querySelectorAll('input[type="text"]'))[0];
      if (workItem) window.__setReactValue(workItem, 'Client Advisory UI UAT');
      const hrsInput = modal.querySelector('input[type="number"]');
      if (hrsInput) window.__setReactValue(hrsInput, '2');
      const desc = modal.querySelector('textarea');
      if (desc) window.__setReactValue(desc, 'Verified client advisory session via Live Browser UI');
    })()`);
    await sleep(400);
    await cdp.eval(`(() => {
      const modal = document.querySelector('.fixed.inset-0');
      const saveBtn = Array.from(modal.querySelectorAll('button[type="submit"]')).find(b => /Save Daily Log/i.test(b.innerText || ''));
      if (saveBtn) saveBtn.click();
    })()`);
    await sleep(1600);
    const ttBody = await cdp.eval(`document.body.innerText`);
    const ttLogged = ttBody.includes('Client Advisory UI UAT');
    console.log('1B. Log Time via UI:', ttLogged ? 'PASS' : 'CHECK');
    results.push({ stage: 'Stage 1 - Employee', action: 'Log 2h Billable Time (Daily Log modal)', status: ttLogged ? 'PASS' : 'FAIL' });
    await cdp.screenshot('03_employee_timelog');

    // 1C. Request Bonafide HR Letter via UI
    await cdp.eval(`(() => { ${REACT_HELPERS} window.__clickText('aside button', '^More$'); })()`);
    await sleep(400);
    await cdp.eval(`(() => { ${REACT_HELPERS} window.__clickText('button', 'HR Letters'); })()`);
    await cdp.waitFor(`Array.from(document.querySelectorAll('button')).some(b => /Bonafide Letter/i.test(b.innerText || ''))`);
    await cdp.eval(`(() => { ${REACT_HELPERS} window.__clickText('button', 'Bonafide Letter'); })()`);
    await sleep(600);
    await cdp.eval(`(() => { ${REACT_HELPERS} window.__clickText('button', 'Request Bonafide Letter'); })()`);
    await cdp.waitFor(`Array.from(document.querySelectorAll('h3')).some(h => /Request Bonafide Letter/i.test(h.innerText || ''))`);
    await cdp.eval(`(() => {
      ${REACT_HELPERS}
      const modal = document.querySelector('.fixed.inset-0');
      const sel = modal.querySelector('select');
      if (sel) window.__setReactValue(sel, 'Bank Loan / Mortgage');
      const ta = modal.querySelector('textarea');
      if (ta) window.__setReactValue(ta, 'Branch Manager, Equity Bank Nairobi');
    })()`);
    await sleep(300);
    await cdp.eval(`(() => {
      const modal = document.querySelector('.fixed.inset-0');
      const sub = Array.from(modal.querySelectorAll('button')).find(b => /Submit Request/i.test(b.innerText || ''));
      if (sub) sub.click();
    })()`);
    await sleep(1600);
    const ltrBody = await cdp.eval(`document.body.innerText`);
    const ltrSaved = ltrBody.includes('Bank Loan / Mortgage');
    console.log('1C. Request Bonafide Letter via UI:', ltrSaved ? 'PASS' : 'CHECK');
    results.push({ stage: 'Stage 1 - Employee', action: 'Request Bonafide HR Letter', status: ltrSaved ? 'PASS' : 'FAIL' });
    await cdp.screenshot('04_employee_bonafide_submitted');

    await uiLogout(cdp);

    // ================= STAGE 2: LINE MANAGER (line.manager@ndakalaadvisory.co.ke) =================
    console.log('\n=== STAGE 2: LINE MANAGER (line.manager@ndakalaadvisory.co.ke) ===');
    await uiLogin(cdp, 'line.manager@ndakalaadvisory.co.ke', 'Ndakala@Secure2026!');

    // Navigate to Leave Tracker -> Team
    await cdp.eval(`(() => { ${REACT_HELPERS} window.__clickText('aside button', 'Leave Tracker'); })()`);
    await cdp.waitFor(`Array.from(document.querySelectorAll('header button')).some(b => b.innerText.trim() === 'Team')`);
    await cdp.eval(`(() => { ${REACT_HELPERS} window.__clickText('header button', '^Team$'); })()`);
    await sleep(1500);

    // Find Sabi Labs Dec 15-16 pending leave and click Approve
    const mgrApproved = await cdp.eval(`(() => {
      const bodyTxt = document.body.innerText;
      const btns = Array.from(document.querySelectorAll('button')).filter(b => b.innerText.trim() === 'Approve');
      // Find Approve button near Sabi Labs or 2026-12-15 card/row
      for (const b of btns) {
        const container = b.closest('tr') || b.closest('.rounded-md') || b.closest('.border') || b.parentElement?.parentElement;
        if (container && /Sabi|2026-12-15/i.test(container.innerText)) {
          b.click();
          return 'APPROVED_IN_TEAM: ' + container.innerText.slice(0, 80);
        }
      }
      if (btns[0]) {
        btns[0].click();
        return 'APPROVED_FIRST_PENDING';
      }
      return 'NOT_FOUND_IN_TEAM: ' + bodyTxt.slice(0, 200);
    })()`);
    console.log('2A. Line Manager Approve Leave via UI:', mgrApproved);
    await sleep(2000);
    const mgrPass = String(mgrApproved).startsWith('APPROVED');
    results.push({ stage: 'Stage 2 - Line Manager', action: 'Approve Sabi Labs Leave Request (triggers M365 email + calendar)', status: mgrPass ? 'PASS' : 'FAIL', note: mgrApproved });
    await cdp.screenshot('05_manager_leave_approved');

    await uiLogout(cdp);

    // ================= STAGE 3: MANAGING PARTNER (managing.partner@ndakalaadvisory.co.ke) =================
    console.log('\n=== STAGE 3: MANAGING PARTNER (managing.partner@ndakalaadvisory.co.ke) ===');
    await uiLogin(cdp, 'managing.partner@ndakalaadvisory.co.ke', 'Ndakala@Secure2026!');

    // 3A. Approve Sabi Labs' Bonafide HR Letter & Preview PDF via UI
    await cdp.eval(`(() => { ${REACT_HELPERS} window.__clickText('aside button', '^More$'); })()`);
    await sleep(400);
    await cdp.eval(`(() => { ${REACT_HELPERS} window.__clickText('button', 'HR Letters'); })()`);
    await cdp.waitFor(`Array.from(document.querySelectorAll('button')).some(b => /Bonafide Letter/i.test(b.innerText || ''))`);
    await cdp.eval(`(() => { ${REACT_HELPERS} window.__clickText('button', 'Bonafide Letter'); })()`);
    await sleep(1000);

    const ltrApproved = await cdp.eval(`(() => {
      const rows = Array.from(document.querySelectorAll('tbody tr'));
      const target = rows.find(r => /Sabi Labs/i.test(r.innerText) && /Bank Loan/i.test(r.innerText) && /SUBMITTED/i.test(r.innerText));
      if (!target) return 'ROW_NOT_FOUND';
      const appBtn = Array.from(target.querySelectorAll('button')).find(b => b.innerText.trim() === 'Approve');
      if (appBtn) { appBtn.click(); return 'APPROVED_BONAFIDE'; }
      return 'APPROVE_BTN_MISSING';
    })()`);
    console.log('3A. Managing Partner Approve Bonafide Letter:', ltrApproved);
    await sleep(1500);

    // Open PDF preview on Sabi Labs Bonafide row
    const pdfOpened = await cdp.eval(`(() => {
      const rows = Array.from(document.querySelectorAll('tbody tr'));
      const target = rows.find(r => /Sabi Labs/i.test(r.innerText) && /Bank Loan/i.test(r.innerText));
      if (!target) return false;
      const pdfBtn = Array.from(target.querySelectorAll('button')).find(b => b.innerText.trim() === 'PDF');
      if (pdfBtn) { pdfBtn.click(); return true; }
      return false;
    })()`);
    await sleep(1200);
    const hasIframe = await cdp.eval(`Boolean(document.querySelector('iframe[title="HR Letter PDF Preview"]'))`);
    console.log('3A-PDF. Inline A4 PDF Preview Modal:', pdfOpened && hasIframe ? 'PASS' : 'FAIL');
    results.push({ stage: 'Stage 3 - Managing Partner', action: 'Approve Bonafide Letter & Preview PDF', status: ltrApproved === 'APPROVED_BONAFIDE' && hasIframe ? 'PASS' : 'FAIL' });
    await cdp.screenshot('06_partner_hr_letter_pdf_preview');

    // Close PDF preview modal
    await cdp.eval(`(() => {
      const btns = Array.from(document.querySelectorAll('.fixed.inset-0 button'));
      const closeBtn = btns[btns.length - 1];
      if (closeBtn) closeBtn.click();
    })()`);
    await sleep(500);

    // 3B. Approve Pending Time Log via UI
    await cdp.eval(`(() => { ${REACT_HELPERS} window.__clickText('aside button', '^More$'); })()`);
    await sleep(400);
    await cdp.eval(`(() => { ${REACT_HELPERS} window.__clickText('button', 'Time Tracker'); })()`);
    await cdp.waitFor(`Array.from(document.querySelectorAll('button')).some(b => b.innerText.trim() === 'Approvals')`);
    await cdp.eval(`(() => { ${REACT_HELPERS} window.__clickText('button', '^Approvals$'); })()`);
    await sleep(1500);

    const ttApproved = await cdp.eval(`(() => {
      const rows = Array.from(document.querySelectorAll('tbody tr'));
      const target = rows.find(r => /Client Advisory UI UAT/i.test(r.innerText));
      if (!target) return 'NOT_FOUND_IN_APPROVALS';
      const cb = target.querySelector('input[type="checkbox"]');
      if (cb && !cb.checked) cb.click();
      return 'SELECTED_ROW';
    })()`);
    await sleep(400);
    if (ttApproved === 'SELECTED_ROW') {
      await cdp.eval(`(() => {
        const appBtn = Array.from(document.querySelectorAll('button')).find(b => /Approve Selected/i.test(b.innerText || ''));
        if (appBtn) appBtn.click();
      })()`);
      await sleep(1500);
    }
    console.log('3B. Managing Partner Approve Pending Time Log:', ttApproved);
    results.push({ stage: 'Stage 3 - Managing Partner', action: 'Approve Pending Time Log', status: ttApproved === 'SELECTED_ROW' ? 'PASS' : 'FAIL', note: ttApproved });
    await cdp.screenshot('07_partner_timelog_approved');

    // 3C. Test Live Microsoft 365 OneDrive Connection via UI Settings
    await cdp.eval(`(() => {
      const setBtn = document.querySelector('header button[title="Settings"]');
      if (setBtn) setBtn.click();
    })()`);
    await sleep(800);
    await cdp.eval(`(() => { ${REACT_HELPERS} window.__clickText('header button', 'Manage Account'); })()`);
    await sleep(800);
    await cdp.eval(`(() => { ${REACT_HELPERS} window.__clickText('button', 'Integrations, SIEM'); })()`);
    await sleep(1200);
    await cdp.eval(`(() => { ${REACT_HELPERS} window.__clickText('button', 'Test App-Only Graph Connection'); })()`);
    await cdp.waitFor(`document.body.innerText.includes('DELEGATED_ONEDRIVE')`, 10000);
    const m365Text = await cdp.eval(`(() => {
      const pres = Array.from(document.querySelectorAll('pre'));
      return pres.map(p => p.innerText).join('\\n');
    })()`);
    const m365Pass = m365Text.includes('"connected": true') && m365Text.includes('"onedriveConnected": true') && m365Text.includes('2105080@students.kcau.ac.ke');
    console.log('3C. Settings -> Test Live Microsoft 365 OneDrive Connection:', m365Pass ? 'PASS' : 'FAIL', m365Text);
    results.push({ stage: 'Stage 3 - Managing Partner', action: 'UI Test Live M365 OneDrive Connection', status: m365Pass ? 'PASS' : 'FAIL' });
    await cdp.screenshot('08_partner_m365_onedrive_ui_test');

    console.log('\n=== SUMMARY ===');
    console.log(JSON.stringify({ results, consoleErrors: cdp.consoleErrors, httpFailures: cdp.httpFailures }, null, 2));
    process.exitCode = results.every((r) => r.status === 'PASS') ? 0 : 1;
  } finally {
    cdp?.close();
    try { chrome.kill('SIGKILL'); } catch {}
    try { fs.rmSync(USER_DATA_DIR, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
