// 验证：点击「按位置整理」后，组内答案按页面位置（上到下、左到右）重排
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

const answers = () => page.locator('.table-row .answer-text').allInnerTexts()
const numbers = () =>
  page.locator('.table-row .col-no').evaluateAll((nodes) => nodes.map((node) => node.lastChild?.textContent?.trim() ?? ''))

try {
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
  await page.setInputFiles('.dropzone input[type=file]', path.resolve('samples/sample-exam.pdf'))
  await page.waitForSelector('.pdf-canvas')
  await page.waitForTimeout(1200)
  await page.getByRole('button', { name: /单选题/ }).click()

  const layer = await page.locator('.answer-layer').first().boundingBox()
  const put = async (x, y, key) => {
    await page.mouse.click(layer.x + layer.width * x, layer.y + layer.height * y)
    await page.waitForTimeout(110)
    await page.keyboard.press(key)
    await page.keyboard.press('Space')
    await page.waitForTimeout(220)
  }

  // 乱序作答：先右下，再左上，再右上，再下方
  await put(0.6, 0.6, '3')
  await put(0.15, 0.2, '1')
  await put(0.6, 0.21, '2')
  await put(0.3, 0.8, '4')
  step('乱序作答', (await answers()).join(',') === 'C,A,B,D', { answers: await answers() })

  const beforeAnchors = await page.locator('.answer-anchor .entry-answer').allInnerTexts()
  await page.getByRole('button', { name: /按位置整理/ }).click()
  await page.waitForTimeout(400)

  step('整理后按上到下、左到右排序', (await answers()).join(',') === 'A,B,C,D', { answers: await answers() })
  step('项号连续重排', (await numbers()).join(',') === '1.1,1.2,1.3,1.4', { numbers: await numbers() })
  step('页面角标同步更新', JSON.stringify(beforeAnchors) !== JSON.stringify(await page.locator('.answer-anchor .entry-answer').allInnerTexts()), {
    anchors: await page.locator('.answer-anchor .entry-answer').allInnerTexts(),
  })

  // 再点一次：顺序不变且给出提示
  await page.getByRole('button', { name: /按位置整理/ }).click()
  await page.waitForTimeout(300)
  step('重复点击不改变顺序', (await answers()).join(',') === 'A,B,C,D', {
    toast: await page.locator('.toast').innerText().catch(() => ''),
  })

  // 插入一个未定位行，整理时保留在末尾
  await page.locator('.table-row').first().hover()
  const slot = page.locator('.insert-slot').nth(1)
  await slot.hover()
  await slot.locator('.insert-btn').click()
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: /按位置整理/ }).click()
  await page.waitForTimeout(300)
  const lastRowStatus = await page.locator('.table-row').last().locator('.status-chip').innerText()
  step('未定位行整理后仍在末尾', lastRowStatus === '未定位' && (await answers()).join(',') === 'A,B,C,D')
} catch (error) {
  step('异常', false, { error: error.message })
} finally {
  await fs.writeFile('samples/sort-by-position.json', JSON.stringify(report, null, 2))
  await browser.close()
}
