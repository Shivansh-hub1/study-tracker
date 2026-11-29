import React from "react";
import { View, ActivityIndicator } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { NavigationContainer, DarkTheme, DefaultTheme } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { StatusBar } from "expo-status-bar";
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

const Tab = createBottomTabNavigator();
const HubStack = createNativeStackNavigator();

function MoreNavigator() {
  const { theme } = useApp();
  return (
    <HubStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: theme.surface },
        headerTintColor: theme.text,
        contentStyle: { backgroundColor: theme.bg },
      }}
    >
      <HubStack.Screen name="HubHome" component={HubScreen} options={{ headerShown: false }} />
      <HubStack.Screen name="Analytics" component={AnalyticsScreen} options={{ title: "Progress & Analytics" }} />
      <HubStack.Screen name="Achievements" component={AchievementsScreen} />
      <HubStack.Screen name="Shop" component={ShopScreen} options={{ title: "XP Shop" }} />
      <HubStack.Screen name="Room" component={RoomScreen} options={{ title: "Study Buddy Room" }} />
      <HubStack.Screen name="Timetables" component={TimetablesScreen} />
      <HubStack.Screen name="Habits" component={HabitsScreen} />
      <HubStack.Screen name="Planner" component={PlannerScreen} options={{ title: "Weekly Planner" }} />
      <HubStack.Screen name="Settings" component={SettingsScreen} />
    </HubStack.Navigator>
  );
}

function RootShell() {
  const { booting, user, theme } = useApp();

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
    <NavigationContainer theme={navTheme}>
      <Tab.Navigator
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarStyle: { backgroundColor: theme.surface, borderTopColor: theme.border },
          tabBarActiveTintColor: theme.accent,
          tabBarInactiveTintColor: theme.muted,
          tabBarIcon: ({ color, size }) => {
            const map: Record<string, keyof typeof Ionicons.glyphMap> = {
              Home: "home",
              Timer: "timer",
              Roadmaps: "map",
              Tasks: "checkbox",
              More: "grid",
            };
            return <Ionicons name={map[route.name] || "ellipse"} size={size} color={color} />;
          },
        })}
      >
        <Tab.Screen name="Home" component={DashboardScreen} />
        <Tab.Screen name="Timer" component={TimerScreen} />
        <Tab.Screen name="Roadmaps" component={RoadmapsScreen} />
        <Tab.Screen name="Tasks" component={TasksSubjectsScreen} options={{ title: "Sprint" }} />
        <Tab.Screen name="More" component={MoreNavigator} />
      </Tab.Navigator>
    </NavigationContainer>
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

function AppWithBar() {
  const { theme } = useApp();
  return (
    <>
      <StatusBar style={theme.dark ? "light" : "dark"} />
      <RootShell />
    </>
  );
}
