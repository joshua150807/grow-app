import { HStack, Image, ProgressView, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  background,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  monospacedDigit,
  padding,
  tint,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget } from 'expo-widgets';

/**
 * Home Screen widgets: Gewohnheiten heute, Schritte, Grow Points, Nächstes Training.
 *
 * Each function carries the 'widget' directive: it is turned into a string and runs inside the
 * widget extension, not in the app. So it may only use Expo UI components and must not
 * reference anything outside its own body (no helpers, no module constants); that is why the
 * colors repeat in every widget. The data comes in as JSON props from lib/homeWidgetsData.js.
 *
 * Background: containerBackground fills the whole widget on iOS 17+, and the system removes it in
 * the tinted and clear Home Screen modes. Only iOS 16 (no container background, no content margins
 * in the environment) gets an own background fill; on iOS 17+ that fill would show up as a solid
 * white block in those modes.
 *
 * This file is also the widgets' `initialLayout` (app.json), so the widgets render before the
 * app has run once. It must therefore only register the four widgets below.
 */

function HabitsWidget(props, environment) {
  'widget';
  const gold = '#E7C98A';
  const text = '#F5F1E8';
  const muted = '#B9B2A3';
  const bg = '#111111';
  // iOS 16 has no container background, so the content paints its own. iOS 17+ reports content
  // margins; there the system owns the background and removes it in tinted/clear Home Screen
  // modes, where an own fill would turn into a solid white block covering the text.
  const ownFill = !environment || !environment.widgetContentMargins ? [background(bg)] : [];
  const fill = [
    frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' }),
    ...ownFill,
    containerBackground(bg, 'widget'),
    widgetURL('growapp://widget/habits'),
  ];
  const header = (
    <HStack spacing={5}>
      <Image systemName="checkmark.circle.fill" color={gold} modifiers={[font({ size: 13, weight: 'semibold' })]} />
      <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(muted), lineLimit(1)]}>Gewohnheiten</Text>
    </HStack>
  );

  if (!props || props.signedIn !== true) {
    return (
      <VStack alignment="leading" spacing={6} modifiers={fill}>
        {header}
        <Spacer />
        <Text modifiers={[font({ size: 15, weight: 'semibold' }), foregroundStyle(text), lineLimit(3)]}>
          Öffne Grow, um deine Gewohnheiten zu sehen
        </Text>
      </VStack>
    );
  }

  const total = Number(props.total) || 0;
  const done = Number(props.done) || 0;
  const items = Array.isArray(props.items) ? props.items : [];
  const more = Number(props.more) || 0;

  const summary = (
    <VStack alignment="leading" spacing={4}>
      {header}
      <Spacer />
      {total === 0 ? (
        <Text modifiers={[font({ size: 17, weight: 'semibold' }), foregroundStyle(text), lineLimit(2)]}>Heute nichts geplant</Text>
      ) : (
        <VStack alignment="leading" spacing={4}>
          <Text modifiers={[font({ size: 30, weight: 'bold' }), monospacedDigit(), foregroundStyle(text)]}>
            {`${done}/${total}`}
          </Text>
          <Text modifiers={[font({ size: 12 }), foregroundStyle(muted), lineLimit(1)]}>
            {done >= total ? 'Alles erledigt' : 'heute erledigt'}
          </Text>
          <ProgressView value={total > 0 ? done / total : 0} modifiers={[tint(gold)]} />
        </VStack>
      )}
    </VStack>
  );

  if (!environment || environment.widgetFamily !== 'systemMedium') {
    return <VStack alignment="leading" modifiers={fill}>{summary}</VStack>;
  }

  const visible = items.slice(0, 4);
  const hidden = more + Math.max(0, items.length - visible.length);
  return (
    <HStack alignment="top" spacing={16} modifiers={fill}>
      <VStack alignment="leading" modifiers={[frame({ width: 110, alignment: 'topLeading' })]}>{summary}</VStack>
      <VStack alignment="leading" spacing={7}>
        {visible.length === 0 ? (
          <Text modifiers={[font({ size: 13 }), foregroundStyle(muted), lineLimit(2)]}>Genieß den freien Tag</Text>
        ) : null}
        {visible.map((item) => (
          <HStack key={item.id} spacing={7}>
            <Image
              systemName={item.done ? 'checkmark.circle.fill' : 'circle'}
              color={item.done ? gold : muted}
              modifiers={[font({ size: 15 })]}
            />
            <Text modifiers={[font({ size: 14, weight: item.done ? 'regular' : 'medium' }), foregroundStyle(item.done ? muted : text), lineLimit(1)]}>
              {item.name}
            </Text>
          </HStack>
        ))}
        {hidden > 0 ? (
          <Text modifiers={[font({ size: 12 }), foregroundStyle(muted)]}>{`+${hidden} weitere`}</Text>
        ) : null}
        <Spacer />
      </VStack>
      <Spacer />
    </HStack>
  );
}

