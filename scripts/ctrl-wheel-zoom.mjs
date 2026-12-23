// 验证：Ctrl+滚轮缩放 PDF 页面（不影响浏览器缩放），普通滚轮仍是滚动
import fs from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require(
  path.join(
    process.env.PLAYWRIGHT_PACKAGES ??
      'C:/Users/yu_tan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules',
    'playwright',
  ),
)

const report = { steps: [], logs: [] }
const step = (name, ok, extra = {}) => report.steps.push({ name, ok, ...extra })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.on('pageerror', (error) => report.logs.push(`pageerror: ${error.message}`))

const zoomLabel = () => page.locator('.zoom-value').innerText()
const pageWidth = () => page.locator('.pdf-page').first().evaluate((el) => Math.round(el.getBoundingClientRect().width))
const scrollTop = () => page.locator('.pdf-scroll').evaluate((el) => Math.round(el.scrollTop))
const browserZoom = () =>
  page.evaluate(() => {
    const root = document.documentElement
    const layers = document.querySelector('.pdf-scroll')
    return { rootWidth: root.clientWidth, scrollWidth: layers.scrollWidth, clientWidth: layers.clientWidth }
  })

try {
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
  await page.setInputFiles('.dropzone input[type=file]', path.resolve('samples/sample-exam.pdf'))
  await page.waitForSelector('.pdf-canvas')
  await page.waitForTimeout(1200)

  const baseLabel = await zoomLabel()
  const baseWidth = await pageWidth()
  const scroll = await page.locator('.pdf-scroll').boundingBox()
  const cx = scroll.x + scroll.width / 2
  const cy = scroll.y + scroll.height / 3

  const before = await browserZoom()
  await page.mouse.move(cx, cy)
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -240)
  await page.keyboard.up('Control')
  await page.waitForTimeout(500)
  const afterLabel = await zoomLabel()
  const afterWidth = await pageWidth()
  const after = await browserZoom()
  const afterScrollTop = await scrollTop()

  step('Ctrl+滚轮放大页面', afterWidth > baseWidth && afterLabel !== baseLabel, {
    baseLabel,
    afterLabel,
    baseWidth,
    afterWidth,
  })
  step('阻止浏览器默认缩放', before.rootWidth === after.rootWidth, { before, after })
  step('缩放以指针为基准，内容不跳走', afterScrollTop > 0, { afterScrollTop })
  step('缩放后容器可横向滚动容纳页面', after.scrollWidth >= afterWidth, { after, afterWidth })

  // 缩小
  await page.mouse.move(cx, cy)
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, 240)
  await page.keyboard.up('Control')
  await page.waitForTimeout(400)
  const zoomOutWidth = await pageWidth()
  step('Ctrl+滚轮向下缩小页面', zoomOutWidth < afterWidth, { afterWidth, zoomOutWidth })

  // 普通滚轮仍应滚动而不是缩放
  const labelBeforeNormal = await zoomLabel()
  const topBeforeNormal = await scrollTop()
  await page.mouse.move(cx, cy)
  await page.mouse.wheel(0, 300)
  await page.waitForTimeout(400)
  step(
    '普通滚轮保持滚动，不触发缩放',
    (await zoomLabel()) === labelBeforeNormal && (await scrollTop()) !== topBeforeNormal,
    { topBeforeNormal, topAfter: await scrollTop(), labelBeforeNormal, labelAfter: await zoomLabel() },
  )

  // 按钮缩放仍然可用
  const beforeButton = await pageWidth()
  await page.locator('.zoom-controls button').last().click()
  await page.waitForTimeout(300)
  step('工具栏缩放按钮不受影响', (await pageWidth()) > beforeButton)

  // 放大后作答：点击位置与落点角标应一致
  await page.getByRole('button', { name: /单选题/ }).click()
  await page.waitForTimeout(150)
  const zoomedLayer = await page.locator('.answer-layer').first().boundingBox()
  await page.mouse.click(zoomedLayer.x + zoomedLayer.width * 0.4, zoomedLayer.y + zoomedLayer.height * 0.3)
  await page.waitForTimeout(150)
  await page.keyboard.press('1')
  await page.keyboard.press('Space')
  await page.waitForTimeout(300)
  const anchor = await page.locator('.answer-anchor').first().boundingBox()
  const anchorX = (anchor.x - zoomedLayer.x) / zoomedLayer.width
  const anchorY = (anchor.y - zoomedLayer.y) / zoomedLayer.height
  step('放大后点选坐标仍准确', Math.abs(anchorX - 0.4) < 0.03 && Math.abs(anchorY - 0.3) < 0.04, {
    expected: { x: 0.4, y: 0.3 },
    actual: { x: Number(anchorX.toFixed(3)), y: Number(anchorY.toFixed(3)) },
  })
} catch (error) {
  step('异常', false, { error: error.message })
} finally {
  await fs.writeFile('samples/ctrl-wheel-zoom.json', JSON.stringify(report, null, 2))
  await browser.close()
}
