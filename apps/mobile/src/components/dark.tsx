/**
 * Building blocks for the dark setup screens (sign-in, setup questions; later consent and practice call), so they
 * share one look: the Tasalli "t" bubble, a question title, the yellow main button and a field label + input.
 * No decorative motion (founder, 27 Nov 2026).
 */
import React from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type TextInputProps,
} from 'react-native';
import { dark as c, radius, space } from '@/theme';

/** Tasalli speaking: a short "why we ask" line. */
export function Guide({ text }: { text: string }) {
  return (
    <View style={s.guide}>
      <View style={s.face} importantForAccessibility="no-hide-descendants">
        <Text style={s.faceText}>t</Text>
      </View>
      <View style={s.say}>
        <Text style={s.sayText}>{text}</Text>
      </View>
    </View>
  );
}

export function Title({ text }: { text: string }) {
  return (
    <Text style={s.q} accessibilityRole="header">
      {text}
    </Text>
  );
}

export function MainButton({
  title,
  onPress,
  disabled,
  busy,
  testID,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  testID?: string;
}) {
  const off = !!disabled || !!busy;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy: !!busy }}
      style={({ pressed }) => [s.btn, off && { opacity: 0.4 }, pressed && { opacity: 0.85 }]}
      testID={testID}
    >
      <Text style={s.btnText}>{title}</Text>
    </Pressable>
  );
}

export function LinkButton({
  title,
  onPress,
  testID,
}: {
  title: string;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={s.link}
      hitSlop={4}
      testID={testID}
    >
      <Text style={s.linkText}>{title}</Text>
    </Pressable>
  );
}

/**
 * A control with an (i) button beside it (founder 1 Dec 2026). Tapping (i) floats a tooltip over the screen, with an
 * arrow pointing at the (i); "Got it" or a tap anywhere else closes it. Phones have no hover, so it opens on tap.
 */
