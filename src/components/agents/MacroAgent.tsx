"use client";

import { useState, useEffect, useMemo } from "react";
import { Loader2, ChevronLeft, ChevronRight } from "lucide-react";
import {
    ResponsiveContainer,
    LineChart,
    Line,
    XAxis,
    YAxis,
    Tooltip,
} from "recharts";
import { directionClass, formatPct } from "@/lib/format";

interface MacroQuote {
    symbol: string;
    name: string;
    price: number;
    change: number;
    changePercent: number;
}

interface CalendarEvent {
    date: string;
    title: string;
    impact: string;
    previous?: number | null;
    forecast?: number | null;
    actual?: number | null;
    unit?: string;
}

interface MacroData {
    data: Record<string, MacroQuote[]>;
    yieldCurve: Array<{ maturity: string; value: number }>;
    riskLevel: string;
    calendar: CalendarEvent[];
    timestamp: string;
}

const CATEGORY_LABELS: Record<string, string> = {
    indices: "Indices",
    commodities: "Commodities",
    currency: "Currency",
    crypto: "Crypto",
};

/**
 * VIX gauge: 10 to 50, with the same zone edges the macro route uses for riskLevel
 * (under 15 low, under 20 moderate, under 30 elevated, otherwise extreme).
 */
const VIX_MIN = 10;
const VIX_MAX = 50;
const VIX_ZONES = [
    { from: 10, to: 15, label: "Low" },
    { from: 15, to: 20, label: "Moderate" },
    { from: 20, to: 30, label: "Elevated" },
    { from: 30, to: 50, label: "Extreme" },
];
const vixPosition = (v: number) => ((Math.min(Math.max(v, VIX_MIN), VIX_MAX) - VIX_MIN) / (VIX_MAX - VIX_MIN)) * 100;

/**
 * Release importance is graded in neutrals: on this site red and green only ever
 * mean a price went down or up.
 */
const IMPACT_DOT: Record<string, string> = {
    high: "bg-pm-text",
    medium: "bg-pm-muted",
    low: "bg-pm-subtle/60",
};

/** Today's date in New York, as YYYY-MM-DD (the calendar lists US releases). */
function todayInNewYork(): string {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/New_York",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(new Date());
}

