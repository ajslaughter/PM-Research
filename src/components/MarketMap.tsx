"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Loader2, X } from "lucide-react";
import { isMarketOpen } from "@/lib/marketHours";
import { directionClass, formatPct, formatPrice } from "@/lib/format";

/**
 * The PM Live heat map: tiles sized by index weight, colored by the move vs prior close.
 *
 * Interaction differs by input, because hover doesn't exist on a phone:
 *   - Mouse: hovering a tile shows its industry peers; clicking opens /charts/<ticker>.
 *   - Touch: tapping a tile opens a bottom sheet with the same detail and a chart link.
 *   - Keyboard: tiles are links, so Tab + Enter opens the chart.
 */

interface MapStock {
    ticker: string;
    name: string;
    industry: string;
    weight: number;
    change: number;
    price: number;
}

interface MapData {
    sectors: Record<string, MapStock[]>;
    sectorMeta: Record<string, { totalWeight: number; weightedChange: number }>;
    label: string;
}

const MAP_FILTERS = [
    { key: "sp500", label: "S&P 500" },
    { key: "dow30", label: "Dow 30" },
    { key: "nasdaq100", label: "Nasdaq 100" },
    { key: "etf", label: "ETFs" },
    { key: "crypto", label: "Crypto" },
    { key: "futures", label: "Futures" },
    { key: "world", label: "World" },
    { key: "themes", label: "Themes" },
] as const;

type MapFilterKey = (typeof MAP_FILTERS)[number]["key"];

/** Refresh cadence while the market is open. Closed markets don't move, so no polling then. */
const LIVE_REFRESH_MS = 60_000;

function getHeatColor(change: number): string {
    const abs = Math.min(Math.abs(change), 4);
    const intensity = abs / 4;
    if (change >= 0) {
        const r = Math.round(10 * (1 - intensity));
        const g = Math.round(50 + intensity * 180);
        const b = Math.round(20 + intensity * 30);
        return `rgb(${r}, ${g}, ${b})`;
    }
    const r = Math.round(50 + intensity * 190);
    const g = Math.round(10 * (1 - intensity));
    const b = Math.round(15 + intensity * 15);
    return `rgb(${r}, ${g}, ${b})`;
}

const chartHref = (ticker: string) => `/charts/${encodeURIComponent(ticker)}`;

interface Selection {
    stock: MapStock;
    sector: string;
}

interface Hover extends Selection {
    rect: { left: number; top: number; bottom: number; width: number };
}

function industryPeers(data: MapData, sel: Selection): MapStock[] {
    return (data.sectors[sel.sector] || [])
        .filter((s) => s.industry === sel.stock.industry)
        .sort((a, b) => b.weight - a.weight);
}

