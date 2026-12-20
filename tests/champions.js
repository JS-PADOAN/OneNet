// Run from the local demo with playwright-cli run-code --filename=tests/champions.js.
async page => {
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const el = id => page.locator('#' + id)
  const click = id => el(id).click()
  const text = id => el(id).textContent()
  const close = () => page.keyboard.press('Escape')
  const check = (v, name) => { if (!v) throw new Error(name) }
  const go = n => page.waitForFunction(value => document.getElementById('generation').textContent === String(value), n)
  const widths = async selectors => {
    for (const width of [320, 390, 510, 650, 720, 790, 800, 875, 1024, 1140, 1440]) {
      await page.setViewportSize({width, height: 900})
      const overflow = await page.locator('html,' + selectors)
        .evaluateAll(els => els.filter(e => e.scrollWidth > e.clientWidth).map(e => e.id || e.tagName))
      check(!overflow.length, 'overflow ' + width + ' ' + overflow)
    }
  }
  await page.setViewportSize({width: 1440, height: 940})
  await page.reload()
  await click('evolution')
  await click('strategyButton')
  await el('runStrategy').selectOption('lamarck')
  await click('resetRun')
  await click('genTen')
  await go(10)
  await click('learningGain')
  const flips = el('lessonFlips').locator('section')
  check(await text('reviewBefore') === '165 / 250' && await text('reviewAfter') === '188 / 250', 'same individual')
  check(await flips.nth(0).locator('button').count() === 3 && await flips.nth(1).locator('button').count() === 26, 'gains and losses')
  check(await flips.nth(2).locator('button').count() === 5 && await text('reviewNet') === '+23 images', 'other changed errors')
  await widths('#lessonReview,#lessonScores,#lessonWhy')
  const button = flips.nth(0).locator('button').first()
  const [before, after] = (await button.locator('b').textContent()).split(' → ')
  await button.click()
  check(await text('num') === after && (await text('status')).includes('Validation'), 'inspect newly incorrect example')
  await click('atBirth')
  check(await text('num') === before, 'recover previously correct prediction')
  await click('showRoster')
  await click('performanceView')
  await click('matrixChanges')
  check(await el('lessonReview').isVisible(), 'from confusion matrix')
  await close()
  await click('networkView')
  check(!errors.length, errors.join('\n'))
  return 'OK'
}
