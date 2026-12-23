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

const url = process.env.APP_URL ?? 'http://localhost:5173/'
const sample = path.resolve('samples/sample-exam.pdf')
const outDir = 'samples'
const report = { steps: [], logs: [] }
const step = (name, ok, extra = {}) => report.steps.push({ name, ok, ...extra })

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
const page = await context.newPage()
page.on('console', (message) => {
  if (message.type() === 'error') report.logs.push(`error: ${message.text()}`)
})
page.on('response', async (response) => {
  if (response.status() >= 400) report.logs.push(`http ${response.status()} ${response.url()}`)
})
page.on('response', (response) => {
  if (response.status() >= 400) {
    report.logs.push(`http ${response.status()} ${response.url()}`)
    console.log('HTTP', response.status(), response.url())
  }
})
page.on('requestfailed', (request) => {
  report.logs.push(`requestfailed ${request.url()} ${request.failure()?.errorText ?? ''}`)
  console.log('FAILED', request.url(), request.failure()?.errorText ?? '')
})
page.on('pageerror', (error) => report.logs.push(`pageerror: ${error.message}`))

const rows = () => page.locator('.table-row').count()
const answers = () => page.locator('.table-row .answer-text').allInnerTexts()
const numbers = () =>
  page.locator('.table-row .col-no').evaluateAll((nodes) => nodes.map((node) => node.lastChild?.textContent?.trim() ?? ''))
let layerBox = null

const clickAt = async (x, y) => {
  layerBox = layerBox ?? (await page.locator('.answer-layer').first().boundingBox())
  if (!layerBox) throw new Error('找不到作答层')
  await page.mouse.click(layerBox.x + layerBox.width * x, layerBox.y + layerBox.height * y)
  await page.waitForTimeout(220)
}

const typeAnswer = async (...keys) => {
  for (const key of keys) await page.keyboard.press(key)
  await page.keyboard.press('Space')
  await page.waitForTimeout(300)
}

const openSample = async () => {
  await page.setInputFiles('.dropzone input[type=file]', sample)
  await page.waitForSelector('.pdf-canvas', { timeout: 20000 })
  await page.waitForTimeout(1200)
  layerBox = null
}

try {
  await page.goto(url, { waitUntil: 'networkidle' })
  await page.screenshot({ path: path.join(outDir, 'shot-1-open.png') })
  step('打开首页', await page.locator('.open-card h1').isVisible())

  await openSample()
  step('PDF 渲染', (await page.locator('.pdf-page').count()) >= 2, { pages: await page.locator('.pdf-page').count() })

  await page.getByRole('button', { name: /单选题/ }).click()
  await clickAt(0.32, 0.235)
  await page.keyboard.press('1')
  await page.screenshot({ path: path.join(outDir, 'shot-3-pending.png') })
  await page.keyboard.press('Space')
  await page.waitForTimeout(300)
  step('数字键作答 + 空格确认', (await rows()) === 1, {
    anchors: await page.locator('.answer-anchor .entry-answer').allInnerTexts(),
    badges: await page.locator('.answer-badge').allInnerTexts(),
  })

  await clickAt(0.32, 0.33)
  const pendingShown = (await page.locator('.answer-anchor.is-pending').count()) === 1
  await clickAt(0.32, 0.42)
  step('空输入点点击别处即丢弃', pendingShown && (await page.locator('.answer-anchor.is-pending').count()) === 0, {
    rows: await rows(),
  })

  await clickAt(0.32, 0.33)
  await typeAnswer('2')
  step('第二题自动编号', (await numbers()).join(',') === '1.1,1.2', { numbers: await numbers() })

  await page.getByRole('button', { name: /多选题/ }).click()
  await clickAt(0.32, 0.47)
  await typeAnswer('1', '2', '2')
  step('多选题追加且去重', (await answers()).at(-1) === 'AB', { answers: await answers() })

  await page.getByRole('button', { name: /判断题/ }).click()
  await clickAt(0.32, 0.63)
  await typeAnswer('1')
  step('判断题 1 → Y', (await answers()).at(-1) === 'Y')

  await page.getByRole('button', { name: /排序题/ }).click()
  await clickAt(0.32, 0.78)
  await typeAnswer('3', '1', '2', '4')
  step('排序题输入 3124', (await answers()).at(-1) === '3124')

  await clickAt(0.32, 0.87)
  await typeAnswer('1', '1')
  step(
    '排序题重复数字被拦截且不残留',
    (await answers()).at(-1) === '3124' &&
      (await page.locator('.answer-anchor .entry-answer').allInnerTexts()).every((text) => text !== '11'),
    { toast: await page.locator('.toast').innerText().catch(() => '') },
  )

  await page.locator('.table-row').first().dblclick()
  await page.locator('.cell-editor').fill('C')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(300)
  step('表格编辑同步到页面', (await answers())[0] === 'C' && (await page.locator('.answer-anchor .entry-answer').first().innerText()) === 'C')

  await page.locator('.table-row').first().hover()
  const slot = page.locator('.insert-slot').nth(1)
  await slot.hover()
  await slot.locator('.insert-btn').click()
  await page.waitForTimeout(300)
  step('插入行并顺移编号', (await numbers()).join(',') === '1.1,1.2,1.3,2.1,3.1,4.1', { numbers: await numbers() })

  await clickAt(0.55, 0.33)
  step('点击定位未定位行', (await page.locator('.table-row .status-chip.is-located').count()) === (await rows()), {
    status: await page.locator('.table-row .status-chip').allInnerTexts(),
  })

  await page.locator('.table-row').first().click()
  await page.waitForTimeout(500)
  step('表格点击跳转并高亮', (await page.locator('.answer-anchor.is-flash, .short-result.is-flash').count()) >= 1)

  const before = await rows()
  await page.locator('.table-row').first().click()
  await page.keyboard.press('Delete')
  await page.waitForTimeout(300)
  step('Delete 删除并补位', (await rows()) === before - 1 && (await numbers())[0] === '1.1', { numbers: await numbers() })
  await page.screenshot({ path: path.join(outDir, 'shot-4-table.png') })

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出 MD' }).click()
  const download = await downloadPromise
  const mdPath = path.join(outDir, 'exported.md')
  await download.saveAs(mdPath)
  const md = await fs.readFile(mdPath, 'utf8')
  step('导出 Markdown', md.includes('## 单选题（1）') && md.includes('1.1'))

  await page.reload({ waitUntil: 'networkidle' })
  await openSample()
  step('刷新后恢复会话', (await rows()) === before - 1, { rows: await rows() })
  await page.screenshot({ path: path.join(outDir, 'shot-5-reload.png') })
} catch (error) {
  step('异常', false, { error: error.message })
} finally {
  await fs.writeFile(path.join(outDir, 'smoke-report.json'), JSON.stringify(report, null, 2))
  await browser.close()
}
