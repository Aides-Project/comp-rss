import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import reader from '../component/views/reader.json' with {type:'json'}
import unread from '../component/widgets/unread.json' with {type:'json'}
import en from '../component/locales/en.json' with {type:'json'}
import zh from '../component/locales/zh-Hans.json' with {type:'json'}
import feed from '../component/connector/rss.json' with {type:'json'}
import app from '../component/component.json' with {type:'json'}

test('Reader and widget load no remote feed or article automatically', () => {
  assert.equal(unread.target, app.views[0].id)
  assert.equal(unread.actions, undefined)
  assert.deepEqual(unread.dataSources.map(s => s.operation), ['cached','marks'])
  for (const [kind,page] of [['view',reader],['widget',unread]]) {
    assert.equal(page.presentationVersion, 4)
    assert.deepEqual(app[kind+'s'][0].requires, ['connector:rss'])
    for (const ref of [...page.dataSources,...page.actions ?? []]) {
      const op = feed.operations.find(o => o.id === ref.id)
      assert.equal(ref.id, ref.operation)
      assert.ok(op.availability.includes(kind))
      if (page.dataSources.includes(ref)) {
        if (op.execution.adapter === 'host') assert.equal(op.id, 'cached')
        else {
          assert.equal(op.execution.action,'list')
          assert.deepEqual(ref.input.filter, {source:'$state.source'})
        }
      }
    }
  }
})

test('Native preview preserves a single version and has no widget or Agent access', () => {
  const preview = feed.operations.filter(op => op.output.properties.contentPreview)
  assert.deepEqual(preview.map(op => op.id), ['article'])
  assert.deepEqual(preview[0].availability, ['view'])
  assert.deepEqual(preview[0].input.required, ['id','version'])
  const byID = Object.fromEntries(reader.actions.map(a => [a.id,a.input]))
  assert.deepEqual(byID.article, {id:'$row.id',version:'$row.version'})
  assert.deepEqual(byID.timeline, {query:'$state.query'})
  for (const key of ['feed','mark']) {
    const prefix = '$data.'+key+'s.revision'
    assert.equal(byID['save-'+key].revision, prefix)
    assert.equal(byID['save-'+key].records[0].source, '$data.cached.source')
    assert.deepEqual(byID['delete-'+key], {id:'$row.id',version:'$row.version',revision:prefix})
  }
})

test('Native control keys, states and fallback titles are available in both languages', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort())
  assert.equal(en['component.description'],app.description)
  for (const key of ['ui.label.unread','ui.label.unknownRead','ui.label.asOf','ui.label.retained',
                     'ui.status.conflict','ui.status.stale','ui.status.rateLimited','ui.status.unavailable',
                     'ui.label.restricted','ui.label.noDate','ui.action.article','ui.action.timeline']) {
    assert.ok(en[key] && zh[key])
    assert.notEqual(en[key],zh[key])
  }
  for (const page of [reader,unread]) {
    for (const [,key] of JSON.stringify(page).matchAll(/@l10n:([a-zA-Z.]+)/g)) {
      assert.ok(en[key] && zh[key], key)
    }
  }
})

const cli = process.env.AIDES_COMPONENT_CLI
test('A partial third language adds one file and leaves the canonical archive unchanged', {skip:!cli}, t => {
  const root = mkdtempSync(join(tmpdir(),'rss-locales-'))
  t.after(() => rmSync(root,{recursive:true,force:true}))
  const path = join(root,'component')
  cpSync(new URL('../component/',import.meta.url),path,{recursive:true})
  const run = (...args) => JSON.parse(execFileSync(process.execPath,[cli,...args,'--json'],{encoding:'utf8'}))
  const out = run('package',path,join(root,'dist'))
  const zip = join(root,'dist',out.filename)
  const check = () => run('verify',zip,zip+'.sha256')
  assert.equal(check().sha256,out.sha256)
  writeFileSync(join(path,'locales','fr.json'), JSON.stringify({'view.reader.name':'Abonnements'}))
  const fr = run('locales',path).locales.coverage.fr
  assert.equal(fr.translated,1)
  assert.ok(fr.missing.includes('ui.action.article'))
  assert.notEqual(run('test',path).sha256,out.sha256)
  assert.equal(check().sha256,out.sha256)
})