export function WithInfo({
  children,
  text,
  infoLabel,
  closeLabel,
  testID,
}: {
  children: React.ReactNode;
  text: string;
  infoLabel: string;
  closeLabel: string;
  testID?: string;
}) {
  const btn = React.useRef<React.ComponentRef<typeof Pressable>>(null);
  const { width: screenW, height: screenH } = useWindowDimensions();
  const [anchor, setAnchor] = React.useState<{ x: number; y: number; w: number; h: number } | null>(
    null,
  );
  const [open, setOpen] = React.useState(false);
  const show = () => {
    setOpen(true);
    // Android: window coordinates start below the status bar, the full-screen tooltip layer above it.
    const top = Platform.OS === 'android' ? (StatusBar.currentHeight ?? 0) : 0;
    btn.current?.measureInWindow((x, y, w, h) => setAnchor({ x, y: y + top, w, h }));
  };
  const close = () => setOpen(false);

  // Below the (i) if there's room, otherwise above it. The arrow points at the middle of the (i).
  const a = anchor ?? { x: screenW - 60, y: screenH / 3, w: 44, h: 44 };
  const below = a.y + a.h + 180 < screenH;
  const arrowX = Math.min(
    Math.max(a.x + a.w / 2 - TIP_SIDE - ARROW / 2, 16),
    screenW - 2 * TIP_SIDE - 16 - ARROW,
  );
  return (
    <>
      <View style={s.infoRow}>
        <View style={{ flexShrink: 1 }}>{children}</View>
        <Pressable
          ref={btn}
          onPress={show}
          accessibilityRole="button"
          accessibilityLabel={infoLabel}
          accessibilityState={{ expanded: open }}
          style={s.infoBtn}
          hitSlop={4}
          testID={testID ? `${testID}-info` : undefined}
        >
          <View style={s.infoCircle}>
            <Text style={s.infoI}>i</Text>
          </View>
        </Pressable>
      </View>
      <Modal
        visible={open}
        transparent
        animationType="none"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={close}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel={closeLabel}>
          <View
            style={[
              s.tip,
              below
                ? { top: a.y + a.h + ARROW / 2 + 2 }
                : { bottom: screenH - a.y + ARROW / 2 + 2 },
            ]}
            onStartShouldSetResponder={() => true}
            accessibilityViewIsModal
            testID={testID ? `${testID}-tip` : undefined}
          >
            <View
              style={[
                s.tipArrow,
                below ? { top: -ARROW / 2 } : { bottom: -ARROW / 2 },
                { left: arrowX },
              ]}
            />
            <Text style={s.infoText}>{text}</Text>
            <Pressable
              onPress={close}
              accessibilityRole="button"
              style={s.infoClose}
              testID={testID ? `${testID}-close` : undefined}
            >
              <Text style={s.infoCloseText}>{closeLabel}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const TIP_SIDE = 16;
const ARROW = 14;

export function Hint({ text, warn }: { text: string; warn?: boolean }) {
  return (
    <Text
      style={[s.hint, warn && { color: c.warn }]}
      accessibilityRole={warn ? 'alert' : undefined}
    >
      {text}
    </Text>
  );
}

export function Label({ text, nativeID }: { text: string; nativeID?: string }) {
  return (
    <Text style={s.label} nativeID={nativeID}>
      {text}
    </Text>
  );
}

export function Input(props: TextInputProps) {
  return (
    <TextInput
      placeholderTextColor="rgba(255,255,255,0.45)"
      {...props}
      style={[s.input, props.style]}
    />
  );
}

/** A tap-to-pick chip: tick + border when picked, never colour alone. Optional colour swatch. */
export function Chip({
  label,
  picked,
  onPress,
  swatch,
  role = 'button',
  disabled,
  testID,
}: {
  label: string;
  picked: boolean;
  onPress: () => void;
  swatch?: string;
  role?: 'button' | 'radio' | 'checkbox';
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={role}
      accessibilityState={
        role === 'button' ? { selected: picked, disabled } : { checked: picked, disabled }
      }
      accessibilityLabel={label}
      style={[s.chip, picked && s.picked, disabled && { opacity: 0.35 }]}
      testID={testID}
    >
      {swatch ? <View style={[s.swatch, { backgroundColor: swatch }]} /> : null}
      <Text style={[s.chipText, picked && { fontWeight: '700' }]}>
        {picked ? '✓ ' : ''}
        {label}
      </Text>
    </Pressable>
  );
}

export function ChipRow({ label, children }: { label?: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <View style={s.chips}>{children}</View>
    </View>
  );
}

/** One option of a single choice, with a radio dot. Children show only when picked (its details). */
export function RadioCard({
  title,
  sub,
  picked,
  onPress,
  children,
  testID,
}: {
  title: string;
  sub?: string;
  picked: boolean;
  onPress: () => void;
  children?: React.ReactNode;
  testID?: string;
}) {
  return (
    <View style={[s.radioCard, picked && s.picked]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="radio"
        accessibilityState={{ checked: picked }}
        accessibilityLabel={sub ? `${title}. ${sub}` : title}
        style={s.radioHead}
        testID={testID}
      >
        <View style={[s.radio, picked && { borderColor: c.hi }]}>
          {picked ? <View style={s.radioDot} /> : null}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[s.radioTitle, picked && { fontWeight: '700' }]}>{title}</Text>
          {sub && !picked ? <Text style={s.radioSub}>{sub}</Text> : null}
        </View>
      </Pressable>
      {picked && children ? (
        <View style={{ gap: space.md, paddingTop: space.sm }}>{children}</View>
      ) : null}
    </View>
  );
}

/** − value + with 48dp buttons; the parent decides the limits. */
export function Stepper({
  label,
  value,
  onLess,
  onMore,
  canLess = true,
  canMore = true,
  lessLabel,
  moreLabel,
  warn,
  onValuePress,
  valueHint,
  testID,
}: {
  label: string;
  value: string;
  /** Makes the value tappable (e.g. opens a calendar); a small calendar mark shows next to it. */
  onValuePress?: () => void;
  valueHint?: string;
  onLess: () => void;
  onMore: () => void;
  canLess?: boolean;
  canMore?: boolean;
  lessLabel: string;
  moreLabel: string;
  warn?: boolean;
  testID?: string;
}) {
  const btn = (on: () => void, ok: boolean, sign: string, a11y: string, suffix: string) => (
    <Pressable
      onPress={on}
      disabled={!ok}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ disabled: !ok }}
      style={[s.stepBtn, !ok && { opacity: 0.35 }]}
      hitSlop={4}
      testID={testID ? `${testID}-${suffix}` : undefined}
    >
      <Text style={s.stepSign}>{sign}</Text>
    </Pressable>
  );
  return (
    <View style={[s.stepper, warn && s.stepperWarn]}>
      <Text style={s.stepLabel} numberOfLines={1}>
        {label}
      </Text>
      {btn(onLess, canLess, '−', lessLabel, 'down')}
      {onValuePress ? (
        <Pressable
          onPress={onValuePress}
          accessibilityRole="button"
          accessibilityLabel={`${label}, ${value}`}
          accessibilityHint={valueHint}
          style={({ pressed }) => [s.stepValueBtn, pressed && { opacity: 0.7 }]}
          testID={testID ? `${testID}-pick` : undefined}
        >
          <View style={s.cal} accessibilityElementsHidden importantForAccessibility="no">
            <View style={s.calTop} />
          </View>
          <Text style={s.stepValue} accessibilityLiveRegion="polite" testID={testID}>
            {value}
          </Text>
        </Pressable>
      ) : (
        <Text
          style={s.stepValue}
          accessibilityLabel={`${label}, ${value}`}
          accessibilityLiveRegion="polite"
          testID={testID}
        >
          {value}
        </Text>
      )}
      {btn(onMore, canMore, '+', moreLabel, 'up')}
    </View>
  );
}

