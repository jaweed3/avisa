import { Outlet } from "react-router";
import { WaterFloodOverlay } from "../ui/WaterFloodOverlay";

export function RootLayout() {
  return (
    <>
      <Outlet />
      <WaterFloodOverlay />
    </>
  );
}
