import { AlertTriangle } from 'lucide-react'
import { Button, Modal } from './ui'

export function ComingSoonConfirmModal({
  open,
  targetName,
  message,
  busy = false,
  onCancel,
  onConfirm,
}) {
  return (
    <Modal
      open={open}
      title="Mark as Coming Soon?"
      onClose={busy ? () => {} : onCancel}
      size="sm"
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
          <p className="text-sm leading-relaxed font-medium">
            {targetName ? (
              <>
                <span className="font-bold">{targetName}:</span>{' '}
              </>
            ) : null}
            {message ||
              "Is this service not ready yet? Customers who click on it will see 'This service is coming soon' and won't be able to book it until you turn it back ON."}
          </p>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={onConfirm}
            disabled={busy}
            className="bg-amber-600 hover:bg-amber-700 text-white"
          >
            {busy ? 'Saving…' : 'Yes, Turn Off'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
