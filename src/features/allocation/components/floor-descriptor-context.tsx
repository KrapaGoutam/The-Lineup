"use client";

import { createContext, useContext } from "react";

import type { FloorDescriptor } from "@/features/allocation/domain/floor-descriptor";

const FloorDescriptorContext = createContext<FloorDescriptor | null>(null);

/** Supplies the location's optional floor descriptor to every floor map below it. */
export function FloorDescriptorProvider({
  descriptor,
  children,
}: {
  descriptor: FloorDescriptor | null;
  children: React.ReactNode;
}) {
  return (
    <FloorDescriptorContext.Provider value={descriptor}>
      {children}
    </FloorDescriptorContext.Provider>
  );
}

export function useFloorDescriptor(): FloorDescriptor | null {
  return useContext(FloorDescriptorContext);
}
