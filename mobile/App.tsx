import React, { useEffect, useRef, useState } from "react";
import { View, Text, TouchableOpacity, Pressable, ActivityIndicator, StyleSheet, LayoutChangeEvent } from "react-native";
import Animated, {
  Easing,
  FadeInDown,
  FadeOutDown,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { scheduleOnRN } from "react-native-worklets";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { NavigationContainer, DarkTheme, DefaultTheme } from "@react-navigation/native";
import { createBottomTabNavigator, BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { StatusBar } from "expo-status-bar";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";

import { AppProvider, useApp } from "./src/context";
import { MOTION_BEZIER, MOTION_MS } from "./src/theme";
import { AuthScreen } from "./src/screens/AuthScreen";
import { DashboardScreen } from "./src/screens/DashboardScreen";
import { TimerScreen } from "./src/screens/TimerScreen";
import { RoadmapsScreen } from "./src/screens/RoadmapsScreen";
import { TasksSubjectsScreen } from "./src/screens/TasksSubjectsScreen";
import { AnalyticsScreen, AchievementsScreen } from "./src/screens/AnalyticsAchievementsScreen";
import { ShopScreen, RoomScreen, TimetablesScreen } from "./src/screens/ShopRoomTimetableScreen";
import { HubScreen, SettingsScreen, HabitsScreen, PlannerScreen } from "./src/screens/HubSettingsScreen";
import { ExpensesScreen } from "./src/screens/ExpensesScreen";
import { AdminScreen } from "./src/screens/AdminScreen";
import { FocusLogo } from "./src/ui";

const Tab = createBottomTabNavigator();
const HubStack = createNativeStackNavigator();
const EASE_OUT = Easing.bezier(...MOTION_BEZIER.easeOut);
const EASE_IN_OUT = Easing.bezier(...MOTION_BEZIER.easeInOut);

const TOAST_ENTER = FadeInDown.duration(MOTION_MS.toastIn).easing(EASE_OUT);
const TOAST_EXIT = FadeOutDown.duration(MOTION_MS.toastOut).easing(EASE_OUT);

const TAB_ICONS: Record<string, [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap, string]> = {
  Home: ["home", "home-outline", "Home"],
  Timer: ["timer", "timer-outline", "Focus"],
  Subjects: ["book", "book-outline", "Subjects"],
  Expenses: ["wallet", "wallet-outline", "Expenses"],
  More: ["grid", "grid-outline", "More"],
};

function TabItemButton({
  routeName,
  focused,
  onPress,
  onLongPress,
  onLayout,
}: {
  routeName: string;
  focused: boolean;
  onPress: () => void;
  onLongPress: () => void;
  onLayout?: (e: LayoutChangeEvent) => void;
}) {
  const { theme, uiPrefs } = useApp();
  const sysReduced = useReducedMotion();
  const reduced = sysReduced || !uiPrefs.animations;
  const pop = useSharedValue(1);
  const pair = TAB_ICONS[routeName] || ["ellipse", "ellipse-outline", routeName];
  const floating = uiPrefs.navStyle === "floating";

  useEffect(() => {
    if (reduced) {
      pop.set(1);
      return;
    }
    pop.set(withSpring(focused ? 1.07 : 1, { duration: 220, dampingRatio: focused ? 0.72 : 1, reduceMotion: ReduceMotion.System }));
  }, [focused, reduced, pop]);

  const iconStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));
  const color = focused ? theme.accentText : theme.muted;

  return (
    <Pressable
      onLayout={onLayout}
      accessibilityRole="tab"
      accessibilityState={focused ? { selected: true } : {}}
      onPress={() => {
        if (!focused && uiPrefs.haptics) Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      onLongPress={onLongPress}
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        minHeight: 46,
        paddingVertical: floating ? 6 : 5,
        borderRadius: floating ? 22 : 12,
        marginHorizontal: floating ? 2 : 0,
      }}
    >
      <Animated.View style={[{ alignItems: "center", gap: 2 }, iconStyle]}>
        <Ionicons name={focused ? pair[0] : pair[1]} size={20} color={color} />
        <Text
          style={{
            color,
            fontSize: 11,
            fontWeight: focused ? "800" : "600",
          }}
          numberOfLines={1}
        >
          {pair[2]}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

function CustomBottomTabBar({ state, navigation }: BottomTabBarProps) {
  const { theme, uiPrefs } = useApp();
  const sysReduced = useReducedMotion();
  const reduced = sysReduced || !uiPrefs.animations;
  const insets = useSafeAreaInsets();
  const floating = uiPrefs.navStyle === "floating";

  const [tabLayouts, setTabLayouts] = useState<Record<number, { x: number; width: number }>>({});
  const pillX = useSharedValue(0);
  const pillW = useSharedValue(0);
  const placed = useRef(false);
  const enterY = useSharedValue(reduced ? 0 : 18);

  useEffect(() => {
    if (reduced) {
      enterY.set(0);
      return;
    }
    enterY.set(withSpring(0, { duration: 360, dampingRatio: 0.85, reduceMotion: ReduceMotion.System }));
  }, [reduced, enterY]);

  useEffect(() => {
    const l = tabLayouts[state.index];
    if (!l) return;
    if (!placed.current || reduced) {
      pillX.set(l.x);
      pillW.set(l.width);
      placed.current = true;
      return;
    }
    pillX.set(withTiming(l.x, { duration: MOTION_MS.toggle, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.System }));
    pillW.set(withTiming(l.width, { duration: MOTION_MS.toggle, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.System }));
  }, [state.index, tabLayouts, reduced, pillX, pillW]);

  const enterStyle = useAnimatedStyle(() => ({ transform: [{ translateY: enterY.get() }] }));
  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: pillX.get() }],
    width: pillW.get(),
    opacity: pillW.get() > 0 ? 1 : 0,
  }));

  const onTabLayout = (idx: number) => (e: LayoutChangeEvent) => {
    const { x, width } = e.nativeEvent.layout;
    setTabLayouts((prev) => {
      const cur = prev[idx];
      if (cur && Math.abs(cur.x - x) < 0.5 && Math.abs(cur.width - width) < 0.5) return prev;
      return { ...prev, [idx]: { x, width } };
    });
  };

  if (floating) {
    return (
      <Animated.View
        pointerEvents="box-none"
        style={[
          {
            position: "absolute",
            left: 12,
            right: 12,
            bottom: Math.max(insets.bottom, 8) + 6,
          },
          enterStyle,
        ]}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            backgroundColor: theme.card,
            borderColor: theme.bg === "#000000" ? "#262c42" : theme.border,
            borderWidth: 1,
            borderRadius: 28,
            paddingHorizontal: 6,
            paddingVertical: 5,
            shadowColor: theme.bg === "#000000" ? theme.accent : "#000",
            shadowOffset: { width: 0, height: 10 },
            shadowOpacity: theme.bg === "#000000" ? 0.24 : theme.dark ? 0.36 : 0.14,
            shadowRadius: 18,
            elevation: 10,
            position: "relative",
          }}
        >
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                top: 5,
                bottom: 5,
                left: 0,
                borderRadius: 22,
                backgroundColor: theme.accentSoft,
              },
              indicatorStyle,
            ]}
          />
          {state.routes.map((route, idx) => {
            const focused = state.index === idx;
            return (
              <TabItemButton
                key={route.key}
                routeName={route.name}
                focused={focused}
                onLayout={onTabLayout(idx)}
                onPress={() => {
                  const ev = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
                  if (!focused && !ev.defaultPrevented) navigation.navigate(route.name);
                }}
                onLongPress={() => navigation.emit({ type: "tabLongPress", target: route.key })}
              />
            );
          })}
        </View>
      </Animated.View>
    );
  }

  return (
    <View
      style={{
        flexDirection: "row",
        backgroundColor: theme.surface,
        borderTopColor: theme.border,
        borderTopWidth: 1,
        paddingTop: 6,
        paddingHorizontal: 6,
        paddingBottom: Math.max(insets.bottom, 6),
        position: "relative",
      }}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            top: 6,
            bottom: Math.max(insets.bottom, 6),
            left: 0,
            borderRadius: 12,
            backgroundColor: theme.accentSoft,
          },
          indicatorStyle,
        ]}
      />
      {state.routes.map((route, idx) => {
        const focused = state.index === idx;
        return (
          <TabItemButton
            key={route.key}
            routeName={route.name}
            focused={focused}
            onLayout={onTabLayout(idx)}
            onPress={() => {
              const ev = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
              if (!focused && !ev.defaultPrevented) navigation.navigate(route.name);
            }}
            onLongPress={() => navigation.emit({ type: "tabLongPress", target: route.key })}
          />
        );
      })}
    </View>
  );
}

