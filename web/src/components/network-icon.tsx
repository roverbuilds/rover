type NetworkIconProps = {
  chainId: number;
  className?: string;
};

export function NetworkIcon({ chainId, className = "" }: NetworkIconProps) {
  let content = null;

  switch (chainId) {
    case 1: // Ethereum 
      content = (
        <img src="assets/networks/ethereum.svg" alt="" />
      );
      break;
    case 8453: // Base
      content = (
        <img src="assets/networks/base.svg" alt="" />
      );
      break;
    case 42161: // Arbitrum
      content = (
        <img src="assets/networks/arbitrum.svg" alt="" />
      );
      break;
    default:
      content = <div className="w-full h-full rounded-full bg-white/20" />;
      break;
  }

  return (
    <div className={`flex items-center justify-center shrink-0 rounded-full overflow-hidden ${className}`}>
        {content}
    </div>
  );
}
