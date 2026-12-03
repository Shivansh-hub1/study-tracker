import React, { useEffect, useRef } from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Animated, Easing,
  Modal, KeyboardAvoidingView, Platform, Pressable, ScrollView, Image, ViewStyle, TextStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useApp } from "./context";
import { TABULAR, getFlairIconName } from "./theme";

export function Card({
  children, style, elevated,
}: { children: React.ReactNode; style?: ViewStyle; elevated?: boolean }) {
  const { theme, uiPrefs } = useApp();
  const anim = useRef(new Animated.Value(uiPrefs.animations ? 0 : 1)).current;

  useEffect(() => {
    if (!uiPrefs.animations) {
      anim.setValue(1);
      return;
    }
    Animated.timing(anim, {
      toValue: 1,
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [anim, uiPrefs.animations]);

  const isAmoled = theme.bg === "#000000";
  return (
    <Animated.View
      style={[
        {
          backgroundColor: theme.card,
          borderColor: elevated && isAmoled ? `${theme.accent}4a` : theme.border,
          borderWidth: 1,
          borderRadius: uiPrefs.compact ? 14 : 20,
          padding: uiPrefs.compact ? 12 : 16,
          opacity: anim,
          transform: [
            {
              translateY: anim.interpolate({
                inputRange: [0, 1],
                outputRange: [8, 0],
              }),
            },
          ],
          ...(elevated
            ? {
                shadowColor: isAmoled ? theme.accent : "#000",
                shadowOffset: { width: 0, height: isAmoled ? 4 : 6 },
                shadowOpacity: isAmoled ? 0.16 : theme.dark ? 0.28 : 0.08,
                shadowRadius: 14,
                elevation: 4,
              }
            : {
                shadowColor: "#000",
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: theme.dark ? 0.16 : 0.03,
                shadowRadius: 6,
                elevation: 1,
              }),
        },
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}

export function ScreenHeader({
  title, subtitle, left, titleRight, right,
}: { title: string; subtitle?: string; left?: React.ReactNode; titleRight?: React.ReactNode; right?: React.ReactNode }) {
  const { theme } = useApp();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 4 }}>
      {left ? <View>{left}</View> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text style={{ color: theme.text, fontSize: 22, fontWeight: "800", letterSpacing: -0.4, flexShrink: 1 }} numberOfLines={1}>
            {title}
          </Text>
          {titleRight}
        </View>
        {subtitle ? (
          <Text style={{ color: theme.muted, fontSize: 12.5, marginTop: 2 }} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>{right}</View> : null}
    </View>
  );
}

export function SectionTitle({ title, right }: { title: string; right?: React.ReactNode }) {
  const { theme } = useApp();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
      <Text style={{ color: theme.text, fontSize: 15.5, fontWeight: "700", letterSpacing: -0.2 }}>{title}</Text>
      {right}
    </View>
  );
}

export function IconBtn({
  icon, onPress, badge, color, tone = "surface", label,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  badge?: boolean;
  color?: string;
  tone?: "surface" | "accent" | "danger";
  label?: string;
}) {
  const { theme } = useApp();
  const bg = tone === "accent" ? theme.accentSoft : tone === "danger" ? `${theme.danger}1a` : theme.card;
  const ic = color || (tone === "accent" ? theme.accentText : tone === "danger" ? theme.danger : theme.text);
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityLabel={label}
      hitSlop={6}
      activeOpacity={0.72}
      style={{
        width: 44, height: 44, borderRadius: 14, backgroundColor: bg,
        borderWidth: 1, borderColor: tone === "accent" ? `${theme.accent}44` : theme.border,
        alignItems: "center", justifyContent: "center",
      }}
    >
      <Ionicons name={icon} size={19} color={ic} />
      {badge ? (
        <View style={{ position: "absolute", top: 9, right: 9, width: 7, height: 7, borderRadius: 4, backgroundColor: theme.accent }} />
      ) : null}
    </TouchableOpacity>
  );
}

export function StatTile({
  label, value, sub, color, icon,
}: { label: string; value: string; sub?: string; color?: string; icon?: keyof typeof Ionicons.glyphMap }) {
  const { theme } = useApp();
  const c = color || theme.accent;
  const isAmoled = theme.bg === "#000000";
  return (
    <View style={{
      flex: 1, backgroundColor: theme.card, borderColor: isAmoled ? `${c}33` : theme.border, borderWidth: 1,
      borderRadius: 18, padding: 13,
      shadowColor: isAmoled ? c : "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: isAmoled ? 0.1 : theme.dark ? 0.14 : 0.03, shadowRadius: 6, elevation: 1,
    }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
        <Text style={{ color: theme.muted, fontSize: 10.5, fontWeight: "700", letterSpacing: 0.6 }} numberOfLines={1}>
          {label}
        </Text>
        {icon ? (
          <View style={{ width: 22, height: 22, borderRadius: 7, backgroundColor: `${c}20`, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name={icon} size={12} color={c} />
          </View>
        ) : null}
      </View>
      <Text style={[{ color: theme.text, fontSize: 20, fontWeight: "800", letterSpacing: -0.3 }, TABULAR]} numberOfLines={1}>
        {value}
      </Text>
      {sub ? <Text style={{ color: theme.muted, fontSize: 11, marginTop: 2 }} numberOfLines={1}>{sub}</Text> : null}
    </View>
  );
}

export function SegmentedControl<T extends string>({
  options, value, onChange,
}: {
  options: Array<{ id: T; label: string }>;
  value: T;
  onChange: (id: T) => void;
}) {
  const { theme } = useApp();
  return (
    <View style={{
      flexDirection: "row", backgroundColor: theme.surface, borderColor: theme.border,
      borderWidth: 1, borderRadius: 14, padding: 4, gap: 4,
    }}>
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <TouchableOpacity
            key={opt.id}
            onPress={() => onChange(opt.id)}
            activeOpacity={0.8}
            style={{
              flex: 1, minHeight: 38, borderRadius: 10, paddingHorizontal: 8,
              alignItems: "center", justifyContent: "center",
              backgroundColor: active ? theme.accent : "transparent",
            }}
          >
            <Text style={{ color: active ? theme.onAccent : theme.muted, fontSize: 13, fontWeight: active ? "700" : "600" }} numberOfLines={1}>
              {opt.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export function ProgressBar({ ratio, color, height = 8 }: { ratio: number; color?: string; height?: number }) {
  const { theme } = useApp();
  const pct = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0)) * 100;
  return (
    <View style={{
      height, borderRadius: height, backgroundColor: theme.surfaceAlt,
      borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden",
    }}>
      <View style={{ height: "100%", width: `${pct}%`, backgroundColor: color || theme.accent, borderRadius: height }} />
    </View>
  );
}

export function Btn({
  label, onPress, variant = "default", disabled, busy, style, textStyle, icon,
}: {
  label: string; onPress: () => void; variant?: "primary" | "tonal" | "default" | "danger" | "ghost";
  disabled?: boolean; busy?: boolean; style?: ViewStyle; textStyle?: TextStyle; icon?: React.ReactNode;
}) {
  const { theme, uiPrefs } = useApp();
  const scale = useRef(new Animated.Value(1)).current;
  const bg =
    variant === "primary" ? theme.accent :
    variant === "tonal" ? theme.accentSoft :
    variant === "danger" ? theme.danger :
    variant === "ghost" ? "transparent" :
    theme.surfaceAlt;
  const fg =
    variant === "primary" ? theme.onAccent :
    variant === "danger" ? "#ffffff" :
    variant === "tonal" ? theme.accentText :
    theme.text;
  const borderWidth = variant === "default" ? 1 : 0;
  const pressScale = (to: number) => {
    if (!uiPrefs.animations) return;
    Animated.spring(scale, { toValue: to, useNativeDriver: true, speed: 36, bounciness: 6 }).start();
  };
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <TouchableOpacity
        onPress={onPress}
        onPressIn={() => pressScale(0.97)}
        onPressOut={() => pressScale(1)}
        disabled={disabled || busy}
        activeOpacity={0.82}
        style={[{
          backgroundColor: bg, borderColor: theme.border, borderWidth, borderRadius: 13,
          minHeight: uiPrefs.compact ? 40 : 44,
          paddingVertical: uiPrefs.compact ? 8 : 10,
          paddingHorizontal: 14,
          flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7,
          opacity: disabled || busy ? 0.55 : 1,
        }, style]}
      >
        {busy ? <ActivityIndicator size="small" color={fg} /> : icon}
        <Text style={[{ color: fg, fontSize: 13.5, fontWeight: "700" }, textStyle]}>{label}</Text>
      </TouchableOpacity>
    </Animated.View>
  );
}

export function Chip({
  label, active, onPress, color, icon,
}: { label: string; active?: boolean; onPress: () => void; color?: string; icon?: keyof typeof Ionicons.glyphMap }) {
  const { theme } = useApp();
  const activeColor = color || theme.accent;
  const activeFg = color ? "#ffffff" : theme.onAccent;
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.78}
      style={{
        minHeight: 36, paddingVertical: 7, paddingHorizontal: 13, borderRadius: 999,
        flexDirection: "row", alignItems: "center", gap: 6,
        backgroundColor: active ? activeColor : theme.surface,
        borderWidth: 1, borderColor: active ? activeColor : theme.border,
      }}
    >
      {icon ? <Ionicons name={icon} size={14} color={active ? activeFg : theme.accentText} /> : null}
      {color && !active ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} /> : null}
      <Text style={{ color: active ? activeFg : theme.text, fontSize: 12.5, fontWeight: active ? "700" : "600" }}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

export function BadgePill({
  label, tone = "muted", icon,
}: { label: string; tone?: "accent" | "success" | "warn" | "danger" | "muted"; icon?: keyof typeof Ionicons.glyphMap }) {
  const { theme } = useApp();
  const map = {
    accent: { bg: theme.accentSoft, fg: theme.accentText },
    success: { bg: `${theme.success}22`, fg: theme.success },
    warn: { bg: `${theme.warn}22`, fg: theme.warn },
    danger: { bg: `${theme.danger}22`, fg: theme.danger },
    muted: { bg: theme.surfaceAlt, fg: theme.muted },
  }[tone];
  return (
    <View style={{
      backgroundColor: map.bg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3,
      flexDirection: "row", alignItems: "center", gap: 4,
    }}>
      {icon ? <Ionicons name={icon} size={11} color={map.fg} /> : null}
      <Text style={{ color: map.fg, fontSize: 11, fontWeight: "700" }}>{label}</Text>
    </View>
  );
}

export function EmptyState({
  icon, title, hint, action,
}: { icon: keyof typeof Ionicons.glyphMap; title: string; hint: string; action?: React.ReactNode }) {
  const { theme } = useApp();
  return (
    <View style={{ alignItems: "center", paddingVertical: 20, paddingHorizontal: 12, gap: 6 }}>
      <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: theme.accentSoft, alignItems: "center", justifyContent: "center", marginBottom: 4 }}>
        <Ionicons name={icon} size={22} color={theme.accentText} />
      </View>
      <Text style={{ color: theme.text, fontSize: 14.5, fontWeight: "700", textAlign: "center" }}>{title}</Text>
      <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: "center", lineHeight: 18 }}>{hint}</Text>
      {action ? <View style={{ marginTop: 8 }}>{action}</View> : null}
    </View>
  );
}

export function BottomSheetModal({
  visible, onClose, title, children, scrollable,
}: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode; scrollable?: boolean }) {
  const { theme } = useApp();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: "#00000088", justifyContent: "flex-end" }}>
          <Pressable
            onPress={() => {}}
            style={{
              backgroundColor: theme.card, borderTopLeftRadius: 24, borderTopRightRadius: 24,
              borderTopWidth: 1, borderColor: theme.border, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 26,
              maxHeight: "88%",
            }}
          >
            <View style={{ width: 38, height: 4, borderRadius: 2, backgroundColor: theme.border, alignSelf: "center", marginBottom: 12 }} />
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
              <Text style={{ color: theme.text, fontSize: 17.5, fontWeight: "800", flex: 1 }} numberOfLines={1}>{title}</Text>
              <TouchableOpacity
                onPress={onClose}
                hitSlop={8}
                style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: theme.surface, alignItems: "center", justifyContent: "center" }}
              >
                <Ionicons name="close" size={18} color={theme.muted} />
              </TouchableOpacity>
            </View>
            {scrollable ? (
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 8 }}>
                {children}
              </ScrollView>
            ) : (
              <View style={{ gap: 12 }}>{children}</View>
            )}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Brand vector emblem reused in AuthScreen, Header, and opening launch splash. */
