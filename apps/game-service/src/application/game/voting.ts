/*
 * Author: Eirik Sigurstein - s242338 
 * Refactor: Malte Janssen - s254294
 */


import { randomUUID } from 'node:crypto'
import { err, ok, type Result } from 'neverthrow'

export type Proposal<Action> = {
  key: string
  action: Action
  eligibleVoters: ReadonlySet<string>
  votesRequired: number
  isOpen: () => boolean
}

type Ballot<Action> = Proposal<Action> & {
  proposalId: string
  voters: ReadonlySet<string>
}

export type Voting<Action> = readonly Ballot<Action>[]

export type VoteUpdate<Action> = {
  ballots: Voting<Action>
  passed: Action[]
  shouldPublishVotes: boolean
}

export function voteSummaries<Action>(ballots: Voting<Action>) {
  return ballots.map(({ proposalId, action, votesRequired, voters }) => ({
    proposalId, action, votesRequired, voters: [...voters],
  }))
}

// Both a new vote and a change of electorate can carry a proposal over its threshold.
function resolveVotes<Action>(ballots: Voting<Action>, shouldPublishVotes: boolean): VoteUpdate<Action> {
  const open: Ballot<Action>[] = []
  const passed: Action[] = []
  for (const ballot of ballots) {
    if (ballot.voters.size >= ballot.votesRequired) passed.push(ballot.action)
    else open.push(ballot)
  }
  return { ballots: open, passed, shouldPublishVotes }
}

// Each feature supplies its current proposals. Keys are stable within an action kind.
export function reconcileProposals<Action extends { kind: string }>(
  ballots: Voting<Action>, kind: Action['kind'], proposals: readonly Proposal<Action>[],
): VoteUpdate<Action> {
  const previous = new Map(ballots.filter((ballot) => ballot.action.kind === kind).map((ballot) => [ballot.key, ballot]))
  const open = ballots.filter((ballot) => ballot.action.kind !== kind)
  let shouldPublishVotes = previous.size > 0
  for (const proposal of proposals) {
    if (!proposal.isOpen() || proposal.eligibleVoters.size === 0 || proposal.votesRequired < 1) continue
    const existing = previous.get(proposal.key)
    const voters = new Set(Array.from(existing?.voters ?? []).filter((id) => proposal.eligibleVoters.has(id)))
    open.push({ ...proposal, proposalId: existing?.proposalId ?? randomUUID(), voters })
    shouldPublishVotes = true
  }
  return resolveVotes(open, shouldPublishVotes)
}

export function castVote<Action>(
  ballots: Voting<Action>, playerId: string, proposalId: string, inFavour: boolean,
): Result<VoteUpdate<Action>, 'PROPOSAL_CLOSED'> {
  const ballot = ballots.find((candidate) => candidate.proposalId === proposalId)
  if (!ballot || !ballot.isOpen() || !ballot.eligibleVoters.has(playerId)) return err('PROPOSAL_CLOSED')
  if (ballot.voters.has(playerId) === inFavour) return ok({ ballots, passed: [], shouldPublishVotes: false })

  const voters = new Set(ballot.voters)
  if (inFavour) voters.add(playerId)
  else voters.delete(playerId)
  const updated = { ...ballot, voters }
  return ok(resolveVotes(ballots.map((candidate) => candidate === ballot ? updated : candidate), true))
}
