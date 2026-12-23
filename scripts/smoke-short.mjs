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
page.on('console', (message) => {
  if (message.type() === 'error') report.logs.push(`error: ${message.text()}`)
})

try {
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
  await page.setInputFiles('.dropzone input[type=file]', path.resolve('samples/sample-exam.pdf'))
  await page.waitForSelector('.pdf-canvas')
  await page.waitForTimeout(1200)
  await page.getByRole('button', { name: /简答题/ }).click()
  await page.waitForTimeout(150)

  const box = await page.locator('.answer-layer').first().boundingBox()
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.62)
  await page.waitForTimeout(300)
  step('点击生成简答框', (await page.locator('.short-box .short-editor').count()) === 1)

  await page.locator('.short-editor').fill('第一次握手：客户端发送 SYN。')
  await page.locator('.short-editor').press('End')
  await page.locator('.short-editor').press('Enter')
  await page.locator('.short-editor').pressSequentially('第二次握手：服务端返回 SYN+ACK。')
  step('Enter 换行不提交', (await page.locator('.short-editor').inputValue()).includes('\n'), {
    value: await page.locator('.short-editor').inputValue(),
  })
  await page.locator('.short-complete-btn').click()
  await page.waitForTimeout(400)
  step('完成按钮确认 + 角标', (await page.locator('.short-result .answer-badge').innerText()) === '1.1')

  await page.locator('.short-result').click()
  await page.waitForTimeout(200)
  const start = await page.locator('.short-result').boundingBox()
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
  await page.mouse.down()
  await page.mouse.move(start.x + start.width / 2 - 60, start.y + start.height / 2, { steps: 10 })
  await page.mouse.move(start.x + start.width / 2 - 60, start.y + start.height / 2 + 30, { steps: 10 })
  await page.mouse.up()
  await page.waitForTimeout(300)
  const moved = await page.locator('.short-result').boundingBox()
  step('选中后拖拽移动', Math.abs(moved.x - start.x) > 20 && Math.abs(moved.y - start.y) > 10, {
    from: { x: Math.round(start.x), y: Math.round(start.y) },
    to: { x: Math.round(moved.x), y: Math.round(moved.y) },
  })

  await page.locator('.short-result').dblclick()
  await page.waitForTimeout(300)
  step('双击进入编辑', (await page.locator('.short-box .short-editor').count()) === 1)
  await page.locator('.short-editor').fill('三次握手：SYN → SYN+ACK → ACK。')
  await page.locator('.short-complete-btn').click()
  await page.waitForTimeout(400)
  step('编辑结果同步表格', (await page.locator('.table-row .answer-text').innerText()).includes('SYN → SYN+ACK → ACK'))
  await page.screenshot({ path: 'samples/shot-6-short.png' })
} catch (error) {
  step('异常', false, { error: error.message })
} finally {
  await fs.writeFile('samples/smoke-short-report.json', JSON.stringify(report, null, 2))
  await browser.close()
}
