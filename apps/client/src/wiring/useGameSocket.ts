/*
 * Authors:
 * Hanan Choudhary Hadayat- s253866
 * Nathan Dane - s244832
 * Pratha - s261483
 */

import { useCallback, useEffect, useState } from 'react'
import type { Socket } from 'socket.io-client'
import { createSocket, type GameSocket } from '../transport/socket.ts'

export type SocketStatus = 'connecting' | 'connected' | 'connection-error' | 'unauthenticated' | 'disconnected'

export default function useGameSocket() {
  const [socket, setSocket] = useState<GameSocket>(() => createSocket())
  const [status, setStatus] = useState<SocketStatus>('connecting')
  const [error, setError] = useState<string | null>(null)

  const connect = useCallback(() => {
    setStatus('connecting')
    setError(null)
    socket.connect()
  }, [socket])

  useEffect(() => {
    const handleConnect = () => {
      setStatus('connected')
      setError(null)
    }
    const handleConnectError = (error: Error) => {
      if (error.message === 'SOCKET_SESSION_EXPIRED') {
        setSocket(createSocket(true))
        return
      }
      if (error.message === 'UNAUTHENTICATED') {
        setStatus('unauthenticated')
        setError(null)
        return
      }
      setStatus('connection-error')
      setError('Could not connect to the Game Service.')
    }
    const handleDisconnect = (reason: Socket.DisconnectReason) => {
      setStatus('disconnected')
      setError('Connection lost. Reconnecting…')
      if (reason === 'io server disconnect') socket.connect()
    }

    socket.on('connect', handleConnect)
    socket.on('connect_error', handleConnectError)
    socket.on('disconnect', handleDisconnect)
    socket.connect()

    return () => {
      socket.off('connect', handleConnect)
      socket.off('connect_error', handleConnectError)
      socket.off('disconnect', handleDisconnect)
      socket.disconnect()
    }
  }, [connect, socket])

  return { connect, error, socket, status }
}
