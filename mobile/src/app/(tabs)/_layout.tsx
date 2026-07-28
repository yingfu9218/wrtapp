import { Tabs } from 'expo-router';
import {
  Gauge,
  Grid2X2,
  Router,
  Settings,
  Users,
} from 'lucide-react-native';

import { colors, type } from '@/theme/tokens';

const tabItems = {
  overview: { title: '概览', icon: Gauge },
  devices: { title: '设备', icon: Users },
  wifi: { title: 'Wi-Fi', icon: Router },
  services: { title: '服务', icon: Grid2X2 },
  system: { title: '系统', icon: Settings },
} as const;

export default function TabsLayout() {
  return (
    <Tabs
      initialRouteName="overview"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.blueDark,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: {
          fontFamily: type.body,
          fontSize: 10,
          fontWeight: '600',
          marginTop: 2,
        },
        tabBarStyle: {
          position: 'absolute',
          left: 16,
          right: 16,
          bottom: 12,
          height: 68,
          paddingTop: 8,
          paddingBottom: 8,
          borderTopWidth: 0,
          borderRadius: 34,
          backgroundColor: '#F7F8FAF2',
          shadowColor: colors.ink,
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.14,
          shadowRadius: 18,
          elevation: 10,
        },
        tabBarItemStyle: {
          borderRadius: 26,
        },
      }}>
      {Object.entries(tabItems).map(([name, item]) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title: item.title,
            tabBarIcon: ({ color, focused }) => {
              const Icon = item.icon;
              return <Icon size={20} strokeWidth={focused ? 2.4 : 1.8} color={color} />;
            },
          }}
        />
      ))}
    </Tabs>
  );
}
