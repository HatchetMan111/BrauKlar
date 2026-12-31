import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  Activity,
  Beer,
  BookOpen,
  Landmark,
  LayoutDashboard,
  Layers,
  LogOut,
  Menu,
  Package,
  Receipt,
  RefreshCw,
  Settings,
  Star,
  Tags,
  Truck,
  Users,
  Wheat,
  Wifi,
  WifiOff,
  type LucideIcon,
} from 'lucide-react'
import { useAuth } from './AuthContext'
import { useOutbox } from './OutboxContext'
import { useNetworkState } from '../lib/hooks'
import { Modal } from './ui'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
}

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  { title: '', items: [{ to: '/', label: 'Übersicht', icon: LayoutDashboard, end: true }] },
  {
    title: 'Brauen',
    items: [
      { to: '/rezepte', label: 'Rezepte', icon: BookOpen },
      { to: '/sude', label: 'Sude', icon: Beer },
      { to: '/gaerung', label: 'Gärung', icon: Activity },
      { to: '/tanks', label: 'Tanks', icon: Layers },
      { to: '/abfuellung', label: 'Abfüllung', icon: Package },
    ],
  },
  {
    title: 'Lager & Steuer',
    items: [
      { to: '/rohstoffe', label: 'Rohstoffe', icon: Wheat },
      { to: '/biersteuer', label: 'Biersteuerbuch', icon: Landmark },
    ],
  },
  {
    title: 'Vertrieb',
    items: [
      { to: '/kunden', label: 'Kunden', icon: Users },
      { to: '/lieferungen', label: 'Lieferungen', icon: Truck },
      { to: '/rechnungen', label: 'Rechnungen', icon: Receipt },
    ],
  },
  {
    title: 'Qualität',
    items: [
      { to: '/etiketten', label: 'Etiketten', icon: Tags },
      { to: '/verkostung', label: 'Verkostung', icon: Star },
    ],
  },
]

const BOTTOM_NAV: NavItem[] = [
  { to: '/', label: 'Übersicht', icon: LayoutDashboard, end: true },
  { to: '/sude', label: 'Sude', icon: Beer },
  { to: '/gaerung', label: 'Gärung', icon: Activity },
  { to: '/abfuellung', label: 'Gebinde', icon: Package },
]

function isActive(pathname: string, item: NavItem): boolean {
  if (item.end) return pathname === item.to
  return pathname === item.to || pathname.startsWith(`${item.to}/`)
}

function SyncChip() {
  const net = useNetworkState()
  const { pending, syncing, syncNow } = useOutbox()
  return (
    <div className="row" style={{ gap: 6 }}>
      <span className={`chip ${net.online ? 'online' : 'offline'}`}>
        {net.online ? <Wifi size={13} aria-hidden="true" /> : <WifiOff size={13} aria-hidden="true" />}
        {net.online ? 'Online' : 'Offline'}
        {pending > 0 ? ` · ${pending} wartet` : ''}
      </span>
      {pending > 0 && net.online ? (
        <button type="button" className="icon-btn" onClick={() => void syncNow()} aria-label="Jetzt synchronisieren" disabled={syncing}>
          <RefreshCw size={17} className={syncing ? 'spin' : undefined} />
        </button>
      ) : null}
    </div>
  )
}

