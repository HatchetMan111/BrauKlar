import { useParams } from 'react-router-dom'
import { Beer, Droplets, MapPin, ShieldCheck, Thermometer } from 'lucide-react'
import { useApi } from '../lib/hooks'
import type { TracePayload } from '../lib/types'
import { formatDate, formatNumber } from '../lib/format'
import { ErrorState, LoadingState } from '../components/ui'

export default function TracePage() {
  const { token } = useParams<{ token: string }>()
  const { data, loading, error, reload } = useApi<TracePayload>(token ? `/api/trace/${token}/` : null)

  return (
    <div className="trace-shell">
      <div className="trace-wrap">
        <header className="trace-head">
          <span className="brand-mark" style={{ width: 36, height: 36 }}>
            <Beer size={19} aria-hidden="true" />
          </span>
          <div>
            <div style={{ fontWeight: 750, fontSize: 17 }}>BrauKlar Rückverfolgbarkeit</div>
            <div className="small muted">Vom Fass bis zum Sud – transparent nachvollziehbar.</div>
          </div>
        </header>

        {loading && !data ? (
          <div className="card">
            <LoadingState label="Lade Gebindeinformationen …" />
          </div>
        ) : error && !data ? (
          <div className="card">
            <ErrorState
              message={
                error.includes('nicht bekannt')
                  ? 'Dieses Gebinde ist nicht bekannt. Bitte den QR-Code auf dem Fass erneut scannen.'
                  : error
              }
              onRetry={reload}
            />
          </div>
        ) : data ? (
          <>
            <section className="card trace-hero">
              <div className="row-between" style={{ alignItems: 'flex-start' }}>
                <div>
                  <h1>{data.label.product_name || data.recipe.name}</h1>
                  <div className="muted" style={{ fontSize: 15, marginTop: 2 }}>
                    {data.label.beer_style || data.recipe.style || 'Bier'}
                  </div>
                </div>
                <span className="badge badge-green">
                  <ShieldCheck size={14} aria-hidden="true" /> geprüfte Rückverfolgbarkeit
                </span>
              </div>
              {data.recipe.description ? <p style={{ marginTop: 12 }}>{data.recipe.description}</p> : null}
              <div className="row" style={{ marginTop: 14, gap: 8 }}>
                <span className="badge badge-amber">{data.code}</span>
                <span className="badge badge-gray">
                  {data.kind} · {formatNumber(data.capacity_l, 1)} l
                </span>
                <span className="badge badge-gray">Abgefüllt {formatDate(data.filled_at)}</span>
                <span className="badge badge-gray">Status: {data.status}</span>
              </div>
            </section>

            <section className="card">
              <div className="card-title">Bier &amp; Sud</div>
              <dl className="kv">
                <dt>Sudnummer</dt>
                <dd>{data.brew.brew_number}</dd>
                <dt>Braudatum</dt>
                <dd>{formatDate(data.brew.brewed_on)}</dd>
                {data.brew.og_plato ? (
                  <>
                    <dt>Stammwürze</dt>
                    <dd>{formatNumber(data.brew.og_plato, 1)} °P</dd>
                  </>
                ) : null}
                {data.brew.fg_plato ? (
                  <>
                    <dt>Endvergärung</dt>
                    <dd>{formatNumber(data.brew.fg_plato, 1)} °P</dd>
                  </>
                ) : null}
                {data.label.alcohol_percent || data.brew.abv ? (
                  <>
                    <dt>Alkohol</dt>
                    <dd>{formatNumber(data.label.alcohol_percent ?? data.brew.abv, 1)} % vol</dd>
                  </>
                ) : null}
                {data.label.original_gravity ? (
                  <>
                    <dt>Stammwürze (Etikett)</dt>
                    <dd>{formatNumber(data.label.original_gravity, 1)} °P</dd>
                  </>
                ) : null}
              </dl>
            </section>

            <section className="card">
              <div className="card-title">Zutaten</div>
              {data.recipe.ingredients.length === 0 ? (
                <p className="small muted">Für dieses Rezept sind keine einzelnen Zutaten hinterlegt.</p>
              ) : (
                <div className="pill-list">
                  {data.recipe.ingredients.map((ingredient, index) => (
                    <span className="badge badge-amber" key={index}>
                      <Droplets size={12} aria-hidden="true" /> {ingredient.kind}: {ingredient.name}
                    </span>
                  ))}
                </div>
              )}
              {data.label.ingredients_text ? (
                <p className="small" style={{ marginTop: 12 }}>
                  <strong>Zutaten:</strong> {data.label.ingredients_text}
                </p>
              ) : null}
              {data.label.allergens ? (
                <p className="small" style={{ marginTop: 4 }}>
                  <strong>Allergene:</strong> {data.label.allergens}
                </p>
              ) : null}
            </section>

            {data.tanks.length > 0 ? (
              <section className="card">
                <div className="card-title">
                  <span>
                    <Thermometer size={17} aria-hidden="true" style={{ verticalAlign: -3, marginRight: 6 }} />
                    Tankweg
                  </span>
                </div>
                <div>
                  {data.tanks.map((tank, index) => (
                    <div key={index} className="list-item">
                      <div className="list-main">
                        <div className="list-title">{tank.name}</div>
                        <div className="list-sub">
                          {formatDate(tank.started_at)} – {tank.ended_at ? formatDate(tank.ended_at) : 'jetzt'}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {data.label.manufacturer_name || data.label.manufacturer_address ? (
              <section className="card">
                <div className="card-title">
                  <span>
                    <MapPin size={17} aria-hidden="true" style={{ verticalAlign: -3, marginRight: 6 }} />
                    Hersteller
                  </span>
                </div>
                <p style={{ whiteSpace: 'pre-wrap' }}>
                  {[data.label.manufacturer_name, data.label.manufacturer_address].filter(Boolean).join('\n')}
                </p>
              </section>
            ) : null}

            <p className="small muted" style={{ textAlign: 'center' }}>
              Mit BrauKlar erfasst und rückverfolgbar gemacht.
            </p>
          </>
        ) : null}
      </div>
    </div>
  )
}
