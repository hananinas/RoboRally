import Panel from '../Panel.tsx'

type UpgradePanelProps = {
  status: string
  error: string | null
  disabled: boolean
  onDone: () => void
}

function UpgradePanel({ status, error, disabled, onDone }: UpgradePanelProps) {
  return (
    <Panel className="upgrade-panel">
      <h2 className="register-panel__heading">Upgrade phase</h2>

      <div className="game-status">
        <p role="status">{status}</p>
        {error && <p role="alert">{error}</p>}
      </div>

      <button type="button" className="register-panel__done" disabled={disabled} onClick={onDone}>
        Done
      </button>
    </Panel>
  )
}

export default UpgradePanel
