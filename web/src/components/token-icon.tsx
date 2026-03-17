import { useState } from "react";
import { cn } from "@/lib/utils";
import { CircleDollarSign } from "lucide-react";

interface TokenIconProps {
  symbol: string;
  className?: string;
}

export function TokenIcon({ symbol, className }: TokenIconProps) {
  const [error, setError] = useState(false);

  if (!symbol || error) {
    return <CircleDollarSign className={cn("text-white/50", className)} />;
  }
  
  const normalized = symbol.toLowerCase().trim();

  return (
    <img 
      src={`/assets/tokens/${normalized}.svg`} 
      alt={symbol} 
      className={cn("rounded-full object-cover bg-white/5", className)}
      onError={() => setError(true)}
    />
  );
}
