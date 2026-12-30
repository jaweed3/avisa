import { createBrowserRouter, Navigate } from "react-router";
import { AppShell } from "./components/layout/AppShell";
import { ProtectedRoute } from "./components/layout/ProtectedRoute";
import { AllocationsPage } from "./pages/AllocationsPage";
import { DashboardPage } from "./pages/DashboardPage";
import { DealsPage } from "./pages/DealsPage";
import { IntakePage } from "./pages/IntakePage";
import { LoginPage } from "./pages/LoginPage";
import { OffersPage } from "./pages/OffersPage";
import { PartnerOffersPage } from "./pages/PartnerOffersPage";
import { ReportsTracePage } from "./pages/ReportsTracePage";

export const router = createBrowserRouter([
  { path: "/login", element: <LoginPage /> },
  {
    element: <ProtectedRoute allowedRoles={["pelelang"]} />,
    children: [
      {
        element: <AppShell />,
        children: [
          { path: "/", element: <DashboardPage /> },
          { path: "/intake", element: <IntakePage /> },
          { path: "/allocations", element: <AllocationsPage /> },
          { path: "/offers", element: <OffersPage /> },
          { path: "/deals", element: <DealsPage /> },
          { path: "/reports", element: <ReportsTracePage /> },
        ],
      },
    ],
  },
  {
    element: <ProtectedRoute allowedRoles={["mitra"]} />,
    children: [
      {
        element: <AppShell />,
        children: [{ path: "/mitra", element: <PartnerOffersPage /> }],
      },
    ],
  },
  { path: "*", element: <Navigate to="/" replace /> },
]);
