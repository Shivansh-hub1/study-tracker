import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View, Text, TouchableOpacity, Pressable, StyleSheet, ActivityIndicator,
  Modal, KeyboardAvoidingView, Platform, ScrollView, Image, ViewStyle, TextStyle,
  Dimensions, LayoutChangeEvent, StyleProp,
} from "react-native";
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  FadeInDown,
  ReduceMotion,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { GestureDetector, GestureHandlerRootView, usePanGesture } from "react-native-gesture-handler";
import { scheduleOnRN } from "react-native-worklets";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { useApp } from "./context";
import { MOTION_BEZIER, MOTION_MS, TABULAR, getFlairIconName } from "./theme";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const EASE_OUT = Easing.bezier(...MOTION_BEZIER.easeOut);
const EASE_IN_OUT = Easing.bezier(...MOTION_BEZIER.easeInOut);
const WINDOW_H = Dimensions.get("window").height;

function project(velocity: number, decelerationRate = 0.998) {
  "worklet";
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

function rubberband(overshoot: number, dimension: number, constant = 0.55) {
  "worklet";
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

/** Near-imperceptible press scale (120ms, 0.97) on UI thread; degrades to opacity dim under reduced motion. */
export function PressableScale({
  onPress,
  onLongPress,
  disabled,
  hitSlop,
  accessibilityLabel,
  accessibilityRole,
  accessibilityState,
  style,
  children,
}: {
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  hitSlop?: number;
  accessibilityLabel?: string;
  accessibilityRole?: "button" | "tab" | "link";
  accessibilityState?: any;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const { uiPrefs } = useApp();
  const sysReduced = useReducedMotion();
  const reduced = sysReduced || !uiPrefs.animations;
  const s = useSharedValue(1);
  const o = useSharedValue(1);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: s.get() }],
    opacity: o.get(),
  }));

  const onIn = () => {
    if (reduced) {
      o.set(withTiming(0.76, { duration: 90, easing: EASE_OUT }));
    } else {
      s.set(withTiming(0.97, { duration: MOTION_MS.press, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
    }
  };

  const onOut = () => {
    if (reduced) {
      o.set(withTiming(1, { duration: 110, easing: EASE_OUT }));
    } else {
      s.set(withTiming(1, { duration: MOTION_MS.press, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
    }
  };

  return (
    <AnimatedPressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      hitSlop={hitSlop}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityRole}
      accessibilityState={accessibilityState}
      pressRetentionOffset={16}
      onPressIn={onIn}
      onPressOut={onOut}
      style={[style, animStyle]}
    >
      {children}
    </AnimatedPressable>
  );
}

/** Staggered mount entrance for top-level static cards (never use on recycled FlatList rows). */
export function AnimatedEntrance({
  delay = 0,
  style,
  children,
}: {
  delay?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const { uiPrefs } = useApp();
  const sysReduced = useReducedMotion();
  const entering = useMemo(() => {
    if (!uiPrefs.animations) return undefined;
    if (sysReduced) return FadeIn.duration(180).delay(delay);
    return FadeInDown.duration(260).delay(delay).easing(EASE_OUT);
  }, [delay, sysReduced, uiPrefs.animations]);

  return (
    <Animated.View entering={entering} style={style}>
      {children}
    </Animated.View>
  );
}

export function Card({
  children, style, elevated,
}: { children: React.ReactNode; style?: ViewStyle; elevated?: boolean }) {
  const { theme, uiPrefs } = useApp();
  const isAmoled = theme.bg === "#000000";
  return (
    <View
      style={[
        {
          backgroundColor: theme.card,
          borderColor: elevated && isAmoled ? `${theme.accent}4a` : theme.border,
          borderWidth: 1,
          borderRadius: uiPrefs.compact ? 14 : 20,
          padding: uiPrefs.compact ? 12 : 16,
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
    </View>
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
  const { theme, uiPrefs } = useApp();
  const bg = tone === "accent" ? theme.accentSoft : tone === "danger" ? `${theme.danger}1a` : theme.card;
  const ic = color || (tone === "accent" ? theme.accentText : tone === "danger" ? theme.danger : theme.text);
  return (
    <PressableScale
      onPress={() => {
        if (uiPrefs.haptics) Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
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
    </PressableScale>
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

/** Segmented control with UI-thread sliding pill indicator + selection haptic. */
export function SegmentedControl<T extends string>({
  options, value, onChange,
}: {
  options: Array<{ id: T; label: string }>;
  value: T;
  onChange: (id: T) => void;
}) {
  const { theme, uiPrefs } = useApp();
  const sysReduced = useReducedMotion();
  const reduced = sysReduced || !uiPrefs.animations;
  const [layouts, setLayouts] = useState<Record<string, { x: number; width: number }>>({});
  const thumbX = useSharedValue(0);
  const thumbW = useSharedValue(0);
  const hasPlaced = useRef(false);

  useEffect(() => {
    const l = layouts[value];
    if (!l) return;
    if (!hasPlaced.current || reduced) {
      thumbX.set(l.x);
      thumbW.set(l.width);
      hasPlaced.current = true;
      return;
    }
    thumbX.set(withTiming(l.x, { duration: MOTION_MS.toggle, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.System }));
    thumbW.set(withTiming(l.width, { duration: MOTION_MS.toggle, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.System }));
  }, [value, layouts, reduced, thumbX, thumbW]);

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: thumbX.get() }],
    width: thumbW.get(),
    opacity: thumbW.get() > 0 ? 1 : 0,
  }));

  const onOptLayout = (id: string) => (e: LayoutChangeEvent) => {
    const { x, width } = e.nativeEvent.layout;
    setLayouts((prev) => {
      const cur = prev[id];
      if (cur && Math.abs(cur.x - x) < 0.5 && Math.abs(cur.width - width) < 0.5) return prev;
      return { ...prev, [id]: { x, width } };
    });
  };

  return (
    <View style={{
      flexDirection: "row", backgroundColor: theme.surface, borderColor: theme.border,
      borderWidth: 1, borderRadius: 14, padding: 4, gap: 4, position: "relative",
    }}>
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            top: 4,
            bottom: 4,
            left: 0,
            borderRadius: 10,
            backgroundColor: theme.accent,
          },
          thumbStyle,
        ]}
      />
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <Pressable
            key={opt.id}
            onLayout={onOptLayout(opt.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (opt.id !== value && uiPrefs.haptics) Haptics.selectionAsync().catch(() => {});
              onChange(opt.id);
            }}
            style={{
              flex: 1, minHeight: 38, borderRadius: 10, paddingHorizontal: 8,
              alignItems: "center", justifyContent: "center",
            }}
          >
            <Text style={{ color: active ? theme.onAccent : theme.muted, fontSize: 13, fontWeight: active ? "700" : "600" }} numberOfLines={1}>
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** ProgressBar with smooth UI-thread fill (sanctioned absolute childless element width animation). */
export function ProgressBar({ ratio, color, height = 8 }: { ratio: number; color?: string; height?: number }) {
  const { theme, uiPrefs } = useApp();
  const sysReduced = useReducedMotion();
  const clamped = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  const [trackW, setTrackW] = useState(0);
  const fillW = useSharedValue(0);

  useEffect(() => {
    const target = trackW * clamped;
    if (!trackW) return;
    if (!uiPrefs.animations || sysReduced) {
      fillW.set(target);
      return;
    }
    fillW.set(withTiming(target, { duration: MOTION_MS.progress, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
  }, [trackW, clamped, uiPrefs.animations, sysReduced, fillW]);

  const fillStyle = useAnimatedStyle(() => ({
    width: fillW.get(),
  }));

  return (
    <View
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (Math.abs(w - trackW) > 0.5) setTrackW(w);
      }}
      style={{
        height, borderRadius: height, backgroundColor: theme.surfaceAlt,
        borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden",
      }}
    >
      <Animated.View
        style={[
          { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: color || theme.accent, borderRadius: height },
          fillStyle,
        ]}
      />
    </View>
  );
}

/** Dual half-circle clipped progress ring running purely on UI thread (zero react-native-svg dependency). */
export function CircularProgressRing({
  size = 228,
  stroke = 7,
  progress,
  color,
  trackColor,
  children,
}: {
  size?: number;
  stroke?: number;
  progress: number;
  color?: string;
  trackColor?: string;
  children?: React.ReactNode;
}) {
  const { theme, uiPrefs } = useApp();
  const sysReduced = useReducedMotion();
  const half = size / 2;
  const activeColor = color || theme.accent;
  const baseTrack = trackColor || theme.surfaceAlt;
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const p = useSharedValue(clamped);

  useEffect(() => {
    if (!uiPrefs.animations || sysReduced) {
      p.set(clamped);
      return;
    }
    p.set(withTiming(clamped, { duration: 420, easing: Easing.linear }));
  }, [clamped, uiPrefs.animations, sysReduced, p]);

  const rightStyle = useAnimatedStyle(() => {
    const r = Math.min(0.5, Math.max(0, p.get()));
    return { transform: [{ rotate: `${-135 + r * 360}deg` }] };
  });

  const leftStyle = useAnimatedStyle(() => {
    const l = Math.min(0.5, Math.max(0, p.get() - 0.5));
    return { transform: [{ rotate: `${-135 + l * 360}deg` }] };
  });

  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <View
        style={{
          position: "absolute",
          width: size,
          height: size,
          borderRadius: half,
          borderWidth: stroke,
          borderColor: baseTrack,
        }}
      />
      <View style={{ position: "absolute", top: 0, right: 0, width: half, height: size, overflow: "hidden" }}>
        <Animated.View
          style={[
            {
              position: "absolute",
              top: 0,
              left: -half,
              width: size,
              height: size,
              borderRadius: half,
              borderWidth: stroke,
              borderColor: "transparent",
              borderTopColor: activeColor,
              borderRightColor: activeColor,
            },
            rightStyle,
          ]}
        />
      </View>
      <View style={{ position: "absolute", top: 0, left: 0, width: half, height: size, overflow: "hidden" }}>
        <Animated.View
          style={[
            {
              position: "absolute",
              top: 0,
              left: 0,
              width: size,
              height: size,
              borderRadius: half,
              borderWidth: stroke,
              borderColor: "transparent",
              borderBottomColor: activeColor,
              borderLeftColor: activeColor,
            },
            leftStyle,
          ]}
        />
      </View>
      <View
        style={{
          width: size - stroke * 2 - 14,
          height: size - stroke * 2 - 14,
          borderRadius: (size - stroke * 2 - 14) / 2,
          backgroundColor: theme.surface,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 8,
        }}
      >
        {children}
      </View>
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
  return (
    <PressableScale
      onPress={() => {
        if (uiPrefs.haptics && variant === "primary") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress();
      }}
      disabled={disabled || busy}
      accessibilityRole="button"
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
    </PressableScale>
  );
}

export function Chip({
  label, active, onPress, color, icon,
}: { label: string; active?: boolean; onPress: () => void; color?: string; icon?: keyof typeof Ionicons.glyphMap }) {
  const { theme, uiPrefs } = useApp();
  const activeColor = color || theme.accent;
  const activeFg = color ? "#ffffff" : theme.onAccent;
  return (
    <PressableScale
      onPress={() => {
        if (uiPrefs.haptics) Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(active) }}
      hitSlop={4}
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
    </PressableScale>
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

/** Drag-to-dismiss bottom sheet powered by Gesture Handler v3 + Reanimated 4 (velocity projection + rubberband). */
export function BottomSheetModal({
  visible, onClose, title, children, scrollable,
}: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode; scrollable?: boolean }) {
  const { theme, uiPrefs } = useApp();
  const sysReduced = useReducedMotion();
  const reduced = sysReduced || !uiPrefs.animations;
  const sheetHeight = useSharedValue(WINDOW_H * 0.65);
  const translateY = useSharedValue(WINDOW_H * 0.65);
  const contextY = useSharedValue(0);

  useEffect(() => {
    if (!visible) return;
    if (reduced) {
      translateY.set(0);
      return;
    }
    translateY.set(sheetHeight.get());
    translateY.set(withSpring(0, { duration: 320, dampingRatio: 0.88, overshootClamping: true }));
  }, [visible, reduced, translateY, sheetHeight]);

  const dismiss = () => {
    if (reduced) {
      onClose();
      return;
    }
    translateY.set(
      withTiming(sheetHeight.get(), { duration: 220, easing: EASE_OUT }, (finished) => {
        if (finished) scheduleOnRN(onClose);
      })
    );
  };

  const triggerSnapHaptic = () => {
    if (uiPrefs.haptics) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  const pan = usePanGesture({
    activeOffsetY: [-10, 10],
    onActivate: () => {
      cancelAnimation(translateY);
      contextY.set(translateY.get());
    },
    onUpdate: (e) => {
      const h = sheetHeight.get();
      const next = contextY.get() + e.translationY;
      translateY.set(next >= 0 ? next : rubberband(next, h));
    },
    onDeactivate: (e) => {
      const h = sheetHeight.get();
      const projected = translateY.get() + project(e.velocityY);
      if (projected > h * 0.35 && !e.canceled) {
        translateY.set(
          withSpring(
            h,
            { duration: 280, dampingRatio: 1, velocity: e.velocityY, overshootClamping: true },
            (finished) => {
              if (finished) scheduleOnRN(onClose);
            }
          )
        );
      } else {
        translateY.set(withSpring(0, { duration: 300, dampingRatio: 0.82, velocity: e.velocityY }));
        scheduleOnRN(triggerSnapHaptic);
      }
    },
  });

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.get() }],
  }));

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateY.get(), [0, Math.max(200, sheetHeight.get())], [1, 0], Extrapolation.CLAMP),
  }));

  return (
    <Modal visible={visible} transparent statusBarTranslucent animationType={reduced ? "fade" : "none"} onRequestClose={dismiss}>
      {/* Separate Android Dialog window needs its own GestureHandlerRootView for pan dismissal */}
      <GestureHandlerRootView style={{ flex: 1 }}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
          <View style={{ flex: 1, justifyContent: "flex-end" }}>
            <Animated.View
              style={[StyleSheet.absoluteFill, { backgroundColor: "#00000090" }, backdropStyle]}
            >
              <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} accessibilityLabel="Close sheet" />
            </Animated.View>
            <Animated.View
              onLayout={(e) => {
                const h = e.nativeEvent.layout.height;
                if (h > 40) sheetHeight.set(h);
              }}
              style={[
                {
                  backgroundColor: theme.card, borderTopLeftRadius: 24, borderTopRightRadius: 24,
                  borderTopWidth: 1, borderColor: theme.border, paddingHorizontal: 18, paddingTop: 6, paddingBottom: 26,
                  maxHeight: "88%",
                },
                sheetStyle,
              ]}
            >
              <GestureDetector gesture={pan}>
                <View style={{ paddingTop: 6, paddingBottom: 12 }}>
                  <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: theme.border, alignSelf: "center", marginBottom: 12 }} />
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <Text style={{ color: theme.text, fontSize: 17.5, fontWeight: "800", flex: 1 }} numberOfLines={1}>{title}</Text>
                    <TouchableOpacity
                      onPress={dismiss}
                      accessibilityLabel="Close"
                      hitSlop={8}
                      style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: theme.surface, alignItems: "center", justifyContent: "center" }}
                    >
                      <Ionicons name="close" size={18} color={theme.muted} />
                    </TouchableOpacity>
                  </View>
                </View>
              </GestureDetector>
              {scrollable ? (
                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 8 }}>
                  {children}
                </ScrollView>
              ) : (
                <View style={{ gap: 12 }}>{children}</View>
              )}
            </Animated.View>
          </View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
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