function formatQuote(cat: string, price: number): string {
    if (cat === "crypto") return `$${price.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
    if (cat === "yields") return `${price.toFixed(2)}%`;
    if (price >= 1000) return price.toLocaleString("en-US", { maximumFractionDigits: 2 });
    return price.toFixed(2);
}

export function MacroAgent() {
    const [loading, setLoading] = useState(true);
    const [macroData, setMacroData] = useState<MacroData | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [calendarMonth, setCalendarMonth] = useState(() => {
        const [year, month] = todayInNewYork().split("-").map(Number);
        return { year, month: month - 1 };
    });
    const [selectedDate, setSelectedDate] = useState<string | null>(null);

    useEffect(() => {
        fetchMacro();
    }, []);

    const fetchMacro = async () => {
        setLoading(true);
        setError(null);

        try {
            const res = await fetch("/api/agents/macro");
            if (!res.ok) throw new Error("Macro data isn't available right now.");
            const json: MacroData = await res.json();
            setMacroData(json);
        } catch {
            setError("Macro data isn't available right now.");
        } finally {
            setLoading(false);
        }
    };

    // Calendar helpers
    const calendarDays = useMemo(() => {
        const { year, month } = calendarMonth;
        const firstDay = new Date(year, month, 1).getDay();
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const days: Array<{ day: number; dateStr: string } | null> = [];

        for (let i = 0; i < firstDay; i++) days.push(null);
        for (let d = 1; d <= daysInMonth; d++) {
            const dateStr = `${year}-${(month + 1).toString().padStart(2, "0")}-${d.toString().padStart(2, "0")}`;
            days.push({ day: d, dateStr });
        }
        return days;
    }, [calendarMonth]);

    const eventsByDate = useMemo(() => {
        if (!macroData?.calendar) return {};
        const map: Record<string, CalendarEvent[]> = {};
        for (const e of macroData.calendar) {
            if (!map[e.date]) map[e.date] = [];
            map[e.date].push(e);
        }
        return map;
    }, [macroData?.calendar]);

    const todayStr = todayInNewYork();
    const monthLabel = new Date(calendarMonth.year, calendarMonth.month).toLocaleString("en-US", { month: "long", year: "numeric" });

    if (loading) {
        return (
            <div className="flex items-center justify-center py-16 gap-3 text-pm-muted">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span className="text-sm">Loading macro dashboard…</span>
            </div>
        );
    }

    if (error || !macroData) {
        return (
            <div className="rounded-lg border border-pm-border bg-pm-black/30 px-4 py-6 text-center">
                <p className="text-sm text-pm-muted">{error || "Macro data isn't available right now."}</p>
                <button onClick={fetchMacro} className="btn-secondary mt-4 py-2 text-sm">
                    Try again
                </button>
            </div>
        );
    }

    const vix = macroData.data.risk?.find((r) => r.symbol === "^VIX");

    return (
        <div className="space-y-6">
            {/* Market overview */}
            {Object.keys(CATEGORY_LABELS).map((cat) => {
                const items = macroData.data[cat];
                if (!items?.length) return null;
                return (
                    <section key={cat} aria-label={CATEGORY_LABELS[cat]}>
                        <h3 className="text-xs font-medium text-pm-muted mb-2">{CATEGORY_LABELS[cat]}</h3>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                            {items.map((q) => (
                                <div key={q.symbol} className="bg-pm-black/30 border border-pm-border/60 rounded-lg px-3 py-2.5">
                                    <div className="text-xs text-pm-muted truncate">{q.name}</div>
                                    <div className="flex flex-wrap items-baseline gap-x-2 mt-0.5">
                                        <span className="type-data text-sm font-semibold text-pm-text">{formatQuote(cat, q.price)}</span>
                                        <span className={`type-data text-xs font-semibold ${directionClass(q.changePercent)}`}>
                                            {formatPct(q.changePercent)}
                                        </span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </section>
                );
            })}

            {/* Yield curve + VIX */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <section className="bg-pm-black/30 border border-pm-border/60 rounded-lg overflow-hidden" aria-label="Treasury yield curve">
                    <h3 className="px-4 py-2.5 border-b border-pm-border/60 text-xs font-medium text-pm-muted">Treasury yield curve</h3>
                    <div className="p-2 h-[180px]">
                        <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={macroData.yieldCurve} margin={{ top: 10, right: 20, bottom: 5, left: 4 }}>
                                <XAxis
                                    dataKey="maturity"
                                    tick={{ fill: "#6C7581", fontSize: 11 }}
                                    tickLine={false}
                                    axisLine={{ stroke: "#262D36" }}
                                />
                                <YAxis
                                    tick={{ fill: "#6C7581", fontSize: 11 }}
                                    tickLine={false}
                                    axisLine={false}
                                    tickFormatter={(v: number) => `${v.toFixed(1)}%`}
                                    width={44}
                                    domain={["auto", "auto"]}
                                />
                                <Tooltip
                                    content={({ active, payload }) => {
                                        if (!active || !payload?.length) return null;
                                        return (
                                            <div className="bg-pm-black/95 border border-pm-border rounded px-2 py-1">
                                                <span className="type-data text-xs text-pm-text">
                                                    {payload[0].payload.maturity}: {(payload[0].value as number).toFixed(3)}%
                                                </span>
                                            </div>
                                        );
                                    }}
                                />
                                <Line
                                    type="monotone"
                                    dataKey="value"
                                    stroke="#E9B949"
                                    strokeWidth={2}
                                    dot={{ fill: "#E9B949", r: 3.5 }}
                                    isAnimationActive={false}
                                />
                            </LineChart>
                        </ResponsiveContainer>
                    </div>
                </section>

                <section className="bg-pm-black/30 border border-pm-border/60 rounded-lg overflow-hidden" aria-label="Volatility">
                    <h3 className="px-4 py-2.5 border-b border-pm-border/60 text-xs font-medium text-pm-muted">Volatility (VIX)</h3>
                    <div className="px-5 py-4 h-[180px] flex flex-col justify-center">
                        {vix ? (
                            <>
                                <div className="flex items-baseline justify-between gap-3">
                                    <p>
                                        <span className="type-display font-bold text-4xl text-pm-text">{vix.price.toFixed(2)}</span>
                                        <span className={`ml-2 type-data text-sm font-semibold ${directionClass(vix.changePercent)}`}>
                                            {formatPct(vix.changePercent)}
                                        </span>
                                    </p>
                                    <p className="text-sm font-semibold text-pm-text capitalize">{macroData.riskLevel}</p>
                                </div>

                                {/* Scale: neutral zones, the reading marked in gold */}
                                <div className="mt-5 relative" aria-hidden>
                                    <div className="flex h-1.5 gap-0.5">
                                        {VIX_ZONES.map((z, i) => (
                                            <div
                                                key={z.label}
                                                className="rounded-full"
                                                style={{
                                                    width: `${((z.to - z.from) / (VIX_MAX - VIX_MIN)) * 100}%`,
                                                    backgroundColor: ["#262D36", "#343C47", "#46505C", "#5B6672"][i],
                                                }}
                                            />
                                        ))}
                                    </div>
                                    <div
                                        className="absolute -top-1 w-1 h-3.5 rounded-full bg-pm-gold -translate-x-1/2"
                                        style={{ left: `${vixPosition(vix.price)}%` }}
                                    />
                                    <div className="relative h-4 mt-1.5 text-[10px] text-pm-subtle type-data">
                                        {[10, 15, 20, 30, 50].map((tick) => (
                                            <span
                                                key={tick}
                                                className={`absolute ${tick === VIX_MIN ? "" : tick === VIX_MAX ? "-translate-x-full" : "-translate-x-1/2"}`}
                                                style={{ left: `${vixPosition(tick)}%` }}
                                            >
                                                {tick}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                                <p className="mt-1 text-xs text-pm-subtle">
                                    Under 15 low, 15–20 moderate, 20–30 elevated, 30+ extreme.
                                </p>
                            </>
                        ) : (
                            <p className="text-sm text-pm-muted text-center">VIX isn&apos;t available right now.</p>
                        )}
                    </div>
                </section>
            </div>

            {/* Economic calendar */}
            <section className="bg-pm-black/30 border border-pm-border/60 rounded-lg overflow-hidden" aria-label="Economic calendar">
                <div className="px-4 py-3 border-b border-pm-border/60 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-pm-text">Economic calendar</h3>
                        <p className="text-xs text-pm-subtle">Release dates from the Fed, BLS and BEA</p>
                    </div>
                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            aria-label="Previous month"
                            onClick={() => setCalendarMonth((p) => {
                                const m = p.month - 1;
                                return m < 0 ? { year: p.year - 1, month: 11 } : { ...p, month: m };
                            })}
                            className="p-2 rounded-md text-pm-muted hover:text-pm-text hover:bg-pm-dark transition-colors"
                        >
                            <ChevronLeft className="w-4 h-4" />
                        </button>
                        <span className="text-sm text-pm-text min-w-[8.5rem] text-center" aria-live="polite">{monthLabel}</span>
                        <button
                            type="button"
                            aria-label="Next month"
                            onClick={() => setCalendarMonth((p) => {
                                const m = p.month + 1;
                                return m > 11 ? { year: p.year + 1, month: 0 } : { ...p, month: m };
                            })}
                            className="p-2 rounded-md text-pm-muted hover:text-pm-text hover:bg-pm-dark transition-colors"
                        >
                            <ChevronRight className="w-4 h-4" />
                        </button>
                    </div>
                </div>

                <div className="p-2 sm:p-3">
                    {/* Day headers */}
                    <div className="grid grid-cols-7 gap-1 mb-1" aria-hidden>
                        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                            <div key={d} className="text-[11px] text-pm-subtle text-center py-1">{d}</div>
                        ))}
                    </div>

                    {/* Calendar grid */}
                    <div className="grid grid-cols-7 gap-1">
                        {calendarDays.map((cell, i) => {
                            if (!cell) return <div key={`empty-${i}`} />;
                            const events = eventsByDate[cell.dateStr] || [];
                            const isToday = cell.dateStr === todayStr;
                            const isSelected = cell.dateStr === selectedDate;
                            const impacts = (["high", "medium", "low"] as const).filter((lvl) => events.some((e) => e.impact === lvl));

                            return (
                                <button
                                    key={cell.dateStr}
                                    type="button"
                                    onClick={() => setSelectedDate(isSelected ? null : cell.dateStr)}
                                    aria-pressed={isSelected}
                                    aria-label={`${cell.dateStr}${events.length ? `, ${events.length} release${events.length > 1 ? "s" : ""}` : ""}`}
                                    className={`relative rounded-md p-1.5 text-center transition-colors min-h-[42px] border ${
                                        isSelected ? "bg-pm-gold/15 border-pm-gold/40" :
                                        isToday ? "bg-pm-dark border-pm-border" :
                                        events.length ? "hover:bg-pm-dark border-transparent" :
                                        "border-transparent"
                                    }`}
                                >
                                    <span className={`type-data text-xs ${isToday ? "text-pm-gold font-bold" : "text-pm-muted"}`}>
                                        {cell.day}
                                    </span>
                                    {impacts.length > 0 && (
                                        <span className="flex justify-center gap-0.5 mt-0.5" aria-hidden>
                                            {impacts.map((lvl) => (
                                                <span key={lvl} className={`w-1.5 h-1.5 rounded-full ${IMPACT_DOT[lvl]}`} />
                                            ))}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>

                    {/* Legend */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-3 pt-2 border-t border-pm-border/60 text-[11px] text-pm-muted">
                        {(["high", "medium", "low"] as const).map((lvl) => (
                            <span key={lvl} className="inline-flex items-center gap-1.5 capitalize">
                                <span className={`w-2 h-2 rounded-full ${IMPACT_DOT[lvl]}`} aria-hidden />
                                {lvl} impact
                            </span>
                        ))}
                        <span className="text-pm-subtle">Tap a date for releases</span>
                    </div>

                    {/* Selected date events */}
                    {selectedDate && (
                        <div className="mt-3 pt-3 border-t border-pm-border/60 space-y-3">
                            <div className="text-xs text-pm-muted">
                                {new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
                            </div>
                            {!eventsByDate[selectedDate] && (
                                <p className="text-sm text-pm-subtle">No scheduled releases.</p>
                            )}
                            {(eventsByDate[selectedDate] ?? []).map((evt, i) => {
                                const hasData = evt.previous != null || evt.forecast != null || evt.actual != null;
                                // Above/below forecast is reported without a color: a hot CPI print
                                // "beats" its forecast and is still bad news for markets.
                                const vsForecast =
                                    evt.actual == null || evt.forecast == null
                                        ? null
                                        : evt.actual > evt.forecast
                                          ? "Above forecast"
                                          : evt.actual < evt.forecast
                                            ? "Below forecast"
                                            : "In line";
                                const u = evt.unit || "";
                                const isPast = selectedDate < todayStr;
                                const status = vsForecast ?? (isPast && evt.actual == null ? "Released" : `${evt.impact} impact`);

                                return (
                                    <div key={i} className="bg-pm-dark/60 rounded-lg overflow-hidden">
                                        <div className="flex items-center gap-3 px-4 py-2.5">
                                            <span className={`w-2 h-2 rounded-full flex-shrink-0 ${IMPACT_DOT[evt.impact] ?? IMPACT_DOT.low}`} aria-hidden />
                                            <span className="text-sm font-semibold text-pm-text">{evt.title}</span>
                                            <span className="ml-auto shrink-0 text-xs text-pm-muted capitalize">{status}</span>
                                        </div>

                                        {hasData && (
                                            <dl className="px-4 pb-4 pt-1 grid grid-cols-3 gap-2 sm:gap-4">
                                                {[
                                                    { label: "Previous", value: evt.previous },
                                                    { label: "Forecast", value: evt.forecast },
                                                    { label: "Actual", value: evt.actual },
                                                ].map(({ label, value }) => (
                                                    <div key={label} className="bg-pm-black/40 rounded-lg px-2 sm:px-3 py-2.5 text-center">
                                                        <dt className="text-[11px] text-pm-muted mb-1">{label}</dt>
                                                        <dd
                                                            className={`type-data text-lg ${
                                                                value == null
                                                                    ? "text-pm-subtle"
                                                                    : label === "Actual"
                                                                      ? "text-pm-text font-bold"
                                                                      : "text-pm-muted font-semibold"
                                                            }`}
                                                        >
                                                            {value != null ? `${value}${u}` : "—"}
                                                        </dd>
                                                    </div>
                                                ))}
                                            </dl>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </section>
        </div>
    );
}
