import { useState } from 'react'
import type { VoteProposal } from '@robo-rally/game-events'
import VoteControl from './VoteControl.tsx'

export default function AdjournDialog({ round, proposal, players, ownPlayerId, disabled, vote, onDismiss }: {
  round: number
  proposal: VoteProposal | undefined
  players: readonly { playerId: string; username: string }[]
  ownPlayerId: string | undefined
  disabled: boolean
  vote: (proposalId: string, inFavour: boolean) => Promise<boolean>
  onDismiss: () => void
}) {
  const [dismissing, setDismissing] = useState<'idle' | 'pending' | 'error'>('idle')
  const agreed = proposal?.voters ?? []
  const names = players.filter(({ playerId }) => agreed.includes(playerId)).map(({ username }) => username)
  const voted = ownPlayerId !== undefined && agreed.includes(ownPlayerId)

  async function dismiss() {
    if (!voted || !proposal || disabled) return onDismiss()
    setDismissing('pending')
    if (await vote(proposal.proposalId, false)) onDismiss()
    else setDismissing('error')
  }

  return (
    <div className="game-scrim">
      <div className="game-popup" role="dialog" aria-modal="true" aria-label="Adjourn game">
        <h2>Adjourn game</h2>
        <p className="game-popup__note">
          This game is stored as it stood at the start of round {round}. Adjourning releases it now,
          so everything played since then is lost. It stays in your resumable games.
        </p>
        {proposal
          ? (
            <>
              <VoteControl proposal={proposal} label="Everyone must agree" buttonLabel="Vote to adjourn"
                ownPlayerId={ownPlayerId} disabled={disabled} vote={vote} />
              <p className="game-popup__note">
                {names.length > 0 ? `In favour: ${names.join(', ')}` : 'Nobody has voted yet.'}
              </p>
            </>
          )
          : <p className="game-popup__note">This game cannot be adjourned right now.</p>}
        <button className="game-popup__action game-popup__leave" type="button"
          disabled={dismissing === 'pending'} onClick={dismiss}>
          {dismissing === 'pending' ? 'Withdrawing…' : 'Keep playing'}
        </button>
        {dismissing === 'error' && <span role="alert">Could not withdraw your vote. Try again.</span>}
      </div>
    </div>
  )
}
