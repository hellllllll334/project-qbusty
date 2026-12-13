// Userscript the panel serves at http://localhost:4041/sky-verify.user.js (install it in Tampermonkey / Violentmonkey).
// On a 6b6t verify page it fills in the bot's username, ticks the "this is my account" box and picks the play reason,
// so all that's left is the captcha (you do that yourself). Once the page says the account is verified it tells the
// panel, which reconnects that bot straight away, and then it opens the next bot that needs verifying.
// The name comes from the link the panel opened (#sky-user=Name), or failing that from the panel itself.
module.exports = (port) => `// ==UserScript==
// @name         Project Qbusty - verify autofill
// @namespace    project-qbusty
// @version      2.0
// @description  Fills in 6b6t verify pages for your bots (name, box, reason); you do the captcha, then it reconnects the bot and opens the next one
// @match        https://verify.6b6t.org/*
// @match        https://verify.enderdash.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @connect      localhost
// @run-at       document-idle
// ==/UserScript==
(function () {
  'use strict'
  const PANEL = 'http://localhost:${port}'
  const SUCCESS = /(?<!un)\\bverified\\b|(?<!un)\\bsuccess(?:ful(?:ly)?)?\\b|you\\s+can\\s+now|verification\\s+(?:complete|successful|succeeded)|thank\\s+you/i
  const ERROR = /error|failed|invalid|expired|try again|something went wrong/i
  const fromHash = () => { const m = /sky-user=([A-Za-z0-9_]{1,16})/.exec(location.hash); return m ? m[1] : null }

  // The name survives the redirect in the #hash; keep it in case the page drops it
  let name = fromHash()
  if (name) GM_setValue('lastUser:' + location.pathname, name)
  else name = GM_getValue('lastUser:' + location.pathname, null)

  function panel (method, path, body, cb) {
    GM_xmlhttpRequest({
      method,
      url: PANEL + path,
      headers: method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-Sky-Panel': '1' },
      data: body ? JSON.stringify(body) : undefined,
      onload: (r) => { try { cb(JSON.parse(r.responseText)) } catch (e) { cb(null) } },
      onerror: () => cb(null)
    })
  }

  // React pages ignore .value = ...; use the native setter and fire the events they listen for
  function setValue (input, value) {
    const proto = Object.getPrototypeOf(input)
    const setter = Object.getOwnPropertyDescriptor(proto, 'value') || Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')
    setter.set.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }

  // A real-looking click (pointer + mouse events) - the page's dropdowns and checkboxes listen for pointerdown
  function press (el) {
    const r = el.getBoundingClientRect()
    const o = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0, pointerType: 'mouse', isPrimary: true }
    for (const t of ['pointerover', 'pointerenter', 'mouseover', 'pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
      el.dispatchEvent(t.startsWith('pointer') && window.PointerEvent ? new PointerEvent(t, o) : new MouseEvent(t, o))
    }
    el.click()
  }

  const visible = (el) => el && el.offsetParent !== null

  function findField () {
    const byId = document.querySelector('#challenge-field-username')
    if (visible(byId)) return byId
    const inputs = [...document.querySelectorAll('input')].filter(i => {
      const t = (i.type || 'text').toLowerCase()
      return ['text', 'search', ''].includes(t) && visible(i) && !i.disabled && !i.readOnly
    })
    const hint = /user|name|ign|player|minecraft|nick|account/i
    return inputs.find(i => hint.test([i.name, i.id, i.placeholder, i.getAttribute('aria-label'), i.autocomplete].join(' '))) ||
      (inputs.length === 1 ? inputs[0] : null)
  }

  // "This is my account" box: a role=checkbox button, or a plain checkbox
  function tickBox () {
    const box = document.querySelector('[role="checkbox"][aria-labelledby="challenge-field-confirm-label"]') ||
      document.querySelector('form [role="checkbox"]') || document.querySelector('form input[type="checkbox"]')
    if (!box) return null
    const ticked = () => box.getAttribute('aria-checked') === 'true' || box.checked === true || box.getAttribute('data-state') === 'checked'
    if (!ticked()) press(box)
    return ticked()
  }

  // Play reason dropdown: open it and pick the option closest to the reason set in the panel
  let reasonTries = 0
  function pickReason (reason) {
    const trigger = document.querySelector('#challenge-field-play_reason')
    if (!trigger) return null
    const val = trigger.querySelector('[data-slot="select-value"]')
    const current = () => (trigger.getAttribute('data-placeholder') === null && val && val.textContent.trim()) || null
    if (current()) return current()
    if (reasonTries++ > 8) return null
    const options = [...document.querySelectorAll('[role="option"], [data-slot="select-item"]')]
    if (!options.length) { press(trigger); return null }
    const want = reason.toLowerCase()
    const words = want.split(/\\s+/).filter(w => w.length > 2)
    const score = (o) => { const t = o.textContent.toLowerCase(); return t.includes(want) ? 100 : words.filter(w => t.includes(w)).length }
    const best = options.slice().sort((a, b) => score(b) - score(a))[0]
    press(best)
    return null
  }

  function banner (text, color) {
    let b = document.getElementById('sky-verify-banner')
    if (!b) {
      b = document.createElement('div')
      b.id = 'sky-verify-banner'
      b.style.cssText = 'position:fixed;top:10px;right:10px;z-index:2147483647;background:#15151c;color:#ff8cc6;border:1px solid #ff5fae;border-radius:8px;padding:8px 12px;font:14px sans-serif;box-shadow:0 4px 16px #0008;max-width:360px'
      document.body.appendChild(b)
    }
    b.style.color = color || '#ff8cc6'
    b.textContent = text
  }

  // After the form was filled: watch for the page saying it worked, then tell the panel and go to the next bot
  function watchResult (n) {
    let reported = false
    // Only look for the result once Verify was pressed (the page itself mentions "verified" before that)
    let pressedAt = 0
    let baseline = 0
    const successCount = (t) => (t.match(new RegExp(SUCCESS.source, 'gi')) || []).length
    const arm = (e) => {
      const t = e.target && e.target.closest ? e.target.closest('button, [type="submit"]') : null
      if (e.type === 'submit' || (t && (t.type === 'submit' || /verify|submit/i.test(t.textContent || '')))) {
        pressedAt = Date.now()
        baseline = successCount((document.body && document.body.innerText) || '') // what the page already said
      }
    }
    document.addEventListener('submit', arm, true)
    document.addEventListener('click', arm, true)
    let goneCount = 0
    const timer = setInterval(() => {
      if (reported || !pressedAt) return
      goneCount = findField() ? 0 : goneCount + 1
      const formGone = goneCount >= 2
      const text = (document.body && document.body.innerText) || ''
      // Worked = a NEW success message and no error, or the form went away without an error
      const newSuccess = successCount(text) > baseline
      const err = ERROR.test(text)
      const ok = !err && (formGone || newSuccess)
      if (!ok) { if (err) banner('Project Qbusty: the page shows an error for ' + n + ' - do the captcha (again) and press Verify', '#ffcc66'); return }
      reported = true
      clearInterval(timer)
      banner('Project Qbusty: ' + n + ' verified! Reconnecting it...', '#7ee787')
      panel('POST', '/api/verifydone', { u: location.href }, (r) => {
        if (!r) { banner('Project Qbusty: ' + n + ' verified, but the panel did not answer (is it open?). It reconnects on its own within a minute.', '#ffcc66'); return }
        if (r.next) {
          banner('Project Qbusty: ' + n + ' verified and reconnecting. Next: ' + r.next.username + '...', '#7ee787')
          setTimeout(() => { location.href = r.next.url + '#sky-user=' + encodeURIComponent(r.next.username) }, 2500)
        } else banner('Project Qbusty: ' + n + ' verified and reconnecting. No more bots waiting.', '#7ee787')
      })
    }, 1000)
  }

  function fill (n, reason) {
    let nameDone = false
    let boxDone = false
    let reasonDone = false
    let watching = false
    const step = () => {
      const f = findField()
      if (!f) return
      if (f.value !== n) setValue(f, n)
      nameDone = f.value === n
      if (!boxDone) boxDone = tickBox() !== false
      if (!reasonDone) reasonDone = !!pickReason(reason) || !document.querySelector('#challenge-field-play_reason') || reasonTries > 8
      const left = [!boxDone && 'tick the box', !reasonDone && 'pick the reason'].filter(Boolean)
      banner('Project Qbusty: filled in ' + n + '. ' + (left.length ? 'Please ' + left.join(' and ') + ', then ' : 'Now ') + 'do the captcha and press Verify.')
      if (nameDone && !watching) { watching = true; watchResult(n) }
    }
    step()
    const obs = new MutationObserver(() => { if (!(nameDone && boxDone && reasonDone)) step() })
    obs.observe(document.documentElement, { childList: true, subtree: true, attributes: true })
    // a few slow retries for the dropdown, then stop watching for changes
    let n2 = 0
    const iv = setInterval(() => { if (++n2 > 10 || (nameDone && boxDone && reasonDone)) clearInterval(iv); else step() }, 700)
    setTimeout(() => { obs.disconnect(); if (!nameDone) banner('Project Qbusty: no username box on this page (' + n + ')', '#ffcc66') }, 30000)
  }

  panel('GET', '/api/verifyname?u=' + encodeURIComponent(location.href), null, (r) => {
    const reason = (r && r.reason) || 'playing with friends'
    const n = name || (r && r.username)
    if (n) fill(n, reason)
  })
})()
`
