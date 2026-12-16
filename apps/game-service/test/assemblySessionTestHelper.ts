import type { AssemblySession } from '@/application/assembly/AssemblySession'

export function fakeAssemblySession(gameId: string): AssemblySession {
  return { gameId, setHandlers: () => {}, announceClosed: () => {} } as unknown as AssemblySession
}