test('Synthetic reader and widget snapshots preserve state without relying on title or position', () => {
  const read = file => JSON.parse(readFileSync(new URL('./fixtures/'+file+'.json', import.meta.url)))
  const page = read('reader'), card = read('widget')
  assert.ok(card.cached.stale)
  assert.ok(card.cached.items.every(row => !Object.hasOwn(row,'summary')))
  assert.deepEqual(card.marks, page.marks)
  assert.equal(page.marks.revision, page.feeds.revision)
  const [recent, earlier] = page.cached.items
  assert.equal(recent.title, earlier.title)
  assert.equal(earlier.date,'')
  assert.notEqual(recent.id,earlier.id)
  assert.equal(page.marks.items[0].id, earlier.id)
  assert.equal(page.marks.items[0].source, page.cached.source)
  assert.equal(page.feeds.items[0].source, page.cached.source)
})

test('Read and unread icon buttons describe their next action for accessibility', () => {
  for (const table of [en,zh]) {
    for (const name of ['read','markUnread']) assert.match(table['ui.label.'+name],/^(Mark as |标为)/)
  }
})

test('Chat shows the source for each read and an excerpt only after versioned extraction', () => {
  const common = ['source','status','items.title','items.date','items.link']
  assert.deepEqual(reader.chat.map(card => card.operation), ['find','extract'])
  assert.equal(unread.chat, undefined)
  for (const card of reader.chat) {
    const op = feed.operations.find(o => o.id === card.operation)
    assert.deepEqual(op.availability,['agent'])
    assert.deepEqual(op.effects,['read','outbound'])
    assert.equal(op.execution.profile.id,'rss')
    assert.equal(card.connector,'rss')
    assert.equal(card.mode,'summary')
    assert.equal(card.action,undefined)
    const selected = card.operation === 'extract'
    assert.equal(card.layout,selected ? 'text' : 'list')
    const expected = selected ? [...common,'text'] : common
    assert.deepEqual([...card.fields].sort(),[...expected].sort())
    const keys = [
      ...expected.map(field => 'field.'+field.split('.').at(-1)),
      ...op.output.properties.status.enum.map(code => 'ui.status.'+code),
      reader.emptyState.slice('@l10n:'.length)
    ]
    for (const key of keys) {
      assert.ok(en[key]?.trim() && zh[key]?.trim(), key)
      assert.notEqual(en[key],zh[key])
    }
  }
})

test('CLI blocks field escalation, another caller’s operations and unsupported clients', {skip:!cli}, t => {
  const root = mkdtempSync(join(tmpdir(),'rss-chat-'))
  t.after(() => rmSync(root,{recursive:true,force:true}))
  const path = join(root,'component')
  cpSync(new URL('../component/',import.meta.url),path,{recursive:true})
  const validate = () => execFileSync(process.execPath,[cli,'validate',path,'--json'],{stdio:'pipe'})
  assert.equal(JSON.parse(validate()).ok,true)
  for (const [patch,code] of [
    [{fields:['text']}, 'chat'],
    [{fields:['items.summary']}, 'chat'],
    [{fields:['items.*']}, 'chat'],
    [{operation:'article'}, 'dependency'],
    [{operation:'refresh'}, 'dependency'],
    [{connector:'other'}, 'dependency']
  ]) {
    const changed = structuredClone(reader)
    Object.assign(changed.chat[0],patch)
    writeFileSync(join(path,'views','reader.json'),JSON.stringify(changed))
    assert.throws(validate, error => JSON.parse(error.stderr).code === code)
  }
  writeFileSync(join(path,'views','reader.json'), JSON.stringify(reader))
  writeFileSync(join(path,'component.json'),JSON.stringify({...app,minAidesVersion:'0.8.2'}))
  assert.throws(validate, error => JSON.parse(error.stderr).code === 'version')
})
