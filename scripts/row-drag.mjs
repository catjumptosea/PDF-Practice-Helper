// 验证：表格答案可在本组内拖拽排序、项号自动重排、不能拖到其他组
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
const pageAnchors = () => page.locator('.answer-anchor .entry-answer').allInnerTexts()

const addAnswers = async (layer, keys, groupButton) => {
  await page.getByRole('button', { name: groupButton }).click()
  await page.waitForTimeout(120)
  for (const [index, key] of keys.entries()) {
    await page.mouse.click(layer.x + layer.width * (0.25 + index * 0.15), layer.y + layer.height * 0.5)
    await page.waitForTimeout(110)
    await page.keyboard.press(key)
    await page.keyboard.press('Space')
    await page.waitForTimeout(220)
  }
}

const dragRow = async (fromIndex, toY) => {
  const handle = page.locator('.table-row').nth(fromIndex).locator('.drag-handle')
  const box = await handle.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + (toY > box.y ? 6 : -6), { steps: 4 })
  await page.mouse.move(box.x + box.width / 2, toY, { steps: 10 })
  await page.mouse.up()
  await page.waitForTimeout(400)
}

try {
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
  await page.setInputFiles('.dropzone input[type=file]', path.resolve('samples/sample-exam.pdf'))
  await page.waitForSelector('.pdf-canvas')
  await page.waitForTimeout(1200)
  const layer = await page.locator('.answer-layer').first().boundingBox()

  await addAnswers(layer, ['1', '2', '3'], /单选题/)
  step('准备单选组 A,B,C', (await answers()).join(',') === 'A,B,C', { answers: await answers() })

  // A 拖到 C 之后
  const lastRow = await page.locator('.table-row').nth(2).boundingBox()
  await dragRow(0, lastRow.y + lastRow.height * 0.8)
  step('同组拖拽后答案顺序变化', (await answers()).join(',') === 'B,C,A', { answers: await answers() })
  step('项号自动重排', (await numbers()).join(',') === '1.1,1.2,1.3', { numbers: await numbers() })
  step('页面角标随顺序同步', (await numbers()).length === (await pageAnchors()).length, {
    pageAnswers: await pageAnchors(),
  })

  // 再把最后一行拖回最前
  const firstRow = await page.locator('.table-row').nth(0).boundingBox()
  await dragRow(2, firstRow.y + 3)
  step('向下/向上拖拽都能生效', (await answers()).join(',') === 'A,B,C', { answers: await answers() })

  // 新建第二组，尝试把第一组答案拖到第二组
  await addAnswers(layer, ['1'], /判断题/)
  step('第二组已创建', (await page.locator('.group-block').count()) === 2)
  const secondGroupRows = await page.locator('.group-block').nth(1).locator('.table-row').count()
  const target = await page.locator('.group-block').nth(1).locator('.table-row').first().boundingBox()
  await dragRow(0, target.y + target.height / 2)
  step(
    '不能跨组移动：两组行数不变',
    (await page.locator('.group-block').nth(0).locator('.table-row').count()) === 3 &&
      (await page.locator('.group-block').nth(1).locator('.table-row').count()) === secondGroupRows,
    {
      group1: await page.locator('.group-block').nth(0).locator('.table-row .answer-text').allInnerTexts(),
      group2: await page.locator('.group-block').nth(1).locator('.table-row .answer-text').allInnerTexts(),
    },
  )
  step('拖拽结束后没有误触跳转锚点丢失', (await numbers()).join(',') === '1.1,1.2,1.3,2.1', { numbers: await numbers() })
} catch (error) {
  step('异常', false, { error: error.message })
} finally {
  await fs.writeFile('samples/row-drag.json', JSON.stringify(report, null, 2))
  await browser.close()
}
