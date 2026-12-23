// 验证：右侧面板滚动时组表头吸顶，直到下一组表头把它顶走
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

const sectionTop = () =>
  page.locator('.table-section').evaluate((node) => {
    const rect = node.getBoundingClientRect()
    return rect.top + parseFloat(getComputedStyle(node).paddingTop)
  })
const headerBounds = () =>
  page.locator('.group-block').evaluateAll((nodes) =>
    nodes.map((node) => ({
      id: node.getAttribute('data-group-id'),
      top: node.querySelector('.group-header').getBoundingClientRect().top,
      bottom: node.getBoundingClientRect().bottom,
      position: getComputedStyle(node.querySelector('.group-header')).position,
    })),
  )

try {
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
  await page.setInputFiles('.dropzone input[type=file]', path.resolve('samples/sample-exam.pdf'))
  await page.waitForSelector('.pdf-canvas')
  await page.waitForTimeout(1200)

  // 造 4 个组、足够多的行，让面板出现滚动
  await page.locator('.table-section').evaluate((node) => {
    node.style.maxHeight = '320px'
    node.style.flex = '0 0 auto'
  })
  await page.evaluate(() => {
    const store = window.__store.getState()
    const types = ['single_choice', 'multi_choice', 'true_false', 'single_choice']
    const groups = types.map((type, index) => ({
      id: `sticky-group-${index}`,
      type,
      label: `组 ${index + 1}`,
      collapsed: false,
      items: Array.from({ length: 12 }, (_, row) => ({
        id: `sticky-item-${index}-${row}`,
        answer: 'A',
        page: 1,
        bbox: { x: 0.1, y: 0.1, width: 0.02, height: 0.01 },
        located: true,
        updatedAt: Date.now(),
      })),
    }))
    store.loadSession({
      ...store.session,
      groups,
      currentGroupId: groups[0].id,
      updatedAt: Date.now(),
    })
  })
  await page.waitForTimeout(300)
  step('造出 4 个组', (await page.locator('.group-block').count()) === 4)

  const header = page.locator('.group-header').first()
  step('表头使用 sticky 定位', (await header.evaluate((node) => getComputedStyle(node).position)) === 'sticky')

  await page.locator('.table-section').evaluate((node) => {
    node.scrollTop = 0
  })
  const top0 = await sectionTop()
  const before = await headerBounds()
  step('滚动前第一组表头在内容顶部', Math.abs(before[0].top - top0) <= 50, { sectionTop: top0, before })

  await page.locator('.table-section').evaluate((node) => {
    node.scrollTop = 90
  })
  await page.waitForTimeout(150)
  const firstGroupBottom = before[0].bottom
  const after = await headerBounds()
  step('向下滚动后第一组表头吸顶', Math.abs(after[0].top - top0) <= 2, { sectionTop: top0, after })

  // 滚到第二组表头顶部接近吸顶位置：第一组表头应仍在上方，第二组即将把它顶走
  const secondGroupOffset = await page.locator('.group-block').nth(1).evaluate((node) => node.offsetTop - node.closest('.answer-table').offsetTop)
  const setScroll = (value) =>
    page.locator('.table-section').evaluate((node, top) => {
      node.scrollTop = top
    }, value)
  await setScroll(secondGroupOffset - 20)
  await page.waitForTimeout(150)
  const nearSwap = await headerBounds()
  step(
    '下一组表头靠近时第一组表头被顶出',
    nearSwap[0].top <= top0 + 1 && nearSwap[1].top < top0 + 60,
    { sectionTop: top0, nearSwap },
  )

  await setScroll(secondGroupOffset + 40)
  await page.waitForTimeout(150)
  const swapped = await headerBounds()
  step('滚过第二组后第二组表头吸顶', Math.abs(swapped[1].top - top0) <= 2 && swapped[0].top < top0, {
    sectionTop: top0,
    swapped,
  })
  step('表头始终在组内容之上', swapped.every((item) => item.position === 'sticky'))
} catch (error) {
  report.logs.push(`exception: ${error instanceof Error ? error.message : String(error)}`)
} finally {
  await page.screenshot({ path: path.resolve('samples/sticky-group-header.png') })
  await browser.close()
}

report.steps.forEach((item) => console.log(`${item.ok ? 'ok' : 'FAIL'} - ${item.name} ${JSON.stringify(item)}`))
report.logs.forEach((log) => console.log('log', log))
const failed = report.steps.filter((item) => !item.ok).length
console.log(`\n${report.steps.length - failed}/${report.steps.length} passed`)
process.exit(failed || report.logs.length ? 1 : 0)
