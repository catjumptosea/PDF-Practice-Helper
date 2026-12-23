// 验证：点击页面上的答案，侧边栏对应单元格高亮并滚动可见；点击空白取消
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

const selected = () =>
  page.evaluate(() => {
    const row = document.querySelector('.table-row.is-selected')
    const section = document.querySelector('.table-section')
    if (!row || !section) return null
    const rowRect = row.getBoundingClientRect()
    const sectionRect = section.getBoundingClientRect()
    return {
      answer: row.querySelector('.answer-text')?.textContent ?? '',
      visible: rowRect.top >= sectionRect.top && rowRect.bottom <= sectionRect.bottom,
      top: Math.round(rowRect.top),
    }
  })

try {
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
  await page.setInputFiles('.dropzone input[type=file]', path.resolve('samples/sample-exam.pdf'))
  await page.waitForSelector('.pdf-canvas')
  await page.waitForTimeout(1200)

  await page.getByRole('button', { name: /单选题/ }).click()
  const layer = await page.locator('.answer-layer').first().boundingBox()
  const answers = ['A', 'B', 'C', 'D', 'A', 'B']
  for (const [index, key] of answers.entries()) {
    await page.mouse.click(layer.x + layer.width * 0.32, layer.y + layer.height * (0.12 + index * 0.075))
    await page.waitForTimeout(110)
    await page.keyboard.press(['1', '2', '3', '4', '1', '2'][index])
    await page.keyboard.press('Space')
    await page.waitForTimeout(220)
  }
  step('准备 6 行数据', (await page.locator('.table-row').count()) === 6)

  // 点击第 5 个答案
  const fifth = page.locator('.answer-anchor .entry-chip').nth(4)
  await page.evaluate(() => {
    document.querySelector('.table-section').scrollTop = 0
  })
  await page.waitForTimeout(150)
  await fifth.click()
  await page.waitForTimeout(600)
  const afterFifth = await selected()
  step('点击页面答案 → 表格对应行高亮', afterFifth?.answer === 'A', { afterFifth })
  step('高亮行自动滚动到可见区域', Boolean(afterFifth?.visible), { afterFifth })

  // 点击另一个答案，高亮应转移
  await page.locator('.answer-anchor .entry-chip').nth(1).click()
  await page.waitForTimeout(400)
  const afterSecond = await selected()
  step('切换点击 → 高亮转移到新行', afterSecond?.answer === 'B' && afterSecond?.visible, { afterSecond })

  // 点击空白取消
  await page.mouse.click(layer.x + layer.width * 0.85, layer.y + layer.height * 0.7)
  await page.waitForTimeout(300)
  step('点击空白 → 两侧同时取消高亮', (await selected()) === null && (await page.locator('.answer-anchor.is-selected').count()) === 0, {
    selected: await selected(),
    anchorsSelected: await page.locator('.answer-anchor.is-selected').count(),
    pending: await page.locator('.answer-anchor.is-pending').count(),
  })
} catch (error) {
  step('异常', false, { error: error.message })
} finally {
  await fs.writeFile('samples/page-to-table-link.json', JSON.stringify(report, null, 2))
  await browser.close()
}