function MoreNavigator() {
  const { theme, uiPrefs } = useApp();
  const sysReduced = useReducedMotion();
  return (
    <HubStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: theme.surface },
        headerTintColor: theme.text,
        headerShadowVisible: false,
        headerTitleStyle: { fontWeight: "700" },
        contentStyle: { backgroundColor: theme.bg },
        animation: !uiPrefs.animations ? "none" : sysReduced ? "fade" : "slide_from_right",
      }}
    >
      <HubStack.Screen name="HubHome" component={HubScreen} options={{ headerShown: false }} />
      <HubStack.Screen name="Admin" component={AdminScreen} options={{ title: "Admin Panel" }} />
      <HubStack.Screen name="Settings" component={SettingsScreen} />
      <HubStack.Screen name="Analytics" component={AnalyticsScreen} options={{ title: "Progress & Analytics" }} />
      <HubStack.Screen name="Roadmaps" component={RoadmapsScreen} />
      <HubStack.Screen name="Achievements" component={AchievementsScreen} />
      <HubStack.Screen name="Shop" component={ShopScreen} options={{ title: "XP Shop" }} />
      <HubStack.Screen name="Room" component={RoomScreen} options={{ title: "Study Buddy Room" }} />
      <HubStack.Screen name="Timetables" component={TimetablesScreen} />
      <HubStack.Screen name="Habits" component={HabitsScreen} />
      <HubStack.Screen name="Planner" component={PlannerScreen} options={{ title: "Weekly Planner" }} />
    </HubStack.Navigator>
  );
}

