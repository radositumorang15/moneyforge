"use client";

import {
  UtensilsCrossed,
  ShoppingBag,
  Car,
  Receipt,
  Coffee,
  HeartPulse,
  Gamepad2,
  GraduationCap,
  Dumbbell,
  HandHeart,
  Briefcase,
  Laptop,
  Gift,
  TrendingUp,
  Sparkles,
  ArrowLeftRight,
  Wallet,
  CreditCard,
  Landmark,
  Smartphone,
  Tag,
  PieChart,
  Target,
  type LucideProps,
} from "lucide-react";

const ICONS: Record<string, React.ComponentType<LucideProps>> = {
  UtensilsCrossed,
  ShoppingBag,
  Car,
  Receipt,
  Coffee,
  HeartPulse,
  Gamepad2,
  GraduationCap,
  Dumbbell,
  HandHeart,
  Briefcase,
  Laptop,
  Gift,
  TrendingUp,
  Sparkles,
  ArrowLeftRight,
  Wallet,
  CreditCard,
  Landmark,
  Smartphone,
  Tag,
  PieChart,
  Target,
};

export function CategoryIcon({
  name,
  className = "size-5",
  style,
}: {
  name?: string | null;
  className?: string;
  style?: React.CSSProperties;
}) {
  const Icon = (name && ICONS[name]) || Tag;
  return <Icon className={className} strokeWidth={1.75} style={style} />;
}
