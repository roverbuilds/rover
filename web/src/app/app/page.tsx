"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/use-auth";
import { useChat } from "@/hooks/use-chat";
import { useChatStore } from "@/stores/chat";
import { ChatMessages } from "@/components/chat-messages";
import { ChatInput } from "@/components/chat-input";
import { Wallet } from "@/components/wallet";
import {
  VaultNavRow, VaultNavRowLoading,
  VaultMainCard, VaultDetailPanel,
  VAULT_PRICE_KEYS,
} from "@/components/vault-sidebar";
import { useAllYoVaults } from "@/hooks/use-yo-vaults";
import { usePriceStore } from "@/stores/prices";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Plus, MessageSquare, Vault, Trash2,
  Compass, BookOpen, Settings, Sparkles, ChevronDown
} from "lucide-react";

// ─── View state ───────────────────────────────────────────────────────────────

type MainView = "chat" | "vaults" | "vault-detail";

// ─── Left Nav Sidebar ─────────────────────────────────────────────────────────

function AppSidebar({
  mainView, selectedVaultIndex,
  onNewChat, onSelectSession, onDeleteSession,
  onVaultsClick, onSelectVault,
}: {
  mainView: MainView;
  selectedVaultIndex: number | null;
  onNewChat: () => void;
  onSelectSession: (id: string) => void;
  onDeleteSession: (id: string) => void;
  onVaultsClick: () => void;
  onSelectVault: (i: number) => void;
}) {
  const { sessions, activeSessionId } = useChatStore();
  const vaults = useAllYoVaults();
  const { prices, fetchPrices } = usePriceStore();
  const [vaultsOpen, setVaultsOpen] = useState(true);

  useEffect(() => { fetchPrices(); }, [fetchPrices]);

  const sortedVaults = [...vaults].sort((a, b) => {
    const ta = Number(a.data?.stats.yield["1d"] ?? 0) + Number(a.data?.stats.merklRewardYield ?? 0);
    const tb = Number(b.data?.stats.yield["1d"] ?? 0) + Number(b.data?.stats.merklRewardYield ?? 0);
    return tb - ta;
  });

  const isVaultView = mainView === "vaults" || mainView === "vault-detail";

  const NavItem = ({
    icon, label, active, onClick, badge, disabled,
  }: {
    icon: React.ReactNode; label: string; active?: boolean;
    onClick?: () => void; badge?: string; disabled?: boolean;
  }) => (
    <button
      onClick={disabled ? undefined : onClick}
      className={`flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-left transition-all ${
        disabled
          ? "opacity-35 cursor-not-allowed"
          : active
            ? "bg-white/10 border border-white/12 cursor-pointer"
            : "hover:bg-white/5 border border-transparent cursor-pointer hover:border-white/6"
      }`}>
      <span className={`w-4 h-4 shrink-0 transition-colors ${active ? "text-white" : "text-white/45"}`}>{icon}</span>
      <span className={`text-sm font-medium flex-1 transition-colors ${active ? "text-white" : "text-white/55"}`}>{label}</span>
      {badge && (
        <span className="text-[9px] font-bold uppercase tracking-wider text-white/25 bg-white/6 px-1.5 py-0.5 rounded-md">{badge}</span>
      )}
    </button>
  );

  return (
    <aside className="flex flex-col w-full h-full border-r border-white/5 bg-black/25">
      <div className="flex-1 overflow-y-auto p-3 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex flex-col gap-0.5">

          {/* New Chat */}
          <button onClick={onNewChat}
            className="flex items-center gap-3 w-full px-3 py-3 mb-3 rounded-xl bg-white/6 hover:bg-white/10 border border-white/10 hover:border-white/18 transition-all cursor-pointer group">
            <Plus className="w-4 h-4 text-white/60 group-hover:text-white/90 shrink-0 transition-colors" />
            <span className="text-sm font-semibold text-white/65 group-hover:text-white transition-colors">New Chat</span>
          </button>

          {/* ── Chats section ── */}
          <div className="mb-1">
            <span className="px-3 py-1.5 text-[10px] uppercase font-bold tracking-widest text-white/25 block">Chats</span>

            {sessions.length === 0 ? (
              <div className="px-3 py-2">
                <span className="text-xs text-white/25 italic">No recent chats</span>
              </div>
            ) : (
              <div className="flex flex-col gap-0.5">
                {sessions.slice(0, 8).map(s => (
                  <div key={s.id} className="group relative flex items-center gap-1">
                    <button
                      onClick={() => onSelectSession(s.id)}
                      className={`flex items-center gap-2.5 flex-1 truncate px-3 py-2.5 rounded-xl transition-all cursor-pointer text-left border ${
                        s.id === activeSessionId && mainView === "chat"
                          ? "bg-white/8 border-white/10 text-white"
                          : "hover:bg-white/5 border-transparent text-white/45 hover:text-white/75"
                      }`}>
                      <MessageSquare className="w-3.5 h-3.5 shrink-0 opacity-50" />
                      <span className="text-sm font-medium truncate">{s.title ?? "Untitled"}</span>
                    </button>
                    <button
                      onClick={e => { e.stopPropagation(); onDeleteSession(s.id); }}
                      className="absolute right-1.5 hidden group-hover:flex p-1.5 rounded-lg text-white/25 hover:text-red-400/70 hover:bg-white/5 transition-all cursor-pointer">
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="h-px bg-white/5 mx-2 my-2" />

          {/* ── Dashboard section ── */}
          <div className="mb-1">
            <span className="px-3 py-1.5 text-[10px] uppercase font-bold tracking-widest text-white/25 block">Dashboard</span>

            {/* Vaults */}
            <button
              onClick={() => { setVaultsOpen(p => !p); onVaultsClick(); }}
              className={`flex items-center gap-3 w-full px-3 py-2.5 rounded-xl transition-all cursor-pointer text-left border ${
                isVaultView
                  ? "bg-white/8 border-white/10"
                  : "hover:bg-white/5 border-transparent hover:border-white/6"
              }`}>
              <Vault className={`w-4 h-4 shrink-0 transition-colors ${isVaultView ? "text-white" : "text-white/45"}`} />
              <span className={`text-sm font-medium flex-1 transition-colors ${isVaultView ? "text-white" : "text-white/55"}`}>
                Vaults
              </span>
              <ChevronDown className={`w-3.5 h-3.5 text-white/30 transition-transform ${vaultsOpen ? "rotate-180" : ""}`} />
            </button>

            {/* Vault list under vaults */}
            {vaultsOpen && (
              <div className="ml-5 mt-0.5 mb-1 flex flex-col gap-0.5 border-l border-white/5 pl-2 min-w-0">
                {sortedVaults.map((v, si) =>
                  v.isLoading ? (
                    <VaultNavRowLoading key={si} />
                  ) : (
                    <VaultNavRow
                      key={v.data?.asset.symbol ?? si}
                      vault={v.data}
                      price={prices[VAULT_PRICE_KEYS[v.data?.name ?? ""] ?? ""] || 0}
                      active={mainView === "vault-detail" && selectedVaultIndex === si}
                      onClick={() => onSelectVault(si)}
                    />
                  )
                )}
              </div>
            )}

            <NavItem icon={<Compass className="w-4 h-4" />} label="Portfolio" disabled badge="Soon" />
            <NavItem icon={<BookOpen className="w-4 h-4" />} label="Analytics" disabled badge="Soon" />
          </div>

          <div className="h-px bg-white/5 mx-2 my-2" />

          {/* ── Agent Tools section ── */}
          <div className="mb-1">
            <span className="px-3 py-1.5 text-[10px] uppercase font-bold tracking-widest text-white/25 block">Agent Tools</span>
            <NavItem icon={<Sparkles className="w-4 h-4" />} label="Strategies" disabled badge="Soon" />
            <NavItem icon={<Settings className="w-4 h-4" />} label="Automation" disabled badge="Soon" />
          </div>

        </div>
      </div>

      {/* Bottom settings */}
      <div className="px-3 py-3 border-t border-white/5 shrink-0">
        <NavItem icon={<Settings className="w-4 h-4" />} label="Settings" disabled />
      </div>
    </aside>
  );
}

// ─── Vaults main view ─────────────────────────────────────────────────────────

function VaultsMainView({ onSelectVault }: { onSelectVault: (i: number) => void }) {
  const vaults = useAllYoVaults();
  const { prices } = usePriceStore();

  const sorted = [...vaults]
    .map((v, i) => ({ ...v, i }))
    .sort((a, b) => {
      const ta = Number(a.data?.stats.yield["1d"] ?? 0) + Number(a.data?.stats.merklRewardYield ?? 0);
      const tb = Number(b.data?.stats.yield["1d"] ?? 0) + Number(b.data?.stats.merklRewardYield ?? 0);
      return tb - ta;
    });

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex items-center px-8 py-5 border-b border-white/5 shrink-0">
        <div>
          <h1 className="text-xl font-bold text-white">Vaults</h1>
          <p className="text-sm text-white/40 mt-0.5">Yield-optimized vaults · sorted by APY</p>
        </div>
      </div>
      <ScrollArea className="flex-1">
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-5 p-8">
          {sorted.map((v, si) =>
            v.isLoading ? (
              <div key={si} className="h-56 rounded-2xl bg-white/3 border border-white/5 animate-pulse" />
            ) : (
              <VaultMainCard
                key={v.data?.asset.symbol ?? si}
                vault={v.data}
                price={prices[VAULT_PRICE_KEYS[v.data?.name ?? ""] ?? ""] || 0}
                onClick={() => onSelectVault(si)}
              />
            )
          )}
        </div>
      </ScrollArea>
    </div>
  );
}

// ─── App Shell ─────────────────────────────────────────────────────────────────

export default function AppPage() {
  const router = useRouter();
  const { ready, authenticated, walletAddress, smartWalletAddress, getToken } = useAuth();
  const { sendMessage, loadSessions, loadSession, deleteSession } = useChat();
  const { clearMessages, setActiveSession } = useChatStore();
  const vaults = useAllYoVaults();
  const { prices } = usePriceStore();

  const [mainView, setMainView]           = useState<MainView>("chat");
  const [selectedVault, setSelectedVault] = useState<number | null>(null);

  // Auth guard — redirect unauthenticated users to /
  useEffect(() => {
    if (ready && !authenticated) {
      router.replace("/");
    }
  }, [ready, authenticated, router]);

  useEffect(() => {
    if (!authenticated) return;
    loadSessions();
    (async () => {
      try {
        const token = await getToken();
        if (!token || !walletAddress) return;
        const { api } = await import("@/lib/api");
        await api.patch("/auth/me", {
          eoaAddress: walletAddress,
          ...(smartWalletAddress && { smartAccountAddress: smartWalletAddress }),
        }, token);
      } catch { /* silent */ }
    })();
  }, [authenticated, loadSessions, getToken, walletAddress, smartWalletAddress]);

  const sortedVaults = [...vaults]
    .map((v, i) => ({ ...v, i }))
    .sort((a, b) => {
      const ta = Number(a.data?.stats.yield["1d"] ?? 0) + Number(a.data?.stats.merklRewardYield ?? 0);
      const tb = Number(b.data?.stats.yield["1d"] ?? 0) + Number(b.data?.stats.merklRewardYield ?? 0);
      return tb - ta;
    });

  const selEntry = selectedVault !== null ? sortedVaults[selectedVault] : null;
  const selPrice = selEntry ? (prices[VAULT_PRICE_KEYS[selEntry.data?.name ?? ""] ?? ""] || 0) : 0;

  // Show nothing while checking auth
  if (!ready || !authenticated) {
    return (
      <div className="flex h-screen items-center justify-center">
        <span className="text-sm text-muted-foreground">Loading…</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-black">
      {/* Full-width header */}
      <header className="flex items-center h-14 shrink-0 border-b border-white/5 bg-black/60 backdrop-blur-xl px-4 lg:px-6 relative z-50">
        <span className="text-sm font-bold uppercase tracking-widest text-white/80">Rover</span>
        <div className="flex-1" />
        <Wallet />
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Left sidebar */}
        <div className="hidden lg:flex flex-col shrink-0 w-72 h-full">
          <AppSidebar
            mainView={mainView}
            selectedVaultIndex={selectedVault}
            onNewChat={() => {
              clearMessages();
              setActiveSession(null as any);
              setMainView("chat");
            }}
            onSelectSession={(id) => { loadSession(id); setMainView("chat"); }}
            onDeleteSession={(id) => deleteSession(id)}
            onVaultsClick={() => { setMainView("vaults"); setSelectedVault(null); }}
            onSelectVault={(i) => { setSelectedVault(i); setMainView("vault-detail"); }}
          />
        </div>

        {/* Main area */}
        <main className="flex flex-col flex-1 min-w-0 overflow-hidden">
          {mainView === "chat" && (
            <>
              <ChatMessages onSuggest={sendMessage} />
              <ChatInput onSend={sendMessage} />
            </>
          )}
          {mainView === "vaults" && (
            <VaultsMainView onSelectVault={(i) => { setSelectedVault(i); setMainView("vault-detail"); }} />
          )}
          {mainView === "vault-detail" && selEntry?.data && (
            <VaultDetailPanel
              vault={selEntry.data}
              price={selPrice}
              onBack={() => setMainView("vaults")}
            />
          )}
        </main>
      </div>
    </div>
  );
}
