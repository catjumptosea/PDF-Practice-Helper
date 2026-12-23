// 验证：单击选中后输入覆盖原答案；双击编辑的多选可追加字母（重复拦截）、排序可追加数字（提交时校验）；选择题无「完成」按钮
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
page.on('console', (message) => {
  if (message.type() === 'error') report.logs.push(`error: ${message.text()}`)
})
page.on('pageerror', (error) => report.logs.push(`pageerror: ${error.message}`))

let layer
const setLayerPage = async (pageNumber) => {
  await page.locator(`.pdf-page[data-page="${pageNumber}"]`).scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  layer = await page.locator(`.pdf-page[data-page="${pageNumber}"] .answer-layer`).boundingBox()
}
const clickAt = async (x, y) => {
  await page.mouse.click(layer.x + layer.width * x, layer.y + layer.height * y)
  await page.waitForTimeout(220)
}
const key = async (...keys) => {
  for (const k of keys) await page.keyboard.press(k)
  await page.waitForTimeout(180)
}
const openGroup = async (name) => {
  await page.getByRole('button', { name: new RegExp(name) }).click()
  await page.waitForTimeout(200)
}

const currentGroupAnswers = () =>
  page.evaluate(() => {
    const state = window.__store.getState()
    const group = state.session.groups.find((candidate) => candidate.id === state.session.currentGroupId)
    return (group?.items ?? []).map((item) => item.answer)
  })

const chip = async () => {
  const state = await page.evaluate(() => {
    const store = window.__store.getState()
    const id = store.activeItemId
    if (id) {
      const group = store.session.groups.find((candidate) => candidate.items.some((item) => item.id === id))
      return { itemId: id, groupId: group?.id ?? null }
    }
    return { itemId: null, groupId: store.session.currentGroupId }
  })
  if (state.itemId) {
    const ownPage = await page
      .locator(`[data-item-id="${state.itemId}"]`)
      .first()
      .evaluate((node) => node.closest('.pdf-page')?.getAttribute('data-page'))
    return page.locator(`.pdf-page[data-page="${ownPage}"] [data-item-id="${state.itemId}"] .entry-chip`).first()
  }
  return page.locator(`.answer-anchor-body[data-group-id="${state.groupId}"] .entry-chip`).first()
}
const chipText = async () => (await (await chip()).innerText()).trim()
const replacingCount = async () => (await chip()).evaluate((node) => (node.classList.contains('is-replacing') ? 1 : 0))
const toastText = async () =>
  (await page.locator('.toast').count()) ? (await page.locator('.toast').first().innerText()).trim() : ''

try {
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
  await page.setInputFiles('.dropzone input[type=file]', path.resolve('samples/sample-exam.pdf'))
  await page.waitForSelector('.pdf-canvas')
  await page.waitForTimeout(1200)
  await setLayerPage(1)

  // 单选题：单击只选中，双击进入编辑
  await openGroup('单选题')
  await clickAt(0.3, 0.2)
  await key('1', 'Space')
  await (await chip()).click()
  await page.waitForTimeout(600)
  await key('3')
  step('单选题单击后按键不进入编辑', (await chipText()).trim() === 'A' && (await currentGroupAnswers())[0] === 'A', {
    text: await chipText(),
  })
  await (await chip()).dblclick()
  await page.waitForTimeout(200)
  step('单选题双击进入编辑', (await replacingCount()) === 1)
  await key('4', 'Space')
  step('单选题编辑后答案更新', (await currentGroupAnswers())[0] === 'D', { answers: await currentGroupAnswers() })

  // 多选题：单击只选中，双击进入编辑（替换输入，重复字母拦截）
  await openGroup('多选题')
  await clickAt(0.3, 0.42)
  await key('1', '2', 'Space')
  step('多选题准备 AB', (await currentGroupAnswers())[0] === 'AB', { answers: await currentGroupAnswers() })
  await (await chip()).click()
  await page.waitForTimeout(600)
  await key('3')
  step('多选题单击后按键不进入编辑', (await chipText()).trim() === 'AB', { text: await chipText() })
  await (await chip()).dblclick()
  await page.waitForTimeout(200)
  step('多选题双击进入编辑', (await replacingCount()) === 1)
  await key('3')
  step('多选题双击后输入替换', (await chipText()).trim() === 'C', { text: await chipText() })
  await key('1')
  await page.waitForTimeout(500)
  step('多选题编辑中可继续追加字母', (await chipText()).trim() === 'CA', { text: await chipText() })
  await key('1')
  step('多选题重复字母被拦截并提示', (await toastText()).includes('已选择'), { toast: await toastText() })
  step('多选题重复输入不改变内容', (await chipText()).trim() === 'CA', { text: await chipText() })
  await key('Space')
  step('多选题编辑结果已保存', (await currentGroupAnswers())[0] === 'CA', { answers: await currentGroupAnswers() })

  // 真实鼠标：两次按下之间约 180ms 的“慢双击”也应进入编辑
  const body = await (await chip()).boundingBox()
  await page.mouse.click(body.x + body.width / 2, body.y + body.height / 2)
  await page.waitForTimeout(180)
  await page.mouse.click(body.x + body.width / 2, body.y + body.height / 2)
  await page.waitForTimeout(700)
  step('真实鼠标双击后进入编辑', (await replacingCount()) === 1)
  step('真实鼠标双击后答案为原值', (await chipText()).trim() === 'CA', { text: await chipText() })

  // 排序题：单击只选中，双击进入编辑，重复数字提交时校验
  await openGroup('排序题')
  await setLayerPage(2)
  await clickAt(0.3, 0.68)
  await key('3', '1', '2', '4', 'Space')
  step('排序题准备 3124', (await currentGroupAnswers())[0] === '3124', { answers: await currentGroupAnswers() })
  await (await chip()).click()
  await page.waitForTimeout(600)
  await key('2')
  step('排序题单击后按键不进入编辑', (await chipText()).trim() === '3124', { text: await chipText() })
  await (await chip()).dblclick()
  await page.waitForTimeout(200)
  await key('2')
  step('排序题双击后输入替换', (await chipText()).trim() === '2', { text: await chipText() })
  await key('1', '3')
  step('排序题编辑中可继续追加数字', (await chipText()).trim() === '213', { text: await chipText() })
  await key('2')
  step('排序题重复数字可继续输入', (await chipText()).trim() === '2132', { text: await chipText() })
  await key('Space')
  step('排序题提交重复数字时提示', (await toastText()).includes('不能重复'), { toast: await toastText() })
  step('排序题重复数字不会被保存', !(await currentGroupAnswers())[0], { answers: await currentGroupAnswers() })
} finally {
  await fs.writeFile('samples/edit-override.json', JSON.stringify(report, null, 2))
  await browser.close()
}

for (const item of report.steps) console.log(`${item.ok ? 'ok' : 'FAIL'} - ${item.name}`)
if (report.logs.length) console.log('logs:', report.logs.join('\n'))
process.exitCode = report.steps.every((item) => item.ok) && report.logs.length === 0 ? 0 : 1
