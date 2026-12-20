import { HStack, Image, ProgressView, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  activityBackgroundTint,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  monospacedDigit,
  padding,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity } from 'expo-widgets';

/**
 * Lock Screen and Dynamic Island layout for the running timers (Satzpause, Deep Work).
 *
 * The 'widget' directive turns this function into a string that runs inside the widget
 * extension, not in the app: it may only use Expo UI components and must not reference
 * anything outside its own body (no imports at runtime, no module constants). All data
 * comes in through the props. The countdown is a native SwiftUI timer text, so it keeps
 * ticking on the Lock Screen and in the Dynamic Island without the app running.
 *
 * Props: { title, subtitle, doneTitle, doneSubtitle, symbol, startedAt, endsAt } with the
 * two times in milliseconds (props are sent as JSON, so no Date objects).
 */
function TimerActivity(props, environment) {
  'widget';
  const gold = '#E7C98A';
  const text = '#F5F1E8';
  const muted = '#B9B2A3';
  const background = '#111111';

  const endsAt = Number(props.endsAt) || 0;
  const startedAt = Math.min(Number(props.startedAt) || endsAt, endsAt);
  // isStale turns true at the staleDate (= end of the timer) even while the app is asleep.
  const done = environment.isStale === true || Date.now() >= endsAt;
  const title = done ? props.doneTitle || props.title : props.title;
  const subtitle = done ? props.doneSubtitle || '' : props.subtitle || '';
  const range = { lower: new Date(startedAt), upper: new Date(endsAt) };
  // A SwiftUI timer text claims the widest possible width; a fixed frame keeps the compact
  // Dynamic Island small. Timers of an hour or more show h:mm:ss.
  const timerWidth = endsAt - startedAt >= 3600000 ? 64 : 46;

  const timer = (size, width) => (done
    ? (
      <Text modifiers={[font({ size, weight: 'semibold' }), foregroundStyle(gold)]}>
        0:00
      </Text>
    )
    : (
      <Text
        timerInterval={range}
        countsDown
        modifiers={[
          font({ size, weight: 'semibold' }),
          monospacedDigit(),
          foregroundStyle(gold),
          ...(width ? [frame({ width })] : []),
        ]}
      />
    ));

  const icon = (size) => (
    <Image systemName={props.symbol || 'timer'} color={gold} modifiers={[font({ size })]} />
  );

  const progress = done ? null : (
    <ProgressView timerInterval={range} countsDown modifiers={[tint(gold)]} />
  );

  return {
    banner: (
      <VStack spacing={10} modifiers={[padding({ all: 16 }), activityBackgroundTint(background)]}>
        <HStack spacing={12}>
          {icon(22)}
          <VStack alignment="leading" spacing={2}>
            <Text modifiers={[font({ size: 15, weight: 'semibold' }), foregroundStyle(text), lineLimit(1)]}>
              {title}
            </Text>
            {subtitle ? (
              <Text modifiers={[font({ size: 13 }), foregroundStyle(muted), lineLimit(1)]}>
                {subtitle}
              </Text>
            ) : null}
          </VStack>
          <Spacer />
          {timer(30)}
        </HStack>
        {progress}
      </VStack>
    ),
    compactLeading: icon(14),
    compactTrailing: timer(14, timerWidth),
    minimal: icon(13),
    expandedLeading: (
      <HStack spacing={8} modifiers={[padding({ leading: 6 })]}>
        {icon(18)}
        <Text modifiers={[font({ size: 15, weight: 'semibold' }), foregroundStyle(text), lineLimit(1)]}>
          {title}
        </Text>
      </HStack>
    ),
    expandedTrailing: (
      <HStack modifiers={[padding({ trailing: 6 })]}>{timer(26, timerWidth + 34)}</HStack>
    ),
    expandedBottom: (
      <VStack alignment="leading" spacing={8} modifiers={[padding({ horizontal: 6, bottom: 6 })]}>
        {subtitle ? (
          <Text modifiers={[font({ size: 13 }), foregroundStyle(muted), lineLimit(1)]}>{subtitle}</Text>
        ) : null}
        {progress}
      </VStack>
    ),
  };
}

// One activity type per timer, so the app can find and end exactly its own activities
// (getInstances) after a restart. Both use the same layout.
export const timerLiveActivityFactories = {
  'training-rest': createLiveActivity('GrowTrainingRest', TimerActivity),
  'deep-work': createLiveActivity('GrowDeepWork', TimerActivity),
};
