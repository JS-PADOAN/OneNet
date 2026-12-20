import { readFileSync } from 'node:fs'
import { Evolution } from '../../src/evolution.mjs'
import { decodeMnist } from '../../src/images.mjs'
import { STRATEGIES } from '../../src/learning.mjs'

const html = readFileSync(new URL('../../Digits.html', import.meta.url), 'utf8')
const field = id => html.split(`id="${id}">`)[1].split('</script>')[0]
const data = await decodeMnist(field('mnistData'), JSON.parse(field('mnistModel')))

// Fixed training schedules for screening. The objective here is inference cost.
const schedules = [
  // side, seed, population, generations, optimizer, rate, steps, batch, memory
  [8, 42, 6, 60, 'adam', .01, 8, 64, false],
  [14, 43, 6, 72, 'adam', .005, 16, 64, true],
  [12, 44, 8, 60, 'sgd', .2, 8, 128, true],
  [16, 45, 6, 64, 'adam', .003, 12, 96, false],
  [6, 46, 6, 80, 'sgd', .15, 12, 64, false],
  [20, 47, 6, 50, 'adam', .003, 8, 128, true],
  [28, 48, 4, 36, 'adam', .002, 16, 64, false],
]

for (const [side, seed, n, limit, optimizer, rate, steps, batch, memory] of schedules) {
  for (const mutation of ['fixed', 'evolving']) {
    for (const strategy of Object.keys(STRATEGIES)) {
      const plan = { strategy, mutation, optimizer, rate, steps, batch }
      const run = new Evolution(data, seed, [], n, side, plan)
      run.selection.memory = memory
      let best
      for (let g = 0; g <= limit; g++) {
        const generation = g ? run.advance() : run.history[0]
        const { validation, macs } = generation.members[0]
        const hits = Math.round(validation * run.validation.labels.length)
        if (!best || hits > best.hits || (hits === best.hits && macs < best.macs)) {
          best = { hits, macs, g }
        }
      }
      console.log(JSON.stringify({
        side, seed, n, limit, optimizer, rate, steps, batch, memory, mutation, strategy, ...best
      }))
    }
  }
}