function ToastHost() {
  const { toast, dismissToast, theme, uiPrefs } = useApp();
  const insets = useSafeAreaInsets();
  if (!toast) return null;

  const bottom =
    uiPrefs.navStyle === "floating"
      ? Math.max(insets.bottom, 8) + 84
      : Math.max(insets.bottom, 6) + 66;

  const toneColor =
    toast.tone === "success" ? theme.success :
    toast.tone === "warn" ? theme.warn :
    toast.tone === "error" ? theme.danger :
    theme.accent;
  const iconName: keyof typeof Ionicons.glyphMap =
    toast.tone === "success" ? "checkmark-circle" :
    toast.tone === "warn" ? "alert-circle" :
    toast.tone === "error" ? "close-circle" :
    "information-circle";

  return (
    <Animated.View
      key={toast.id}
      entering={TOAST_ENTER}
      exiting={TOAST_EXIT}
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: 16,
        right: 16,
        bottom,
        zIndex: 60,
        alignItems: "center",
      }}
    >
      <Pressable
        onPress={dismissToast}
        accessibilityRole="alert"
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          backgroundColor: theme.card,
          borderColor: `${toneColor}66`,
          borderWidth: 1,
          borderRadius: 16,
          paddingHorizontal: 14,
          paddingVertical: 10,
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: theme.dark ? 0.35 : 0.14,
          shadowRadius: 12,
          elevation: 8,
          maxWidth: "100%",
        }}
      >
        <Ionicons name={iconName} size={17} color={toneColor} />
        <Text style={{ color: theme.text, fontSize: 13, fontWeight: "700", flexShrink: 1 }} numberOfLines={2}>
          {toast.message}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

function GlobalSyncPill() {
  const { theme, uiPrefs, isOnline, queuedCount, syncingOffline, syncAuthRequired, syncNotice, syncOffline } = useApp();
  const insets = useSafeAreaInsets();
  if (isOnline && queuedCount === 0 && !syncAuthRequired && !syncNotice) return null;

  const bottom =
    uiPrefs.navStyle === "floating"
      ? Math.max(insets.bottom, 8) + 74
      : Math.max(insets.bottom, 6) + 58;

  let label = "";
  let icon: keyof typeof Ionicons.glyphMap = "cloud-offline-outline";
  let toneColor = theme.warn;
  if (syncNotice && isOnline && queuedCount === 0) {
    label = syncNotice;
    icon = "checkmark-circle-outline";
    toneColor = theme.success;
  } else if (syncAuthRequired && queuedCount > 0) {
    label = `Sign in again to sync ${queuedCount} change${queuedCount === 1 ? "" : "s"}`;
    icon = "lock-closed-outline";
    toneColor = theme.danger;
  } else if (!isOnline) {
    label = queuedCount > 0
      ? `Offline · ${queuedCount} queued to sync`
      : "Offline · showing saved data";
    icon = "cloud-offline-outline";
    toneColor = theme.warn;
  } else {
    label = syncingOffline
      ? `Syncing ${queuedCount} change${queuedCount === 1 ? "" : "s"}...`
      : `${queuedCount} offline change${queuedCount === 1 ? "" : "s"} — tap to sync`;
    icon = "sync-outline";
    toneColor = theme.accent;
  }

  return (
    <TouchableOpacity
      activeOpacity={isOnline && queuedCount > 0 ? 0.75 : 1}
      disabled={!isOnline || queuedCount === 0 || syncingOffline}
      onPress={() => { void syncOffline(); }}
      style={{
        position: "absolute",
        bottom,
        alignSelf: "center",
        zIndex: 40,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 13,
        paddingVertical: 7,
        borderRadius: 999,
        backgroundColor: theme.card,
        borderWidth: 1,
        borderColor: `${toneColor}66`,
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.25,
        shadowRadius: 8,
        elevation: 6,
      }}
    >
      <Ionicons name={icon} size={14} color={toneColor} />
      <Text style={{ color: theme.text, fontSize: 12, fontWeight: "700" }}>{label}</Text>
    </TouchableOpacity>
  );
}

