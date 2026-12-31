import { RefreshCw, Trash2, UploadCloud } from 'lucide-react'
import { useOutbox } from './OutboxContext'
import { useNetworkState } from '../lib/hooks'
import { formatShortDateTime } from '../lib/format'
import { Button } from './ui'

/** Zeigt offline gespeicherte, noch nicht synchronisierte Einträge. */
export function OutboxList({ endpointPrefix }: { endpointPrefix?: string }) {
  const { items, pending, failed, syncing, syncNow, removeItem } = useOutbox()
  const net = useNetworkState()
  const visible = endpointPrefix ? items.filter((item) => item.endpoint.startsWith(endpointPrefix)) : items
  if (visible.length === 0) return null

  return (
    <section className="card" style={{ borderColor: '#fde68a', background: '#fffbeb' }}>
      <div className="card-title">
        <span>
          <UploadCloud size={17} aria-hidden="true" style={{ verticalAlign: -3, marginRight: 6 }} />
          Wartet auf Synchronisierung ({visible.length})
        </span>
        {net.online && pending > 0 ? (
          <Button size="sm" variant="secondary" icon={<RefreshCw size={14} className={syncing ? 'spin' : undefined} />} onClick={() => void syncNow()} loading={syncing}>
            Jetzt synchronisieren
          </Button>
        ) : (
          <span className="small muted">Wird automatisch gesendet, sobald Verbindung besteht</span>
        )}
      </div>
      <div>
        {visible.map((item) => (
          <div key={item.id} className="list-item">
            <div className="list-main">
              <div className="list-title">{item.label}</div>
              <div className="list-sub">Erfasst {formatShortDateTime(item.created_at)}</div>
              {item.error ? <div className="field-error">Nicht übernommen: {item.error}</div> : null}
            </div>
            <Button
              size="sm"
              variant="danger-ghost"
              icon={<Trash2 size={14} />}
              onClick={() => item.id !== undefined && void removeItem(item.id)}
            >
              Verwerfen
            </Button>
          </div>
        ))}
      </div>
      {failed > 0 ? (
        <p className="small muted" style={{ marginTop: 8 }}>
          Fehlerhafte Einträge werden nicht automatisch wiederholt – bitte prüfen und ggf. neu erfassen.
        </p>
      ) : null}
    </section>
  )
}
