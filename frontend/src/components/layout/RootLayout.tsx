import { Outlet } from "react-router";
import { AvisaCompanion } from "../companion/AvisaCompanion";
import { ToastContainer } from "../ui/ToastContainer";
import { WaterFloodOverlay } from "../ui/WaterFloodOverlay";

export function RootLayout() {
  return (
    <>
      <Outlet />
      <AvisaCompanion />
      <WaterFloodOverlay />
      <ToastContainer />
    </>
  );
}
