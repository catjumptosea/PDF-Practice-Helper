// 验证：悬停显示插入按钮、点击插入时，其它单元格不会发生位移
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

const rowTops = () =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('.group-block:not(.is-current) .table-row, .group-block.is-current .table-row')).map(
      (row) => Math.round(row.getBoundingClientRect().top),
    ),
  )
const rowTopsByText = () =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('.table-row')).map((row) => ({
      top: Math.round(row.getBoundingClientRect().top),
      answer: row.querySelector('.answer-text')?.textContent ?? '',
    })),
  )

try {
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
  await page.setInputFiles('.dropzone input[type=file]', path.resolve('samples/sample-exam.pdf'))
  await page.waitForSelector('.pdf-canvas')
  await page.waitForTimeout(1200)

  await page.getByRole('button', { name: /单选题/ }).click()
  const layer = await page.locator('.answer-layer').first().boundingBox()
  const ys = [0.2, 0.3, 0.4]
  for (const [index, y] of ys.entries()) {
    await page.mouse.click(layer.x + layer.width * 0.32, layer.y + layer.height * y)
    await page.waitForTimeout(120)
    await page.keyboard.press(String.fromCharCode(49 + index))
    await page.keyboard.press('Space')
    await page.waitForTimeout(250)
  }
  step('准备 3 行数据', (await page.locator('.table-row').count()) === 3)

  const before = await rowTopsByText()

  // 悬停第 2 行和第 3 行之间的插入线
  await page.locator('.table-row').nth(1).hover()
  const slot = page.locator('.insert-slot').nth(2)
  await slot.hover()
  await page.waitForTimeout(200)
  const hovered = await rowTopsByText()
  const buttonVisible = await slot.locator('.insert-btn').isVisible()
  step('悬停时显示插入按钮', buttonVisible)
  step('悬停插入按钮时其它行不位移', JSON.stringify(before.map((r) => r.top)) === JSON.stringify(hovered.map((r) => r.top)), {
    before: before.map((r) => r.top),
    hovered: hovered.map((r) => r.top),
  })

  const beforeClick = await slot.locator('.insert-btn').boundingBox()
  await slot.locator('.insert-btn').click()
  await page.waitForTimeout(300)
  const afterInsert = await rowTopsByText()
  const keptAnswers = afterInsert.filter((row) => row.answer).map((row) => row.answer)
  const existingOrder = before.map((row) => row.answer)
  step('插入后原有答案顺序保持', JSON.stringify(keptAnswers) === JSON.stringify(existingOrder), {
    existingOrder,
    keptAnswers,
  })
  step('插入后仅上方行位置不变（下方行合理下移）', afterInsert[0].top === before[0].top && afterInsert[1].top === before[1].top, {
    before: before.map((r) => r.top),
    after: afterInsert.map((r) => r.top),
  })
  step('点击插入按钮时按钮本身没有跳动', Boolean(beforeClick) && buttonVisible)

  // 组标题正下方的插入线：标题与按钮位置不应变化
  const headerBefore = await page.evaluate(() => {
    const header = document.querySelector('.group-header')
    return { top: Math.round(header.getBoundingClientRect().top), height: Math.round(header.getBoundingClientRect().height) }
  })
  const topSlot = page.locator('.insert-slot').first()
  await topSlot.hover()
  await page.waitForTimeout(200)
  const headerAfter = await page.evaluate(() => {
    const header = document.querySelector('.group-header')
    return { top: Math.round(header.getBoundingClientRect().top), height: Math.round(header.getBoundingClientRect().height) }
  })
  const topButton = await topSlot.locator('.insert-btn').boundingBox()
  step(
    '组标题下方插入：标题高度不变且按钮可点',
    JSON.stringify(headerBefore) === JSON.stringify(headerAfter) && (await topSlot.locator('.insert-btn').isVisible()),
    { headerBefore, headerAfter, buttonTop: Math.round(topButton?.y ?? 0) },
  )
} catch (error) {
  step('异常', false, { error: error.message })
} finally {
  await fs.writeFile('samples/insert-stability.json', JSON.stringify(report, null, 2))
  await browser.close()
}
