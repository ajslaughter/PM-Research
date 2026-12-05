"use client";

import { useState } from "react";
import { TrendingUp, BarChart3 } from "lucide-react";
import { FlowAgent } from "./FlowAgent";
import { MacroAgent } from "./MacroAgent";

const TABS = [
    { key: "flow", label: "Options Flow", icon: TrendingUp },
    { key: "macro", label: "Macro", icon: BarChart3 },
] as const;

type TabKey = (typeof TABS)[number]["key"];

export function AgentTabs() {
    const [activeTab, setActiveTab] = useState<TabKey>("flow");

    return (
        <section className="rounded-lg border border-pm-border bg-pm-charcoal overflow-hidden" aria-labelledby="tools-title">
            <div className="px-4 sm:px-6 py-4 border-b border-pm-border/50">
                <div className="mb-4">
                    <h2 id="tools-title" className="section-title">Market tools</h2>
                    <p className="text-xs text-pm-subtle mt-0.5">Options flow by ticker, plus macro indicators and the economic calendar</p>
                </div>

                <div role="tablist" aria-label="Market tools" className="grid grid-cols-2 sm:inline-flex gap-1 bg-pm-black rounded-md p-1 border border-pm-border">
                    {TABS.map((tab) => {
                        const Icon = tab.icon;
                        const selected = activeTab === tab.key;
                        return (
                            <button
                                key={tab.key}
                                type="button"
                                role="tab"
                                id={`tab-${tab.key}`}
                                aria-selected={selected}
                                aria-controls={`panel-${tab.key}`}
                                onClick={() => setActiveTab(tab.key)}
                                className={`px-4 py-2 text-sm rounded transition-colors whitespace-nowrap inline-flex items-center justify-center gap-2 ${
                                    selected ? "bg-pm-gold text-pm-black font-semibold" : "text-pm-muted font-medium hover:text-pm-text"
                                }`}
                            >
                                <Icon className="w-4 h-4" aria-hidden />
                                {tab.label}
                            </button>
                        );
                    })}
                </div>
            </div>

            <div className="p-4 sm:p-6" role="tabpanel" id={`panel-${activeTab}`} aria-labelledby={`tab-${activeTab}`}>
                {activeTab === "flow" && <FlowAgent />}
                {activeTab === "macro" && <MacroAgent />}
            </div>
        </section>
    );
}