/** Peer rows shared by the hover card and the bottom sheet. */
function PeerTable({ peers, current }: { peers: MapStock[]; current: string }) {
    return (
        <table className="w-full text-xs">
            <caption className="sr-only">Industry peers</caption>
            <tbody className="divide-y divide-pm-border/60">
                {peers.map((peer) => (
                    <tr key={peer.ticker} className={peer.ticker === current ? "bg-pm-dark" : ""}>
                        <th scope="row" className="px-3 py-1.5 text-left font-semibold type-condensed text-pm-text">
                            {peer.ticker}
                        </th>
                        <td className="px-2 py-1.5 text-right type-data text-pm-muted">{formatPrice(peer.price)}</td>
                        <td className={`px-3 py-1.5 text-right type-data font-semibold ${directionClass(peer.change)}`}>
                            {formatPct(peer.change)}
                        </td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

function StockSummary({ sel }: { sel: Selection }) {
    const { stock, sector } = sel;
    return (
        <div>
            <p className="text-xs text-pm-muted">
                {sector}
                {stock.industry && stock.industry !== sector ? `, ${stock.industry}` : ""}
            </p>
            <div className="mt-1 flex items-baseline justify-between gap-3">
                <p className="min-w-0">
                    <span className="type-condensed font-bold text-xl text-pm-text">{stock.ticker}</span>
                    <span className="ml-2 text-sm text-pm-muted truncate">{stock.name}</span>
                </p>
                <p className="shrink-0 text-right">
                    <span className="type-data text-sm text-pm-text">{formatPrice(stock.price)}</span>
                    <span className={`ml-2 type-data text-sm font-semibold ${directionClass(stock.change)}`}>
                        {formatPct(stock.change)}
                    </span>
                </p>
            </div>
        </div>
    );
}

/** Touch: a bottom sheet above the mobile nav. Escape or a tap outside closes it. */
function TileSheet({ data, sel, onClose }: { data: MapData; sel: Selection; onClose: () => void }) {
    const closeRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        closeRef.current?.focus();
        return () => {
            window.removeEventListener("keydown", onKey);
            document.body.style.overflow = previousOverflow;
        };
    }, [onClose]);

    const peers = industryPeers(data, sel);

    return (
        <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label={`${sel.stock.ticker} details`}>
            <div className="absolute inset-0 bg-black/60" onClick={onClose} aria-hidden />
            <div className="absolute inset-x-0 bottom-0 max-h-[80vh] flex flex-col bg-pm-charcoal border-t border-pm-border rounded-t-xl pb-[max(1rem,env(safe-area-inset-bottom))]">
                <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-pm-border" aria-hidden />
                <div className="relative px-5 pt-3 pb-4 border-b border-pm-border">
                    <div className="pr-10">
                        <StockSummary sel={sel} />
                    </div>
                    <button
                        ref={closeRef}
                        type="button"
                        onClick={onClose}
                        aria-label="Close"
                        className="absolute top-2 right-3 p-2 rounded-md text-pm-muted hover:text-pm-text hover:bg-pm-dark"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>
                {peers.length > 1 && (
                    <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
                        <p className="px-3 pt-3 pb-1 text-xs text-pm-subtle">Same industry</p>
                        <PeerTable peers={peers} current={sel.stock.ticker} />
                    </div>
                )}
                <div className="px-5 pt-4">
                    <Link href={chartHref(sel.stock.ticker)} className="btn-primary w-full">
                        Open {sel.stock.ticker} chart
                        <ArrowUpRight className="w-4 h-4" aria-hidden />
                    </Link>
                </div>
            </div>
        </div>
    );
}

/** Mouse: a card that follows the hovered tile. Flips below the tile when there's no room above. */
function HoverCard({ data, hover }: { data: MapData; hover: Hover }) {
    const peers = industryPeers(data, hover).slice(0, 8);
    const vw = window.innerWidth;
    const width = Math.min(320, vw - 16);
    const left = Math.min(Math.max(hover.rect.left + hover.rect.width / 2 - width / 2, 8), vw - width - 8);
    const estimatedHeight = 92 + peers.length * 27;
    const above = hover.rect.top - 8 >= estimatedHeight;
    const style = above
        ? { left, width, bottom: window.innerHeight - hover.rect.top + 8 }
        : { left, width, top: hover.rect.bottom + 8 };

    return (
        <div className="fixed z-50 pointer-events-none" style={style} role="tooltip">
            <div className="bg-pm-charcoal border border-pm-border rounded-lg shadow-2xl overflow-hidden">
                <div className="px-3 py-2.5 border-b border-pm-border">
                    <StockSummary sel={hover} />
                </div>
                {peers.length > 1 && <PeerTable peers={peers} current={hover.stock.ticker} />}
                <p className="px-3 py-2 border-t border-pm-border text-[11px] text-pm-subtle">Click to open the chart</p>
            </div>
        </div>
    );
}

export function MarketMap() {
    const [filter, setFilter] = useState<MapFilterKey>("sp500");
    const [data, setData] = useState<MapData | null>(null);
    const [loading, setLoading] = useState(true);
    const [hover, setHover] = useState<Hover | null>(null);
    const [selected, setSelected] = useState<Selection | null>(null);
    // Last pointer that pressed a tile: a touch press opens the sheet instead of navigating.
    const lastPointer = useRef<string>("mouse");

    const load = useCallback(async (key: MapFilterKey, silent = false) => {
        if (!silent) setLoading(true);
        try {
            const res = await fetch(`/api/market-map?filter=${key}`);
            if (!res.ok) throw new Error("Failed");
            setData(await res.json());
        } catch {
            if (!silent) setData(null);
        } finally {
            if (!silent) setLoading(false);
        }
    }, []);

    useEffect(() => {
        setHover(null);
        load(filter);
        // Keep the map live during the session; skip polling while the tab is hidden.
        const id = setInterval(() => {
            if (isMarketOpen() && document.visibilityState === "visible") load(filter, true);
        }, LIVE_REFRESH_MS);
        return () => clearInterval(id);
    }, [filter, load]);

    // The hover card is pinned to the tile's on-screen position; drop it once the page scrolls.
    useEffect(() => {
        if (!hover) return;
        const clear = () => setHover(null);
        window.addEventListener("scroll", clear, { passive: true });
        return () => window.removeEventListener("scroll", clear);
    }, [hover]);

    const closeSheet = useCallback(() => setSelected(null), []);

    const sortedSectors = data
        ? Object.entries(data.sectorMeta).sort((a, b) => b[1].totalWeight - a[1].totalWeight)
        : [];

    return (
        <div className="rounded-lg border border-pm-border bg-pm-charcoal overflow-hidden">
            <div className="px-4 sm:px-6 py-4 border-b border-pm-border/50">
                <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 mb-3">
                    <h2 className="section-title">{data?.label || "Market map"}</h2>
                    <p className="text-xs text-pm-subtle">
                        Change vs prior close, sized by index weight.{" "}
                        <span className="[@media(hover:none)]:hidden">Click a tile to open its chart.</span>
                        <span className="hidden [@media(hover:none)]:inline">Tap a tile for details.</span>
                    </p>
                </div>
                {/* One scrolling row on phones, wrapping pills on larger screens */}
                <div
                    role="group"
                    aria-label="Heat map universe"
                    className="-mx-4 px-4 sm:mx-0 sm:px-0 flex sm:flex-wrap gap-1.5 overflow-x-auto sm:overflow-visible [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                >
                    {MAP_FILTERS.map((f) => (
                        <button
                            key={f.key}
                            type="button"
                            onClick={() => setFilter(f.key)}
                            aria-pressed={filter === f.key}
                            className={`shrink-0 px-3 py-1.5 text-xs rounded transition-colors border ${
                                filter === f.key
                                    ? "bg-pm-gold text-pm-black font-semibold border-pm-gold"
                                    : "text-pm-muted hover:text-pm-text border-pm-border/50 hover:border-pm-border"
                            }`}
                        >
                            {f.label}
                        </button>
                    ))}
                </div>
            </div>

            <div className="p-2 sm:p-3">
                {loading ? (
                    <div className="flex items-center justify-center h-64 gap-3 text-pm-muted">
                        <Loader2 className="w-5 h-5 animate-spin" />
                        <span className="text-sm">Loading market map…</span>
                    </div>
                ) : !data ? (
                    <div className="flex items-center justify-center h-64 text-pm-muted text-sm text-center px-4">
                        Market data couldn&apos;t load. Pick another view or try again shortly.
                    </div>
                ) : (
                    <div className="flex flex-wrap gap-0.5" onPointerLeave={() => setHover(null)}>
                        {sortedSectors.map(([sector, meta]) => {
                            const stocks = data.sectors[sector] || [];
                            const industries: Record<string, MapStock[]> = {};
                            for (const s of stocks) {
                                (industries[s.industry] ||= []).push(s);
                            }

                            return (
                                <section
                                    key={sector}
                                    aria-label={sector}
                                    className="flex flex-col gap-0.5 border border-pm-border/40 rounded overflow-hidden"
                                    style={{
                                        flexGrow: Math.round(meta.totalWeight * 10),
                                        flexBasis: `${Math.max(120, Math.round(meta.totalWeight * 25))}px`,
                                    }}
                                >
                                    {/* Neutral header: color on this map only ever means the move */}
                                    <div className="flex items-center justify-between gap-2 px-2 py-1 bg-pm-dark">
                                        <span className="text-[10px] font-semibold uppercase tracking-wider text-pm-muted truncate">
                                            {sector}
                                        </span>
                                        <span className={`type-data text-[10px] font-semibold ${directionClass(meta.weightedChange)}`}>
                                            {formatPct(meta.weightedChange)}
                                        </span>
                                    </div>

                                    <div className="flex flex-wrap gap-0.5 p-0.5 flex-1">
                                        {Object.entries(industries).map(([industry, indStocks]) => {
                                            const indWeight = indStocks.reduce((s, st) => s + st.weight, 0);
                                            return (
                                                <div
                                                    key={industry}
                                                    className="flex flex-col gap-0.5"
                                                    style={{
                                                        flexGrow: Math.round(indWeight * 10),
                                                        flexBasis: `${Math.max(45, Math.round(indWeight * 20))}px`,
                                                    }}
                                                >
                                                    {industry !== sector && (
                                                        <div className="text-[8px] text-pm-subtle font-semibold uppercase tracking-wider px-0.5 truncate">
                                                            {industry}
                                                        </div>
                                                    )}
                                                    <div className="flex flex-wrap gap-px flex-1">
                                                        {[...indStocks]
                                                            .sort((a, b) => b.weight - a.weight)
                                                            .map((stock) => {
                                                                const isHuge = stock.weight >= 3;
                                                                const isLarge = stock.weight >= 1.0;
                                                                const isMed = stock.weight >= 0.3;
                                                                return (
                                                                    <Link
                                                                        key={stock.ticker}
                                                                        href={chartHref(stock.ticker)}
                                                                        prefetch={false}
                                                                        aria-label={`${stock.ticker}, ${stock.name}, ${formatPct(stock.change)}`}
                                                                        className="rounded-sm flex flex-col items-center justify-center text-center transition-[filter] hover:brightness-125 focus-visible:relative focus-visible:z-10"
                                                                        style={{
                                                                            backgroundColor: getHeatColor(stock.change),
                                                                            flexGrow: Math.round(stock.weight * 10),
                                                                            flexBasis: `${Math.max(36, Math.round(stock.weight * 22))}px`,
                                                                            minHeight: isHuge ? "80px" : isLarge ? "60px" : isMed ? "44px" : "36px",
                                                                        }}
                                                                        onPointerDown={(e) => {
                                                                            lastPointer.current = e.pointerType;
                                                                        }}
                                                                        onPointerEnter={(e) => {
                                                                            if (e.pointerType !== "mouse") return;
                                                                            const r = e.currentTarget.getBoundingClientRect();
                                                                            setHover({
                                                                                stock,
                                                                                sector,
                                                                                rect: { left: r.left, top: r.top, bottom: r.bottom, width: r.width },
                                                                            });
                                                                        }}
                                                                        onClick={(e) => {
                                                                            const touch = lastPointer.current !== "mouse";
                                                                            lastPointer.current = "mouse";
                                                                            if (touch) {
                                                                                e.preventDefault();
                                                                                setSelected({ stock, sector });
                                                                            }
                                                                        }}
                                                                    >
                                                                        <span
                                                                            className={`font-bold text-white drop-shadow-md leading-tight ${
                                                                                isHuge ? "text-sm" : isLarge ? "text-xs" : isMed ? "text-[10px]" : "text-[8px]"
                                                                            }`}
                                                                        >
                                                                            {stock.ticker}
                                                                        </span>
                                                                        <span
                                                                            className={`type-data font-bold text-white drop-shadow-md ${
                                                                                isHuge ? "text-xs" : isLarge ? "text-[10px]" : "text-[8px]"
                                                                            }`}
                                                                        >
                                                                            {formatPct(stock.change, isMed ? 2 : 1)}
                                                                        </span>
                                                                    </Link>
                                                                );
                                                            })}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </section>
                            );
                        })}
                    </div>
                )}
            </div>

            {hover && data && <HoverCard data={data} hover={hover} />}
            {selected && data && <TileSheet data={data} sel={selected} onClose={closeSheet} />}
        </div>
    );
}
