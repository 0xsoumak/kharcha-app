// Four tabs in a floating pill with the Add button beside it, as on the web's phone layout.
import { Tabs } from "expo-router";
import type { BottomTabBarProps } from "expo-router/tabs";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { openEntry } from "../../../lib/entry";
import { useColors } from "../../../lib/prefs";
import { alpha } from "../../../lib/theme";
import { Icon, type IconName } from "../../../ui/Icon";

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

/** Height of the floating pill and the Add button beside it. */
const BAR = 60;

/** A floating pill of tabs, with the round Add button floating beside it. */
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
        style={({ pressed }) => ({
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: 99,
          backgroundColor: focused ? c.raised : pressed ? alpha(c.raised, 0.5) : "transparent",
        })}
      >
        {/* Icons only; TalkBack still reads the tab's name. */}
        <Icon
          name={tab.icon}
          size={24}
          color={focused ? c.accent : c.muted}
          strokeWidth={focused ? 2.6 : 2.2}
        />
      </Pressable>
    );
  });

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: 12,
        right: 12,
        bottom: insets.bottom + 12,
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
      }}
    >
      <View
        accessibilityRole="tablist"
        style={{
          flex: 1,
          height: BAR,
          flexDirection: "row",
          padding: 6,
          gap: 2,
          borderRadius: 99,
          borderWidth: 1,
          borderColor: c.line,
          backgroundColor: c.surface,
          elevation: 12,
          shadowColor: "#000",
        }}
      >
        {items}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Add entry"
        onPress={() => openEntry()}
        style={({ pressed }) => ({
          width: BAR,
          height: BAR,
          borderRadius: 99,
          backgroundColor: c.accent,
          alignItems: "center",
          justifyContent: "center",
          elevation: 12,
          shadowColor: "#000",
          transform: [{ scale: pressed ? 0.92 : 1 }],
        })}
      >
        <Icon name="plus" size={30} color={c.onAccent} strokeWidth={2.8} />
      </Pressable>
    </View>
  );
}