function StepsWidget(props, environment) {
  'widget';
  const gold = '#E7C98A';
  const text = '#F5F1E8';
  const muted = '#B9B2A3';
  const bg = '#111111';
  // iOS 16 has no container background, so the content paints its own. iOS 17+ reports content
  // margins; there the system owns the background and removes it in tinted/clear Home Screen
  // modes, where an own fill would turn into a solid white block covering the text.
  const ownFill = !environment || !environment.widgetContentMargins ? [background(bg)] : [];
  const signedIn = props && props.signedIn === true;
  return (
    <VStack
      alignment="leading"
      spacing={4}
      modifiers={[
        frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' }),
        ...ownFill,
        containerBackground(bg, 'widget'),
        widgetURL('growapp://widget/steps'),
      ]}
    >
      <HStack spacing={5}>
        <Image systemName="figure.walk" color={gold} modifiers={[font({ size: 13, weight: 'semibold' })]} />
        <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(muted), lineLimit(1)]}>Schritte</Text>
      </HStack>
      <Spacer />
      {signedIn ? (
        <VStack alignment="leading" spacing={3}>
          <Text modifiers={[font({ size: 30, weight: 'bold' }), monospacedDigit(), foregroundStyle(text), lineLimit(1)]}>
            {String(props.stepsLabel ?? '0')}
          </Text>
          <Text modifiers={[font({ size: 12 }), foregroundStyle(muted), lineLimit(2)]}>{String(props.note ?? '')}</Text>
        </VStack>
      ) : (
        <Text modifiers={[font({ size: 15, weight: 'semibold' }), foregroundStyle(text), lineLimit(3)]}>
          Öffne Grow, um deine Schritte zu sehen
        </Text>
      )}
    </VStack>
  );
}

function PointsWidget(props, environment) {
  'widget';
  const gold = '#E7C98A';
  const text = '#F5F1E8';
  const muted = '#B9B2A3';
  const bg = '#111111';
  // iOS 16 has no container background, so the content paints its own. iOS 17+ reports content
  // margins; there the system owns the background and removes it in tinted/clear Home Screen
  // modes, where an own fill would turn into a solid white block covering the text.
  const ownFill = !environment || !environment.widgetContentMargins ? [background(bg)] : [];
  const signedIn = props && props.signedIn === true;
  const enabled = signedIn && props.enabled === true;
  return (
    <VStack
      alignment="leading"
      spacing={4}
      modifiers={[
        frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' }),
        ...ownFill,
        containerBackground(bg, 'widget'),
        widgetURL('growapp://widget/points'),
      ]}
    >
      <HStack spacing={5}>
        <Image systemName="sparkles" color={gold} modifiers={[font({ size: 13, weight: 'semibold' })]} />
        <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(muted), lineLimit(1)]}>Grow Points</Text>
      </HStack>
      <Spacer />
      {enabled ? (
        <VStack alignment="leading" spacing={4}>
          <Text modifiers={[font({ size: 28, weight: 'bold' }), monospacedDigit(), foregroundStyle(text), lineLimit(1)]}>
            {String(props.pointsLabel ?? '0')}
          </Text>
          <HStack spacing={4}>
            <Image systemName="circle.circle.fill" color={gold} modifiers={[font({ size: 12 })]} />
            <Text modifiers={[font({ size: 12, weight: 'medium' }), foregroundStyle(gold), lineLimit(1)]}>
              {`${props.coinsLabel ?? '0'} Coins`}
            </Text>
          </HStack>
          <ProgressView value={Number(props.progress) || 0} modifiers={[tint(gold)]} />
          <Text modifiers={[font({ size: 11 }), foregroundStyle(muted), lineLimit(1)]}>{String(props.note ?? '')}</Text>
        </VStack>
      ) : (
        <Text modifiers={[font({ size: 15, weight: 'semibold' }), foregroundStyle(text), lineLimit(3)]}>
          {signedIn ? String(props.note ?? '') : 'Öffne Grow, um deine Punkte zu sehen'}
        </Text>
      )}
    </VStack>
  );
}

function TrainingWidget(props, environment) {
  'widget';
  const gold = '#E7C98A';
  const text = '#F5F1E8';
  const muted = '#B9B2A3';
  const bg = '#111111';
  // iOS 16 has no container background, so the content paints its own. iOS 17+ reports content
  // margins; there the system owns the background and removes it in tinted/clear Home Screen
  // modes, where an own fill would turn into a solid white block covering the text.
  const ownFill = !environment || !environment.widgetContentMargins ? [background(bg)] : [];
  const signedIn = props && props.signedIn === true;
  const medium = !!environment && environment.widgetFamily === 'systemMedium';
  return (
    <VStack
      alignment="leading"
      spacing={4}
      modifiers={[
        frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' }),
        ...ownFill,
        containerBackground(bg, 'widget'),
        widgetURL('growapp://widget/training'),
      ]}
    >
      <HStack spacing={5}>
        <Image systemName="dumbbell.fill" color={gold} modifiers={[font({ size: 13, weight: 'semibold' })]} />
        <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(muted), lineLimit(1)]}>Nächstes Training</Text>
      </HStack>
      <Spacer />
      {signedIn ? (
        <VStack alignment="leading" spacing={4}>
          {props.planName ? (
            <Text modifiers={[font({ size: 12, weight: 'medium' }), foregroundStyle(gold), lineLimit(1)]}>{String(props.planName)}</Text>
          ) : null}
          <Text modifiers={[font({ size: medium ? 22 : 18, weight: 'bold' }), foregroundStyle(text), lineLimit(2)]}>
            {String(props.unitName ?? '')}
          </Text>
          {props.detail ? (
            <Text modifiers={[font({ size: 12 }), foregroundStyle(muted), lineLimit(1)]}>{String(props.detail)}</Text>
          ) : null}
        </VStack>
      ) : (
        <Text modifiers={[font({ size: 15, weight: 'semibold' }), foregroundStyle(text), lineLimit(3)]}>
          Öffne Grow, um dein Training zu sehen
        </Text>
      )}
    </VStack>
  );
}

const signedOut = { signedIn: false };

// The names must match the `widgets` entries of the expo-widgets plugin in app.json.
export const homeWidgets = {
  habits: createWidget('GrowHabits', HabitsWidget, signedOut),
  steps: createWidget('GrowSteps', StepsWidget, signedOut),
  points: createWidget('GrowPoints', PointsWidget, signedOut),
  training: createWidget('GrowTraining', TrainingWidget, signedOut),
};
