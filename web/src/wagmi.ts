import { http } from "wagmi";
import { sepolia } from "wagmi/chains";
import { getDefaultConfig } from "@rainbow-me/rainbowkit";

// WalletConnect projectId — get a real one at https://cloud.walletconnect.com for QR/mobile wallets.
// Injected & EIP-6963 wallets (MetaMask, Rabby, Coinbase ext, Brave…) work regardless of this id.
const projectId = import.meta.env.VITE_WC_PROJECT_ID || "agora_demo_projectid_replace_me";

export const config = getDefaultConfig({
  appName: "Agora",
  projectId,
  chains: [sepolia],
  transports: { [sepolia.id]: http("https://ethereum-sepolia-rpc.publicnode.com") },
  ssr: false,
});
