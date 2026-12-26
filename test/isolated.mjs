// Explicitly opt in with a debug AidesServer and a local CLI. Never use an
// existing server or automatically approve a network operation.
import assert from 'node:assert/strict'
import {spawn,execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {mkdtempSync,readFileSync,realpathSync,rmSync} from 'node:fs'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {isAbsolute,join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import reader from '../component/views/reader.json' with {type:'json'}
import feed from '../component/connector/rss.json' with {type:'json'}

const {AIDES_COMPONENT_CLI:cli,AIDES_DEBUG_SERVER:server} = process.env
assert(cli && server && isAbsolute(cli) && isAbsolute(server), 'Set absolute CLI and debug server paths')
const run = (...args) => JSON.parse(execFileSync(process.execPath,[cli,...args,'--json'],{encoding:'utf8'}))
const root = realpathSync(mkdtempSync(join(tmpdir(),'rss-host-')))
const id = () => randomUUID().toUpperCase()
const workspace = join(root,'workspace')
const hostCapabilities = {service:1,sync:1,chatSummary:1}
const source = 'https://origin.test/feed'
let child, stopped, token
try {
  const pkg = run('package',fileURLToPath(new URL('../component',import.meta.url)),root)
  const file = join(root,pkg.filename)
  assert.equal(run('verify',file,file+'.sha256').sha256,pkg.sha256)
  const listener = createServer().listen(0,'127.0.0.1')
  await once(listener,'listening')
  const port = listener.address().port
  listener.close()
  await once(listener,'close')
  const env = {PATH:'/usr/bin:/bin:/usr/sbin:/sbin',HOME:root,TMPDIR:root,AIDES_DATA_DIR:workspace,
    AIDES_TEST_COMPONENT_ROOT:workspace,AIDES_MODEL_CACHE_DIR:join(root,'weights'),
    AIDES_HOST:'127.0.0.1',AIDES_PORT:String(port)}
  child = spawn(server,['serve'],{env,cwd:root,stdio:'ignore'})
  stopped = once(child,'exit').catch(() => [])
  async function call(route,body) {
    const result = await fetch('http://127.0.0.1:'+port+'/api/v1/'+route,{
      method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,
      signal:AbortSignal.timeout(10000),redirect:'error',
      headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})}
    })
    if (!result.ok) throw new Error([route,body?.action,body?.operation,result.status].join(' '))
    return result.json()
  }
  for (let attempt=0; ; attempt++) {
    assert(child.pid && child.exitCode===null && attempt<100,'No debug server')
    if (await call('health').then(v=>v.status==='ok',()=>false)) break
    await delay(100)
  }
  const pair = async () => {
    const code = execFileSync(server,['invite'],{env,cwd:root,encoding:'utf8'}).trim()
    const result = await call('pair',{name:'Test reader',code})
    assert(result.token)
    return result.token
  }
  const first = await pair()
  const second = await pair()
  token = first
  const area = id(), other = id()
  for (const key of [area,other]) await call('areas',{name:key,icon:'book',id:key})
  const api = (action,fields={}) => call('components/manage',{action,
    ...(['catalog','page','bind','invoke','approve','automate'].includes(action)?{hostCapabilities}:{}),...fields})
  const catalog = () => api('catalog',{area,localeCapability:3})
  const edit = async (action,fields) => api(action,{revision:(await catalog()).revision,...fields})
  const denied = promise => assert.rejects(promise,/ (400|403|409|422)$/)
  const {workspaceID,installations} = await catalog()
  assert(workspaceID && !installations.length)
  const {installation,generation} = await edit('install',{zip:readFileSync(file).toString('base64')})
  const membership = {area,workspaceID,installation,generation}
  await edit('join',membership)
  await edit('join',{...membership,area:other})
  const {dataset} = await edit('createDataset',{area,installation,entry:'rss',schema:'reading',name:'Test history'})
  assert(dataset)
  const settings = {resources:[source],operations:feed.operations.map(op=>op.id),
    slots:{reading:{dataset,permissions:['read','manage']}}}
  const bind = async (kind,entry,fields) => {
    const before = new Set((await catalog()).bindings.map(b=>b.id))
    await edit('bind',{binding:{area,installation,kind,entry,...fields}})
    const grant = (await catalog()).bindings.find(b=>!before.has(b.id)&&b.kind===kind&&b.entry===entry)
    assert(grant)
    return grant
  }
  await denied(edit('bind',{binding:{area:other,installation,kind:'connector',entry:'rss',...settings}}))
  const grant = await bind('connector','rss',settings)
  const view = await bind('view','reader',{connector:grant.id})
  const widget = await bind('widget','unread',{connector:grant.id})
  await bind('skill','digest',{connector:grant.id})
  const request = row => ({area,binding:row.id,version:row.version,presentationVersion:4})
  const pkgInfo = (await catalog()).installations[0]
  assert.deepEqual(pkgInfo.hostRequirements,hostCapabilities)
  assert.equal(pkgInfo.incompatible,false)
  assert.equal(pkgInfo.locales['zh-Hans']['ui.label.unread'],'未读')
  assert.equal(pkgInfo.locales.en['ui.label.unread'],'Unread')
  // The catalog serves ui.* controls. Chat-only field labels are scoped to
  // a separate, live card request and tested in the package contract.
  assert.equal(pkgInfo.locales.en['ui.status.empty'],'No articles to show for this selection.')
  assert.equal(pkgInfo.locales['zh-Hans']['ui.status.empty'],'当前选择下暂无可显示的文章。')
  for (const row of [view,widget]) {
    const {page} = await api('page',request(row))
    assert.equal(page.presentationVersion,4)
    if (row === view) {
      assert.deepEqual(page.chat,reader.chat)
      assert.ok(page.chat.every(card => card.mode === 'summary' && !card.action))
    } else assert.equal(page.chat,undefined)
    await denied(api('page',{...request(row),hostCapabilities:{service:1,sync:1}}))
  }
  console.log('Verified archive, isolated install, two client identities, cross-Area denial, native page and locale delivery')
  const invoke = (row,operation,input,readOnly=true) => api('invoke',{
    ...request(row),operation,input,readOnly,requestID:id()})
  const read = async (row,operation,input={}) => {
    const result = await invoke(row,operation,input)
    assert.equal(result.status,'ok')
    return result.data
  }
  const review = async (operation,input,allow,surface=view) => {
    const response = await invoke(surface,operation,input,false)
    assert.equal(response.status,'waiting')
    assert.equal(response.review.operation,operation)
    if (allow) assert.match(operation,/^(save|delete)-(feed|mark)$/)
    const outcome = await api('approve',{...request(surface),approval:response.approval,allow})
    assert.equal(outcome.status,allow?'ok':'denied')
    return outcome.data
  }
  for (const row of [view,widget]) {
    const snapshot = await read(row,'cached')
    assert.equal(snapshot.status,'unavailable')
    assert.equal(snapshot.stale,true)
    assert.equal(snapshot.source,source)
    assert.equal(snapshot.asOf,'')
    assert.deepEqual(snapshot.items,[])
    await denied(invoke(row,'timeline',{}))
    await denied(invoke(row,'article',{id:'a'.repeat(64),version:'b'.repeat(64)}))
    await denied(invoke(row,'find',{}))
    await denied(invoke(row,'extract',{id:'a'.repeat(64),version:'b'.repeat(64)}))
  }
  await review('timeline',{},false)
  await review('article',{id:'a'.repeat(64),version:'b'.repeat(64)},false)
  const rule = {binding:grant.id,name:'Read',operation:'refresh',network:false,budget:5,trigger:'schedule',
    schedule:new Date(Date.now()+3600000).toISOString().slice(11,16),input:{resource:source},timeZone:'UTC'}
  await denied(edit('automate',rule))
  await edit('automate',{...rule,network:true})
  assert.equal((await catalog()).rules.length,1)
  console.log('Cold cache, Widget, caller restrictions, rejected outbound reviews, opt-in scheduling')
  const filter = {filter:{source},limit:1}
  const pref = {id:id(),source,group:'Science',retain:true}
  const mark = {id:'e'.repeat(64),source,read:true,favorite:true}
  const apply = (op,revision,record) => review(op,{revision,records:[record]},true)
  const preferences = await read(view,'feeds',filter)
  assert.deepEqual(preferences.items,[])
  const initial = preferences.revision
  await review('save-feed',{revision:initial,records:[pref]},false)
  assert.deepEqual(await read(view,'feeds',filter),preferences)
  const saved = await apply('save-feed',initial,pref)
  assert.equal(saved.changed,1)
  assert.deepEqual((await read(view,'feeds',filter)).items,[{...pref,version:1}])
  const marked = await apply('save-mark',saved.revision,mark)
  assert.equal(marked.changed,1)
  const query = {...filter,ids:[mark.id]}
  const observed = await read(widget,'marks',query)
  assert.deepEqual(observed.items,[{...mark,version:1}])
  assert.equal((await read(view,'marks',{filter:{source:'https://other.test/feed'},limit:1})).total,0)
  token = second
  assert.deepEqual(await read(widget,'marks',query),observed)
  const versioned = {...observed.items[0],read:false}
  const updated = await apply('save-mark',observed.revision,versioned)
  assert.equal(updated.changed,1)
  token = first
  await denied(apply('save-mark',observed.revision,{...observed.items[0],favorite:false}))
  await denied(apply('save-mark',updated.revision,{...observed.items[0],favorite:false}))
  assert.deepEqual((await read(view,'marks',query)).items,[{...versioned,version:2}])
  await edit('areaEnabled',{area,workspaceID,enabled:false})
  await denied(invoke(widget,'marks',query))
  await edit('areaEnabled',{area,workspaceID,enabled:true})
  await denied(invoke(view,'marks',query))
  const reopened = (await catalog()).bindings.find(row=>row.id===view.id)
  assert(reopened.version>view.version)
  assert.equal((await read(reopened,'marks',query)).revision,updated.revision)
  console.log('Denied edit, approved readback, source filter, two-client revision and record conflicts, Area pause')
  const exported = async () => (await api('export',{dataset})).data.records
  const remove = {...membership,binding:grant.id,version:grant.version,source}
  const erase = {dataset,revision:updated.revision,confirmed:true}
  await denied(edit('removeRSS',{...remove,erase:{...erase,revision:initial}}))
  await denied(edit('removeRSS',{...remove,erase:{...erase,confirmed:false}}))
  const retained = await exported()
  await edit('removeRSS',remove)
  await denied(invoke(reopened,'cached',{}))
  assert.equal((await catalog()).rules.length,0)
  assert.deepEqual(await exported(),retained)
  const rebound = await bind('connector','rss',settings)
  const same = await bind('view','reader',{connector:rebound.id})
  assert.deepEqual((await read(same,'marks',query)).items,retained.marks)
  // Intentionally share one authorized dataset across two different feeds.
  // Source-specific erasure must leave the other subscription untouched.
  const otherSource = 'https://other.test/feed'
  const another = await bind('connector','rss',{...settings,resources:[otherSource]})
  const anotherView = await bind('view','reader',{connector:another.id})
  const anotherMark = {...mark,id:'c'.repeat(64),source:otherSource}
  const savedSecond = await review('save-mark',{revision:updated.revision,records:[anotherMark]},true,anotherView)
  const otherQuery = {filter:{source:otherSource},limit:1}
  const secondMarks = (await read(anotherView,'marks',otherQuery)).items
  assert.deepEqual(secondMarks,[{...anotherMark,version:1}])
  assert.deepEqual((await read(same,'marks',query)).items,retained.marks)
  const exact = {...remove,binding:rebound.id,version:rebound.version}
  await denied(edit('removeRSS',{...exact,erase}))
  await edit('removeRSS',{...exact,erase:{...erase,revision:savedSecond.revision}})
  assert.deepEqual(await exported(),{feeds:[],marks:secondMarks})
  await denied(invoke(same,'marks',query))
  assert.deepEqual((await read(anotherView,'marks',otherQuery)).items,secondMarks)
  console.log('Stale and unconfirmed erase denied, unsubscribe, schedule removal, retention, explicit rebind and erase')
  await edit('leave',{...membership,area:other})
  await edit('leave',membership)
  await edit('uninstall',{installation})
  const gone = await catalog()
  assert(!gone.installations.length && !gone.bindings.length)
  assert(gone.datasets.some(d=>d.id===dataset))
  assert.deepEqual((await exported()).marks,secondMarks)
  console.log('Uninstalled. Dataset retained.',pkg.sha256)
} finally {
  if (child?.exitCode===null) {
    child.kill('SIGTERM')
    const timer = setTimeout(()=>child.kill('SIGKILL'),5000)
    await stopped
    clearTimeout(timer)
  }
  rmSync(root,{recursive:true,force:true})
}