function RootShell() {
  const { booting, user, theme, uiPrefs } = useApp();

  if (booting) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator size="large" color={theme.accent} />
      </View>
    );
  }

  if (!user) return <AuthScreen />;

  const navTheme = {
    ...(theme.dark ? DarkTheme : DefaultTheme),
    colors: {
      ...(theme.dark ? DarkTheme.colors : DefaultTheme.colors),
      background: theme.bg,
      card: theme.surface,
      text: theme.text,
      border: theme.border,
      primary: theme.accent,
    },
  };

  return (
    <View style={{ flex: 1 }}>
      <NavigationContainer theme={navTheme}>
        {/* Peer tabs never slide (animate-expo rule) */}
        <Tab.Navigator
          tabBar={(props) => <CustomBottomTabBar {...props} />}
          screenOptions={{
            headerShown: false,
            animation: "none",
            sceneStyle: {
              backgroundColor: theme.bg,
              paddingBottom: uiPrefs.navStyle === "floating" ? 82 : 0,
            },
          }}
        >
          <Tab.Screen name="Home" component={DashboardScreen} />
          <Tab.Screen name="Timer" component={TimerScreen} options={{ title: "Focus" }} />
          <Tab.Screen name="Subjects" component={TasksSubjectsScreen} />
          <Tab.Screen name="Expenses" component={ExpensesScreen} />
          <Tab.Screen name="More" component={MoreNavigator} />
        </Tab.Navigator>
      </NavigationContainer>
      <GlobalSyncPill />
      <ToastHost />
    </View>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppProvider>
          <AppWithBar />
        </AppProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function OpeningSplash() {
  const { booting, theme } = useApp();
  const sysReduced = useReducedMotion();
  const [done, setDone] = useState(false);
  const fade = useSharedValue(1);
  const scale = useSharedValue(sysReduced ? 1 : 0.92);

  useEffect(() => {
    if (sysReduced) return;
    scale.set(withSpring(1, { duration: 360, dampingRatio: 0.8 }));
  }, [scale, sysReduced]);

  useEffect(() => {
    if (booting) return;
    fade.set(
      withTiming(0, { duration: 180, easing: EASE_OUT }, (finished) => {
        if (finished) scheduleOnRN(setDone, true);
      })
    );
  }, [booting, fade]);

  const wrapStyle = useAnimatedStyle(() => ({ opacity: fade.get() }));
  const logoStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  if (done) return null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: theme.bg,
          alignItems: "center",
          justifyContent: "center",
          zIndex: 99,
        },
        wrapStyle,
      ]}
    >
      <Animated.View style={[{ alignItems: "center", gap: 14 }, logoStyle]}>
        <FocusLogo size={88} />
        <Text style={{ color: theme.text, fontSize: 30, fontWeight: "800", letterSpacing: -0.7 }}>
          FocusFlow
        </Text>
        <Text style={{ color: theme.muted, fontSize: 13, fontWeight: "600", letterSpacing: 1.1 }}>
          TRACK · FOCUS · ACHIEVE
        </Text>
      </Animated.View>
    </Animated.View>
  );
}

function AppWithBar() {
  const { theme } = useApp();
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <StatusBar style={theme.dark ? "light" : "dark"} />
      <RootShell />
      <OpeningSplash />
    </View>
  );
}
