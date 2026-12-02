// Four tabs with the big Add button in the middle, as on the web's phone layout.
import { Tabs } from "expo-router";
import type { BottomTabBarProps } from "expo-router/tabs";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { openEntry } from "../../../lib/entry";
import { useColors } from "../../../lib/prefs";
import { Icon, type IconName } from "../../../ui/Icon";
import { T } from "../../../ui/Text";

const TABS: Record<string, { label: string; icon: IconName }> = {
  index: { label: "Overview", icon: "home" },
  activity: { label: "Activity", icon: "list" },
  budgets: { label: "Budgets", icon: "target" },
  settings: { label: "Settings", icon: "sliders" },
};

export default function TabsLayout() {
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="activity" />
      <Tabs.Screen name="budgets" />
      <Tabs.Screen name="settings" />
    </Tabs>
  );
}

function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const items = state.routes.map((route, index) => {
    const tab = TABS[route.name];
    if (!tab) return null;
    const focused = state.index === index;
    return (
      <Pressable
        key={route.key}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={tab.label}
        onPress={() => {
          if (!focused) navigateToTab(route.key);
        }}
        style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 4, height: 64 }}
      >
        <View
          style={{
            width: 56,
            height: 32,
            borderRadius: 99,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: focused ? c.raised : "transparent",
          }}
        >
          <Icon name={tab.icon} size={22} color={focused ? c.accent : c.muted} />
        </View>
        <T size={12} weight="semibold" tone={focused ? "ink" : "muted"}>
          {tab.label}
        </T>
      </Pressable>
    );
  });

  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 8,
        paddingBottom: insets.bottom,
        paddingTop: 6,
        backgroundColor: c.bg,
        borderTopWidth: 2,
        borderColor: c.line,
      }}
    >
      {items.slice(0, 2)}
      <View style={{ flex: 1, alignItems: "center" }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add entry"
          onPress={() => openEntry()}
          style={({ pressed }) => ({
            width: 64,
            height: 64,
            borderRadius: 22,
            backgroundColor: c.accent,
            alignItems: "center",
            justifyContent: "center",
            elevation: 6,
            transform: [{ scale: pressed ? 0.94 : 1 }],
          })}
        >
          <Icon name="plus" size={30} color={c.onAccent} strokeWidth={2.8} />
        </Pressable>
      </View>
      {items.slice(2)}
    </View>
  );
}
