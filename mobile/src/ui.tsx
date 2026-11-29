import React from "react";
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, ViewStyle, TextStyle } from "react-native";
import { useApp } from "./context";

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const { theme } = useApp();
  return (
    <View style={[{ backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: 16, padding: 14 }, style]}>
      {children}
    </View>
  );
}

export function SectionTitle({ title, right }: { title: string; right?: React.ReactNode }) {
  const { theme } = useApp();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
      <Text style={{ color: theme.text, fontSize: 15, fontWeight: "700" }}>{title}</Text>
      {right}
    </View>
  );
}

export function StatTile({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  const { theme } = useApp();
  return (
    <View style={{ flex: 1, backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: 14, padding: 12 }}>
      <Text style={{ color: theme.muted, fontSize: 11.5, fontWeight: "600", marginBottom: 4 }}>{label}</Text>
      <Text style={{ color: color || theme.text, fontSize: 20, fontWeight: "800" }} numberOfLines={1}>{value}</Text>
      {sub ? <Text style={{ color: theme.muted, fontSize: 11, marginTop: 2 }} numberOfLines={1}>{sub}</Text> : null}
    </View>
  );
}

export function ProgressBar({ ratio, color, height = 7 }: { ratio: number; color?: string; height?: number }) {
  const { theme } = useApp();
  const pct = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0)) * 100;
  return (
    <View style={{ height, borderRadius: height, backgroundColor: theme.surface, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden" }}>
      <View style={{ height: "100%", width: `${pct}%`, backgroundColor: color || theme.accent, borderRadius: height }} />
    </View>
  );
}

export function Btn({
  label, onPress, variant = "default", disabled, busy, style, textStyle, icon,
}: {
  label: string; onPress: () => void; variant?: "primary" | "default" | "danger" | "ghost";
  disabled?: boolean; busy?: boolean; style?: ViewStyle; textStyle?: TextStyle; icon?: React.ReactNode;
}) {
  const { theme } = useApp();
  const bg = variant === "primary" ? theme.accent : variant === "danger" ? theme.danger : variant === "ghost" ? "transparent" : theme.surface;
  const fg = variant === "primary" || variant === "danger" ? "#ffffff" : theme.text;
  const borderWidth = variant === "default" ? 1 : 0;
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || busy}
      activeOpacity={0.75}
      style={[{
        backgroundColor: bg, borderColor: theme.border, borderWidth, borderRadius: 12,
        paddingVertical: 11, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
        opacity: disabled || busy ? 0.55 : 1,
      }, style]}
    >
      {busy ? <ActivityIndicator size="small" color={fg} /> : icon}
      <Text style={[{ color: fg, fontSize: 13.5, fontWeight: "700" }, textStyle]}>{label}</Text>
    </TouchableOpacity>
  );
}

export function Chip({ label, active, onPress, color }: { label: string; active?: boolean; onPress: () => void; color?: string }) {
  const { theme } = useApp();
  const activeColor = color || theme.accent;
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.75}
      style={{
        paddingVertical: 7, paddingHorizontal: 12, borderRadius: 999,
        backgroundColor: active ? activeColor : theme.surface,
        borderWidth: 1, borderColor: active ? activeColor : theme.border,
      }}
    >
      <Text style={{ color: active ? "#ffffff" : theme.text, fontSize: 12.5, fontWeight: active ? "700" : "600" }}>{label}</Text>
    </TouchableOpacity>
  );
}
