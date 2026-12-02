"use client";

import { Plus } from "lucide-react";
import { useInventory } from "./inventory-provider";
import { Button } from "@/components/ui/button";

export function NewMovementButton() {
  const { openMovement } = useInventory();
  return <Button onClick={() => openMovement()}><Plus className="size-4" />Nuovo movimento</Button>;
}
