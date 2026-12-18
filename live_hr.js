// Live heart rate from any Bluetooth heart rate broadcaster (Garmin watch, chest strap).
// Chrome or Edge only, on localhost or https, and connectHR() must run inside a click handler.
//
//   import { connectHR } from './live_hr.js'
//   button.onclick = () => connectHR(bpm => ..., status => ...)

export function parseHR(view) {
  const wide = view.getUint8(0) & 1 // flag bit 0: bpm is 16-bit
  return wide ? view.getUint16(1, true) : view.getUint8(1)
}

export async function connectHR(onBpm, onStatus = () => {}) {
  if (!navigator.bluetooth) throw new Error('No Web Bluetooth here. Use Chrome on localhost or https.')
  const device = await navigator.bluetooth.requestDevice({ filters: [{ services: ['heart_rate'] }] })
  let stopped = false

  const open = async () => {
    onStatus('connecting')
    const server = await device.gatt.connect()
    const service = await server.getPrimaryService('heart_rate')
    const ch = await service.getCharacteristic('heart_rate_measurement')
    ch.addEventListener('characteristicvaluechanged', e => {
      const bpm = parseHR(e.target.value)
      if (bpm > 0) onBpm(bpm) // 0 means the sensor has no reading yet
    })
    await ch.startNotifications()
    onStatus('connected')
  }

  device.addEventListener('gattserverdisconnected', async () => {
    for (let i = 0; i < 5 && !stopped; i++) {
      onStatus('reconnecting')
      await new Promise(r => setTimeout(r, 2000))
      if (stopped) return
      try { return await open() } catch { /* out of range, try again */ }
    }
    onStatus('disconnected')
  })

  await open()
  return { name: device.name, stop() { stopped = true; device.gatt.disconnect(); onStatus('disconnected') } }
}
