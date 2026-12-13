// Kero - receptor oficial da Meta (WhatsApp Cloud API). Fase de teste.
// Nao grava nem imprime dados de cliente: so registra tipo e quantidade.
const http = require('http');
const crypto = require('crypto');
const PORT = process.env.PORT || 3000;
const VERIFY = process.env.META_VERIFY_TOKEN || '';
const APP_SECRET = process.env.META_APP_SECRET || '';
let recebidos = 0, ultimo = null;

function assinaturaOk(raw, sig) {
  if (!APP_SECRET) return true; // ate o segredo do app ser colado no Railway
  if (!sig || !sig.startsWith('sha256=')) return false;
  const h = crypto.createHmac('sha256', APP_SECRET).update(raw).digest('hex');
  const a = Buffer.from(sig.slice(7)), b = Buffer.from(h);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/' || u.pathname === '/saude') {
    res.writeHead(200, {'content-type':'application/json'});
    return res.end(JSON.stringify({ok:true, servico:'kero-meta-webhook', recebidos, ultimo, token_configurado: !!VERIFY, segredo_configurado: !!APP_SECRET}));
  }
  if (u.pathname !== '/webhook') { res.writeHead(404); return res.end(); }
  if (req.method === 'GET') {
    const ok = VERIFY && u.searchParams.get('hub.mode') === 'subscribe' && u.searchParams.get('hub.verify_token') === VERIFY;
    console.log('verificacao meta:', ok ? 'aceita' : 'recusada');
    res.writeHead(ok ? 200 : 403, {'content-type':'text/plain'});
    return res.end(ok ? (u.searchParams.get('hub.challenge') || '') : 'forbidden');
  }
  if (req.method === 'POST') {
    const parts = [];
    req.on('data', c => parts.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(parts);
      if (!assinaturaOk(raw, req.headers['x-hub-signature-256'])) {
        console.log('evento recusado: assinatura invalida'); res.writeHead(401); return res.end();
      }
      res.writeHead(200); res.end('ok');
      try {
        const j = JSON.parse(raw.toString('utf8'));
        const resumo = [];
        for (const e of j.entry || []) for (const ch of e.changes || []) {
          const v = ch.value || {};
          resumo.push(`${ch.field}: msgs=${(v.messages||[]).length} status=${(v.statuses||[]).length} tipos=${(v.messages||[]).map(m=>m.type).join(',')}`);
        }
        recebidos++; ultimo = new Date().toISOString();
        console.log('evento meta', j.object, resumo.join(' | '));
      } catch (_e) { console.log('evento meta: corpo nao-JSON'); }
    });
    return;
  }
  res.writeHead(405); res.end();
}).listen(PORT, () => console.log('kero-meta-webhook na porta', PORT));
