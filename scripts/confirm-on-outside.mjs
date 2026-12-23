// 验证：编辑答案后点击框外 = 确认 + 取消选中；再点一次创建新的输入点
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
const selectedCount = () => page.locator('.answer-anchor.is-selected').count()
const pendingCount = () => page.locator('.answer-anchor.is-pending').count()
const allItems = () =>
  page.evaluate(() => (window.__store?.getState()?.session?.groups ?? []).map((group) => group.items.map((item) => item.answer)))

try {
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
  await page.setInputFiles('.dropzone input[type=file]', path.resolve('samples/sample-exam.pdf'))
  await page.waitForSelector('.pdf-canvas')
  await page.waitForTimeout(1200)
  await page.getByRole('button', { name: /单选题/ }).click()

  const layer = await page.locator('.answer-layer').first().boundingBox()
  const clickAt = async (x, y) => {
    await page.mouse.click(layer.x + layer.width * x, layer.y + layer.height * y)
    await page.waitForTimeout(250)
  }

  await clickAt(0.3, 0.25)
  await page.keyboard.press('1')
  await page.keyboard.press('Space')
  await page.waitForTimeout(300)
  step('准备 1 条答案 A', (await answers()).join(',') === 'A')

  // 点答案进入编辑 → 改值 → 点框外
  await page.locator('.answer-anchor .entry-chip').first().dblclick()
  await page.waitForTimeout(300)
  await page.keyboard.press('3')
  await page.waitForTimeout(150)
  await clickAt(0.75, 0.6)
  step('点框外一次：确认修改', (await answers()).join(',') === 'C', { answers: await answers() })
  step('点框外一次：取消选中且不新建输入点', (await selectedCount()) === 0 && (await pendingCount()) === 0, {
    selected: await selectedCount(),
    pending: await pendingCount(),
  })

  await clickAt(0.75, 0.6)
  step('再点一次：创建新的输入点', (await pendingCount()) === 1)
  await page.keyboard.press('2')
  await page.keyboard.press('Space')
  await page.waitForTimeout(300)
  step('新输入点可正常确认', (await answers()).join(',') === 'C,B', { answers: await answers() })

  // 未修改直接点框外：只取消选中
  await page.locator('.answer-anchor .entry-chip').nth(1).dblclick()
  await page.waitForTimeout(300)
  await clickAt(0.15, 0.75)
  step(
    '未修改点框外只取消选中',
    (await selectedCount()) === 0 && (await pendingCount()) === 0 && (await answers()).join(',') === 'C,B',
  )

  // 非简答题编辑态不显示「完成」按钮，空格确认
  await page.locator('.answer-anchor .entry-chip').first().dblclick()
  await page.waitForTimeout(300)
  await page.keyboard.press('4')
  await page.waitForTimeout(150)
  step(
    '选择题编辑态不显示「完成」按钮',
    (await page.locator('.answer-anchor .entry-done').count()) === 0 &&
      (await page.locator('.short-complete-btn').count()) === 0,
  )
  await page.keyboard.press('Space')
  await page.waitForTimeout(300)
  step('空格可确认修改', (await answers())[0] === 'D', { answers: await answers() })

  // 未确认时切换组：自动确认
  await page.locator('.answer-anchor .entry-chip').first().dblclick()
  await page.waitForTimeout(300)
  await page.keyboard.press('2')
  await page.waitForTimeout(150)
  await page.getByRole('button', { name: /判断题/ }).click()
  await page.waitForTimeout(300)
  step('切换组前自动确认未确认的修改', JSON.stringify(await allItems()) === JSON.stringify([['D', 'B'], []]), {
    allItems: await allItems(),
  })

  // 简答题：编辑中点框外
  await page.getByRole('button', { name: /简答题/ }).click()
  await clickAt(0.3, 0.55)
  await page.locator('.short-editor').fill('简答内容一')
  await page.locator('.short-complete-btn').click()
  await page.waitForTimeout(400)
  const short = page.locator('.short-result').first()
  await short.click()
  await page.waitForTimeout(200)
  await short.dblclick()
  await page.waitForTimeout(250)
  await page.locator('.short-editor').fill('简答内容二')
  await page.waitForTimeout(150)
  step('简答题编辑态显示「完成」按钮', await page.locator('.short-complete-btn').isVisible())
  await clickAt(0.8, 0.4)
  const shortAnswer = await page.locator('.short-result .short-answer-text').innerText()
  step(
    '简答编辑中点框外：确认并取消选中',
    shortAnswer === '简答内容二' && (await page.locator('.short-result.is-selected').count()) === 0,
    { shortAnswer },
  )
  step('点框外不会残留简答编辑框', (await page.locator('.short-box').count()) === 0)
} catch (error) {
  step('异常', false, { error: error.message })
} finally {
  await fs.writeFile('samples/confirm-on-outside.json', JSON.stringify(report, null, 2))
  await browser.close()
}
