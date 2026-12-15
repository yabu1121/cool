import { ArrowUp, Droplet, Sparkles, Zap, type LucideIcon } from "lucide-react";
import type { Reaction } from "../api";

// リアクション。iOS（SF Symbols の bolt・drop・arrow.up・sparkles）と同じ形
export const REACTION_ICONS: Record<Reaction, { icon: LucideIcon; fill: boolean }> = {
	cool: { icon: Zap, fill: true },
	shimiru: { icon: Droplet, fill: true },
	agaru: { icon: ArrowUp, fill: false },
	toriha: { icon: Sparkles, fill: true },
};
