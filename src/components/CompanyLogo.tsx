import React from "react";
import { getStockBySymbol } from "../data/stocksCatalog";

interface CompanyLogoProps {
  symbol: string;
  size?: "sm" | "md" | "lg";
}

export const CompanyLogo: React.FC<CompanyLogoProps> = ({ symbol, size = "md" }) => {
  const meta = getStockBySymbol(symbol);
  const dims =
    size === "sm"
      ? "w-7 h-7 text-[11px] rounded-md"
      : size === "lg"
      ? "w-11 h-11 text-sm rounded-lg"
      : "w-8 h-8 text-xs rounded-md";

  return (
    <div
      className={`${dims} shrink-0 flex items-center justify-center font-display font-bold tracking-tight select-none border`}
      style={{
        backgroundColor: `${meta.brandColor}18`,
        borderColor: `${meta.brandColor}40`,
        color: meta.brandColor,
      }}
      aria-hidden="true"
    >
      {meta.monogram}
    </div>
  );
};