export default function Layout() {
  const { user, logout } = useAuth()
  const { pending } = useOutbox()
  const net = useNetworkState()
  const location = useLocation()
  const [moreOpen, setMoreOpen] = useState(false)

  useEffect(() => {
    setMoreOpen(false)
  }, [location.pathname])

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Hauptnavigation">
        <NavLink to="/" className="brand" end>
          <span className="brand-mark">
            <Beer size={21} aria-hidden="true" />
          </span>
          <span>
            <span className="brand-name">BrauKlar</span>
            <span className="brand-sub">Brauerei- &amp; Biersteuerakte</span>
          </span>
        </NavLink>

        <nav className="stack" style={{ gap: 8 }}>
          {NAV_GROUPS.map((group) => (
            <div className="nav-group" key={group.title || 'start'}>
              {group.title ? <span className="nav-group-title">{group.title}</span> : null}
              {group.items.map((item) => {
                const Icon = item.icon
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive: active }) => `nav-link ${active ? 'active' : ''}`}
                  >
                    <Icon size={17} />
                    {item.label}
                  </NavLink>
                )
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <NavLink to="/einstellungen" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <Settings size={17} />
            Einstellungen
          </NavLink>
          <button type="button" className="nav-link" onClick={() => void logout()}>
            <LogOut size={17} />
            Abmelden{user?.username ? ` (${user.username})` : ''}
          </button>
        </div>
      </aside>

      <div className="main-col">
        <header className="topbar">
          <NavLink to="/" className="brand" end style={{ padding: 0 }}>
            <span className="brand-mark" style={{ width: 34, height: 34 }}>
              <Beer size={18} aria-hidden="true" />
            </span>
            <span>
              <span className="brand-name">BrauKlar</span>
            </span>
          </NavLink>
          <SyncChip />
        </header>

        <main className="content">
          {!net.online ? (
            <div className="offline-banner" role="status">
              {net.browserOnline ? (
                <>
                  <WifiOff size={18} aria-hidden="true" style={{ flex: 'none' }} />
                  <span>
                    <strong>Server nicht erreichbar.</strong> Angezeigte Daten stammen aus dem Zwischenspeicher.
                    Änderungen werden lokal gespeichert und später synchronisiert.
                  </span>
                </>
              ) : (
                <>
                  <WifiOff size={18} aria-hidden="true" style={{ flex: 'none' }} />
                  <span>
                    <strong>Offline.</strong> Messwerte und Notizen werden lokal gespeichert und automatisch
                    synchronisiert, sobald die Verbindung wieder da ist.
                  </span>
                </>
              )}
              {pending > 0 ? <span className="chip offline">{pending} wartet</span> : null}
            </div>
          ) : null}
          <Outlet />
        </main>

        <nav className="bottom-nav" aria-label="Schnellzugriff">
          {BOTTOM_NAV.map((item) => {
            const Icon = item.icon
            const active = isActive(location.pathname, item)
            return (
              <NavLink key={item.to} to={item.to} end={item.end} className={`bottom-link ${active ? 'active' : ''}`}>
                <Icon size={21} />
                {item.label}
              </NavLink>
            )
          })}
          <button type="button" className="bottom-link" onClick={() => setMoreOpen(true)}>
            <Menu size={21} />
            Mehr
          </button>
        </nav>
      </div>

      {moreOpen ? (
        <Modal title="Alle Bereiche" onClose={() => setMoreOpen(false)}>
          <nav className="more-sheet" aria-label="Alle Bereiche">
            {NAV_GROUPS.map((group) => (
              <div className="nav-group" key={group.title || 'start'}>
                {group.title ? <span className="more-group-title">{group.title}</span> : null}
                {group.items.map((item) => {
                  const Icon = item.icon
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      className={({ isActive: active }) => `more-link ${active ? 'active' : ''}`}
                    >
                      <Icon size={19} />
                      {item.label}
                    </NavLink>
                  )
                })}
              </div>
            ))}
            <div className="nav-group">
              <span className="more-group-title">Konto</span>
              <NavLink to="/einstellungen" className={({ isActive }) => `more-link ${isActive ? 'active' : ''}`}>
                <Settings size={19} />
                Einstellungen
              </NavLink>
              <button
                type="button"
                className="more-link"
                style={{ border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', width: '100%' }}
                onClick={() => void logout()}
              >
                <LogOut size={19} />
                Abmelden
              </button>
            </div>
          </nav>
        </Modal>
      ) : null}
    </div>
  )
}
