// Proxies: reading a proxy line, and connecting through it (SOCKS5, or HTTP CONNECT).
// Accepted lines:  host:port   host:port:user:pass   user:pass@host:port   (optionally socks5:// or http:// in front)
const net = require('net')
const { SocksClient } = require('socks')

function parseProxy (line) {
  let s = String(line || '').trim()
  if (!s) return null
  let type = 'auto'
  const pre = /^(socks5?|https?):\/\//i.exec(s)
  if (pre) { type = /^http/i.test(pre[1]) ? 'http' : 'socks5'; s = s.slice(pre[0].length) }
  let m = /^([^:@\s]+):([^@\s]*)@([^:@\s]+):(\d+)$/.exec(s) // user:pass@host:port
  if (m) return { type, user: m[1], pass: m[2], host: m[3], port: Number(m[4]) }
  m = /^([^:@\s]+):(\d+):([^:\s]+):(\S+)$/.exec(s) // host:port:user:pass
  if (m) return { type, host: m[1], port: Number(m[2]), user: m[3], pass: m[4] }
  m = /^([^:@\s]+):(\d+)$/.exec(s) // host:port
  if (m) return { type, host: m[1], port: Number(m[2]) }
  return null
}

/** host:port of a proxy line (what makes two proxies "the same IP"). */
function proxyKey (line) { const p = parseProxy(line); return p ? `${p.host}:${p.port}` : String(line || '').trim() }

function viaSocks (proxy, host, port) {
  return SocksClient.createConnection({
    proxy: { host: proxy.host, port: proxy.port, type: 5, userId: proxy.user, password: proxy.pass },
    command: 'connect',
    destination: { host, port },
    timeout: 15000
  }).then(info => info.socket)
}

function viaHttp (proxy, host, port) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(proxy.port, proxy.host)
    const timer = setTimeout(() => { sock.destroy(); reject(new Error('HTTP proxy timed out')) }, 15000)
    sock.once('error', (e) => { clearTimeout(timer); reject(e) })
    sock.once('connect', () => {
      const auth = proxy.user ? `Proxy-Authorization: Basic ${Buffer.from(`${proxy.user}:${proxy.pass}`).toString('base64')}\r\n` : ''
      sock.write(`CONNECT ${host}:${port} HTTP/1.1\r\nHost: ${host}:${port}\r\n${auth}\r\n`)
    })
    let buf = Buffer.alloc(0)
    const onData = (d) => {
      buf = Buffer.concat([buf, d])
      const end = buf.indexOf('\r\n\r\n')
      if (end < 0) return
      sock.removeListener('data', onData)
      clearTimeout(timer)
      const status = /^HTTP\/1\.[01] (\d{3})/.exec(buf.slice(0, end).toString())
      if (!status || status[1] !== '200') { sock.destroy(); return reject(new Error(`HTTP proxy said ${status ? status[1] : 'something odd'}`)) }
      const rest = buf.slice(end + 4)
      if (rest.length) sock.unshift(rest)
      resolve(sock)
    }
    sock.on('data', onData)
  })
}

/** A socket to host:port through the proxy. 'auto' tries SOCKS5 first, then HTTP CONNECT. */
async function connectThrough (proxy, host, port) {
  if (proxy.type === 'socks5') return viaSocks(proxy, host, port)
  if (proxy.type === 'http') return viaHttp(proxy, host, port)
  try { return await viaSocks(proxy, host, port) } catch (e) {
    try { return await viaHttp(proxy, host, port) } catch (e2) { throw new Error(`SOCKS5: ${e.message}; HTTP: ${e2.message}`) }
  }
}

module.exports = { parseProxy, proxyKey, connectThrough }
