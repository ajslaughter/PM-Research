"use client";

import { useState, useEffect, useCallback } from "react";
import { Loader2 } from "lucide-react";
import {
    ResponsiveContainer,
    LineChart,
    Line,
    XAxis,
    YAxis,
    Tooltip,
    ReferenceLine,
} from "recharts";
import { AgentTabs } from "@/components/agents/AgentTabs";
import { TickerTape } from "@/components/TickerTape";
import { MarketCountdown } from "@/components/MarketCountdown";
import { MarketMap } from "@/components/MarketMap";
import { getSessionNote, isMarketOpen } from "@/lib/marketHours";
import { directionClass, formatPct } from "@/lib/format";

// Market indices/assets to chart
// Line colors avoid the up/down greens and reds so a line's color never reads as a gain or loss
const CHART_SYMBOLS = [
    { symbol: "SPY", label: "S&P 500", color: "#ECEFF3" },
    { symbol: "QQQ", label: "Nasdaq", color: "#7AA2F7" },
    { symbol: "DIA", label: "Dow Jones", color: "#B39DDB" },
    { symbol: "IWM", label: "Russell 2000", color: "#4FC1C6" },
    { symbol: "GLD", label: "Gold", color: "#E9B949" },
    { symbol: "BTC-USD", label: "Bitcoin", color: "#F7931A" },
];

const TIMEFRAMES = [
    { key: "1d", label: "1D" },
    { key: "5d", label: "5D" },
    { key: "1mo", label: "1M" },
    { key: "ytd", label: "YTD" },
    { key: "1y", label: "1Y" },
    { key: "5y", label: "5Y" },
] as const;

type TimeframeKey = (typeof TIMEFRAMES)[number]["key"];

/** Intraday ranges move during the session, so they refresh while the market is open. */
const LIVE_RANGES: TimeframeKey[] = ["1d", "5d"];
const LIVE_REFRESH_MS = 60_000;

interface ChartPoint {
    time: string;
    [symbol: string]: number | string;
}

// Custom tooltip for the chart
function ChartTooltip({ active, payload, label }: any) {
    if (!active || !payload?.length) return null;
    return (
        <div className="bg-pm-black/95 border border-pm-border rounded-md px-3 py-2.5 shadow-xl">
            <p className="text-xs text-pm-muted mb-1.5">{label}</p>
            {payload.map((entry: any) => {
                const sym = CHART_SYMBOLS.find((s) => s.symbol === entry.dataKey);
                const val = entry.value as number;
                return (
                    <div key={entry.dataKey} className="flex items-center gap-2 text-xs">
                        <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: entry.color }}
                        />
                        <span className="text-pm-muted">{sym?.label || entry.dataKey}</span>
                        <span className={`type-data ml-auto pl-3 ${directionClass(val)}`}>{formatPct(val)}</span>
                    </div>
                );
            })}
        </div>
    );
}

// Intraday bucket size (seconds) for each timeframe; daily+ ranges bucket by date.
const INTRADAY_BUCKET: Partial<Record<TimeframeKey, number>> = { "1d": 300, "5d": 1800 };

/**
 * Merge per-symbol series into chart rows keyed by time, so every line is plotted
 * against the moment it was recorded. (Rows used to be matched by array index,
 * which put Friday's stock session on the same x position as Sunday's bitcoin.)
 */
