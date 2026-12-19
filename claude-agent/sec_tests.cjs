// Test 1: Gateway URL exposure
console.log('Finding 1: Gateway URL Exposed to Browser')
console.log('  Location: server/routes/system.js:83')
console.log('  Code: baseUrl: base,')
console.log('  Impact: Browser can see gateway URL (default: http://127.0.0.1:3001)')
console.log('  Severity: MEDIUM - Could aid reconnaissance, not direct auth bypass')
console.log('')

// Test 2: Proxy loop condition  
console.log('Finding 2: Proxy Loop Vulnerability in Dev Mode')
console.log('  Condition: req.path.startsWith("/api/") fails for:')
console.log('    - /apixyz (no /api/ prefix)')
console.log('    - /API/health (case sensitive)')
console.log('  Impact: Infinite proxy loop between Express(4400) and Vite(5173)')
console.log('  Severity: HIGH - DoS, resource exhaustion, crashes')
console.log('')

// Test 3: Spawn arg
console.log('Finding 3: Spawn Arg Type Issue')
const { spawnSync } = require('child_process')
const r = spawnSync('node',['-e','console.log(process.argv[2])'],[123],{encoding:'utf8'})
console.log("  spawn(['node'], ['-e',...], [123] - args: ", r.stdout.trim())

// Test 4: Port validation
console.log('Finding 4: Port Validation Missing')
let p = parseInt('',10)
console.log('  parseInt("") =', p, 'isNaN:', Number.isNaN(p))
console.log('  If CLAUDE_AGENT_VITE_PORT="abc" -> NaN port, falls through to probe loop')
