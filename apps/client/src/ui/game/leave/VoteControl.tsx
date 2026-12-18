/*
 * Authors:
 * Eirik Sigurstein - s242338
 * Nathan Dane - s244832
 */

import { useState } from 'react'
import type { VoteProposal } from '@robo-rally/game-events'

export default function VoteControl({ proposal, label, buttonLabel, ownPlayerId, disabled, vote }: {
  proposal: VoteProposal
  label: string
  buttonLabel: string
  ownPlayerId: string | undefined
  disabled: boolean
  vote: (proposalId: string, inFavour: boolean) => Promise<boolean>
}) {
  const [status, setStatus] = useState<'idle' | 'pending' | 'error'>('idle')
  const voted = ownPlayerId !== undefined && proposal.voters.includes(ownPlayerId)

  async function castVote() {
    setStatus('pending')
    setStatus(await vote(proposal.proposalId, !voted) ? 'idle' : 'error')
  }

  return (
    <div className="vote-control">
      <span aria-live="polite">
        {label} · {proposal.voters.length} of {proposal.votesRequired} {proposal.votesRequired === 1 ? 'vote' : 'votes'} needed
      </span>
      <button type="button" disabled={disabled || status === 'pending'} onClick={castVote}>
        {status === 'pending' ? 'Voting…' : voted ? 'Withdraw vote' : buttonLabel}
      </button>
      {status === 'error' && <span role="alert">Could not confirm your vote. Try again.</span>}
    </div>
  )
}
