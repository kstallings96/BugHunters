"use client";

import { BigButton } from "@/components/ui";

export function PrintButton() {
  return <BigButton onClick={() => window.print()}>Print</BigButton>;
}
