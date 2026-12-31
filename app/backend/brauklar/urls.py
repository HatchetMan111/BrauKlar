"""URL-Routing: API unter /api/, Health unter /health, SPA-Fallback für alles andere."""
from __future__ import annotations

from django.urls import include, path, re_path
from rest_framework.routers import DefaultRouter

from brauerei.views import auth as auth_views
from brauerei.views import brewing, core, files, inventory, packaging, recipes, sales, tasting, tax

router = DefaultRouter()
router.register("recipes", recipes.RecipeViewSet, basename="recipe")
router.register("brews", brewing.BrewViewSet, basename="brew")
router.register("brew-logs", brewing.BrewLogViewSet, basename="brewlog")
router.register("fermentation-readings", brewing.FermentationReadingViewSet, basename="fermentationreading")
router.register("tanks", brewing.TankViewSet, basename="tank")
router.register("tank-assignments", brewing.TankAssignmentViewSet, basename="tankassignment")
router.register("inventory-items", inventory.InventoryItemViewSet, basename="inventoryitem")
router.register("purchases", inventory.PurchaseViewSet, basename="purchase")
router.register("stock-movements", inventory.StockMovementViewSet, basename="stockmovement")
router.register("kegs", packaging.KegViewSet, basename="keg")
router.register("tax-entries", tax.TaxEntryViewSet, basename="taxentry")
router.register("customers", sales.CustomerViewSet, basename="customer")
router.register("deliveries", sales.DeliveryViewSet, basename="delivery")
router.register("invoices", sales.InvoiceViewSet, basename="invoice")
router.register("tastings", tasting.TastingNoteViewSet, basename="tasting")

urlpatterns = [
    path("health", core.health, name="health"),
    path("api/auth/me/", auth_views.me, name="auth-me"),
    path("api/auth/login/", auth_views.login_view, name="auth-login"),
    path("api/auth/logout/", auth_views.logout_view, name="auth-logout"),
    path("api/auth/change-password/", auth_views.change_password, name="auth-change-password"),
    path("api/settings/", core.SettingsView.as_view(), name="settings"),
    path("api/dashboard/", core.DashboardView.as_view(), name="dashboard"),
    path("api/tax/summary/", tax.tax_summary_view, name="tax-summary"),
    path("api/tax/book.csv", tax.tax_book_csv, name="tax-book-csv"),
    path("api/tax/book.pdf", tax.tax_book_pdf, name="tax-book-pdf"),
    path("api/recipes/<int:pk>/label.pdf", files.recipe_label_pdf, name="recipe-label-pdf"),
    path("api/brews/<int:pk>/protocol.pdf", files.brew_protocol_pdf_view, name="brew-protocol-pdf"),
    path("api/kegs/<int:pk>/qr.svg", files.keg_qr_svg, name="keg-qr-svg"),
    path("api/kegs/<int:pk>/label.pdf", files.keg_label_pdf_view, name="keg-label-pdf"),
    path("api/invoices/<int:pk>/pdf", files.invoice_pdf_view, name="invoice-pdf"),
    path("api/trace/<uuid:token>/", core.trace_view, name="trace"),
    path("api/", include(router.urls)),
    re_path(r"^(?!api/|health(?:/|$)).*$", core.spa_view, name="spa"),
]
