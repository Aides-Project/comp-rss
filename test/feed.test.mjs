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
