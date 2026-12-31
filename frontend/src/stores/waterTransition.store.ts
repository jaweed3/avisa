import { create } from "zustand";

export type WaterTransitionStatus = "idle" | "rising" | "revealing";

interface WaterTransitionState {
  status: WaterTransitionStatus;
  targetPath: string | null;
  triggerId: number;
  startFlood: (targetPath: string) => void;
  setStatus: (status: WaterTransitionStatus) => void;
  reset: () => void;
}

export const useWaterTransitionStore = create<WaterTransitionState>((set, get) => ({
  status: "idle",
  targetPath: null,
  triggerId: 0,
  startFlood: (targetPath) => {
    if (get().status !== "idle") return;
    set((state) => ({
      status: "rising",
      targetPath,
      triggerId: state.triggerId + 1,
    }));
  },
  setStatus: (status) => set({ status }),
  reset: () => set({ status: "idle", targetPath: null }),
}));
