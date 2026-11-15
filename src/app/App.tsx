import { Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { LoginPage } from '../auth/LoginPage';
import { RequireAuth } from '../auth/RequireAuth';
import { AppShell } from '../components/AppShell';
import { TeamPage } from '../desks/admin/TeamPage';
import { ProductsPage } from '../desks/admin/ProductsPage';
import { ProductCreatePage } from '../desks/admin/ProductCreatePage';
import { ProductDetailPage } from '../desks/admin/ProductDetailPage';
import { ManufacturersPage } from '../desks/admin/ManufacturersPage';
import { TehsilsPage } from '../desks/admin/TehsilsPage';
import { PincodesPage } from '../desks/admin/PincodesPage';
import { MarginMatrixPage } from '../desks/admin/MarginMatrixPage';
import { DormantPolicyPage } from '../desks/admin/DormantPolicyPage';
import { RegistrationsPage } from '../desks/admin/RegistrationsPage';
// ChainDeskPage — only used by the commented-out /chain route below; restore
// this import alongside it.
// import { ChainDeskPage } from '../desks/chain/ChainDeskPage';
import { AccountsLayout } from '../desks/accounts/AccountsLayout';
import { TodayView } from '../desks/accounts/views/TodayView';
import { ProcessView } from '../desks/accounts/views/ProcessView';
import { SosView, SoView } from '../desks/accounts/views/SosView';
import { PosView, PoView } from '../desks/accounts/views/PosView';
import { BillingView } from '../desks/accounts/views/BillingView';
import { UpcomingView } from '../desks/accounts/views/UpcomingView';
import { BankView } from '../desks/accounts/views/BankView';
import { PaymentsView } from '../desks/accounts/views/PaymentsView';
import { BuyersView, SellersView, PartyView } from '../desks/accounts/views/PartiesView';
import {
  CloseView,
  GstView,
  MovementsView,
  PurchasesView,
  RegisterView,
} from '../desks/accounts/views/BooksViews';
import { MargDeskPage } from '../desks/marg/MargDeskPage';
import { DockDeskPage } from '../desks/dock/DockDeskPage';
import { RegistersPage } from '../desks/registers/RegistersPage';
import { PurchaseLayout } from '../desks/purchase/PurchaseLayout';
import { TodayPage } from '../desks/purchase/TodayPage';
import { DemandPage } from '../desks/purchase/DemandPage';
import { ConfirmationsPage } from '../desks/purchase/ConfirmationsPage';
import { DispatchPage } from '../desks/purchase/DispatchPage';
import { StockPage } from '../desks/purchase/StockPage';
import { PoPage } from '../desks/purchase/PoPage';
import { BilledPage } from '../desks/purchase/BilledPage';
import { SellersPage } from '../desks/purchase/SellersPage';
import { SellerFilePage } from '../desks/purchase/SellerFilePage';
import { AddSellerPage } from '../desks/purchase/AddSellerPage';
import { AddCatalogueEntryPage } from '../desks/purchase/AddCatalogueEntryPage';
import { EnterListingPage } from '../desks/purchase/EnterListingPage';
import { SupplyMatrixPage } from '../desks/purchase/SupplyMatrixPage';
import { RecoveryPage } from '../desks/purchase/RecoveryPage';
import { PurchaseProductsPage } from '../desks/purchase/PurchaseProductsPage';
import { PurchaseProductDetailPage } from '../desks/purchase/PurchaseProductDetailPage';
import { SalesLayout } from '../desks/sales/SalesLayout';
import { SalesTodayPage } from '../desks/sales/SalesTodayPage';
import { SalesFunnelPage } from '../desks/sales/SalesFunnelPage';
import { SalesFunnelAskedPage, SalesFunnelRateHeldPage } from '../desks/sales/SalesFunnelListPage';
import { SalesProductsPage } from '../desks/sales/SalesProductsPage';
import { SalesProductDetailPage } from '../desks/sales/SalesProductDetailPage';
import { SalesPoolsPage } from '../desks/sales/SalesPoolsPage';
import { SalesPoolDetailPage } from '../desks/sales/SalesPoolDetailPage';
import { SalesOrdersPage } from '../desks/sales/SalesOrdersPage';
import { SalesBuyersPage } from '../desks/sales/SalesBuyersPage';
import { SalesRegisterBuyerPage } from '../desks/sales/SalesRegisterBuyerPage';
import { SalesBuyerFilePage } from '../desks/sales/SalesBuyerFilePage';
import { SalesCallWorkspacePage } from '../desks/sales/SalesCallWorkspacePage';
import { SalesPulsePage } from '../desks/sales/SalesPulsePage';
import { SalesMspPage } from '../desks/sales/SalesMspPage';
import { SalesComplaintsPage } from '../desks/sales/SalesComplaintsPage';
import { SalesPushedPage } from '../desks/sales/SalesPushedPage';
import { FromSalesPage } from '../desks/purchase/FromSalesPage';
import { FromSalesDetailPage } from '../desks/purchase/FromSalesDetailPage';
import { LogisticsDeskPage } from '../desks/logistics/LogisticsDeskPage';
import { ControllerDeskPage } from '../desks/controller/ControllerDeskPage';
import { NotificationLogPage } from '../desks/notifications/NotificationLogPage';
import { FounderDeskPage } from '../desks/founder/FounderDeskPage';
// EnquiriesPage/EnquiryDetailPage — only used by the commented-out
// /enquiries routes below; restore these imports alongside them.
// import { EnquiriesPage } from '../desks/enquiries/EnquiriesPage';
// import { EnquiryDetailPage } from '../desks/enquiries/EnquiryDetailPage';
import {
  AccountsQueuePage,
  LogisticsQueuePage,
  PurchaseFunnelsPage,
  SalesFunnelsPage,
} from '../desks/funnel/FunnelRoutes';
import { PERMISSIONS } from '../lib/permissions';
import { HomeRedirect } from '../auth/homePath';

export function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        {/* 30 Oct — after sign-in: his own desk (homePath.tsx). */}
        <Route path="/home" element={<HomeRedirect />} />
        <Route
          path="/"
          element={
            <RequireAuth permission={PERMISSIONS.EMPLOYEE_READ} redirectHomeIfDenied>
              <AppShell>
                <TeamPage />
              </AppShell>
            </RequireAuth>
          }
        />
        <Route
          path="/manage/products"
          element={
            <RequireAuth permission={PERMISSIONS.CATALOG_WRITE}>
              <AppShell>
                <ProductsPage />
              </AppShell>
            </RequireAuth>
          }
        />
        <Route
          path="/manage/products/new"
          element={
            <RequireAuth permission={PERMISSIONS.CATALOG_WRITE}>
              <AppShell>
                <ProductCreatePage />
              </AppShell>
            </RequireAuth>
          }
        />
        <Route
          path="/manage/products/:productId"
          element={
            <RequireAuth permission={PERMISSIONS.CATALOG_WRITE}>
              <AppShell>
                <ProductDetailPage />
              </AppShell>
            </RequireAuth>
          }
        />
        <Route
          path="/manage/manufacturers"
          element={
            <RequireAuth permission={PERMISSIONS.CATALOG_WRITE}>
              <AppShell>
                <ManufacturersPage />
              </AppShell>
            </RequireAuth>
          }
        />
        <Route
          path="/manage/margin-matrix"
          element={
            <RequireAuth permission={PERMISSIONS.MARGIN_MATRIX_READ}>
              <AppShell>
                <MarginMatrixPage />
              </AppShell>
            </RequireAuth>
          }
        />
        <Route
          path="/manage/dormant-policy"
          element={
            <RequireAuth permission={PERMISSIONS.CONFIG_WRITE}>
              <AppShell>
                <DormantPolicyPage />
              </AppShell>
            </RequireAuth>
          }
        />
        <Route
          path="/manage/tehsils"
          element={
            <RequireAuth permission={PERMISSIONS.TERRITORY_READ}>
              <AppShell>
                <TehsilsPage />
              </AppShell>
            </RequireAuth>
          }
        />
        <Route
          path="/manage/pincodes"
          element={
            <RequireAuth permission={PERMISSIONS.TERRITORY_READ}>
              <AppShell>
                <PincodesPage />
              </AppShell>
            </RequireAuth>
          }
        />
        <Route
          path="/registrations"
          element={
            <RequireAuth permission={PERMISSIONS.ONBOARDING_READ}>
              <AppShell>
                <RegistrationsPage />
              </AppShell>
            </RequireAuth>
          }
        />
        {/*
          2026-10-02 — pivoting away from Enquiry and Trade chain for now
          (see ENQUIRY_FLOW_ENABLED/CHAIN_STAGE_TRACKING_ENABLED,
          trifidserverapp's config/env.ts). The pages themselves
          (EnquiriesPage/EnquiryDetailPage/ChainDeskPage) are untouched —
          just unrouted. Uncomment these three Route blocks, their nav
          entries in AppShell.tsx, and the three imports above to restore.
        <Route
          path="/enquiries"
          element={
            <RequireAuth permission={PERMISSIONS.CHAIN_READ}>
              <AppShell>
                <EnquiriesPage />
              </AppShell>
            </RequireAuth>
          }
        />
        <Route
          path="/enquiries/:id"
          element={
            <RequireAuth permission={PERMISSIONS.CHAIN_READ}>
              <AppShell>
                <EnquiryDetailPage />
              </AppShell>
            </RequireAuth>
          }
        />
        <Route
          path="/chain"
          element={
            <RequireAuth permission={PERMISSIONS.CHAIN_READ}>
              <AppShell>
                <ChainDeskPage />
              </AppShell>
            </RequireAuth>
          }
        />
        */}
        {/*
          The Accounts desk shows a buyer and a seller on the same record, so it needs the
          un-projected chain view (BR-070) — not `receipt:read`, which Sales also holds.
        */}
        <Route
          path="/accounts"
          element={
            <RequireAuth permission={PERMISSIONS.CHAIN_READ_FULL}>
              <AppShell>
                <AccountsLayout />
              </AppShell>
            </RequireAuth>
          }
        >
          <Route index element={<TodayView />} />
          <Route path="process" element={<ProcessView />} />
          <Route path="sos" element={<SosView />} />
          <Route path="so/:id" element={<SoView />} />
          <Route path="pos" element={<PosView />} />
          <Route path="po/:id" element={<PoView />} />
          <Route path="billing" element={<BillingView />} />
          <Route path="upcoming" element={<UpcomingView />} />
          <Route path="bank" element={<BankView />} />
          <Route path="payments" element={<PaymentsView />} />
          <Route path="buyers" element={<BuyersView />} />
          <Route path="sellers" element={<SellersView />} />
          <Route path="party/:id" element={<PartyView />} />
          <Route path="register" element={<RegisterView />} />
          <Route path="purchases" element={<PurchasesView />} />
          <Route path="movements" element={<MovementsView />} />
          <Route path="gst" element={<GstView />} />
          <Route path="close" element={<CloseView />} />
        </Route>
        <Route
          path="/marg"
          element={
            <RequireAuth permission={PERMISSIONS.MARG_KEY}>
              <AppShell>
                <MargDeskPage />
              </AppShell>
            </RequireAuth>
          }
        />
        <Route
          path="/dock"
          element={
            <RequireAuth permission={PERMISSIONS.DOCK_INSPECT}>
              <AppShell>
                <DockDeskPage />
              </AppShell>
            </RequireAuth>
          }
        />
        <Route
          path="/purchase"
          element={
            <RequireAuth permission={PERMISSIONS.DEMAND_READ}>
              <AppShell>
                <PurchaseLayout />
              </AppShell>
            </RequireAuth>
          }
        >
          <Route index element={<TodayPage />} />
          <Route path="demand" element={<DemandPage />} />
          <Route path="confirmations" element={<ConfirmationsPage />} />
          <Route path="stock" element={<StockPage />} />
          <Route path="po" element={<PoPage />} />
          <Route path="billed" element={<BilledPage />} />
          <Route path="dispatch" element={<DispatchPage />} />
          <Route path="sellers" element={<SellersPage />} />
          <Route path="add-seller" element={<AddSellerPage />} />
          <Route path="sellers/:id" element={<SellerFilePage />} />
          <Route path="funnels" element={<PurchaseFunnelsPage />} />
          <Route path="funnels/:sellerId" element={<PurchaseFunnelsPage />} />
          <Route path="from-sales" element={<FromSalesPage />} />
          <Route path="from-sales/:pushId" element={<FromSalesDetailPage />} />
          <Route path="sellers/:id/catalogue/new" element={<AddCatalogueEntryPage />} />
          <Route path="sellers/:id/listing/new" element={<EnterListingPage />} />
          <Route path="matrix" element={<SupplyMatrixPage />} />
          <Route path="recovery" element={<RecoveryPage />} />
          <Route path="products" element={<PurchaseProductsPage />} />
          <Route path="products/:productId" element={<PurchaseProductDetailPage />} />
        </Route>
        <Route
          path="/sales"
          element={
            <RequireAuth permission={PERMISSIONS.SALES_WORKLIST_READ}>
              <AppShell>
                <SalesLayout />
              </AppShell>
            </RequireAuth>
          }
        >
          <Route index element={<SalesTodayPage />} />
          <Route path="funnel" element={<SalesFunnelPage />} />
          <Route path="funnel/asked" element={<SalesFunnelAskedPage />} />
          <Route path="funnel/rate-held" element={<SalesFunnelRateHeldPage />} />
          <Route path="funnels" element={<SalesFunnelsPage />} />
          <Route path="funnels/:buyerId" element={<SalesFunnelsPage />} />
          <Route path="products" element={<SalesProductsPage />} />
          <Route path="products/:productId" element={<SalesProductDetailPage />} />
          <Route path="pools" element={<SalesPoolsPage />} />
          <Route path="pools/:poolId" element={<SalesPoolDetailPage />} />
          <Route path="orders" element={<SalesOrdersPage />} />
          <Route path="buyers" element={<SalesBuyersPage />} />
          <Route path="buyers/new" element={<SalesRegisterBuyerPage />} />
          <Route path="buyers/:buyerId" element={<SalesBuyerFilePage />} />
          <Route path="call/:buyerId" element={<SalesCallWorkspacePage />} />
          <Route path="pulse" element={<SalesPulsePage />} />
          <Route path="msp" element={<SalesMspPage />} />
          <Route path="complaints" element={<SalesComplaintsPage />} />
          <Route path="pushed" element={<SalesPushedPage />} />
        </Route>
        <Route
          path="/registers"
          element={
            <RequireAuth
              permission={[PERMISSIONS.REGISTER_SALES_READ, PERMISSIONS.REGISTER_PURCHASE_READ]}
            >
              <AppShell>
                <RegistersPage />
              </AppShell>
            </RequireAuth>
          }
        />
        {/* Funnel Phase 3 — each desk's own steps from the funnel; hidden while the server switch is off. */}
        <Route
          path="/funnel/accounts"
          element={
            <RequireAuth permission={PERMISSIONS.CHAIN_READ_FULL}>
              <AppShell>
                <AccountsQueuePage />
              </AppShell>
            </RequireAuth>
          }
        />
        <Route
          path="/funnel/logistics"
          element={
            <RequireAuth permission={PERMISSIONS.LOGISTICS_READ}>
              <AppShell>
                <LogisticsQueuePage />
              </AppShell>
            </RequireAuth>
          }
        />
        <Route
          path="/logistics"
          element={
            <RequireAuth permission={PERMISSIONS.LOGISTICS_READ}>
              <AppShell>
                <LogisticsDeskPage />
              </AppShell>
            </RequireAuth>
          }
        />
        <Route
          path="/controller"
          element={
            <RequireAuth permission={PERMISSIONS.EXCEPTION_READ}>
              <AppShell>
                <ControllerDeskPage />
              </AppShell>
            </RequireAuth>
          }
        />
        <Route
          path="/notifications"
          element={
            <RequireAuth permission={PERMISSIONS.NOTIFICATION_LOG_READ}>
              <AppShell>
                <NotificationLogPage />
              </AppShell>
            </RequireAuth>
          }
        />
        <Route
          path="/founder"
          element={
            <RequireAuth permission={PERMISSIONS.FOUNDER_OVERVIEW_READ}>
              <AppShell>
                <FounderDeskPage />
              </AppShell>
            </RequireAuth>
          }
        />
      </Routes>
    </AuthProvider>
  );
}
