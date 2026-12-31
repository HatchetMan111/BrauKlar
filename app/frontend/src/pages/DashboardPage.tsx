import { Link } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Beer,
  CheckCircle2,
  Landmark,
  Package,
  Plus,
  Receipt,
  Wheat,
} from 'lucide-react'
import { useApi } from '../lib/hooks'
import type { DashboardData } from '../lib/types'
import { formatDate, formatEuro, formatNumber, formatShortDateTime } from '../lib/format'
import { Badge, EmptyState, ErrorState, LoadingState, PageHeader } from '../components/ui'

export default function DashboardPage() {
  const { data, loading, error, reload } = useApi<DashboardData>('/api/dashboard/')

  if (loading && !data) return <LoadingState label="Lade Übersicht …" />
  if (error && !data) return <ErrorState message={error} onRetry={reload} />
  if (!data) return null

  const counts = data.counts
  return (
    <>
      <PageHeader
        title="Übersicht"
        subtitle={`${data.brewery_name} · ${formatDate(data.today)}`}
        actions={
          <Link to="/sude?neu=1" className="btn btn-primary">
            <Plus size={16} aria-hidden="true" />
            Neuer Sud
          </Link>
        }
      />

      <div className="grid stats-grid">
        <div className="stat">
          <span className="stat-label">
            <Beer size={15} aria-hidden="true" /> Sude in Arbeit
          </span>
          <span className="stat-value">{counts.brews_in_progress}</span>
          <span className="stat-hint">{counts.brews} Sude insgesamt</span>
        </div>
        <div className="stat">
          <span className="stat-label">
            <Receipt size={15} aria-hidden="true" /> Offene Rechnungen
          </span>
          <span className="stat-value">{counts.open_invoices}</span>
          <span className="stat-hint">{formatEuro(data.open_invoices_sum)} offen</span>
        </div>
        <div className="stat">
          <span className="stat-label">
            <Package size={15} aria-hidden="true" /> Gebinde voll
          </span>
          <span className="stat-value">{counts.kegs_full}</span>
          <span className="stat-hint">{counts.kegs} Gebinde insgesamt</span>
        </div>
        <div className={`stat ${counts.low_stock > 0 ? 'accent' : ''}`}>
          <span className="stat-label">
            {counts.low_stock > 0 ? <AlertTriangle size={15} aria-hidden="true" /> : <Wheat size={15} aria-hidden="true" />}
            Unter Meldebestand
          </span>
          <span className="stat-value" style={{ color: counts.low_stock > 0 ? 'var(--warn)' : undefined }}>
            {counts.low_stock}
          </span>
          <span className="stat-hint">{counts.low_stock > 0 ? 'Bitte nachbestellen' : 'Alles gut bevorratet'}</span>
        </div>
      </div>

      <div className="grid two-col" style={{ marginTop: 16 }}>
        <section className="card">
          <div className="card-title">
            <span>
              <Beer size={17} aria-hidden="true" style={{ verticalAlign: -3, marginRight: 6 }} />
              In Arbeit
            </span>
            <Link to="/sude" className="small">
              Alle Sude <ArrowRight size={13} style={{ verticalAlign: -2 }} />
            </Link>
          </div>
          {data.brews_in_progress.length === 0 ? (
            <EmptyState
              icon={<Beer size={24} aria-hidden="true" />}
              title="Gerade gärt nichts"
              description="Sobald ein Sud gebraut oder angesetzt ist, siehst du hier Tank, Status und den letzten Messwert."
              action={
                <Link to="/sude?neu=1" className="btn btn-secondary btn-sm">
                  <Plus size={15} aria-hidden="true" /> Sud anlegen
                </Link>
              }
            />
          ) : (
            <div>
              {data.brews_in_progress.map((brew) => (
                <Link
                  key={brew.id}
                  to={`/sude/${brew.id}`}
                  className="list-item"
                  style={{ textDecoration: 'none', color: 'inherit' }}
                >
                  <div className="list-main">
                    <div className="list-title">
                      {brew.brew_number} · {brew.recipe_name}
                    </div>
                    <div className="list-sub">
                      {brew.active_tank ? `Tank: ${brew.active_tank.tank_name}` : 'Kein Tank zugeordnet'}
                      {brew.latest_reading
                        ? ` · letzte Messung: ${formatShortDateTime(brew.latest_reading.measured_at)}`
                        : ' · noch keine Messung'}
                    </div>
                    {brew.latest_reading ? (
                      <div className="row" style={{ marginTop: 6, gap: 6 }}>
                        {brew.latest_reading.temp_c !== null ? (
                          <Badge tone="amber">{formatNumber(brew.latest_reading.temp_c, 1)} °C</Badge>
                        ) : null}
                        {brew.latest_reading.gravity_plato !== null ? (
                          <Badge tone="blue">{formatNumber(brew.latest_reading.gravity_plato, 2)} °P</Badge>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                  <Badge tone="amber">{brew.status_display}</Badge>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-title">
            <span>
              <Activity size={17} aria-hidden="true" style={{ verticalAlign: -3, marginRight: 6 }} />
              Tanks
            </span>
            <Link to="/tanks" className="small">
              Tanks verwalten <ArrowRight size={13} style={{ verticalAlign: -2 }} />
            </Link>
          </div>
          {data.tanks.length === 0 ? (
            <EmptyState
              icon={<Package size={24} aria-hidden="true" />}
              title="Noch keine Tanks angelegt"
              description="Lege deine Gär- und Lagertanks an, um Sude zu belegen und freie Kapazitäten zu sehen."
              action={
                <Link to="/tanks" className="btn btn-secondary btn-sm">
                  Tanks einrichten
                </Link>
              }
            />
          ) : (
            <div>
              {data.tanks.map((tank) => (
                <div key={tank.id} className="list-item">
                  <div className="list-main">
                    <div className="list-title">
                      {tank.name}{' '}
                      <span className="muted small">
                        · {tank.kind_display} · {formatNumber(tank.capacity_l, 0)} l
                      </span>
                    </div>
                    <div className="list-sub">
                      {tank.active_assignment
                        ? `${tank.active_assignment.brew_number} · ${tank.active_assignment.recipe_name}`
                        : 'frei'}
                    </div>
                  </div>
                  {tank.active_assignment ? <Badge tone="amber">belegt</Badge> : <Badge tone="gray">frei</Badge>}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="grid two-col" style={{ marginTop: 16 }}>
        <section className="card">
          <div className="card-title">
            <span>
              <Landmark size={17} aria-hidden="true" style={{ verticalAlign: -3, marginRight: 6 }} />
              Biersteuer {data.tax.year}
            </span>
            <Link to="/biersteuer" className="small">
              Zum Steuerbuch <ArrowRight size={13} style={{ verticalAlign: -2 }} />
            </Link>
          </div>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(140px, 100%), 1fr))', gap: 12 }}>
            <div>
              <div className="muted small">Steuerpflichtig</div>
              <div style={{ fontSize: 20, fontWeight: 700 }}>{formatNumber(data.tax.steuerpflichtig_l, 1)} l</div>
            </div>
            <div>
              <div className="muted small">Biersteuer</div>
              <div style={{ fontSize: 20, fontWeight: 700 }}>{formatEuro(data.tax.steuer_eur)}</div>
            </div>
            <div>
              <div className="muted small">Eingelagert</div>
              <div style={{ fontSize: 20, fontWeight: 700 }}>{formatNumber(data.tax.einlagerung_l, 1)} l</div>
            </div>
          </div>
          <p className="small muted" style={{ marginTop: 12 }}>
            Übersicht aus dem Biersteuerbuch – jede steuerpflichtige Entnahme wird mit dem hinterlegten Satz
            bewertet. Kein amtliches Formular.
          </p>
        </section>

        <section className="card">
          <div className="card-title">
            <span>
              <Wheat size={17} aria-hidden="true" style={{ verticalAlign: -3, marginRight: 6 }} />
              Unter Meldebestand
            </span>
            <Link to="/rohstoffe" className="small">
              Rohstoffe <ArrowRight size={13} style={{ verticalAlign: -2 }} />
            </Link>
          </div>
          {data.low_stock_items.length === 0 ? (
            <div className="row" style={{ color: 'var(--ok)', gap: 8 }}>
              <CheckCircle2 size={18} aria-hidden="true" />
              <span>Alle Rohstoffe sind ausreichend bevorratet.</span>
            </div>
          ) : (
            <div>
              {data.low_stock_items.map((item) => (
                <div key={item.id} className="list-item">
                  <div className="list-main">
                    <div className="list-title">{item.name}</div>
                    <div className="list-sub">
                      Bestand {formatNumber(item.stock_quantity, 2)} {item.unit} · Meldebestand{' '}
                      {formatNumber(item.reorder_level, 2)} {item.unit}
                    </div>
                  </div>
                  <Badge tone="red">nachbestellen</Badge>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="card" style={{ marginTop: 16 }}>
        <div className="card-title">
          <span>
            <Activity size={17} aria-hidden="true" style={{ verticalAlign: -3, marginRight: 6 }} />
            Letzte Gärungsmessungen
          </span>
          <Link to="/gaerung" className="small">
            Gärüberwachung <ArrowRight size={13} style={{ verticalAlign: -2 }} />
          </Link>
        </div>
        {data.recent_readings.length === 0 ? (
          <EmptyState
            icon={<Activity size={24} aria-hidden="true" />}
            title="Noch keine Messwerte"
            description="Erfasse Temperatur und Spindelwert direkt am Tank – auch offline im Sudhaus."
            action={
              <Link to="/gaerung" className="btn btn-secondary btn-sm">
                Messung erfassen
              </Link>
            }
          />
        ) : (
          <div>
            {data.recent_readings.map((reading) => (
              <div key={reading.id} className="list-item">
                <div className="list-main">
                  <div className="list-title">{reading.brew_number}</div>
                  <div className="list-sub">{formatShortDateTime(reading.measured_at)}</div>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  {reading.temp_c !== null ? <Badge tone="amber">{formatNumber(reading.temp_c, 1)} °C</Badge> : null}
                  {reading.gravity_plato !== null ? (
                    <Badge tone="blue">{formatNumber(reading.gravity_plato, 2)} °P</Badge>
                  ) : null}
                  {reading.ph !== null ? <Badge tone="gray">pH {formatNumber(reading.ph, 2)}</Badge> : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  )
}
