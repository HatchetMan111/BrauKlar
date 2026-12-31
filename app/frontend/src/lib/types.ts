/** API-Datentypen (Spiegel der Django-Serializer). */

export interface User {
  authenticated: boolean
  id?: number
  username?: string
}

export interface AppSettings {
  id: number
  brewery_name: string
  street: string
  zip_code: string
  city: string
  phone: string
  email: string
  website: string
  tax_number: string
  tax_rate_per_hl: string
  default_tax_percent: string
  invoice_prefix: string
  notes: string
}

export interface RecipeIngredient {
  id?: number
  kind: string
  kind_display?: string
  name: string
  quantity: string
  unit: string
  note: string
}

export interface Recipe {
  id: number
  name: string
  style: string
  description: string
  batch_size_l: string
  target_og_plato: string | null
  target_fg_plato: string | null
  target_ibu: string | null
  target_abv: string | null
  boil_time_min: number
  notes: string
  ingredients: RecipeIngredient[]
  has_label: boolean
  brews_count: number
}

export interface LabelData {
  product_name: string
  beer_style: string
  ingredients_text: string
  allergens: string
  alcohol_percent: string | null
  original_gravity: string | null
  net_volume_ml: number
  best_before_months: number
  lot_number: string
  manufacturer_name: string
  manufacturer_address: string
  additional_info: string
}

export interface Reading {
  id?: number
  brew: number
  brew_number?: string
  measured_at: string
  temp_c: string | null
  gravity_plato: string | null
  ph: string | null
  note: string
  created_at?: string
}

export interface BrewLogEntry {
  id?: number
  brew: number
  brew_number?: string
  at: string
  step: string
  step_display?: string
  note: string
}

export interface Tank {
  id: number
  name: string
  capacity_l: string
  kind: string
  kind_display: string
  location: string
  active: boolean
  notes: string
  active_assignment: {
    id: number
    brew: number
    brew_number: string
    recipe_name: string
    started_at: string
    note: string
  } | null
}

export interface TankAssignment {
  id: number
  tank: number
  tank_name: string
  brew: number
  brew_number: string
  recipe_name: string
  started_at: string
  ended_at: string | null
  is_active: boolean
  note: string
}

export interface Brew {
  id: number
  brew_number: string
  recipe: number
  recipe_name: string
  recipe_style: string
  brewed_on: string | null
  status: string
  status_display: string
  volume_l: string | null
  og_plato: string | null
  fg_plato: string | null
  calculated_abv: string | null
  notes: string
  active_tank: { id: number; tank: number; tank_name: string; started_at: string } | null
  readings_count: number
  kegs_count: number
  latest_reading: Reading | null
}

export interface InventoryItem {
  id: number
  name: string
  category: string
  category_display: string
  unit: string
  stock_quantity: string
  reorder_level: string
  supplier: string
  notes: string
  low_stock: boolean
}

export interface Purchase {
  id: number
  item: number
  item_name: string
  item_unit: string
  purchased_on: string
  quantity: string
  unit_price: string | null
  supplier: string
  lot_number: string
  best_before: string | null
  note: string
}

export interface StockMovement {
  id: number
  item: number
  item_name: string
  item_unit: string
  moved_on: string
  kind: string
  kind_display: string
  quantity: string
  brew: number | null
  brew_number: string | null
  note: string
}

export interface Keg {
  id: number
  brew: number
  brew_number: string
  recipe_name: string
  code: string
  kind: string
  kind_display: string
  capacity_l: string
  filled_at: string
  status: string
  status_display: string
  token: string
  trace_path: string
  note: string
}

export interface TaxEntry {
  id: number
  booked_on: string
  kind: string
  kind_display: string
  volume_l: string
  taxable: boolean
  tax_rate: string | null
  brew: number | null
  brew_number: string | null
  note: string
  tax_eur: string
}

export interface TaxMonth {
  month: number
  einlagerung_l: number
  steuerpflichtig_l: number
  steuerfrei_l: number
  steuer_eur: number
  buchungen: number
}

export interface TaxSummary {
  year: number
  rate: number
  months: TaxMonth[]
  totals: {
    einlagerung_l: number
    steuerpflichtig_l: number
    steuerfrei_l: number
    steuer_eur: number
    buchungen: number
  }
}

export interface Customer {
  id: number
  name: string
  contact_person: string
  street: string
  zip_code: string
  city: string
  email: string
  phone: string
  notes: string
  address_block: string
}

export interface DeliveryItem {
  id?: number
  keg: number | null
  keg_code?: string | null
  description: string
  quantity: string
  unit: string
  unit_price: string
  tax_rate: string
  line_net?: string
}

export interface Delivery {
  id: number
  customer: number
  customer_name: string
  delivered_on: string
  status: string
  status_display: string
  note: string
  items: DeliveryItem[]
  invoices: { id: number; number: string; status: string }[]
}

export interface InvoiceLine {
  id?: number
  description: string
  quantity: string
  unit: string
  unit_price: string
  tax_rate: string
  line_net?: string
  line_tax?: string
  line_gross?: string
}

export interface Invoice {
  id: number
  number: string
  customer: number
  customer_name: string
  issued_on: string
  due_on: string | null
  status: string
  status_display: string
  delivery: number | null
  delivery_date: string | null
  note: string
  lines: InvoiceLine[]
  net_total: string
  tax_total: string
  gross_total: string
}

export interface TastingNote {
  id: number
  brew: number | null
  brew_number: string | null
  title: string
  tasted_on: string
  aroma: string
  appearance: string
  taste: string
  finish: string
  score: number
  note: string
}

export interface DashboardData {
  brewery_name: string
  today: string
  counts: {
    recipes: number
    brews: number
    brews_in_progress: number
    active_tanks: number
    kegs: number
    kegs_full: number
    customers: number
    open_invoices: number
    low_stock: number
  }
  open_invoices_sum: number
  brews_in_progress: Brew[]
  tanks: Tank[]
  low_stock_items: InventoryItem[]
  recent_readings: Reading[]
  tax: {
    year: number
    steuer_eur: number
    steuerpflichtig_l: number
    steuerfrei_l: number
    einlagerung_l: number
  }
}

export interface TracePayload {
  code: string
  kind: string
  capacity_l: string
  filled_at: string
  status: string
  brew: {
    brew_number: string
    brewed_on: string | null
    og_plato: string | null
    fg_plato: string | null
    abv: string | null
    volume_l: string | null
  }
  recipe: {
    name: string
    style: string
    description: string
    ingredients: { kind: string; name: string; quantity: string; unit: string }[]
  }
  tanks: { name: string; started_at: string; ended_at: string | null }[]
  label: {
    product_name: string
    beer_style: string
    ingredients_text: string
    allergens: string
    alcohol_percent: string | null
    original_gravity: string | null
    manufacturer_name: string
    manufacturer_address: string
  }
}
