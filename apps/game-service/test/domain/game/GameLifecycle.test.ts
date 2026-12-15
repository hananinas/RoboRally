import { describe, expect, it } from 'vitest'
import { GameLifecycle, GAME_PHASES } from '@/domain/game/GameLifecycle'

describe('GameLifecycle', () => {
  it('starts active in the given phase', () => {
    const lifecycle = new GameLifecycle('programming')
    expect(lifecycle.isPaused).toBe(false)
    expect(lifecycle.isAborted).toBe(false)
    expect(lifecycle.winnerId).toBeUndefined()
    expect(lifecycle.lastPhase).toBe('programming')
  })

  describe('requireActive', () => {
    it('accepts a running game, whatever phase it is in', () => {
      for (const phase of Object.values(GAME_PHASES)) {
        new GameLifecycle(phase).requireActive()._unsafeUnwrap()
      }
    })

    it('rejects a paused, abandoned, aborted or finished game', () => {
      const paused = new GameLifecycle(GAME_PHASES.PROGRAMMING)
      paused.pause()
      expect(paused.requireActive()._unsafeUnwrapErr()).toBe('GAME_PAUSED')

      const abandoned = new GameLifecycle(GAME_PHASES.PROGRAMMING)
      abandoned.abandon()
      expect(abandoned.requireActive()._unsafeUnwrapErr()).toBe('GAME_ABANDONED')

      const aborted = new GameLifecycle(GAME_PHASES.PROGRAMMING)
      aborted.abort()
      expect(aborted.requireActive()._unsafeUnwrapErr()).toBe('GAME_ABORTED')

      const finished = new GameLifecycle(GAME_PHASES.ACTIVATION)
      finished.finish('player-1')
      expect(finished.requireActive()._unsafeUnwrapErr()).toBe('GAME_FINISHED')
    })
  })

  describe('requirePhase', () => {
    it('accepts the matching phase and rejects another', () => {
      const lifecycle = new GameLifecycle(GAME_PHASES.PROGRAMMING)
      lifecycle.requirePhase(GAME_PHASES.PROGRAMMING)._unsafeUnwrap()
      expect(lifecycle.requirePhase(GAME_PHASES.ACTIVATION)._unsafeUnwrapErr()).toBe('WRONG_PHASE')
    })

    it('answers for the phase a paused or ended game stopped in', () => {
      const paused = new GameLifecycle(GAME_PHASES.ACTIVATION)
      paused.pause()
      paused.requirePhase(GAME_PHASES.ACTIVATION)._unsafeUnwrap()
      expect(paused.requirePhase(GAME_PHASES.PROGRAMMING)._unsafeUnwrapErr()).toBe('WRONG_PHASE')

      const finished = new GameLifecycle(GAME_PHASES.ACTIVATION)
      finished.finish('player-1')
      finished.requirePhase(GAME_PHASES.ACTIVATION)._unsafeUnwrap()
    })
  })

  describe('pause', () => {
    it('moves from active to paused, remembering the phase', () => {
      const lifecycle = new GameLifecycle('activation')
      lifecycle.pause()._unsafeUnwrap()
      expect(lifecycle.isPaused).toBe(true)
      expect(lifecycle.lastPhase).toBe('activation')
    })

    it('rejects pausing an already-paused game', () => {
      const lifecycle = new GameLifecycle('programming')
      lifecycle.pause()
      expect(lifecycle.pause()._unsafeUnwrapErr()).toBe('ALREADY_PAUSED')
    })

    it('rejects pausing an abandoned game', () => {
      const lifecycle = new GameLifecycle('programming')
      lifecycle.abandon()
      expect(lifecycle.pause()._unsafeUnwrapErr()).toBe('GAME_ABANDONED')
    })

    it('rejects pausing an aborted game', () => {
      const lifecycle = new GameLifecycle('programming')
      lifecycle.abort()
      expect(lifecycle.pause()._unsafeUnwrapErr()).toBe('GAME_ABORTED')
    })

    it('rejects pausing a finished game', () => {
      const lifecycle = new GameLifecycle('activation')
      lifecycle.finish('player-1')
      expect(lifecycle.pause()._unsafeUnwrapErr()).toBe('GAME_FINISHED')
    })
  })

  describe('resume', () => {
    it('moves from paused back to active, restoring the remembered phase', () => {
      const lifecycle = new GameLifecycle('activation')
      lifecycle.pause()
      lifecycle.resume()._unsafeUnwrap()
      expect(lifecycle.isPaused).toBe(false)
      expect(lifecycle.isAborted).toBe(false)
      expect(lifecycle.winnerId).toBeUndefined()
      expect(lifecycle.lastPhase).toBe('activation')
    })

    it('rejects resuming a game that was never paused', () => {
      const lifecycle = new GameLifecycle('programming')
      expect(lifecycle.resume()._unsafeUnwrapErr()).toBe('NOT_PAUSED')
    })

    it('rejects resuming an abandoned game', () => {
      const lifecycle = new GameLifecycle('programming')
      lifecycle.pause()
      lifecycle.abandon()
      expect(lifecycle.resume()._unsafeUnwrapErr()).toBe('GAME_ABANDONED')
    })

    it('rejects resuming an aborted game', () => {
      const lifecycle = new GameLifecycle('programming')
      lifecycle.pause()
      lifecycle.abort()
      expect(lifecycle.resume()._unsafeUnwrapErr()).toBe('GAME_ABORTED')
    })

    it('rejects resuming a finished game', () => {
      const lifecycle = new GameLifecycle('activation')
      lifecycle.finish('player-1')
      expect(lifecycle.resume()._unsafeUnwrapErr()).toBe('GAME_FINISHED')
    })
  })

  describe('abandon', () => {
    it('moves from active to abandoned', () => {
      const lifecycle = new GameLifecycle('activation')
      lifecycle.abandon()._unsafeUnwrap()
      expect(lifecycle.isAbandoned).toBe(true)
      expect(lifecycle.isAborted).toBe(false)
      expect(lifecycle.lastPhase).toBe('activation')
    })

    it('moves from paused to abandoned', () => {
      const lifecycle = new GameLifecycle('programming')
      lifecycle.pause()
      lifecycle.abandon()._unsafeUnwrap()
      expect(lifecycle.isAbandoned).toBe(true)
      expect(lifecycle.lastPhase).toBe('programming')
    })

    it('rejects abandoning an already-abandoned game', () => {
      const lifecycle = new GameLifecycle('programming')
      lifecycle.abandon()
      expect(lifecycle.abandon()._unsafeUnwrapErr()).toBe('ALREADY_ABANDONED')
    })

    it('rejects abandoning an aborted game', () => {
      const lifecycle = new GameLifecycle('programming')
      lifecycle.abort()
      expect(lifecycle.abandon()._unsafeUnwrapErr()).toBe('GAME_ABORTED')
    })

    it('keeps a finished game finished when its last player leaves', () => {
      const lifecycle = new GameLifecycle('activation')
      lifecycle.finish('player-1')
      expect(lifecycle.abandon()._unsafeUnwrapErr()).toBe('GAME_FINISHED')
      expect(lifecycle.winnerId).toBe('player-1')
      expect(lifecycle.isAbandoned).toBe(false)
    })
  })

  describe('abort', () => {
    it('moves from active to aborted', () => {
      const lifecycle = new GameLifecycle('programming')
      lifecycle.abort()._unsafeUnwrap()
      expect(lifecycle.isAborted).toBe(true)
      expect(lifecycle.lastPhase).toBe('programming')
    })

    it('moves from paused to aborted', () => {
      const lifecycle = new GameLifecycle('programming')
      lifecycle.pause()
      lifecycle.abort()._unsafeUnwrap()
      expect(lifecycle.isAborted).toBe(true)
      expect(lifecycle.lastPhase).toBe('programming')
    })

    it('rejects aborting an already-aborted game', () => {
      const lifecycle = new GameLifecycle('programming')
      lifecycle.abort()
      expect(lifecycle.abort()._unsafeUnwrapErr()).toBe('ALREADY_ABORTED')
    })

    it('rejects aborting an abandoned game', () => {
      const lifecycle = new GameLifecycle('programming')
      lifecycle.abandon()
      expect(lifecycle.abort()._unsafeUnwrapErr()).toBe('GAME_ABANDONED')
    })

    it('rejects aborting a finished game', () => {
      const lifecycle = new GameLifecycle('activation')
      lifecycle.finish('player-1')
      expect(lifecycle.abort()._unsafeUnwrapErr()).toBe('GAME_FINISHED')
    })
  })

  describe('enterPhase', () => {
    it.each([
      [GAME_PHASES.PROGRAMMING, GAME_PHASES.ACTIVATION],
      [GAME_PHASES.ACTIVATION, GAME_PHASES.UPGRADE],
      [GAME_PHASES.ACTIVATION, GAME_PHASES.PROGRAMMING],
      [GAME_PHASES.UPGRADE, GAME_PHASES.PROGRAMMING],
    ])('moves from %s to %s while active', (from, to) => {
      const lifecycle = new GameLifecycle(from)
      lifecycle.enterPhase(to)
      lifecycle.requirePhase(to)._unsafeUnwrap()
      expect(lifecycle.lastPhase).toBe(to)
      expect(lifecycle.isPaused).toBe(false)
      expect(lifecycle.isAborted).toBe(false)
      expect(lifecycle.winnerId).toBeUndefined()
    })

    it.each([
      [GAME_PHASES.PROGRAMMING, GAME_PHASES.PROGRAMMING],
      [GAME_PHASES.PROGRAMMING, GAME_PHASES.UPGRADE],
      [GAME_PHASES.ACTIVATION, GAME_PHASES.ACTIVATION],
      [GAME_PHASES.UPGRADE, GAME_PHASES.ACTIVATION],
      [GAME_PHASES.UPGRADE, GAME_PHASES.UPGRADE],
    ])('throws moving from %s to %s', (from, to) => {
      expect(() => new GameLifecycle(from).enterPhase(to)).toThrow()
    })

    it('throws when not active', () => {
      const lifecycle = new GameLifecycle(GAME_PHASES.PROGRAMMING)
      lifecycle.pause()
      expect(() => lifecycle.enterPhase(GAME_PHASES.ACTIVATION)).toThrow()
    })
  })

  describe('finish', () => {
    it('moves from activation to finished, recording the winner', () => {
      const lifecycle = new GameLifecycle('activation')
      lifecycle.finish('player-1')
      expect(lifecycle.winnerId).toBe('player-1')
      expect(lifecycle.lastPhase).toBe('activation')
    })

    it('throws when not in activation', () => {
      const lifecycle = new GameLifecycle('programming')
      expect(() => lifecycle.finish('player-1')).toThrow()
    })

    it('throws when not active', () => {
      const lifecycle = new GameLifecycle('activation')
      lifecycle.pause()
      expect(() => lifecycle.finish('player-1')).toThrow()
    })
  })

  describe('lastPhase', () => {
    it('keeps the last real phase across pausing', () => {
      const lifecycle = new GameLifecycle('activation')
      lifecycle.pause()
      expect(lifecycle.lastPhase).toBe('activation')
    })

    it('keeps the last real phase across abandoning', () => {
      const lifecycle = new GameLifecycle('activation')
      lifecycle.abandon()
      expect(lifecycle.lastPhase).toBe('activation')
    })

    it('keeps the last real phase across aborting', () => {
      const lifecycle = new GameLifecycle('programming')
      lifecycle.abort()
      expect(lifecycle.lastPhase).toBe('programming')
    })

    it('keeps the last real phase across finishing', () => {
      const lifecycle = new GameLifecycle('activation')
      lifecycle.finish('player-1')
      expect(lifecycle.lastPhase).toBe('activation')
    })
  })
})
