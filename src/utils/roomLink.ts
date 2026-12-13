export function buildRoomInviteUrl(roomCode: string): string {
  const clean = roomCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4)
  return `${window.location.origin}${window.location.pathname}#room=${clean}`
}

export function extractRoomFromHash(hash: string): string | null {
  if (!hash) return null
  const match = hash.match(/^#room=([a-z0-9]{4})$/i)
  return match ? match[1].toUpperCase() : null
}
