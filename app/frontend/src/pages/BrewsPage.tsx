import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Beer, FileText, Plus, Search } from 'lucide-react'
import { useApi } from '../lib/hooks'
import type { Brew, Recipe } from '../lib/types'
import { formatDate, formatNumber } from '../lib/format'
import { Badge, Button, DataTable, EmptyState, ErrorState, LoadingState, PageHeader, type TableColumn } from '../components/ui'
import { BrewFormModal, BREW_STATUSES } from '../components/BrewFormModal'

function suggestNumber(brews: Brew[]): string {
  const year = new Date().getFullYear()
  const prefix = `S-${year}-`
  let highest = 0
  for (const brew of brews) {
    if (!brew.brew_number.startsWith(prefix)) continue
    const suffix = brew.brew_number.slice(prefix.length)
    if (/^\d+$/.test(suffix)) highest = Math.max(highest, Number(suffix))
  }
  return `${prefix}${String(highest + 1).padStart(3, '0')}`
}

export default function BrewsPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { data: brews, loading, error, reload } = useApi<Brew[]>('/api/brews/')
  const { data: recipes } = useApi<Recipe[]>('/api/recipes/')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('alle')
  const [formOpen, setFormOpen] = useState(false)

  useEffect(() => {
    if (searchParams.get('neu') === '1') {
      setFormOpen(true)
      const next = new URLSearchParams(searchParams)
      next.delete('neu')
      setSearchParams(next, { replace: true })
    }
  }, [searchParams, setSearchParams])

  const filtered = useMemo(() => {
    const list = brews ?? []
    const query = search.trim().toLowerCase()
    return list.filter((brew) => {
      if (statusFilter !== 'alle' && brew.status !== statusFilter) return false
      if (!query) return true
      return (
        brew.brew_number.toLowerCase().includes(query) ||
        brew.recipe_name.toLowerCase().includes(query) ||
        brew.recipe_style.toLowerCase().includes(query)
      )
    })
  }, [brews, search, statusFilter])

  const columns: TableColumn<Brew>[] = [
    {
      label: 'Sud',
      render: (brew) => (
        <div>
          <div className="list-title">{brew.brew_number}</div>
          <div className="list-sub">{brew.recipe_name}</div>
        </div>
      ),
    },
    { label: 'Braudatum', render: (brew) => formatDate(brew.brewed_on) },
    { label: 'Status', render: (brew) => <Badge tone={brew.status === 'abgefuellt' ? 'green' : brew.status === 'geplant' ? 'blue' : 'amber'}>{brew.status_display}</Badge> },
    { label: 'Tank', render: (brew) => brew.active_tank?.tank_name ?? <span className="muted">–</span> },
    { label: 'Ausbeute', className: 'num', render: (brew) => (brew.volume_l ? `${formatNumber(brew.volume_l, 1)} l` : '–') },
    { label: 'Alkohol', className: 'num', render: (brew) => (brew.calculated_abv ? `${formatNumber(brew.calculated_abv, 1)} %` : '–') },
    {
      label: 'Aktionen',
      isActions: true,
      render: (brew) => (
        <div className="table-actions">
          <Link to={`/sude/${brew.id}`} className="btn btn-secondary btn-sm">
            Öffnen
          </Link>
          <a
            href={`/api/brews/${brew.id}/protocol.pdf`}
            target="_blank"
            rel="noreferrer"
            className="btn btn-ghost btn-sm"
            onClick={(event) => event.stopPropagation()}
          >
            <FileText size={14} aria-hidden="true" /> PDF
          </a>
        </div>
      ),
    },
  ]

  const statusTabs = [{ value: 'alle', label: 'Alle' }, ...BREW_STATUSES]

  return (
    <>
      <PageHeader
        title="Sude"
        subtitle="Sudprotokolle mit Rezept, Tank, Gärwerten und Abfüllung – alles an einem Ort."
        actions={
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => setFormOpen(true)}>
            Neuer Sud
          </Button>
        }
      />

      {loading && !brews ? (
        <LoadingState />
      ) : error && !brews ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <div className="card">
          <div className="tabs" role="tablist" aria-label="Nach Status filtern">
            {statusTabs.map((tab) => (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={statusFilter === tab.value}
                className={`tab ${statusFilter === tab.value ? 'active' : ''}`}
                onClick={() => setStatusFilter(tab.value)}
              >
                {tab.label}
                {tab.value !== 'alle' && brews ? ` (${brews.filter((b) => b.status === tab.value).length})` : ''}
              </button>
            ))}
          </div>
          <div className="toolbar">
            <div className="search-box">
              <Search size={16} aria-hidden="true" />
              <input
                className="input"
                placeholder="Sudnummer oder Rezept suchen …"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                aria-label="Sude durchsuchen"
              />
            </div>
            <span className="small muted">{filtered.length} Sude</span>
          </div>

          {filtered.length === 0 && (brews?.length ?? 0) === 0 ? (
            <EmptyState
              icon={<Beer size={24} aria-hidden="true" />}
              title="Noch keine Sude"
              description="Lege deinen ersten Sud an: Rezept wählen, Sudnummer vergeben – Tank und Gärüberwachung kommen danach."
              action={
                <Button variant="primary" icon={<Plus size={16} />} onClick={() => setFormOpen(true)}>
                  Ersten Sud anlegen
                </Button>
              }
            />
          ) : filtered.length === 0 ? (
            <EmptyState title="Keine Treffer" description="Kein Sud passt zu Filter oder Suche." />
          ) : (
            <DataTable columns={columns} rows={filtered} rowKey={(brew) => brew.id} onRowClick={(brew) => navigate(`/sude/${brew.id}`)} />
          )}
        </div>
      )}

      {formOpen ? (
        <BrewFormModal
          brew={null}
          recipes={recipes ?? []}
          suggestedNumber={suggestNumber(brews ?? [])}
          onClose={() => setFormOpen(false)}
          onSaved={(saved) => {
            reload()
            navigate(`/sude/${saved.id}`)
          }}
        />
      ) : null}
    </>
  )
}
