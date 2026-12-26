// Optional end-to-end check of the actual game. Drives only the controls,
// never the simulation, and works against the gallery build or a static server.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const address = process.argv[2] || 'http://127.0.0.1:3140/';

async function controls(page, mobile) {
  if (!mobile) {
    return {
      forward: () => page.keyboard.down('w'),
      circle: () => page.keyboard.down('d'),
      grip: () => page.keyboard.press('c'),
      jump: () => page.keyboard.down('Space'),
      stop: async () => {
        await page.keyboard.up('w');
        await page.keyboard.up('d');
        await page.keyboard.up('Space');
      },
      action: () => page.keyboard.press('e'),
      pause: () => page.keyboard.press('p'),
    };
  }
  // Keep the stick held with one contact while holding Jump with another.
  const cdp = await page.context().newCDPSession(page);
  const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const center = async (id, selector, offset = 0) => {
    const b = await page.locator(selector).boundingBox();
    return { id, x: b.x + b.width / 2, y: b.y + b.height * (0.5 + offset) };
  };
  const origin = await center(1, '#stick');
  const up = await center(1, '#stick', -0.45);
  const right = { ...origin, x: origin.x + origin.y - up.y };
  const jump = await center(2, '#touchJump');
  return {
    forward: async () => {
      await send('touchStart', [origin]);
      await send('touchMove', [up]);
    },
    jump: () => send('touchStart', [up, jump]),
    circle: async () => {
      await send('touchStart', [origin]);
      await send('touchMove', [right]);
    },
    grip: () => page.locator('#touchGrip').tap(),
    stop: () => send('touchEnd', []),
    action: () => page.locator('#touchHide').tap(),
    pause: () => page.locator('[data-action="pause"]').tap(),
  };
}

async function play(browser, mobile) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 844, height: 390 } : { width: 1120, height: 630 },
    isMobile: mobile,
    hasTouch: mobile,
  });
  page.setDefaultTimeout(180000);
  const issues = [];
  page.on('pageerror', (e) => issues.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') issues.push(m.text());
  });
  page.on('response', (r) => {
    if (r.status() >= 400) issues.push(r.url());
  });
  const select = (selector) => (mobile ? page.locator(selector).tap() : page.locator(selector).click());
  const mode = (value) => page.waitForFunction((state) => document.body.dataset.mode === state, value);
  const pair = () => page.waitForFunction(() => document.querySelectorAll('#pouch .filled').length === 2);
  try {
    await page.goto(address);
    await page.waitForSelector('#menu #play svg');
    await select('[data-map="0"]');
    await select('#play');
    await mode('play');
    const drive = await controls(page, mobile);
    const camera = page.locator('#cameraToggle');
    const switchView = async (thirdPerson) => {
      if (mobile) await camera.tap();
      else await page.keyboard.press('v');
      assert.equal(await camera.getAttribute('aria-pressed'), String(thirdPerson));
      assert.equal(await page.locator('#aim').isHidden(), thirdPerson);
    };
    assert.equal(await camera.getAttribute('aria-pressed'), 'false');
    await switchView(true);
    // Swing underneath, wait upside down, return to the crown, then
    // deliberately change stance twice without falling off the limb.
    const stance = (label) =>
      page.waitForFunction(
        (name) =>
          !document.querySelector('#touchGrip').hidden &&
          document.querySelector('#touchGrip span').textContent === name,
        label
      );
    await stance('Grip');
    await drive.grip();
    await stance('Walk');
    await drive.circle();
    await page.waitForFunction(() => document.querySelector('#readout span').textContent === 'Hanging');
    await drive.stop();
    await stance('Top');
    await switchView(false);
    await drive.grip();
    await stance('Grip');
    await drive.grip();
    await stance('Walk');
    await drive.grip();
    await stance('Grip');
    console.log('Passed the branch circuit on', mobile ? 'landscape touch' : 'desktop');
    await switchView(true);
    await drive.forward();
    await pair();
    await drive.jump();
    await page.waitForFunction(() => document.querySelector('#jumpLabel').textContent === 'Glide');
    await page.waitForFunction(() => document.querySelector('#jumpLabel').textContent === 'Leap');
    await drive.stop();
    await drive.action();
    await page.waitForFunction(() => document.querySelector('#hiddenCount').textContent === '2');
    await drive.forward();
    await page.waitForFunction(() => {
      const action = document.querySelector('#touchHide');
      return !action.hidden && action.textContent.includes('Fork');
    });
    await drive.stop();
    await drive.action();
    await page.waitForFunction(() => {
      const state = document.querySelector('#readout span').textContent;
      return !document.querySelector('#touchGrip').hidden && (state === 'Hanging' || state === 'Gripping');
    });
    assert.equal(await page.locator('#jumpLabel').textContent(), 'Leap');
    await drive.forward();
    await pair();
    await drive.stop();
    // Test both switches while protected. Once upright and exposed,
    // a hawk can strike between the taps on a slower device.
    await switchView(false);
    await switchView(true);
    assert.equal(await page.locator('#jumpLabel').textContent(), 'Leap');
    await drive.grip();
    await stance('Grip');
    assert.equal(await page.locator('#jumpLabel').textContent(), 'Jump');
    console.log(
      'Forked from the trunk, collected both acorns while gripping and stood up on',
      mobile ? 'landscape touch' : 'desktop'
    );
    await drive.pause();
    await mode('paused');
    await select('#paused [data-action="settings"]');
    assert.ok(await page.locator('#thirdPerson').isChecked());
    await select('#settings [data-action="close"]');
    await select('#paused [data-action="resume"]');
    await mode('play');
    await drive.pause();
    await select('#paused [data-action="home"]');
    await mode('home');
    await page.reload();
    await page.waitForSelector('#menu #play svg');
    await select('#menu [data-action="settings"]');
    assert.ok(await page.locator('#thirdPerson').isChecked());
    assert.deepEqual(issues, []);
    console.log('Passed the opening route on', mobile ? 'landscape touch' : 'desktop');
  } catch (error) {
    if (issues.length) console.error(issues);
    throw error;
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await play(browser, false);
    await play(browser, true);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