function mergeSeriesByTime(
    data: Record<string, Array<{ t: number; value: number }>>,
    range: TimeframeKey
): ChartPoint[] {
    const bucket = INTRADAY_BUCKET[range];
    const keyOf = (t: number) =>
        bucket ? String(Math.floor(t / bucket) * bucket) : new Date(t * 1000).toISOString().slice(0, 10);

    const rows = new Map<string, { t: number; values: Record<string, number> }>();
    for (const sym of CHART_SYMBOLS) {
        for (const point of data[sym.symbol] ?? []) {
            const key = keyOf(point.t);
            const row = rows.get(key) ?? { t: point.t, values: {} };
            row.t = Math.min(row.t, point.t);
            row.values[sym.symbol] = point.value;
            rows.set(key, row);
        }
    }

    const sorted = Array.from(rows.values()).sort((a, b) => a.t - b.t);
    if (sorted.length === 0) return [];

    const etDay = (t: number) =>
        new Date(t * 1000).toLocaleDateString("en-US", { timeZone: "America/New_York" });
    const spansDays = etDay(sorted[0].t) !== etDay(sorted[sorted.length - 1].t);

    const label = (t: number): string => {
        const date = new Date(t * 1000);
        const tz = "America/New_York";
        if (range === "1d") {
            return date.toLocaleString("en-US", {
                ...(spansDays ? { weekday: "short" as const } : {}),
                hour: "numeric",
                minute: "2-digit",
                timeZone: tz,
            });
        }
        if (range === "5d") {
            return date.toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: tz });
        }
        if (range === "5y") {
            return date.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
        }
        return date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    };

    return sorted.map((row) => ({ time: label(row.t), ...row.values }));
}

