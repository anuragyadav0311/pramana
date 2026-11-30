import { describe, expect, it } from 'vitest'
import { filterVisibleRandomMixTopics } from './tiles'

describe('filterVisibleRandomMixTopics', () => {
  it('only keeps topics whose modules have visible puzzle tiles', () => {
    const topics = [
      { key: 'addition', api: 'addition-api' },
      { key: 'math-riddles', api: 'riddles-api' },
      { key: 'gym', api: 'gym-api' },
    ]

    expect(filterVisibleRandomMixTopics(topics, [{ key: 'addition' }])).toEqual([
      { key: 'addition', api: 'addition-api' },
    ])
  })

  it('uses the visible puzzle tile registry by default', () => {
    const topics = [
      { key: 'addition', api: 'addition-api' },
      { key: 'vachana', api: 'vachana-api' },
    ]

    expect(filterVisibleRandomMixTopics(topics)).toEqual([
      { key: 'addition', api: 'addition-api' },
    ])
  })
})
