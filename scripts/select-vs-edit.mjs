// 验证：所有题型单击只选中不进入编辑（按键不改变答案）；双击进入编辑后才能输入；编辑中按空格确认、点框外取消选中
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
const state = () =>
  page.evaluate(() => ({
    active: window.__store.getState().activeItemId,
    editing: window.__store.getState().editingItemId2,
  }))
const item = (answer) => page.locator(`[data-item-id]`).filter({ hasText: answer }).first()
const shortItem = () => page.locator('.short-result').first()
const shortEditor = () => page.locator('.short-editor').first()

try {
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
  await page.setInputFiles('.dropzone input[type=file]', path.resolve('samples/sample-exam.pdf'))
  await page.waitForSelector('.pdf-canvas')
  await page.waitForTimeout(1200)
  await setLayerPage(1)

  // 单选题
  await openGroup('单选题')
  await clickAt(0.3, 0.2)
  await key('1', 'Space')
  await item('A').click()
  await page.waitForTimeout(600)
  const singleSelected = await state()
  step('单选题单击后选中', singleSelected.active !== null && singleSelected.editing === null, singleSelected)
  await key('3')
  step('单选题单击后按键不进入编辑', (await currentGroupAnswers())[0] === 'A', { answers: await currentGroupAnswers() })
  await item('A').dblclick()
  await page.waitForTimeout(200)
  step('单选题双击进入编辑', (await state()).editing !== null)
  await key('3', 'Space')
  step('单选题编辑后答案更新', (await currentGroupAnswers())[0] === 'C', { answers: await currentGroupAnswers() })

  // 判断题
  await openGroup('判断题')
  await clickAt(0.3, 0.55)
  await key('1', 'Space')
  await item('Y').click()
  await page.waitForTimeout(600)
  await key('N')
  step('判断题单击后按键不进入编辑', (await currentGroupAnswers())[0] === 'Y', { answers: await currentGroupAnswers() })
  await item('Y').dblclick()
  await page.waitForTimeout(200)
  await key('2', 'Space')
  step('判断题双击编辑后答案更新', (await currentGroupAnswers())[0] === 'N', { answers: await currentGroupAnswers() })

  // 多选题
  await openGroup('多选题')
  await clickAt(0.3, 0.42)
  await key('1', '2', 'Space')
  await item('AB').click()
  await page.waitForTimeout(600)
  await key('3')
  step('多选题单击后按键不进入编辑', (await currentGroupAnswers())[0] === 'AB', { answers: await currentGroupAnswers() })
  await item('AB').dblclick()
  await page.waitForTimeout(200)
  await key('3', 'Space')
  step('多选题双击编辑后输入替换', (await currentGroupAnswers())[0] === 'C', {
    answers: await currentGroupAnswers(),
  })

  // 排序题
  await openGroup('排序题')
  await setLayerPage(2)
  await clickAt(0.3, 0.68)
  await key('3', '1', '2', '4', 'Space')
  await item('3124').click()
  await page.waitForTimeout(600)
  await key('2')
  step('排序题单击后按键不进入编辑', (await currentGroupAnswers())[0] === '3124', { answers: await currentGroupAnswers() })
  await item('3124').dblclick()
  await page.waitForTimeout(200)
  await key('2', '1', '3', 'Space')
  step(
    '排序题双击编辑后可追加，重复数字提交时提示',
    (await page.locator('.toast').innerText()).includes('不能重复') && (await currentGroupAnswers())[0] === '',
    { answers: await currentGroupAnswers(), toast: await page.locator('.toast').innerText() },
  )

  // 简答题
  await openGroup('简答题')
  await clickAt(0.3, 0.3)
  const draft = shortEditor()
  if (await draft.count()) {
    await draft.fill('第一次')
    await page.locator('.short-complete-btn').click()
    await page.waitForTimeout(400)
  }
  await shortItem().click()
  await page.waitForTimeout(600)
  step('简答题单击后不出现编辑框', (await shortEditor().count()) === 0)
  step('简答题单击后仍选中', await shortItem().evaluate((node) => node.classList.contains('is-selected')))
  await shortItem().dblclick()
  await page.waitForTimeout(250)
  step('简答题双击后出现编辑框', (await shortEditor().count()) === 1)
  await shortEditor().fill('第二次')
  await page.locator('.short-complete-btn').click()
  await page.waitForTimeout(400)
  step('简答题编辑后内容更新', (await currentGroupAnswers())[0] === '第二次', { answers: await currentGroupAnswers() })
} finally {
  await fs.writeFile('samples/select-vs-edit.json', JSON.stringify(report, null, 2))
  await browser.close()
}

for (const entry of report.steps) console.log(`${entry.ok ? 'ok' : 'FAIL'} - ${entry.name}`)
if (report.logs.length) console.log('logs:', report.logs.join('\n'))
process.exitCode = report.steps.every((entry) => entry.ok) && report.logs.length === 0 ? 0 : 1
