import { createBrowserRouter, Navigate } from "react-router";
import { AppShell } from "./components/layout/AppShell";
import { ProtectedRoute } from "./components/layout/ProtectedRoute";
import { RootLayout } from "./components/layout/RootLayout";
import { AllocationsPage } from "./pages/AllocationsPage";
import { DashboardPage } from "./pages/DashboardPage";
import { DealsPage } from "./pages/DealsPage";
import { IntakePage } from "./pages/IntakePage";
import { LandingPage } from "./pages/LandingPage";
import { LoginPage } from "./pages/LoginPage";
import { OffersPage } from "./pages/OffersPage";
import { PartnerDashboardPage } from "./pages/PartnerDashboardPage";
import { PartnerDealsPage } from "./pages/PartnerDealsPage";
import { PartnerDemandsPage } from "./pages/PartnerDemandsPage";
import { PartnerOffersPage } from "./pages/PartnerOffersPage";
import { PartnerSettingsPage } from "./pages/PartnerSettingsPage";
import { ReportsTracePage } from "./pages/ReportsTracePage";
import { StockPage } from "./pages/StockPage";
import { TpiSettingsPage } from "./pages/TpiSettingsPage";

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      { path: "/", element: <LandingPage /> },
      { path: "/login", element: <LoginPage /> },
      {
        element: <ProtectedRoute allowedRoles={["pelelang"]} />,
        children: [
          {
            element: <AppShell />,
            children: [
              { path: "/tpi", element: <Navigate to="/tpi/dashboard" replace /> },
              { path: "/tpi/dashboard", element: <DashboardPage /> },
              { path: "/tpi/intake", element: <IntakePage /> },
              { path: "/tpi/stock", element: <StockPage /> },
              { path: "/tpi/allocations", element: <AllocationsPage /> },
              { path: "/tpi/offers", element: <OffersPage /> },
              { path: "/tpi/deals", element: <DealsPage /> },
              { path: "/tpi/reports", element: <ReportsTracePage /> },
              { path: "/tpi/settings", element: <TpiSettingsPage /> },
            ],
          },
        ],
      },
      {
        element: <ProtectedRoute allowedRoles={["mitra"]} />,
        children: [
          {
            element: <AppShell />,
            children: [
              { path: "/mitra", element: <Navigate to="/mitra/dashboard" replace /> },
              { path: "/mitra/dashboard", element: <PartnerDashboardPage /> },
              { path: "/mitra/offers", element: <PartnerOffersPage /> },
              { path: "/mitra/demands", element: <PartnerDemandsPage /> },
              { path: "/mitra/deals", element: <PartnerDealsPage /> },
              { path: "/mitra/settings", element: <PartnerSettingsPage /> },
            ],
          },
        ],
      },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
]);
