// 验证：新增答案框时，十字光标位于框的左上角（与简答题一致）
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

const TOLERANCE = 4
const near = (a, b) => Math.abs(a - b) <= TOLERANCE
const round = (box) => ({ x: Math.round(box.x), y: Math.round(box.y) })

try {
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
  await page.setInputFiles('.dropzone input[type=file]', path.resolve('samples/sample-exam.pdf'))
  await page.waitForSelector('.pdf-canvas')
  await page.waitForTimeout(1200)

  const layerBox = await page.locator('.answer-layer').first().boundingBox()
  const at = (x, y) => ({ x: layerBox.x + layerBox.width * x, y: layerBox.y + layerBox.height * y })

  // 单选题：点击创建
  await page.getByRole('button', { name: /单选题/ }).click()
  const p1 = at(0.3, 0.3)
  await page.mouse.click(p1.x, p1.y)
  await page.waitForTimeout(250)
  const pending1 = await page.locator('.answer-anchor.is-pending').boundingBox()
  step('单选题点击处为输入框左上角', Boolean(pending1) && near(pending1.x, p1.x) && near(pending1.y, p1.y), {
    click: round(p1),
    box: pending1 && round(pending1),
  })
  await page.keyboard.press('1')
  await page.keyboard.press('Space')
  await page.waitForTimeout(300)
  const saved1 = await page.locator('.answer-anchor .entry-chip').first().boundingBox()
  step('确认后答案框仍对齐原点击点', Boolean(saved1) && near(saved1.x, p1.x) && near(saved1.y, p1.y), {
    click: round(p1),
    box: saved1 && round(saved1),
  })

  // 多选题：拖拽创建，落点也应是左上角
  await page.getByRole('button', { name: /多选题/ }).click()
  const p2 = at(0.45, 0.45)
  await page.mouse.move(p2.x, p2.y)
  await page.mouse.down()
  await page.mouse.move(p2.x + 120, p2.y + 30, { steps: 8 })
  await page.mouse.up()
  await page.waitForTimeout(250)
  const pending2 = await page.locator('.answer-anchor.is-pending').boundingBox()
  step('多选题拖拽起点为输入框左上角', Boolean(pending2) && near(pending2.x, p2.x) && near(pending2.y, p2.y), {
    start: round(p2),
    box: pending2 && round(pending2),
  })
  await page.keyboard.press('2')
  await page.keyboard.press('Space')
  await page.waitForTimeout(300)

  // 判断题：再点一次也要以点击点作为左上角
  await page.getByRole('button', { name: /判断题/ }).click()
  const p3 = at(0.6, 0.25)
  await page.mouse.click(p3.x, p3.y)
  await page.waitForTimeout(250)
  const pending3 = await page.locator('.answer-anchor.is-pending').boundingBox()
  step('判断题点击处为输入框左上角', Boolean(pending3) && near(pending3.x, p3.x) && near(pending3.y, p3.y), {
    click: round(p3),
    box: pending3 && round(pending3),
  })
  await page.keyboard.press('1')
  await page.keyboard.press('Space')
  await page.waitForTimeout(300)

  // 简答题：基准对照
  await page.getByRole('button', { name: /简答题/ }).click()
  const p4 = at(0.3, 0.65)
  await page.mouse.click(p4.x, p4.y)
  await page.waitForTimeout(300)
  const draft = await page.locator('.short-box').boundingBox()
  step('简答题点击处为输入框左上角', Boolean(draft) && near(draft.x, p4.x) && near(draft.y, p4.y), {
    click: round(p4),
    box: draft && round(draft),
  })
} catch (error) {
  report.logs.push(`exception: ${error instanceof Error ? error.message : String(error)}`)
} finally {
  await page.screenshot({ path: path.resolve('samples/create-top-left.png') })
  await browser.close()
}

report.steps.forEach((item) => console.log(`${item.ok ? 'ok' : 'FAIL'} - ${item.name} ${JSON.stringify(item)}`))
report.logs.forEach((log) => console.log('log', log))
const failed = report.steps.filter((item) => !item.ok).length
console.log(`\n${report.steps.length - failed}/${report.steps.length} passed`)
process.exit(failed || report.logs.length ? 1 : 0)