export const darkStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.ground },
  body: { paddingHorizontal: 22, paddingTop: space.md, paddingBottom: space.xl, gap: space.md },
  foot: { paddingHorizontal: 22, paddingTop: space.md, paddingBottom: space.xl, gap: space.sm },
  field: { gap: 6 },
  trust: { color: c.soft, fontSize: 12, textAlign: 'center' },
});

const s = StyleSheet.create({
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  infoBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  infoCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: c.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoI: { color: c.soft, fontSize: 14, fontWeight: '700', lineHeight: 17 },
  tip: {
    position: 'absolute',
    left: TIP_SIDE,
    right: TIP_SIDE,
    backgroundColor: c.card,
    borderRadius: 14,
    padding: 14,
    gap: 6,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  tipArrow: {
    position: 'absolute',
    width: ARROW,
    height: ARROW,
    backgroundColor: c.card,
    transform: [{ rotate: '45deg' }],
  },
  infoText: { color: c.cardInk, fontSize: 15, lineHeight: 22 },
  infoClose: {
    alignSelf: 'flex-end',
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  infoCloseText: { color: '#0F5F55', fontSize: 15, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: c.line,
  },
  picked: { borderColor: c.hi, backgroundColor: c.picked },
  chipText: { color: c.ink, fontSize: 15, fontWeight: '500' },
  swatch: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
  },
  radioCard: {
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: c.line,
    backgroundColor: c.surface,
    padding: space.md,
  },
  radioHead: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 32 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: c.hi },
  radioTitle: { color: c.ink, fontSize: 16, fontWeight: '500' },
  radioSub: { color: c.soft, fontSize: 13 },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1.5,
    borderColor: c.hi,
    backgroundColor: 'rgba(255,209,102,0.08)',
    borderRadius: radius.md,
    paddingLeft: 12,
    paddingRight: 4,
  },
  stepperWarn: { borderColor: c.warn, backgroundColor: 'rgba(255,176,84,0.12)' },
  stepLabel: { flex: 1, color: c.soft, fontSize: 14 },
  stepBtn: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  stepSign: { color: c.hi, fontSize: 22, fontWeight: '700' },
  stepValueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 8,
    borderRadius: radius.md,
    backgroundColor: c.surface,
  },
  cal: {
    width: 14,
    height: 14,
    borderRadius: 3,
    borderWidth: 1.5,
    borderColor: c.hi,
    overflow: 'hidden',
  },
  calTop: { height: 4, backgroundColor: c.hi },
  stepValue: {
    minWidth: 84,
    textAlign: 'center',
    color: c.ink,
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  guide: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  face: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.hi,
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceText: { color: c.onHi, fontSize: 18, fontWeight: '700' },
  say: {
    flex: 1,
    backgroundColor: c.card,
    borderRadius: 18,
    borderTopLeftRadius: 4,
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  sayText: { color: c.cardInk, fontSize: 15, lineHeight: 21, fontWeight: '500' },
  q: { color: c.ink, fontSize: 24, lineHeight: 29, fontWeight: '700', marginTop: 2 },
  hint: { color: c.soft, fontSize: 14, lineHeight: 20 },
  label: { color: c.soft, fontSize: 14 },
  input: {
    minHeight: 52,
    borderWidth: 2,
    borderColor: c.line,
    backgroundColor: c.surface,
    color: c.ink,
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 18,
  },
  btn: {
    backgroundColor: c.hi,
    borderRadius: radius.lg,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { color: c.onHi, fontSize: 17, fontWeight: '600' },
  link: { minHeight: 48, justifyContent: 'center' },
  linkText: { color: c.hi, fontSize: 15, fontWeight: '600' },
});