export function FocusLogo({ size = 40 }: { size?: number }) {
  const { theme } = useApp();
  const r = Math.round(size * 0.28);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: r,
        backgroundColor: theme.accent,
        alignItems: "center",
        justifyContent: "center",
        shadowColor: theme.accent,
        shadowOpacity: 0.35,
        shadowRadius: Math.round(size * 0.22),
        shadowOffset: { width: 0, height: 3 },
        elevation: 4,
      }}
    >
      <View
        style={{
          position: "absolute",
          top: Math.max(2, Math.round(size * 0.08)),
          left: Math.max(2, Math.round(size * 0.08)),
          right: Math.max(2, Math.round(size * 0.08)),
          bottom: Math.max(2, Math.round(size * 0.08)),
          borderRadius: Math.max(6, r - 3),
          borderWidth: 1.5,
          borderColor: theme.onAccent + "38",
        }}
      />
      <Ionicons name="timer-outline" size={Math.round(size * 0.56)} color={theme.onAccent} />
      <View
        style={{
          position: "absolute",
          top: Math.round(size * 0.14),
          right: Math.round(size * 0.14),
          width: Math.max(6, Math.round(size * 0.2)),
          height: Math.max(6, Math.round(size * 0.2)),
          borderRadius: 99,
          backgroundColor: theme.onAccent,
        }}
      />
    </View>
  );
}

/** Shows user's uploaded profile photo if set, else their equipped vector avatar icon, else initials. */
export function UserAvatar({
  name, pfp, flairAvatar, size = 44,
}: {
  name?: string | null;
  pfp?: string | null;
  flairAvatar?: string | null;
  size?: number;
}) {
  const { theme } = useApp();
  const radius = Math.round(size * 0.32);

  if (pfp && typeof pfp === "string" && pfp.startsWith("data:image/")) {
    return (
      <Image
        source={{ uri: pfp }}
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          borderWidth: 1.5,
          borderColor: theme.accent + "66",
          backgroundColor: theme.surface,
        }}
      />
    );
  }

  if (flairAvatar) {
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: theme.accentSoft,
          borderWidth: 1,
          borderColor: theme.accent + "55",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Ionicons
          name={getFlairIconName(flairAvatar, "person")}
          size={Math.round(size * 0.5)}
          color={theme.accentText}
        />
      </View>
    );
  }

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        backgroundColor: theme.accent,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ color: theme.onAccent, fontSize: Math.round(size * 0.42), fontWeight: "800" }}>
        {(name || "U")[0].toUpperCase()}
      </Text>
    </View>
  );
}
