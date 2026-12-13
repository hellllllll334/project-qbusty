// The panel's web page (served by panel.js on localhost only).
const PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Project Qbusty</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  :root { --bg:#0b0b0f; --card:#15151c; --card2:#1d1d27; --line:#2a2a36; --text:#ecebf3; --muted:#8d8aa3;
          --pink:#ff5fae; --pink2:#ff8cc6; --green:#3ecf8e; --red:#ef5b67; --yellow:#f2b84b; }
  * { box-sizing:border-box }
  body { margin:0; background:var(--bg); color:var(--text); font:14px/1.45 "Segoe UI", system-ui, sans-serif }
  header { display:flex; align-items:center; gap:10px; padding:12px 20px; border-bottom:1px solid var(--line); flex-wrap:wrap }
  header h1 { margin:0; font-size:19px; color:var(--pink) }
  .modes { display:flex; border:1px solid var(--line); border-radius:9px; overflow:hidden }
  .modes button { border:0; border-radius:0; background:var(--card) }
  .modes button.on { background:var(--pink); color:#111; font-weight:600 }
  main { display:grid; grid-template-columns:340px 1fr; gap:16px; padding:16px 20px; height:calc(100vh - 64px) }
  .col { overflow:auto }
  .card { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:12px; margin-bottom:10px }
  .bot { cursor:pointer } .bot.sel { border-color:var(--pink) }
  .row { display:flex; align-items:center; gap:8px } .grow { flex:1 } .wrap { flex-wrap:wrap }
  .name { font-weight:600 } .muted { color:var(--muted); font-size:12px }
  .pill { font-size:11px; padding:2px 8px; border-radius:99px; background:var(--card2); color:var(--muted); white-space:nowrap }
  .pill.on { color:var(--green) } .pill.warn { color:var(--yellow) } .pill.bad { color:var(--red) } .pill.fight { color:var(--pink) }
  .stats { display:grid; grid-template-columns:repeat(4,1fr); gap:4px; margin-top:8px; font-size:12px }
  .stats div { background:var(--card2); border-radius:6px; padding:3px 6px; text-align:center }
  .stats b { display:block; font-size:13px }
  button { background:var(--card2); color:var(--text); border:1px solid var(--line); border-radius:8px; padding:7px 12px; cursor:pointer; font:inherit }
  button:hover { border-color:var(--pink) }
  button.go { background:var(--pink); color:#111; border-color:var(--pink); font-weight:600 }
  button.stop { background:var(--red); border-color:var(--red); color:#fff; font-weight:600 }
  button.small { padding:4px 9px; font-size:12px }
  input, select { background:var(--card2); color:var(--text); border:1px solid var(--line); border-radius:7px; padding:6px 8px; font:inherit; width:100% }
  input:focus, select:focus { outline:none; border-color:var(--pink) }
  label { display:block; font-size:12px; color:var(--muted); margin:8px 0 3px }
  .g2 { display:grid; grid-template-columns:1fr 1fr; gap:10px } .g3 { display:grid; grid-template-columns:repeat(3,1fr); gap:6px }
  .g4 { display:grid; grid-template-columns:repeat(4,1fr); gap:6px }
  .check { display:flex; align-items:center; gap:6px; margin:6px 0; font-size:13px } .check input { width:auto }
  .tabs { display:flex; gap:6px; margin-bottom:10px } .tabs button.on { border-color:var(--pink); color:var(--pink) }
  h2 { font-size:15px; margin:0 0 6px } h3 { font-size:13px; margin:14px 0 4px; color:var(--pink2) }
  .chips { display:flex; flex-wrap:wrap; gap:6px; margin:6px 0 }
  .chip { background:var(--card2); border:1px solid var(--line); border-radius:99px; padding:3px 4px 3px 10px; font-size:12px; display:flex; align-items:center; gap:6px }
  .chip button { padding:0 7px; border-radius:99px; font-size:12px }
  table { width:100%; border-collapse:collapse } td { padding:3px 4px } td input, td select { padding:4px 6px }
  #log { background:#07070a; border:1px solid var(--line); border-radius:8px; height:300px; overflow:auto; padding:8px 10px;
         font:12px/1.5 Consolas, "Cascadia Mono", monospace; white-space:pre-wrap }
  .note { background:#2a1f05; border:1px solid var(--yellow); color:var(--yellow); padding:8px 10px; border-radius:8px; margin-bottom:10px }
  .note a { color:var(--yellow) }
  .saved { color:var(--green); font-size:12px }
  .empty { color:var(--muted); text-align:center; padding:30px 0 }
  code { background:var(--card2); padding:1px 5px; border-radius:4px }
  #grid { background:#07070a; border:1px solid var(--line); border-radius:8px; cursor:crosshair; touch-action:none; max-width:100% }
  .tools { display:flex; gap:6px; flex-wrap:wrap; align-items:center; margin:8px 0 }
  .tools input, .tools select { width:auto }
  .tools button.on { border-color:var(--pink); color:var(--pink) }
</style>
</head>
<body>
<header>
  <h1>Project Qbusty</h1>
  <div class="modes" id="modes">
    <button data-m="guard" onclick="setMode('guard')" title="Fight anyone not whitelisted inside the area">Guard</button>
    <button data-m="hold" onclick="setMode('hold')" title="Stay put, don't fight">Hold</button>
    <button data-m="home" onclick="setMode('home')" title="Everyone back to the station">Home</button>
    <button data-m="formation" onclick="setMode('formation')" title="Bots make the picture from Picture mode">Formation</button>
    <button data-m="follow" onclick="followPrompt()" title="Bodyguard a player">Follow</button>
    <button data-m="escape" onclick="setMode('escape')" title="Fresh bots at spawn: pick up the gear you drop, fly out of the spawn area, then get teleported">Leave spawn</button>
  </div>
  <button id="brainBtn" onclick="toggleBrain()" title="PvP brain on/off. Off: bots stay logged in but don't fight, move, restock or swap totems">PvP brain</button>
  <span class="grow"></span>
  <span class="muted" id="poolInfo"></span>
  <button id="verifyBtn" style="display:none;border-color:var(--yellow);color:var(--yellow)" onclick="openNextVerify()"></button>
  <button onclick="api('POST','/api/army/startall')">Start all</button>
  <button class="stop" onclick="api('POST','/api/army/stopall')">Stop all</button>
  <button onclick="select('bulk')">+ Add many</button>
  <button class="go" onclick="addBot()">+ Add bot</button>
</header>
<main>
  <div class="col">
    <div class="card bot" id="armyCard" onclick="select(null)"><div class="row"><span class="name">Army settings</span><span class="grow"></span><span class="muted" id="armySum"></span></div>
      <div class="muted">Guard area, home station, whitelist, owners, kit, PvP and flight</div></div>
    <div class="card bot" id="formCard" onclick="select('formation')"><div class="row"><span class="name">Picture mode</span><span class="grow"></span><span class="muted" id="formSum"></span></div>
      <div class="muted">Draw a picture, pick a shape or type text and the bots stand in it</div></div>
    <div id="list"></div>
  </div>
  <div class="col" id="detail"></div>
</main>
<script>
const H = { 'Content-Type':'application/json', 'X-Sky-Panel':'1' }
let state = { bots:[], army:{ settings:{}, whitelist:[], owners:[] } }
let sel = null, lastLine = 0, formFor = undefined, dirty = false, lastArmyJson = ''
async function api (method, url, body) {
  const r = await fetch(url, { method, headers:H, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) { alert(j.error || 'Something went wrong'); throw new Error(j.error) }
  return j
}
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]))
const $ = id => document.getElementById(id)
function pillClass (s) {
  if (/fighting/.test(s)) return 'fight'
  if (/guarding|holding|online|home \\(|in formation|following|out of spawn|teleported/.test(s)) return 'on'
  if (/verify|microsoft|restock|respawned|teleporting|station|at spawn|picking|flying|walking|going|connecting|logging|reconnect|mending|teleport|starting/.test(s)) return 'warn'
  if (/stopped/.test(s)) return ''
  return 'bad'
}
const v = (x, d = '–') => x == null ? d : x

function renderList () {
  const needV = state.bots.filter(b => b.verifyUrl).length
  $('verifyBtn').style.display = needV ? '' : 'none'
  $('verifyBtn').textContent = 'Verify next (' + needV + ')'
  if (state.pool) $('poolInfo').textContent = state.bots.filter(b => b.pos).length + ' online · ' + state.pool.processes + ' processes · ' + (state.pool.memMB / 1024).toFixed(1) + ' GB'
  if ($('proxyCount')) {
    const lines = new Set((($('proxies') || {}).value || '').split(/[\\r\\n]+/).map(x => x.trim()).filter(Boolean).map(x => x.split('@').pop().split(':').slice(0, 2).join(':'))).size
    const own = state.bots.filter(b => (b.cfg.proxy || '').trim() && (b.cfg.proxy || '').trim().toLowerCase() !== 'none').length
    const need = state.bots.length - own
    $('proxyCount').innerHTML = lines || own ? (lines >= need ? '✓ ' + lines + ' proxies for ' + need + ' bots' + (own ? ' (+' + own + ' with their own)' : '') : '<span style="color:var(--yellow)">⚠ ' + lines + ' proxies for ' + need + ' bots: ' + (need - lines) + ' will not log in with one IP per bot on</span>') : ''
  }
  $('armySum').textContent = state.army.mode + ' · ' + state.bots.filter(b => b.running).length + '/' + state.bots.length + ' on'
  $('armyCard').classList.toggle('sel', sel === null)
  $('formCard').classList.toggle('sel', sel === 'formation')
  const fm = state.army.settings.formation || {}
  $('formSum').textContent = (fm.cells || []).length + ' dots · ' + (fm.orientation || 'ground')
  for (const b of $('modes').children) b.classList.toggle('on', b.dataset.m === state.army.mode)
  const brainOn = state.army.settings.pvpBrain !== false
  $('brainBtn').textContent = brainOn ? 'PvP brain: ON' : 'PvP brain: OFF'
  $('brainBtn').style.borderColor = $('brainBtn').style.color = brainOn ? 'var(--green, #4ade80)' : 'var(--red, #f87171)'
  $('list').innerHTML = state.bots.map(b => \`
    <div class="card bot \${b.id === sel ? 'sel' : ''}" onclick="select('\${b.id}')">
      <div class="row"><span class="name">\${esc(b.name || 'New bot')}</span><span class="grow"></span>
        <span class="pill \${pillClass(b.status)}">\${esc(b.status)}</span></div>
      <div class="muted">\${esc(b.username)} \${b.pos ? '· ' + esc(b.pos) : ''}</div>
      <div class="stats">
        <div><b>\${v(b.health)}</b>hp</div><div><b>\${v(b.totems)}</b>totems</div>
        <div><b>\${v(b.crystals)}</b>crystals</div><div><b>\${b.armor == null ? '–' : b.armor + '%'}</b>armor</div>
      </div>
      <div class="muted" style="margin-top:6px">K/D \${b.kills}/\${b.deaths}\${b.target ? ' · target <b style="color:var(--pink)">' + esc(b.target) + '</b>' : ''}</div>
    </div>\`).join('') || '<div class="empty">No bots yet. Click + Add bot.</div>'
}

function openNextVerify () {
  const b = state.bots.find(x => x.verifyUrl && !opened.has(x.verifyUrl)) || state.bots.find(x => x.verifyUrl)
  if (!b) return
  opened.add(b.verifyUrl)
  window.open(b.verifyUrl + '#sky-user=' + encodeURIComponent(b.username), '_blank')
}
const opened = new Set()
function select (id) { sel = id; formFor = undefined; lastLine = 0; renderList(); renderDetail(true) }

// ------------------------------------------------------------------ army page
const P = (id, p, r) => \`<div class="\${r ? 'g4' : 'g3'}">
  <div><label>X</label><input id="\${id}x" value="\${p.x}"></div><div><label>Y</label><input id="\${id}y" value="\${p.y}"></div>
  <div><label>Z</label><input id="\${id}z" value="\${p.z}"></div>\${r ? \`<div><label>Radius</label><input id="\${id}r" value="\${p.radius}"></div>\` : ''}</div>\`
const num = (id, label, val, help) => \`<div><label title="\${esc(help || '')}">\${label}</label><input id="\${id}" value="\${val}"></div>\`
const chk = (id, label, val) => \`<label class="check"><input type="checkbox" id="\${id}" \${val ? 'checked' : ''}> \${label}</label>\`

function armyPage () {
  const a = state.army, s = a.settings
  const chips = (list) => (a[list].map(n => \`<span class="chip">\${esc(n)}<button onclick="listOp('\${list}','remove','\${esc(n)}')">×</button></span>\`).join('') || '<span class="muted">nobody yet</span>')
  const kitRows = (s.kit || []).map((k, i) => \`<tr>
    <td><input id="k\${i}i" value="\${esc(k.item)}"></td><td><input id="k\${i}w" value="\${k.want}"></td><td><input id="k\${i}l" value="\${k.low}"></td>
    <td><select id="k\${i}e">\${['', 'head', 'torso', 'legs', 'feet'].map(o => \`<option \${(k.wear || '') === o ? 'selected' : ''} value="\${o}">\${o || '-'}</option>\`).join('')}</select></td>
    <td><button class="small" onclick="kitDel(\${i})">×</button></td></tr>\`).join('')
  return \`
  <div class="card">
    <h2>Orders</h2>
    <div class="muted">Mode: <b>\${esc(a.mode)}</b>\${a.mode === 'follow' ? ' (following ' + esc(a.followName) + ')' : ''}\${a.focus ? ' · target <b style="color:var(--pink)">' + esc(a.focus.name) + '</b>' : ''}</div>
    <div class="g3" style="margin-top:6px">
      <div class="row"><input id="ordFollow" placeholder="follow player"><button onclick="order('follow',$('ordFollow').value)">Follow</button></div>
      <div class="row"><input id="ordTarget" placeholder="target player"><button onclick="order('target',$('ordTarget').value)">Target</button></div>
      <div class="row"><button onclick="order('target','')">Clear target</button><button onclick="order('restock','')">Restock all</button></div>
    </div>
  </div>
  <div class="card">
    <h2>Whitelist <span class="muted">(never attacked)</span></h2>
    <div class="chips">\${chips('whitelist')}</div>
    <div class="row"><input id="wlName" placeholder="player name" onkeydown="if(event.key==='Enter')listOp('whitelist','add',this.value)"><button onclick="listOp('whitelist','add',$('wlName').value)">Add</button></div>
    <h3>Owners <span class="muted">(can whisper commands to the bots, never attacked)</span></h3>
    <div class="chips">\${chips('owners')}</div>
    <div class="row"><input id="owName" placeholder="your in-game name" onkeydown="if(event.key==='Enter')listOp('owners','add',this.value)"><button onclick="listOp('owners','add',$('owName').value)">Add</button></div>
    <p class="muted">In game, whisper any bot (<code>\${esc(s.whisperCommand)} BotName \${esc(s.commandPrefix)}wl add Steve</code>) or say it in chat:
      <code>\${esc(s.commandPrefix)}wl add/remove/list</code> <code>\${esc(s.commandPrefix)}owner add/remove/list</code>
      <code>\${esc(s.commandPrefix)}guard</code> <code>\${esc(s.commandPrefix)}hold</code> <code>\${esc(s.commandPrefix)}home</code> <code>\${esc(s.commandPrefix)}follow</code> <code>\${esc(s.commandPrefix)}target &lt;name&gt;</code> <code>\${esc(s.commandPrefix)}come</code> <code>\${esc(s.commandPrefix)}restock</code> <code>\${esc(s.commandPrefix)}status</code>, and <code>\${esc(s.commandPrefix)}help</code> for the full list.
      Every bot in the army is whitelisted automatically.</p>
  </div>
  <div class="card" oninput="dirty=true;$('svA').textContent=''">
    <div class="row"><h2 class="grow">Places</h2><span class="saved" id="svA"></span><button class="go" onclick="saveArmy()">Save</button></div>
    <h3>Guard area (square: centre and radius)</h3>\${P('ar', s.area, true)}
    <p class="muted">Bots fight anyone not whitelisted inside it, and spread out around it when it's quiet. Y = ground level of the area.</p>
    <h3>Home / restock station</h3>\${P('hm', s.home)}
    <div class="g3">\${num('restockRadius', 'Restock radius', s.restockRadius, 'Chests, barrels and placed shulker boxes this close to home are used')}
      \${num('homeCommand', 'Home command', esc(s.homeCommand), 'Sent after dying, e.g. /home pvp (set it with /sethome on each bot)')}
      \${num('whisperCommand', 'Whisper command', esc(s.whisperCommand))}</div>
    <div class="g3">\${num('commandPrefix', 'Command prefix', esc(s.commandPrefix))}\${num('tpaCommand', 'Tpa command', esc(s.tpaCommand))}\${num('tpaAcceptCommand', 'Tpa accept command', esc(s.tpaAcceptCommand))}
      \${num('followDistance', 'Follow distance', s.followDistance)}\${num('followRange', 'Bodyguard range', s.followRange, 'When following, fight anyone this close to the player')}</div>
    \${chk('autoAcceptTpa', 'Auto /tpy owners (accept their teleport requests)', s.autoAcceptTpa)}
    <h3>Walking</h3>
    <label>Blocks they may dig through when something's in the way (comma separated; obsidian, bedrock, chests etc. are never dug)</label>
    <textarea id="digBlocks" rows="2" style="width:100%;background:var(--card2);color:var(--text);border:1px solid var(--line);border-radius:7px;padding:8px;font:13px Consolas,monospace">\${esc(s.digBlocks)}</textarea>
    <div class="g4">\${num('waterCost', 'Avoid water (higher = more)', s.waterCost)}</div>
    <div class="muted">Bots in water always swim up, and a bot that stops getting anywhere for 4 seconds jumps, steps aside and re-plans.</div>
    <h3>Server the bots join</h3>
    <div class="g3">\${num('serverHost', 'Server IP / address', esc(s.serverHost))}\${num('serverPort', 'Port', s.serverPort)}\${num('serverVersion', 'Version', esc(s.serverVersion))}</div>
    <div class="row" style="margin-top:6px"><button class="small" onclick="applyServer(false)">Save and use for every bot</button><button class="small" onclick="applyServer(true)">...and reconnect the ones that are on</button>
      <span class="muted">New bots use it automatically. In game: <code>\${esc(s.commandPrefix)}server ip[:port] [version]</code></span></div>
    <h3>Verify pages</h3>
    <div class="g3">\${num('verifyReason', 'Play reason', esc(s.verifyReason || 'playing with friends'), 'Picked in the reason box on 6b6t verify pages (the closest match)')}</div>
    \${chk('verifyNext', 'After a bot is verified, open the next bot that needs verifying in the same tab', s.verifyNext !== false)}
    <div class="muted">Needs the verify script in Tampermonkey: <a href="/sky-verify.user.js" target="_blank">install it</a>. It fills in the name, ticks the box and picks the reason; you do the captcha.</div>
    <h3>Proxies <span class="muted">(optional: one per line, host:port:user:pass, user:pass@host:port or host:port; SOCKS5 or HTTP, tried in that order)</span></h3>
    <textarea id="proxies" rows="3" style="width:100%;background:var(--card2);color:var(--text);border:1px solid var(--line);border-radius:7px;padding:8px;font:13px Consolas,monospace" placeholder="1.2.3.4:6014:user:pass&#10;5.6.7.8:1080">\${esc(s.proxies)}</textarea>
    \${chk('onePerBot', 'One IP per bot: every bot gets its own proxy, and a bot with no free proxy will not log in (never shares)', s.onePerBot !== false)}
    <div class="muted" id="proxyCount"></div>
    <div class="muted">A bot can also have its own proxy (bot page → Server), or <code>none</code> to connect directly.</div>
    <div class="g3">\${num('botsPerProcess', 'Bots per process', s.botsPerProcess, 'Bots are split into groups that run separately; a crash only affects one group')}\${num('joinDelaySeconds', 'Seconds between logins', s.joinDelaySeconds)}\${num('viewDistance', 'View distance (chunks)', s.viewDistance, 'Lower = less memory per bot')}</div>
    <h3>Leave spawn mode</h3>
    <p class="muted">For fresh bots at spawn: drop each one an elytra (and armor). They pick it up, fly out past the spawn area at the speed below, land, then /tpy your teleport requests. After they're teleported they wait for orders.</p>
    <div class="g4">\${num('escapeRadius', 'Spawn area (± blocks)', s.escapeRadius)}\${num('escapeMargin', 'Go this far past it', s.escapeMargin)}\${num('escapeSpeed', 'Fly speed (b/t)', s.escapeSpeed)}\${num('escapeHeight', 'Fly at Y', s.escapeHeight)}
      \${num('escapeTpaTo', 'Send tpa to (blank = first owner)', esc(s.escapeTpaTo))}\${num('escapeTpyEvery', '/tpy owners every (s)', s.escapeTpyEvery)}\${num('escapeTpaEvery', 'Re-send tpa every (s)', s.escapeTpaEvery)}</div>
    \${chk('escapeAutoTpy', 'Once outside, /tpy the owners every few seconds (as well as straight away when a request shows in chat)', s.escapeAutoTpy)}\${chk('escapeSendTpa', 'Also send a tpa to the player above', s.escapeSendTpa)}
    \${chk('restockAfterDeath', 'After dying: home command, then restock the full kit before going back out', s.restockAfterDeath)}
    <h3>Extra restock stations <span class="muted">(bots restock at whichever station is nearest)</span></h3>
    <table id="stTable"><tr class="muted"><td>Name</td><td>X</td><td>Y</td><td>Z</td><td>Radius</td><td></td></tr>\${(s.stations || []).map((st, i) => \`<tr>
      <td><input id="st\${i}n" value="\${esc(st.name)}"></td><td><input id="st\${i}x" value="\${st.x}"></td><td><input id="st\${i}y" value="\${st.y}"></td><td><input id="st\${i}z" value="\${st.z}"></td><td><input id="st\${i}r" value="\${st.radius}"></td>
      <td><button class="small" onclick="listEdit('stations', \${i})">×</button></td></tr>\`).join('')}</table>
    <button class="small" onclick="listEdit('stations')" style="margin-top:6px">+ station</button> <span class="muted">or in game: stand there and whisper <code>\${esc(s.commandPrefix)}addstation name</code></span>
    <h3>Restock chests <span class="muted">(chests, barrels or placed shulkers anywhere near a station; used as well as the radius)</span></h3>
    <table id="chTable"><tr class="muted"><td>X</td><td>Y</td><td>Z</td><td></td></tr>\${(s.restockChests || []).map((c, i) => \`<tr>
      <td><input id="ch\${i}x" value="\${c.x}"></td><td><input id="ch\${i}y" value="\${c.y}"></td><td><input id="ch\${i}z" value="\${c.z}"></td>
      <td><button class="small" onclick="listEdit('restockChests', \${i})">×</button></td></tr>\`).join('')}</table>
    <button class="small" onclick="listEdit('restockChests')" style="margin-top:6px">+ chest</button> <span class="muted">or in game: stand next to it and whisper <code>\${esc(s.commandPrefix)}addchest</code></span>
    \${chk('onlyRestockChests', 'Only use the restock chests (ignore other containers in the radius)', s.onlyRestockChests)}
    <h3>Loot chest <span class="muted">(optional, 0 0 0 = keep loot)</span></h3>\${P('lc', s.lootChest)}
    <h3>PvP kit <span class="muted">(restocks up to "keep", goes home below "low")</span></h3>
    <table><tr class="muted"><td>Item</td><td>Keep</td><td>Low</td><td>Wear</td><td></td></tr>\${kitRows}</table>
    <button class="small" onclick="kitAdd()" style="margin-top:6px">+ item</button>
    <h3>AutoCrystal <span class="muted">(Argus)</span></h3>
    <div class="g4">
      \${num('acPlaceMinDamage', 'Place min damage', s.acPlaceMinDamage)}\${num('acPlaceMaxSelfDamage', 'Place max self', s.acPlaceMaxSelfDamage)}
      \${num('acDamageRatio', 'Damage ratio', s.acDamageRatio, 'Their damage must be at least this many times ours')}\${num('acBreakMinDamage', 'Break min damage', s.acBreakMinDamage)}
      \${num('acBreakMaxSelfDamage', 'Break max self', s.acBreakMaxSelfDamage)}\${num('maxFriendDamage', 'Max friend damage', s.maxFriendDamage)}
      \${num('acRange', 'Range', s.acRange)}\${num('acWallRange', 'Wall range', s.acWallRange)}
      \${num('acPlaceDelay', 'Place delay ms', s.acPlaceDelay)}\${num('acBreakDelay', 'Break delay ms', s.acBreakDelay)}
      \${num('acAttackFactor', 'Attack factor', s.acAttackFactor)}\${num('acTicksExisted', 'Ticks existed', s.acTicksExisted)}
      \${num('acFacePlaceHealth', 'Face-place health', s.acFacePlaceHealth)}\${num('acFacePlaceArmor', 'Face-place armor %', s.acFacePlaceArmor)}
      \${num('acPredictTicks', 'Extrapolation ticks', s.acPredictTicks)}\${num('acBasePlaceDelay', 'Base-place delay ms', s.acBasePlaceDelay)}
      \${num('tickMs', 'Fight loop ms', s.tickMs)}\${num('blocksPerTick', 'Blocks per tick', s.blocksPerTick)}
    </div>
    <div class="g2">
      <div>\${chk('acAntiSuicide', 'AntiSuicide', s.acAntiSuicide)}\${chk('acInstant', 'Instant break', s.acInstant)}\${chk('acAwait', 'Await', s.acAwait)}\${chk('acFacePlace', 'FacePlace', s.acFacePlace)}</div>
      <div>\${chk('acExtrapolation', 'Extrapolation', s.acExtrapolation)}\${chk('acBasePlace', 'BasePlace (obsidian)', s.acBasePlace)}\${chk('acAssumeBestArmor', 'AssumeBestArmor', s.acAssumeBestArmor)}\${chk('acIgnoreNakeds', 'IgnoreNakeds', s.acIgnoreNakeds)}</div>
    </div>
    <h3>Offhand / auto totem</h3>
    <div class="g4">
      <div><label>Item</label><select id="ohItem">\${['totem', 'crystal', 'gapple'].map(o => \`<option \${s.ohItem === o ? 'selected' : ''}>\${o}</option>\`).join('')}</select></div>
      \${num('ohHealth', 'Totem below hp', s.ohHealth)}\${num('ohDelay', 'Delay ms', s.ohDelay)}
    </div>
    \${chk('ohLethal', 'Lethal (totem the moment a crystal that would kill us appears)', s.ohLethal)}\${chk('ohElytra', 'Totem while flying', s.ohElytra)}
    <h3>FeetPlace · SelfTrap · AutoTrap · HoleFill</h3>
    <div class="g2">
      <div>\${chk('fpEnabled', 'FeetPlace', s.fpEnabled)}\${chk('fpCenter', 'Center', s.fpCenter)}\${chk('fpFlatten', 'Flatten', s.fpFlatten)}</div>
      <div>\${chk('stEnabled', 'SelfTrap', s.stEnabled)}\${chk('stOnlyHole', 'Only in hole', s.stOnlyHole)}\${num('stEnemyRange', 'Enemy range', s.stEnemyRange)}</div>
      <div>\${chk('atEnabled', 'AutoTrap', s.atEnabled)}\${chk('atHead', 'Head', s.atHead)}\${chk('atFace', 'Face', s.atFace)}\${chk('atLegs', 'Legs', s.atLegs)}\${chk('atAntiStep', 'AntiStep', s.atAntiStep)}\${chk('atIgnoreNakeds', 'Ignore nakeds', s.atIgnoreNakeds)}\${num('atRange', 'Range', s.atRange)}</div>
      <div>\${chk('hfEnabled', 'HoleFill', s.hfEnabled)}\${num('hfRange', 'Range', s.hfRange)}\${num('hfVerticalRange', 'Vertical range', s.hfVerticalRange)}\${num('hfSmartRange', 'Smart range (near target)', s.hfSmartRange)}</div>
    </div>
    <h3>AutoMine · AnchorAura</h3>
    <div class="g2">
      <div>\${chk('amEnabled', 'AutoMine (break their surround)', s.amEnabled)}\${chk('amSafe', 'Safe (only if a crystal there works)', s.amSafe)}\${num('amRange', 'Range', s.amRange)}</div>
      <div>\${chk('aaEnabled', 'AnchorAura (overworld / end)', s.aaEnabled)}\${chk('aaAntiSuicide', 'AntiSuicide', s.aaAntiSuicide)}
        <div class="g2">\${num('aaMinDamage', 'Min damage', s.aaMinDamage)}\${num('aaMaxSelfDamage', 'Max self', s.aaMaxSelfDamage)}\${num('aaRange', 'Range', s.aaRange)}\${num('aaDelay', 'Delay ms', s.aaDelay)}</div></div>
    </div>
    <h3>AutoExp · AutoLog · AntiBot · Criticals</h3>
    <div class="g4">
      \${num('xpStopAt', 'AutoExp stop at %', s.xpStopAt)}\${num('xpFrequency', 'Bottles per throw', s.xpFrequency)}\${num('xpDelay', 'Throw delay ticks', s.xpDelay)}\${num('mendBelow', 'Mend when armor below', s.mendBelow, '0.6 = 60%')}
      \${num('gappleBelow', 'Gapple below hp', s.gappleBelow)}\${num('armorHomeBelow', 'Home if armor below', s.armorHomeBelow)}
      \${num('alHealth', 'AutoLog health', s.alHealth)}\${num('alTotems', 'AutoLog totems', s.alTotems)}\${num('alReconnect', 'AutoLog back after s', s.alReconnect)}
    </div>
    \${chk('alEnabled', 'AutoLog (leave when about to die, come back later)', s.alEnabled)}\${chk('abEnabled', 'AntiBot (ignore fake players)', s.abEnabled)}\${chk('crEnabled', 'Criticals on sword hits (packet)', s.crEnabled)}
    <h3>VolytraFly (travel)</h3>
    \${chk('useFlight', 'Fly with an elytra when it\\'s further than "fly above" blocks', s.useFlight)}
    <div class="g4">
      \${num('flyAbove', 'Fly above (blocks)', s.flyAbove)}\${num('flyStartSpeed', 'Start speed', s.flyStartSpeed)}
      \${num('flyMaxSpeed', 'Max speed', s.flyMaxSpeed, 'Blocks per tick. VolytraFly default is 14.999')}\${num('flyAccelStep', 'Accel step', s.flyAccelStep)}
      \${num('flyAccelPlateau', 'Accel plateau', s.flyAccelPlateau)}\${num('flyVerticalSpeed', 'Vertical speed', s.flyVerticalSpeed)}
      \${num('flyCruiseHeight', 'Cruise height', s.flyCruiseHeight)}\${num('flyMaxHeight', 'Max height', s.flyMaxHeight)}
      \${num('flyAntiSlamDistance', 'Anti-slam distance', s.flyAntiSlamDistance)}\${num('flyAntiSlamMinSpeed', 'Anti-slam min speed', s.flyAntiSlamMinSpeed)}
    </div>
  </div>\`
}
// how many rows of a list are on the page right now (not what the server last sent: that may be older)
function rows (prefix, field) { const out = []; for (let i = 0; $(prefix + i + field); i++) out.push(i); return out }
function readArmy () {
  const s = state.army.settings
  const g = id => $(id).value
  const out = {
    area: { x:g('arx'), y:g('ary'), z:g('arz'), radius:g('arr') }, home: { x:g('hmx'), y:g('hmy'), z:g('hmz') },
    lootChest: { x:g('lcx'), y:g('lcy'), z:g('lcz') },
    stations: rows('st', 'n').map(i => ({ name:g('st'+i+'n'), x:g('st'+i+'x'), y:g('st'+i+'y'), z:g('st'+i+'z'), radius:g('st'+i+'r') })),
    restockChests: rows('ch', 'x').map(i => ({ x:g('ch'+i+'x'), y:g('ch'+i+'y'), z:g('ch'+i+'z') })), kit: rows('k', 'i').map(i => ({ item:g('k'+i+'i').trim(), want:g('k'+i+'w'), low:g('k'+i+'l'), wear:g('k'+i+'e') }))
  }
  for (const k of ['digBlocks','waterCost','serverHost','serverPort','serverVersion','proxies','escapeRadius','escapeMargin','escapeSpeed','escapeHeight','escapeTpaTo','escapeTpaEvery','escapeTpyEvery','botsPerProcess','joinDelaySeconds','viewDistance','restockRadius','homeCommand','verifyReason','whisperCommand','commandPrefix','tpaCommand','tpaAcceptCommand','followDistance','followRange',
    'acPlaceMinDamage','acPlaceMaxSelfDamage','acDamageRatio','acBreakMinDamage','acBreakMaxSelfDamage','maxFriendDamage','acRange','acWallRange','acPlaceDelay','acBreakDelay','acAttackFactor','acTicksExisted','acFacePlaceHealth','acFacePlaceArmor','acPredictTicks','acBasePlaceDelay','tickMs','blocksPerTick',
    'ohItem','ohHealth','ohDelay','stEnemyRange','atRange','hfRange','hfVerticalRange','hfSmartRange','amRange','aaMinDamage','aaMaxSelfDamage','aaRange','aaDelay',
    'xpStopAt','xpFrequency','xpDelay','mendBelow','gappleBelow','armorHomeBelow','alHealth','alTotems','alReconnect',
    'flyAbove','flyStartSpeed','flyMaxSpeed','flyAccelStep','flyAccelPlateau','flyVerticalSpeed','flyCruiseHeight','flyMaxHeight','flyAntiSlamDistance','flyAntiSlamMinSpeed']) out[k] = g(k)
  for (const k of ['acAntiSuicide','acInstant','acAwait','acFacePlace','acExtrapolation','acBasePlace','acAssumeBestArmor','acIgnoreNakeds','ohLethal','ohElytra','fpEnabled','fpCenter','fpFlatten','stEnabled','stOnlyHole',
    'atEnabled','atHead','atFace','atLegs','atAntiStep','atIgnoreNakeds','hfEnabled','amEnabled','amSafe','aaEnabled','aaAntiSuicide','alEnabled','abEnabled','crEnabled','useFlight','autoAcceptTpa','restockAfterDeath','escapeSendTpa','escapeAutoTpy','onlyRestockChests','onePerBot','verifyNext']) out[k] = $(k).checked
  return out
}
async function applyServer (reconnect) { await saveArmy(); await api('POST', '/api/army/server', { reconnect }); $('svA').textContent = reconnect ? 'Reconnecting ✓' : 'Every bot updated ✓' }
async function saveArmy () { await api('PUT', '/api/army', readArmy()); dirty = false; await refresh(); renderDetail(true); $('svA').textContent = 'Saved ✓' }
function listEdit (key, removeIndex) {
  const cur = readArmy()[key]
  if (removeIndex == null) cur.push(key === 'stations' ? { name: 'station' + (cur.length + 1), x: 0, y: 64, z: 0, radius: state.army.settings.restockRadius || 12 } : { x: 0, y: 64, z: 0 })
  else cur.splice(removeIndex, 1)
  // keep unsaved edits elsewhere on the page
  Object.assign(state.army.settings, readArmy(), { [key]: cur })
  dirty = true; renderDetail(true); $('svA').textContent = 'Not saved yet'
}
function kitAdd () { state.army.settings.kit = readArmy().kit.concat([{ item:'', want:1, low:0 }]); renderDetail(true) }
function kitDel (i) { const k = readArmy().kit; k.splice(i, 1); state.army.settings.kit = k; dirty = true; renderDetail(true) }
async function listOp (list, action, name) { if (!name) return; await api('POST', '/api/army/list', { list, action, name }); await refresh(); renderDetail(true) }
// (no prompt(): it doesn't work inside the desktop app) - jump to the Orders box instead
function followPrompt () { select(null); setTimeout(() => { const el = $('ordFollow'); if (el) { el.value = state.army.followName || (state.army.owners[0] || ''); el.focus(); el.select() } }, 50) }
async function order (o, name) { await api('POST', '/api/army/order', { order:o, name }); await refresh(); renderDetail(true) }
async function toggleBrain () { await api('POST', '/api/army/brain', { on: state.army.settings.pvpBrain === false }); refresh() }
async function setMode (mode) { await api('POST', '/api/army/mode', { mode }); refresh() }

// ------------------------------------------------------------------ bot page
function botPage (b) {
  const c = b.cfg
  return \`
  \${b.verifyUrl ? \`<div class="note">6b6t wants <b>\${esc(b.username)}</b> verified: <a href="\${esc(b.verifyUrl)}#sky-user=\${esc(b.username)}" target="_blank">open the verify page</a>
    · <button class="small" onclick="navigator.clipboard.writeText('\${esc(b.username)}')">Copy name</button>
    <div class="muted" style="color:var(--yellow)">With the <a href="/sky-verify.user.js" target="_blank">autofill script</a> installed (Tampermonkey), the name is filled in for you: just do the captcha.</div></div>\` : ''}
  \${b.msaCode ? \`<div class="note">Microsoft login: open <a href="\${esc(b.msaCode.url)}" target="_blank">\${esc(b.msaCode.url)}</a> and enter <b>\${esc(b.msaCode.code)}</b></div>\` : ''}
  <div class="card">
    <div class="row"><h2 class="grow">\${esc(b.name || 'New bot')}</h2>
      \${b.running ? \`<button class="stop" onclick="act('stop')">Stop</button>\` : \`<button class="go" onclick="act('start')">Start</button>\`}
      <button onclick="if(confirm('Delete this bot?'))del()">Delete</button></div>
    <div class="row wrap muted">\${esc(b.status)} · \${esc(b.pos || 'offline')} · \${v(b.health)} hp · food \${v(b.food)} · gapples \${v(b.gapples)}</div>
  </div>
  <div class="card" oninput="dirty=true;$('svB').textContent=''">
    <div class="row"><h2 class="grow">Account</h2><span class="saved" id="svB"></span><button class="go" onclick="saveBot()">Save</button></div>
    <div class="g2">
      <div><label>Name in the panel</label><input id="name" value="\${esc(c.name)}"></div>
      <div><label>Login</label><select id="auth"><option value="offline" \${c.auth !== 'microsoft' ? 'selected' : ''}>Cracked (/login password)</option><option value="microsoft" \${c.auth === 'microsoft' ? 'selected' : ''}>Premium (Microsoft)</option></select></div>
      <div><label>Minecraft username</label><input id="username" value="\${esc(c.username)}"></div>
      <div><label>Password (cracked only)</label><input id="password" type="password" value="\${esc(c.password)}"></div>
    </div>
    <h3>Post <span class="muted">(0 0 0 = spread out around the guard area automatically)</span></h3>\${P('po', c.post)}
    <details><summary>Server</summary>
      <div class="g3">\${num('host', 'Host', esc(c.host))}\${num('port', 'Port', c.port)}\${num('version', 'Version', esc(c.version))}
        \${num('portalWalks', 'Portals to walk', c.portalWalks)}\${num('portalWalkSeconds', 'Seconds per portal', c.portalWalkSeconds)}\${num('reconnectSeconds', 'Reconnect after s', c.reconnectSeconds)}\${num('proxy', 'Proxy (blank = from list, none = direct)', esc(c.proxy))}</div>
      \${chk('openVerifyLinkInBrowser', 'Open verify / Microsoft links in my browser', c.openVerifyLinkInBrowser)}
    </details>
  </div>
  <div class="card">
    <div class="row"><input id="say" placeholder="Say something as this bot (or a /command)" onkeydown="if(event.key==='Enter')say()"><button onclick="say()">Send</button></div>
    <div id="log" style="margin-top:8px"></div>
  </div>\`
}
function readBot () {
  const g = id => $(id).value
  return { name:g('name'), auth:g('auth'), username:g('username').trim(), password:g('password'), post:{ x:g('pox'), y:g('poy'), z:g('poz') },
    host:g('host'), port:g('port'), version:g('version'), portalWalks:g('portalWalks'), portalWalkSeconds:g('portalWalkSeconds'),
    reconnectSeconds:g('reconnectSeconds'), proxy:g('proxy').trim(), openVerifyLinkInBrowser:$('openVerifyLinkInBrowser').checked }
}
async function saveBot () { await api('PUT', '/api/bots/' + sel, readBot()); dirty = false; await refresh(); $('svB').textContent = 'Saved ✓' }
async function act (a) { if (dirty) await saveBot(); await api('POST', '/api/bots/' + sel + '/' + a); refresh().then(() => renderDetail(true)) }
async function del () { await api('DELETE', '/api/bots/' + sel); sel = null; await refresh(); renderDetail(true) }
async function say () { const t = $('say').value; if (!t) return; await api('POST', '/api/bots/' + sel + '/say', { text:t }); $('say').value = '' }
async function addBot () {
  const { id } = await api('POST', '/api/bots', { name:'Bot ' + (state.bots.length + 1) })
  await refresh(); select(id)
}

function renderDetail (force) {
  if (sel === 'bulk') {
    if (formFor === 'bulk') return
    formFor = 'bulk'
    $('detail').innerHTML = bulkPage()
    return
  }
  if (sel === 'formation') {
    if (!force && formFor === 'formation') { drawGrid(); formInfo(); return }
    if (!force && dirty) return
    formFor = 'formation'
    $('detail').innerHTML = formPage()
    formSetup()
    return
  }
  const b = state.bots.find(x => x.id === sel)
  if (sel !== null && !b) sel = null
  const key = sel === null ? 'army' : sel
  if (!force && formFor === key && sel === null) {
    // Army page: redraw when the army changed somewhere else (in-game command, another tab), unless you're typing in it
    const now = JSON.stringify(state.army)
    const typing = document.activeElement && $('detail').contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)
    if (now !== lastArmyJson && !dirty && !typing) { lastArmyJson = now; const y = $('detail').scrollTop; $('detail').innerHTML = armyPage(); $('detail').scrollTop = y }
    return
  }
  if (!force && formFor === key) {
    if (b) { // refresh just the header bits on the bot page
      const card = $('detail').querySelector('.card .row.muted'); if (card) card.textContent = \`\${b.status} · \${b.pos || 'offline'} · \${v(b.health)} hp · food \${v(b.food)} · gapples \${v(b.gapples)}\`
    }
    return
  }
  if (!force && dirty) return
  formFor = key
  if (sel === null) lastArmyJson = JSON.stringify(state.army)
  $('detail').innerHTML = sel === null ? armyPage() : botPage(b)
  if (b) { lastLine = 0; pollLog() }
}


// ------------------------------------------------------------------ picture mode
const GW = 48, GH = 28, CP = 16
let fcells = new Set(), ftool = 'draw', fdown = false
function formPage () {
  const f = state.army.settings.formation || {}
  const o = f.origin || { x:0, y:0, z:0 }
  const opt = (id, vals, cur) => '<select id="' + id + '">' + vals.map(v => '<option value="' + v[0] + '"' + (String(cur) === String(v[0]) ? ' selected' : '') + '>' + v[1] + '</option>').join('') + '</select>'
  const shapes = (state.shapes || []).map(n => [n, n])
  const on = state.bots.filter(b => b.running).length
  return '<div class="card"><div class="row"><h2 class="grow">Picture mode</h2><span class="saved" id="svF"></span>' +
    '<button onclick="saveForm(false)">Save</button><button class="go" onclick="saveForm(true)">Form up!</button></div>' +
    '<div class="muted" id="fInfo"></div>' +
    '<div class="tools"><button id="tDraw" onclick="setTool(\\'draw\\')">✏️ Draw</button><button id="tErase" onclick="setTool(\\'erase\\')">Erase</button>' +
    '<button onclick="fcells.clear();fdirty()">Clear</button><button onclick="centerCells()">Centre</button>' +
    '<span class="muted">right-click erases too</span></div>' +
    '<canvas id="grid" width="' + (GW * CP) + '" height="' + (GH * CP) + '"></canvas>' +
    '<div class="tools">' + opt('fShape', shapes, 'heart') + '<input id="fCount" type="number" min="1" max="500" value="' + Math.max(1, on || state.bots.length || 10) + '" style="width:70px"> dots ' +
    '<button onclick="makeShape()">Make shape</button>' +
    '<input id="fText" placeholder="text, e.g. SKY or <3" style="width:180px"><button onclick="makeText()">Write text</button></div>' +
    '</div><div class="card" oninput="dirty=true;$(\\'svF\\').textContent=\\'\\'"><h2>How it sits in the world</h2>' +
    '<div class="g4">' +
    '<div><label>Style</label>' + opt('fOrient', [['ground', 'Ground (standing)'], ['sky', 'Sky (flat, hovering)'], ['wall', 'Wall (upright, hovering)']], f.orientation) + '</div>' +
    '<div><label>Blocks between dots</label><input id="fSpacing" value="' + (f.spacing || 1) + '"></div>' +
    '<div><label>Height (sky / wall)</label><input id="fHeight" value="' + (f.height || 10) + '"></div>' +
    '<div><label>Rotate (ground / sky)</label>' + opt('fRot', [[0, '0°'], [90, '90°'], [180, '180°'], [270, '270°']], f.rotation || 0) + '</div>' +
    '<div><label>Wall runs along</label>' + opt('fAxis', [['x', 'X (faces north/south)'], ['z', 'Z (faces east/west)']], f.wallAxis) + '</div>' +
    '<div><label>Bots face</label>' + opt('fFacing', [['south', 'South'], ['north', 'North'], ['east', 'East'], ['west', 'West'], ['center', 'The middle'], ['out', 'Outwards']], f.facing) + '</div>' +
    '</div><h3>Middle of the picture <span class="muted">(0 0 0 = guard area centre)</span></h3>' +
    '<div class="g3"><div><label>X</label><input id="fox" value="' + o.x + '"></div><div><label>Y</label><input id="foy" value="' + o.y + '"></div><div><label>Z</label><input id="foz" value="' + o.z + '"></div></div>' +
    '<label class="check"><input type="checkbox" id="fFight"' + (f.fight ? ' checked' : '') + '> Break formation to fight enemies in the guard area</label>' +
    '<p class="muted">In game: <code>!form heart</code>, <code>!form star 20</code>, <code>!form text SKY</code>, <code>!form sky</code> / <code>wall</code> / <code>ground</code>, <code>!form</code> to form up, <code>!form off</code> to go back to guarding. ' +
    'Sky and wall pictures need an elytra on every bot (they hover with VolytraFly).</p></div>'
}
function cellsFromState () {
  const f = state.army.settings.formation || {}
  fcells = new Set((f.cells || []).map(c => c[0] + ',' + c[1]))
  centerCells(true)
}
function centerCells (quiet) {
  const arr = [...fcells].map(k => k.split(',').map(Number))
  if (!arr.length) { drawGrid(); return }
  const minX = Math.min(...arr.map(c => c[0])), maxX = Math.max(...arr.map(c => c[0]))
  const minY = Math.min(...arr.map(c => c[1])), maxY = Math.max(...arr.map(c => c[1]))
  const ox = Math.floor((GW - (maxX - minX + 1)) / 2) - minX, oy = Math.floor((GH - (maxY - minY + 1)) / 2) - minY
  fcells = new Set(arr.map(c => (c[0] + ox) + ',' + (c[1] + oy)))
  if (!quiet) fdirty(); else drawGrid()
}
function fdirty () { dirty = true; if ($('svF')) $('svF').textContent = ''; drawGrid(); formInfo() }
function setTool (t) { ftool = t; $('tDraw').classList.toggle('on', t === 'draw'); $('tErase').classList.toggle('on', t === 'erase') }
function formInfo () {
  const el = $('fInfo'); if (!el) return
  const on = state.bots.filter(b => b.running).length
  const n = fcells.size
  const or = ($('fOrient') || {}).value || 'ground'
  el.textContent = n + ' dots · ' + on + ' bots on' + (on && on < n ? ' · not enough bots: the top ' + on + ' dots get filled' : '') + (on > n ? ' · ' + (on - n) + ' spare bots wait' : '') + (or !== 'ground' ? ' · hovering: every bot needs an elytra' : '') + (state.army.mode === 'formation' ? ' · FORMED UP' : '')
}
function drawGrid () {
  const cv = $('grid'); if (!cv) return
  const g = cv.getContext('2d')
  g.clearRect(0, 0, cv.width, cv.height)
  g.strokeStyle = '#1b1b24'; g.lineWidth = 1
  for (let x = 0; x <= GW; x++) { g.beginPath(); g.moveTo(x * CP + 0.5, 0); g.lineTo(x * CP + 0.5, GH * CP); g.stroke() }
  for (let y = 0; y <= GH; y++) { g.beginPath(); g.moveTo(0, y * CP + 0.5); g.lineTo(GW * CP, y * CP + 0.5); g.stroke() }
  // which drawn cells have a bot standing in them (cells come back relative to the picture's corner)
  const arr = [...fcells].map(k => k.split(',').map(Number))
  const minX = arr.length ? Math.min(...arr.map(c => c[0])) : 0, minY = arr.length ? Math.min(...arr.map(c => c[1])) : 0
  const saved = (state.army.settings.formation || {}).cells || []
  const sMinX = saved.length ? Math.min(...saved.map(c => c[0])) : 0, sMinY = saved.length ? Math.min(...saved.map(c => c[1])) : 0
  const taken = new Map()
  for (const b of state.bots) if (b.dot) taken.set((b.dot[0] - sMinX + minX) + ',' + (b.dot[1] - sMinY + minY), b.name || b.username)
  for (const [x, y] of arr) {
    g.fillStyle = '#ff5fae'
    g.beginPath(); g.arc(x * CP + CP / 2, y * CP + CP / 2, CP / 2 - 2, 0, Math.PI * 2); g.fill()
    if (taken.has(x + ',' + y)) { g.strokeStyle = '#3ecf8e'; g.lineWidth = 2; g.stroke(); g.lineWidth = 1 }
  }
}
function formSetup () {
  cellsFromState(); setTool(ftool); formInfo()
  const cv = $('grid')
  const at = (e) => { const r = cv.getBoundingClientRect(); return [Math.floor((e.clientX - r.left) / r.width * GW), Math.floor((e.clientY - r.top) / r.height * GH)] }
  let erase = false
  const paint = (e) => { const [x, y] = at(e); if (x < 0 || y < 0 || x >= GW || y >= GH) return; const k = x + ',' + y; if (erase) fcells.delete(k); else fcells.add(k); fdirty() }
  cv.oncontextmenu = (e) => e.preventDefault()
  cv.onpointerdown = (e) => { fdown = true; erase = ftool === 'erase' || e.button === 2; cv.setPointerCapture(e.pointerId); paint(e) }
  cv.onpointermove = (e) => { if (fdown) paint(e) }
  cv.onpointerup = () => { fdown = false }
}
async function makeShape () {
  const r = await fetch('/api/formation/shape?name=' + encodeURIComponent($('fShape').value) + '&n=' + ($('fCount').value || 10)).then(r => r.json())
  fcells = new Set(r.cells.map(c => c[0] + ',' + c[1])); centerCells(); fName = $('fShape').value
}
async function makeText () {
  const t = $('fText').value; if (!t) return
  const r = await fetch('/api/formation/text?t=' + encodeURIComponent(t)).then(r => r.json())
  if (!r.cells.length) return alert('No letters I can draw in that (A-Z, 0-9, ! ? - + . < > and <3)')
  fcells = new Set(r.cells.map(c => c[0] + ',' + c[1])); centerCells(); fName = 'text: ' + t
}
let fName = null
async function saveForm (formUp) {
  const f = state.army.settings.formation || {}
  const formation = { name: fName || f.name || 'drawing', cells: [...fcells].map(k => k.split(',').map(Number)),
    spacing: $('fSpacing').value, orientation: $('fOrient').value, height: $('fHeight').value, rotation: $('fRot').value,
    wallAxis: $('fAxis').value, facing: $('fFacing').value, fight: $('fFight').checked, origin: { x: $('fox').value, y: $('foy').value, z: $('foz').value } }
  if (!formation.cells.length) return alert('Draw something first')
  await api('PUT', '/api/army', { formation })
  dirty = false; fName = null
  if (formUp) await api('POST', '/api/army/mode', { mode: 'formation' })
  await refresh(); formInfo(); drawGrid(); $('svF').textContent = formUp ? 'Forming up ✓' : 'Saved ✓'
}


// ------------------------------------------------------------------ add many bots
function bulkPage () {
  return '<div class="card"><h2>Add many bots</h2>' +
    '<p class="muted">Either paste accounts, one per line as <code>name</code> or <code>name:password</code>, or make a numbered set (Sky001, Sky002, ...) that all use the same password. Names already in the panel are skipped.</p>' +
    '<label>Accounts</label><textarea id="bLines" rows="8" style="width:100%;background:var(--card2);color:var(--text);border:1px solid var(--line);border-radius:7px;padding:8px;font:13px Consolas,monospace" placeholder="SkyGuard1:password\\nSkyGuard2:password"></textarea>' +
    '<h3>...or a numbered set</h3><div class="g4"><div><label>Name start</label><input id="bPrefix" placeholder="SkyBot"></div><div><label>How many</label><input id="bCount" value="10"></div>' +
    '<div><label>First number</label><input id="bStart" value="1"></div><div><label>Password (cracked)</label><input id="bPass" type="password"></div></div>' +
    '<h3>Server <span class="muted">(blank = 6b6t defaults)</span></h3><div class="g3"><div><label>Host</label><input id="bHost" placeholder="6b6t.org"></div><div><label>Port</label><input id="bPort" placeholder="25565"></div><div><label>Version</label><input id="bVer" placeholder="1.21.11"></div></div>' +
    '<div class="row" style="margin-top:12px"><button class="go" onclick="bulkAdd()">Add bots</button><span class="saved" id="bOut"></span></div>' +
    '<p class="muted">Lots of bots: they log in one at a time (Army settings → Seconds between logins) and run in groups (Bots per process), so one crashing group can\\'t take the rest down. Each bot uses roughly 20 MB of memory.</p></div>'
}
async function bulkAdd () {
  const lines = $('bLines').value.split('\\n').map(x => x.trim()).filter(Boolean)
  const body = lines.length ? { lines } : { prefix: $('bPrefix').value.trim(), count: $('bCount').value, start: $('bStart').value, password: $('bPass').value }
  if (!lines.length && !body.prefix) return alert('Paste some accounts or fill in a name start')
  for (const [k, id] of [['host', 'bHost'], ['port', 'bPort'], ['version', 'bVer']]) if ($(id).value.trim()) body[k] = $(id).value.trim()
  const r = await api('POST', '/api/bots/bulk', body)
  $('bOut').textContent = 'Added ' + r.added + (r.bad.length ? ' (bad names: ' + r.bad.slice(0, 5).join(', ') + ')' : '') + ' ✓'
  await refresh()
}

async function pollLog () {
  if (!sel || !$('log')) return
  const id = sel
  const { lines } = await fetch('/api/bots/' + id + '/logs?since=' + lastLine).then(r => r.json())
  if (id !== sel || !$('log')) return
  if (lines.length) {
    const el = $('log'); const atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 30
    el.insertAdjacentHTML('beforeend', lines.map(l => esc(l.line)).join('\\n') + '\\n')
    lastLine = lines[lines.length - 1].n
    if (atEnd) el.scrollTop = el.scrollHeight
  }
}

async function refresh () {
  state = await fetch('/api/state').then(r => r.json())
  renderList()
}
setInterval(async () => { await refresh(); renderDetail(false); pollLog() }, 1500)
refresh().then(() => renderDetail(true))
</script>
</body>
</html>`

module.exports = { PAGE }
