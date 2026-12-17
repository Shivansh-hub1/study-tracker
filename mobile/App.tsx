import React, { useEffect, useRef, useState } from "react";
import { View, Text, TouchableOpacity, ActivityIndicator, Animated, Easing, StyleSheet } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { NavigationContainer, DarkTheme, DefaultTheme } from "@react-navigation/native";
import { createBottomTabNavigator, BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { StatusBar } from "expo-status-bar";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";

import { AppProvider, useApp } from "./src/context";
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
}: {
  routeName: string;
  focused: boolean;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const { theme, uiPrefs } = useApp();
  const pop = useRef(new Animated.Value(focused ? 1 : 0.94)).current;
  const pair = TAB_ICONS[routeName] || ["ellipse", "ellipse-outline", routeName];
  const floating = uiPrefs.navStyle === "floating";

  useEffect(() => {
    if (!uiPrefs.animations) {
      pop.setValue(1);
      return;
    }
    Animated.spring(pop, {
      toValue: focused ? 1.06 : 1,
      useNativeDriver: true,
      speed: 24,
      bounciness: focused ? 10 : 0,
    }).start();
  }, [focused, uiPrefs.animations, pop]);

  const color = focused ? theme.accentText : theme.muted;

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={focused ? { selected: true } : {}}
      onPress={() => {
        if (uiPrefs.haptics) Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      onLongPress={onLongPress}
      activeOpacity={0.8}
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        paddingVertical: floating ? 6 : 5,
        borderRadius: floating ? 20 : 12,
        backgroundColor: focused ? theme.accentSoft : "transparent",
        marginHorizontal: floating ? 2 : 0,
      }}
    >
      <Animated.View style={{ alignItems: "center", gap: 2, transform: [{ scale: pop }] }}>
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
    </TouchableOpacity>
  );
}

function CustomBottomTabBar({ state, navigation }: BottomTabBarProps) {
  const { theme, uiPrefs } = useApp();
  const insets = useSafeAreaInsets();
  const enter = useRef(new Animated.Value(uiPrefs.animations ? 16 : 0)).current;
  const floating = uiPrefs.navStyle === "floating";

  useEffect(() => {
    if (!uiPrefs.animations) {
      enter.setValue(0);
      return;
    }
    Animated.spring(enter, {
      toValue: 0,
      useNativeDriver: true,
      speed: 18,
      bounciness: 6,
    }).start();
  }, [enter, uiPrefs.animations, floating]);

  if (floating) {
    return (
      <Animated.View
        pointerEvents="box-none"
        style={{
          position: "absolute",
          left: 12,
          right: 12,
          bottom: Math.max(insets.bottom, 8) + 6,
          transform: [{ translateY: enter }],
        }}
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
            shadowOpacity: theme.bg === "#000000" ? 0.22 : theme.dark ? 0.36 : 0.14,
            shadowRadius: 18,
            elevation: 10,
          }}
        >
          {state.routes.map((route, idx) => {
            const focused = state.index === idx;
            return (
              <TabItemButton
                key={route.key}
                routeName={route.name}
                focused={focused}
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
      }}
    >
      {state.routes.map((route, idx) => {
        const focused = state.index === idx;
        return (
          <TabItemButton
            key={route.key}
            routeName={route.name}
            focused={focused}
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
  return (
    <HubStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: theme.surface },
        headerTintColor: theme.text,
        headerShadowVisible: false,
        headerTitleStyle: { fontWeight: "700" },
        contentStyle: { backgroundColor: theme.bg },
        animation: uiPrefs.animations ? "slide_from_right" : "none",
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
        <Tab.Navigator
          tabBar={(props) => <CustomBottomTabBar {...props} />}
          screenOptions={{
            headerShown: false,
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
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <AppWithBar />
      </AppProvider>
    </SafeAreaProvider>
  );
}

function OpeningSplash() {
  const { booting, theme } = useApp();
  const [done, setDone] = useState(false);
  const fade = useRef(new Animated.Value(1)).current;
  const scale = useRef(new Animated.Value(0.88)).current;

  useEffect(() => {
    Animated.spring(scale, {
      toValue: 1,
      useNativeDriver: true,
      speed: 14,
      bounciness: 8,
    }).start();
  }, [scale]);

  useEffect(() => {
    if (booting) return;
    // Fade out immediately once local storage/boot resolves — zero artificial startup delay
    Animated.timing(fade, {
      toValue: 0,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => setDone(true));
  }, [booting, fade]);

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
          opacity: fade,
          zIndex: 99,
        },
      ]}
    >
      <Animated.View style={{ alignItems: "center", gap: 14, transform: [{ scale }] }}>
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
