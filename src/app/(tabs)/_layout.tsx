import AppTabs from '@/components/app-tabs';

/**
 * Tab navigator for the three primary destinations.
 *
 * These live in a `(tabs)` group so the root layout can own a Stack: pushed
 * screens (book, wod, check-in, history, the session player, profile detail
 * pages) need a stack to be pushed onto. Previously the tabs *were* the root
 * navigator, so router.push() to any non-tab route silently did nothing.
 */
export default function TabsLayout() {
  return <AppTabs />;
}
