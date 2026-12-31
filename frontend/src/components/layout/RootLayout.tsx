import { Outlet } from "react-router";
import { ToastContainer } from "../ui/ToastContainer";
import { WaterFloodOverlay } from "../ui/WaterFloodOverlay";

export function RootLayout() {
  return (
    <>
      <Outlet />
      <WaterFloodOverlay />
      <ToastContainer />
    </>
  );
}