export default function PMLivePage() {
    const [timeframe, setTimeframe] = useState<TimeframeKey>("1d");
    const [chartData, setChartData] = useState<ChartPoint[]>([]);
    const [chartLoading, setChartLoading] = useState(true);
    const [latestValues, setLatestValues] = useState<Record<string, number>>({});
    const [chartUpdated, setChartUpdated] = useState<Date | null>(null);

    // Fetch historical data for chart. A silent refresh keeps the current chart on screen.
    const fetchChart = useCallback(async (range: TimeframeKey, silent = false) => {
        if (!silent) setChartLoading(true);
        try {
            const symbols = CHART_SYMBOLS.map((s) => s.symbol).join(",");
            const res = await fetch(`/api/historical?symbols=${symbols}&range=${range}`);
            if (!res.ok) throw new Error("Failed");
            const json = await res.json();
            const data: Record<string, Array<{ t: number; value: number }>> = json.data;
            const merged = mergeSeriesByTime(data, range);
            if (silent && merged.length === 0) return;
            setChartData(merged);
            setChartUpdated(new Date());

            const latest: Record<string, number> = {};
            for (const sym of CHART_SYMBOLS) {
                const series = data[sym.symbol];
                if (series && series.length > 0) {
                    latest[sym.symbol] = series[series.length - 1].value;
                }
            }
            setLatestValues(latest);
        } catch {
            if (!silent) setChartData([]);
        } finally {
            if (!silent) setChartLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchChart(timeframe);
        if (!LIVE_RANGES.includes(timeframe)) return;
        const id = setInterval(() => {
            if (isMarketOpen() && document.visibilityState === "visible") fetchChart(timeframe, true);
        }, LIVE_REFRESH_MS);
        return () => clearInterval(id);
    }, [timeframe, fetchChart]);

    // Holiday-aware market status, re-checked every minute
    const [marketOpen, setMarketOpen] = useState(() => isMarketOpen());
    const [sessionNote, setSessionNote] = useState<string | null>(() => getSessionNote());
    useEffect(() => {
        const id = setInterval(() => {
            setMarketOpen(isMarketOpen());
            setSessionNote(getSessionNote());
        }, 60_000);
        return () => clearInterval(id);
    }, []);

    return (
        <div className="max-w-6xl mx-auto px-5 sm:px-6 pt-10 sm:pt-14 pb-16">
            <header className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 md:gap-6">
                <div>
                    <h1 className="page-title">PM Live</h1>
                    <p className="page-lede">Major indices, gold and bitcoin, the S&amp;P 500 heat map and market tools.</p>
                </div>
                <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-pm-muted md:justify-end md:text-right">
                    <span className="inline-flex items-center gap-2 text-pm-text">
                        <span
                            className={`w-2 h-2 rounded-full ${marketOpen ? "bg-pm-gold animate-pulse-slow" : "bg-pm-subtle"}`}
                            aria-hidden
                        />
                        {marketOpen ? "Market open" : "Market closed"}
                    </span>
                    {sessionNote && <span>{sessionNote}</span>}
                    {!marketOpen && <MarketCountdown />}
                    {chartUpdated && (
                        <span>
                            Updated{" "}
                            {chartUpdated.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
                        </span>
                    )}
                </p>
            </header>

            <div className="mt-6">
                <TickerTape />
            </div>

            {/* Market Performance Chart */}
            <section className="mt-8 sm:mt-12 rounded-lg border border-pm-border bg-pm-charcoal overflow-hidden" aria-labelledby="perf-title">
                <div className="px-4 sm:px-6 py-4 border-b border-pm-border/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div>
                        <h2 id="perf-title" className="section-title">Market performance</h2>
                        <p className="text-xs text-pm-subtle mt-0.5">
                            % change from the close before the period. YTD is measured from Dec 31.
                        </p>
                    </div>
                    <div
                        className="w-full sm:w-auto grid grid-cols-6 sm:flex items-center gap-1 bg-pm-black rounded-md p-1 border border-pm-border"
                        role="group"
                        aria-label="Chart period"
                    >
                        {TIMEFRAMES.map((tf) => (
                            <button
                                key={tf.key}
                                type="button"
                                onClick={() => setTimeframe(tf.key)}
                                aria-pressed={timeframe === tf.key}
                                className={`px-3 py-1.5 text-xs type-data rounded transition-colors ${
                                    timeframe === tf.key
                                        ? "bg-pm-gold text-pm-black font-semibold"
                                        : "text-pm-muted hover:text-pm-text"
                                }`}
                            >
                                {tf.label}
                            </button>
                        ))}
                    </div>
                </div>

                <ul className="px-4 sm:px-6 pt-4 grid grid-cols-2 sm:flex sm:flex-wrap gap-x-5 gap-y-2" aria-label="Period change">
                    {CHART_SYMBOLS.map((sym) => {
                        const val = latestValues[sym.symbol];
                        return (
                            <li key={sym.symbol} className="flex items-center gap-2 text-xs">
                                <span
                                    className="w-3 h-0.5 rounded-full shrink-0"
                                    style={{ backgroundColor: sym.color }}
                                    aria-hidden
                                />
                                <span className="text-pm-muted">{sym.label}</span>
                                {val !== undefined && (
                                    <span className={`type-data font-semibold ${directionClass(val)}`}>{formatPct(val)}</span>
                                )}
                            </li>
                        );
                    })}
                </ul>

                <div className="px-1 sm:px-4 py-4 h-[260px] sm:h-[350px] md:h-[400px]">
                    {chartLoading ? (
                        <div className="flex items-center justify-center h-full gap-3 text-pm-muted">
                            <Loader2 className="w-5 h-5 animate-spin" />
                            <span className="text-sm">Loading chart…</span>
                        </div>
                    ) : chartData.length === 0 ? (
                        <div className="flex items-center justify-center h-full px-6 text-center text-pm-muted text-sm">
                            Chart data isn&apos;t available right now. Try another period or check back shortly.
                        </div>
                    ) : (
                        <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={chartData} margin={{ top: 4, right: 12, bottom: 0, left: 0 }}>
                                <XAxis
                                    dataKey="time"
                                    tick={{ fill: "#6C7581", fontSize: 11 }}
                                    tickLine={false}
                                    axisLine={{ stroke: "#262D36" }}
                                    interval="preserveStartEnd"
                                    minTickGap={50}
                                />
                                <YAxis
                                    tick={{ fill: "#6C7581", fontSize: 11 }}
                                    tickLine={false}
                                    axisLine={false}
                                    tickFormatter={(v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}%`}
                                    width={48}
                                />
                                <ReferenceLine y={0} stroke="#3A424D" strokeDasharray="3 3" />
                                <Tooltip content={<ChartTooltip />} />
                                {CHART_SYMBOLS.map((sym) => (
                                    <Line
                                        key={sym.symbol}
                                        type="monotone"
                                        dataKey={sym.symbol}
                                        stroke={sym.color}
                                        strokeWidth={1.75}
                                        dot={false}
                                        isAnimationActive={false}
                                        connectNulls
                                    />
                                ))}
                            </LineChart>
                        </ResponsiveContainer>
                    )}
                </div>
            </section>

            {/* Heat map */}
            <div className="mt-8 sm:mt-12">
                <MarketMap />
            </div>

            {/* Options flow and macro */}
            <div className="mt-8 sm:mt-12">
                <AgentTabs />
            </div>
        </div>
    );
}
