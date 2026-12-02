const os = require('os')
const { spawn } = require('child_process')

/**
 * Tự động tìm IPv4 Wi-Fi/LAN thật của máy (bỏ qua card mạng ảo VMware/VirtualBox/Hyper-V/WSL)
 * để Expo Go trên iOS & Android luôn nhận đúng hostUri ở mọi mạng.
 */
function detectBestLanIp() {
  const interfaces = os.networkInterfaces()
  const candidates = []

  const virtualPattern = /vmware|vmnet|virtualbox|vbox|vethernet|hyper-v|wsl|loopback|tailscale|zerotier|hamachi|bluetooth/i

  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!addrs) continue
    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal) continue
      if (addr.address.startsWith('169.254.')) continue

      let score = 0
      if (virtualPattern.test(name)) score -= 100
      if (/wi-?fi|wlan|wireless|airport|en0/i.test(name)) score += 50
      else if (/ethernet|eth\d+/i.test(name)) score += 30
      if (addr.address === '192.168.137.1') score -= 20 // Windows Mobile Hotspot / ICS default
      if (addr.address.startsWith('192.168.') || addr.address.startsWith('10.')) score += 10

      candidates.push({ name, address: addr.address, score })
    }
  }

  candidates.sort((a, b) => b.score - a.score)
  return candidates[0] || null
}

const best = detectBestLanIp()
const env = { ...process.env }

if (best && !env.REACT_NATIVE_PACKAGER_HOSTNAME) {
  env.REACT_NATIVE_PACKAGER_HOSTNAME = best.address
  console.log('====================================================')
  console.log(`[GearTech Mobile] IP mạng tự động (${best.name}): ${best.address}`)
  console.log(`[GearTech Mobile] URL cho Expo Go (iOS/Android): exp://${best.address}:8081`)
  console.log(`[GearTech Mobile] Backend API tự động: http://${best.address}:5000/api`)
  console.log('====================================================')
} else if (env.REACT_NATIVE_PACKAGER_HOSTNAME) {
  console.log(`[GearTech Mobile] Dùng IP từ REACT_NATIVE_PACKAGER_HOSTNAME: ${env.REACT_NATIVE_PACKAGER_HOSTNAME}`)
} else {
  console.warn('[GearTech Mobile] Không tìm thấy IP LAN phù hợp, Expo sẽ tự chọn mặc định.')
}

const extraArgs = process.argv.slice(2)
const expoArgs = ['expo', 'start', ...(extraArgs.length ? extraArgs : ['--go', '--host', 'lan', '-c'])]

const child = spawn('npx', expoArgs, {
  stdio: 'inherit',
  shell: true,
  env,
})

child.on('exit', (code) => process.exit(code ?? 0))
