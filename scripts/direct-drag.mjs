// 验证：未选中的答案框按住即可拖动；拖动不会误建输入点；双击仍可编辑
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

const dragBy = async (locator, dx, dy) => {
  const box = await locator.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + dx / 2, box.y + box.height / 2 + dy / 2, { steps: 8 })
  await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 8 })
  await page.mouse.up()
  await page.waitForTimeout(350)
}

try {
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
  await page.setInputFiles('.dropzone input[type=file]', path.resolve('samples/sample-exam.pdf'))
  await page.waitForSelector('.pdf-canvas')
  await page.waitForTimeout(1200)

  // 单选：不选中直接拖
  await page.getByRole('button', { name: /单选题/ }).click()
  const layerBox = await page.locator('.answer-layer').first().boundingBox()
  await page.mouse.click(layerBox.x + layerBox.width * 0.32, layerBox.y + layerBox.height * 0.25)
  await page.waitForTimeout(150)
  await page.keyboard.press('1')
  await page.keyboard.press('Space')
  await page.waitForTimeout(350)

  await page.mouse.click(layerBox.x + layerBox.width * 0.75, layerBox.y + layerBox.height * 0.75)
  await page.mouse.click(layerBox.x + layerBox.width * 0.75, layerBox.y + layerBox.height * 0.75)
  await page.waitForTimeout(200)
  const deselected = (await page.locator('.answer-anchor.is-selected').count()) === 0

  const anchor = page.locator('.answer-anchor .entry-chip').first()
  const before = await anchor.boundingBox()
  await dragBy(anchor, 40, 60)
  const after = await anchor.boundingBox()
  step('未选中时按住即可拖动', deselected && Math.abs(after.x - before.x) > 20 && Math.abs(after.y - before.y) > 20, {
    before: { x: Math.round(before.x), y: Math.round(before.y) },
    after: { x: Math.round(after.x), y: Math.round(after.y) },
    deselectedBeforeDrag: deselected,
  })
  step('拖动后不误建输入点', (await page.locator('.answer-anchor.is-pending').count()) === 0 && (await page.locator('.table-row').count()) === 1)

  // 简答：拖边框和手柄
  await page.getByRole('button', { name: /简答题/ }).click()
  const layer2 = await page.locator('.answer-layer').first().boundingBox()
  await page.mouse.click(layer2.x + layer2.width * 0.3, layer2.y + layer2.height * 0.6)
  await page.waitForTimeout(300)
  await page.locator('.short-editor').fill('简答内容')
  await page.locator('.short-complete-btn').click()
  await page.waitForTimeout(400)

  await page.mouse.click(layer2.x + layer2.width * 0.85, layer2.y + layer2.height * 0.2)
  await page.waitForTimeout(200)
  const short = page.locator('.short-result').first()
  const shortBefore = await short.boundingBox()
  await dragBy(short, -50, -40)
  const shortAfter = await short.boundingBox()
  step(
    '简答框未选中时按住即可拖动',
    Math.abs(shortAfter.x - shortBefore.x) > 20 && Math.abs(shortAfter.y - shortBefore.y) > 15,
    {
      from: { x: Math.round(shortBefore.x), y: Math.round(shortBefore.y) },
      to: { x: Math.round(shortAfter.x), y: Math.round(shortAfter.y) },
    },
  )

  await short.dblclick()
  await page.waitForTimeout(250)
  step('双击仍进入编辑', (await page.locator('.short-box .short-editor').count()) === 1)
} catch (error) {
  step('异常', false, { error: error.message })
} finally {
  await fs.writeFile('samples/direct-drag.json', JSON.stringify(report, null, 2))
  await browser.close()
}
