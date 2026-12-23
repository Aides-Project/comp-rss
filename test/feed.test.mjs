import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import feed from '../component/connector/rss.json' with {type:'json'}
import app from '../component/component.json' with {type:'json'}

test('Every host operation is a scoped public read without credentials or script authority', () => {
  assert.equal(app.minAidesVersion, '0.8.0')
  assert.deepEqual(feed.resources, [{id:'feed', type:'url'}])
  assert.equal(feed.connections, undefined)
  for (const op of feed.operations.filter(o => o.execution.adapter === 'host')) {
    assert.deepEqual(op.resources, ['feed'])
    assert.deepEqual(op.effects, ['read', 'outbound'])
    assert.equal(op.execution.profile.id, 'rss')
    assert.ok(!op.availability.includes('script'))
    assert.equal(op.input.additionalProperties, false)
    assert.equal(op.input.properties.resource.maxLength, 512)
    assert.equal(op.output.additionalProperties, false)
    assert.ok(op.output.required.includes('source'))
  }
})

test('Chat cannot fetch a timeline, HTML, a batch of excerpts or private reading history', () => {
  const agent = feed.operations.filter(op => op.availability.includes('agent'))
  assert.deepEqual(agent.map(op => op.id).sort(), ['extract','find'])
  const find = agent.find(op => op.id === 'find').output.properties
  assert.equal(find.items.maxItems, 5)
  assert.equal(find.items.items.properties.summary, undefined)
  assert.equal(find.text, undefined)
  const extract = agent.find(op => op.id === 'extract')
  assert.deepEqual(extract.input.required, ['id','version'])
  assert.equal(extract.output.properties.items.maxItems, 1)
  assert.equal(extract.output.properties.text.maxLength, 4096)
  assert.equal(extract.output.properties.contentPreview, undefined)
  const skill = readFileSync(new URL('../component/'+app.skills[0].entry, import.meta.url),'utf8')
  for (const term of ['untrusted', 'source URL', 'original link', 'reselect', 'cloud permission']) {
    assert.ok(skill.includes(term))
  }
})

test('Only an approved rule can refresh in the background', () => {
  const scheduled = feed.operations.filter(o => o.availability.includes('automation'))
  assert.deepEqual(scheduled.map(o => o.id), ['refresh'])
  const [op] = scheduled
  assert.deepEqual(op.availability, ['automation'])
  assert.deepEqual(Object.keys(op.input.properties), ['resource'])
  assert.deepEqual([op.execution.capability,op.execution.action], ['sync','refresh'])
  const widget = feed.operations.filter(o => o.availability.includes('widget'))
  assert.deepEqual(widget.map(o => o.id).sort(), ['cached','marks'])
  assert.equal(widget.find(o => o.id === 'cached').execution.action, 'read')
})

test('Subscriptions and article state are scoped, versioned and contain no article text', () => {
  const [store] = feed.datasets
  assert.equal(store.id, 'reading')
  assert.equal(store.version, 1)
  const [feeds, marks] = store.collections
  assert.ok(feeds.unique.includes('source'))
  assert.deepEqual(feeds.schema.required, ['id','source','group','retain'])
  assert.deepEqual(marks.schema.required, ['id','source','read','favorite'])
  const item = feed.operations.find(o => o.id === 'timeline').output.properties.items.items
  assert.deepEqual(item.properties.id, marks.schema.properties.id)
  for (const collection of [feeds,marks]) {
    const ops = feed.operations.filter(op => op.execution.collection === collection.id)
    assert.deepEqual(ops.map(o => o.execution.action).sort(), ['commit','delete','list'])
    for (const op of ops) {
      assert.equal(op.execution.slot, store.id)
      assert.equal(op.execution.adapter, 'storage')
      assert.equal(op.input.additionalProperties, false)
      assert.equal(collection.schema.additionalProperties, false)
      if (op.execution.action === 'list') {
        assert.deepEqual(op.input.required, ['filter','limit'])
        assert.deepEqual(op.input.properties.filter.required, ['source'])
        assert.deepEqual(op.effects, ['read'])
      } else {
        assert.deepEqual(op.availability, ['view'])
        assert.ok(op.input.required.includes('revision'))
        if (op.execution.action === 'commit') {
          const records = op.input.properties.records
          assert.equal(records.maxItems, 1)
          assert.equal(records.items.properties.version.minimum, 1)
          assert.deepEqual(records.items.required, collection.schema.required)
        } else {
          assert.ok(op.input.required.includes('version'))
          assert.deepEqual(op.effects,['delete'])
        }
      }
    }
  }
})
