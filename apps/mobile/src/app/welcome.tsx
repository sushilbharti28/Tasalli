/**
 * First-run story: three scenes that move on by themselves (worry, the call, you'll always know),
 * with Skip. After the last scene (or Skip) the story clears away and a closing screen with Get
 * started settles in (founder 2 Dec 2026). The call uses the example name "रमेश".
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';
import { useStory } from '@/features/onboarding/StoryContext';
import { onboarding } from '@/features/onboarding/palette';
import {
  autoNext,
  BLANK,
  CALL,
  callDisplay,
  captionWords,
  KNOW,
  LEAVE_MS,
  APART_Q_AT,
  SCENES,
  speaking,
  THOUGHT_AT,
  wordsSaid,
} from '@/features/onboarding/story';
import { radius, space, touch } from '@/theme';

const c = onboarding;
const TICK = 100;

export default function Welcome() {
  const { t } = useTranslation();
  const { markSeen } = useStory();
  const [index, setIndex] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [stillMode, setStillMode] = useState<{ reduce: boolean; reader: boolean } | null>(null);
  const [phase, setPhase] = useState<'story' | 'leaving' | 'closing'>('story');
  const fade = useRef(new Animated.Value(1)).current;
  const exit = useRef(new Animated.Value(0)).current;
  const scene = SCENES[Math.min(index, SCENES.length - 1)]!;
  const reduce = stillMode?.reduce ?? false;
  // With reduced motion, every scene shows its finished state at once.
  const tNow = reduce ? Number.POSITIVE_INFINITY : elapsed;

  useEffect(() => {
    void Promise.all([
      AccessibilityInfo.isReduceMotionEnabled().catch(() => false),
      AccessibilityInfo.isScreenReaderEnabled().catch(() => false),
    ]).then(([r, s]) => setStillMode({ reduce: r, reader: s }));
  }, []);

  function goTo(n: number) {
    if (n >= SCENES.length) return leave();
    setElapsed(0);
    setIndex(n);
  }
  /** Clear the story away (fade and slide up), then show the closing screen. */
  function leave() {
    if (phase !== 'story') return;
    if (reduce) return setPhase('closing');
    setPhase('leaving');
    Animated.timing(exit, {
      toValue: 1,
      duration: LEAVE_MS,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(() => setPhase('closing'));
  }

  // The latest goTo for the timer effect below (it changes every render; the effect should not re-run for it).
  const goToRef = useRef(goTo);
  goToRef.current = goTo;

  // One clock per scene; the scene moves on when its time is up.
  useEffect(() => {
    setElapsed(0);
    if (reduce) return;
    const started = Date.now();
    const id = setInterval(() => setElapsed(Date.now() - started), TICK);
    return () => clearInterval(id);
  }, [index, reduce]);

  useEffect(() => {
    const auto = stillMode !== null && !stillMode.reduce && !stillMode.reader;
    if (phase !== 'story') return;
    const n = autoNext(index, elapsed, auto);
    if (n !== null) goToRef.current(n);
  }, [index, elapsed, stillMode, phase]);

  useEffect(() => {
    if (reduce) return;
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 400, useNativeDriver: true }).start();
  }, [index, reduce, fade]);

  const finish = () => void markSeen();
  const next = () => (phase === 'closing' ? finish() : goTo(index + 1));
  const gone = exit.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const lift = exit.interpolate({ inputRange: [0, 1], outputRange: [0, -48] });

  if (phase === 'closing') {
    return (
      <SafeAreaView style={s.screen} testID="story">
        <StatusBar style="light" />
        <Closing reduce={reduce} />
        <View style={s.foot}>
          <Pressable
            onPress={finish}
            accessibilityRole="button"
            testID="story-next"
            style={({ pressed }) => [s.btn, pressed && { opacity: 0.85 }]}
          >
            <Text style={s.btnText}>{t('story.getStarted')}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.screen} testID="story">
      <StatusBar style="light" />
      <Animated.View style={[s.top, { opacity: gone }]}>
        <View
          style={s.dots}
          accessibilityRole="text"
          accessibilityLabel={t('story.sceneOf', { n: index + 1, total: SCENES.length })}
        >
          {SCENES.map((k, i) => (
            <View key={k} style={[s.dot, i === index && s.dotOn]} />
          ))}
        </View>
        {phase === 'story' ? (
          <Pressable
            onPress={leave}
            accessibilityRole="button"
            style={s.skip}
            hitSlop={8}
            testID="story-skip"
          >
            <Text style={s.skipText}>{t('story.skip')}</Text>
          </Pressable>
        ) : null}
      </Animated.View>

      <Animated.View
        style={[
          s.scene,
          {
            opacity: Animated.multiply(fade, gone),
            transform: [
              { translateX: fade.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
              { translateY: lift },
            ],
          },
        ]}
      >
        <View style={s.stage}>
          {scene === 'worry' ? <Worry t={tNow} reduce={reduce} /> : null}
          {scene === 'call' ? <Call t={tNow} reduce={reduce} /> : null}
          {scene === 'know' ? <Know t={tNow} reduce={reduce} /> : null}
        </View>
        <View style={s.copy} accessibilityLiveRegion="polite">
          <Text style={s.title} accessibilityRole="header">
            {t(`story.${scene}.title`)}
            <Text style={{ color: c.hi }}>{t(`story.${scene}.titleHi`)}</Text>
          </Text>
          <Text style={s.sub}>{t(`story.${scene}.sub`)}</Text>
        </View>
      </Animated.View>

      <View style={s.foot}>
        <Pressable
          onPress={next}
          disabled={phase !== 'story'}
          accessibilityRole="button"
          testID="story-next"
          style={({ pressed }) => [s.btn, pressed && { opacity: 0.85 }]}
        >
          <Text style={s.btnText}>{t('story.next')}</Text>
        </Pressable>
        <Animated.Text style={[s.trust, { opacity: gone }]}>{t('story.trust')}</Animated.Text>
      </View>
    </SafeAreaView>
  );
}

/** Fades and slides a child in once `show` turns true. */
function Reveal({
  show,
  reduce,
  from = 8,
  style,
  children,
}: {
  show: boolean;
  reduce: boolean;
  from?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const v = useRef(new Animated.Value(show || reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) return v.setValue(show ? 1 : 0);
    Animated.timing(v, {
      toValue: show ? 1 : 0,
      duration: 420,
      easing: Easing.out(Easing.back(1.4)),
      useNativeDriver: true,
    }).start();
  }, [show, reduce, v]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: v,
          transform: [
            { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) },
          ],
        },
      ]}
      importantForAccessibility={show ? 'auto' : 'no-hide-descendants'}
    >
      {children}
    </Animated.View>
  );
}

function Worry({ t, reduce }: { t: number; reduce: boolean }) {
  const { t: tr } = useTranslation();
  return (
    <View style={{ flex: 1, justifyContent: 'space-between' }}>
      <Reveal
        show={t >= THOUGHT_AT[0]}
        reduce={reduce}
        style={[s.thought, { alignSelf: 'flex-end' }]}
      >
        <Text style={s.thoughtText}>{tr('story.worry.thought1')}</Text>
      </Reveal>
      {/* Founder 2 Dec 2026: no clock; you and Papa, apart, with a "?" between. */}
      <View style={s.apart} accessible accessibilityLabel={tr('story.worry.apartA11y')}>
        <Person label={tr('story.worry.you')} where={tr('story.worry.youWhere')} />
        <View style={s.gap}>
          <View style={s.dotted}>
            {Array.from({ length: 9 }, (_, k) => (
              <View key={k} style={s.dot2} />
            ))}
          </View>
          <Reveal show={t >= APART_Q_AT} reduce={reduce} from={0} style={s.q}>
            <Text style={s.qText}>?</Text>
          </Reveal>
        </View>
        <Person label={tr('story.worry.papa')} where={tr('story.worry.papaWhere')} />
      </View>
      <Reveal
        show={t >= THOUGHT_AT[1]}
        reduce={reduce}
        style={[s.thought, { alignSelf: 'flex-start', maxWidth: '66%' }]}
      >
        <Text style={s.thoughtText}>{tr('story.worry.thought2')}</Text>
      </Reveal>
    </View>
  );
}

/** A round avatar with a simple head-and-shoulders figure, a name and where they are. */
function Person({ label, where }: { label: string; where: string }) {
  return (
    <View style={s.person}>
      <View style={s.avatar}>
        <View style={s.head} />
        <View style={s.shoulders} />
      </View>
      <Text style={s.personName}>{label}</Text>
      <Text style={s.personWhere}>{where}</Text>
    </View>
  );
}

function Call({ t, reduce }: { t: number; reduce: boolean }) {
  const { t: tr } = useTranslation();
  const display = callDisplay(t);

  return (
    <View style={{ flex: 1 }} accessible accessibilityLabel={tr('story.call.a11y')}>
      <Text style={s.whose}>{tr('story.call.whose')}</Text>
      <View style={s.handsetWrap}>
        {/* No decorative motion (founder): no wiggle, no sound waves. */}
        <View style={s.handset}>
          <View style={s.disp}>
            <Text style={s.dispText}>
              {display.state === 'calling'
                ? `📞 ${tr('story.call.calling')}`
                : tr('story.call.onCall', { time: display.time })}
            </Text>
          </View>
          <View style={s.keys}>
            {[0, 1, 2, 3, 4, 5].map((k) => (
              <View key={k} style={s.key} />
            ))}
          </View>
        </View>
      </View>
      <View style={{ gap: space.md }}>
        <Voice
          who={tr('story.call.tasalli')}
          text={tr('story.call.say')}
          meaning={tr('story.call.sayMeaning')}
          line={CALL.tasalli}
          t={t}
          reduce={reduce}
        />
        <Voice
          who={tr('story.call.papa')}
          text={tr('story.call.reply')}
          meaning={tr('story.call.replyMeaning')}
          line={CALL.reply}
          t={t}
          reduce={reduce}
          them
        />
      </View>
    </View>
  );
}

function Voice({
  who,
  text,
  meaning,
  line,
  t,
  reduce,
  them,
}: {
  who: string;
  text: string;
  meaning: string;
  line: { start: number; dur: number };
  t: number;
  reduce: boolean;
  them?: boolean;
}) {
  const { t: tr } = useTranslation();
  const words = captionWords(text);
  const said = wordsSaid(words.length, line, t);
  const state = speaking(line, t);
  const align = them ? 'flex-end' : 'flex-start';
  return (
    <View style={{ alignItems: align, gap: space.xs }}>
      <View style={[s.spk, them && { flexDirection: 'row-reverse' }]}>
        <Text style={s.spkText}>{who}</Text>
      </View>
      <View style={[s.cap, { justifyContent: align }]}>
        {words.map((w, k) => {
          const style = { opacity: k < said ? 1 : 0.18 };
          // Founder 2 Dec 2026: an example name, highlighted, instead of a dashed blank.
          return w.startsWith(BLANK) ? (
            <View key={k} style={[s.name, style]}>
              <Text style={s.nameText}>{tr('story.call.exampleName')}</Text>
            </View>
          ) : (
            <Text key={k} style={[s.capText, style]}>
              {w}
            </Text>
          );
        })}
      </View>
      {meaning ? (
        <Text
          style={[
            s.meaning,
            { opacity: state === 'done' ? 1 : 0, textAlign: them ? 'right' : 'left' },
          ]}
        >
          {meaning}
        </Text>
      ) : null}
    </View>
  );
}

function Know({ t, reduce }: { t: number; reduce: boolean }) {
  const { t: tr } = useTranslation();
  const askMeaning = tr('story.know.askMeaning');
  const noMeaning = tr('story.know.noMeaning');
  return (
    <View style={s.knowWrap}>
      <View style={s.knowRow} accessible accessibilityLabel={tr('story.know.a11y')}>
        <View style={s.phoneCol}>
          <Text style={s.whose}>{tr('story.know.papaPhone')}</Text>
          <View style={s.phone}>
            <Reveal show={t >= KNOW.ask} reduce={reduce} style={s.bubble}>
              <Text style={s.bubbleWho}>{tr('story.call.tasalli')}</Text>
              <Text style={s.bubbleText}>{tr('story.know.ask')}</Text>
              {askMeaning ? <Text style={s.bubbleMeaning}>{askMeaning}</Text> : null}
            </Reveal>
            <Reveal show={t >= KNOW.no} reduce={reduce} style={[s.bubble, s.bubbleNo]}>
              <Text style={[s.bubbleWho, { color: c.onHi }]}>{tr('story.call.papa')}</Text>
              <Text style={[s.bubbleText, { color: c.onHi }]}>{tr('story.know.no')}</Text>
              {noMeaning ? (
                <Text style={[s.bubbleMeaning, { color: c.onHi }]}>{noMeaning}</Text>
              ) : null}
            </Reveal>
          </View>
        </View>
        <Send t={t} reduce={reduce} />
        <View style={s.phoneCol}>
          <Text style={s.whose}>{tr('story.know.yourPhone')}</Text>
          <View style={s.phone}>
            <Text style={s.lockTime}>{tr('story.know.time')}</Text>
            <Reveal show={t >= KNOW.notify} reduce={reduce} from={-20} style={s.push}>
              <View style={s.pushHead}>
                <View style={s.ic}>
                  <Text style={s.icText}>!</Text>
                </View>
                <Text style={s.pushApp}>{tr('story.know.app')}</Text>
              </View>
              <Text style={s.pushTitle}>{tr('story.know.missed')}</Text>
              <Text style={s.pushSub}>{tr('story.know.missedSub')}</Text>
              <Pulse on={t >= KNOW.pulse} reduce={reduce}>
                <View style={s.callBtn}>
                  <Text style={s.callBtnText}>{tr('story.know.callPapa')}</Text>
                </View>
              </Pulse>
            </Reveal>
          </View>
        </View>
      </View>
    </View>
  );
}

/** The arrow between the two phones: a dot carries the news from Papa's phone to yours. */
function Send({ t, reduce }: { t: number; reduce: boolean }) {
  const v = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  const go = t >= KNOW.send;
  useEffect(() => {
    if (reduce || !go) return;
    Animated.timing(v, {
      toValue: 1,
      duration: KNOW.sendDur,
      easing: Easing.inOut(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [go, reduce, v]);
  return (
    <View style={s.send}>
      <View style={s.sendLine} />
      <Text style={s.sendHead}>›</Text>
      <Animated.View
        style={[
          s.sendDot,
          {
            opacity: reduce
              ? 0
              : v.interpolate({ inputRange: [0, 0.1, 0.9, 1], outputRange: [0, 1, 1, 0] }),
            transform: [
              { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [-10, 10] }) },
            ],
          },
        ]}
      />
    </View>
  );
}

/** One soft pulse, once: shows the button can be tapped. */
function Pulse({
  on,
  reduce,
  children,
}: {
  on: boolean;
  reduce: boolean;
  children: React.ReactNode;
}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce || !on) return;
    Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 260, useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, duration: 320, useNativeDriver: true }),
    ]).start();
  }, [on, reduce, v]);
  return (
    <Animated.View
      style={{
        transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

/** Closing screen: settles in after the story clears away, one line at a time. */
function Closing({ reduce }: { reduce: boolean }) {
  const { t } = useTranslation();
  const v = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) return;
    Animated.timing(v, {
      toValue: 1,
      duration: 900,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [reduce, v]);
  const lines = [
    { key: 'brand', node: <Text style={s.brand}>{t('story.closing.brand')}</Text> },
    { key: 'tag', node: <Text style={s.tagline}>{t('story.closing.tagline')}</Text> },
    ...(['point1', 'point2'] as const).map((k) => ({
      key: k,
      node: (
        <View style={s.point}>
          <View style={s.tick}>
            <Text style={s.tickText}>✓</Text>
          </View>
          <Text style={s.pointText}>{t(`story.closing.${k}`)}</Text>
        </View>
      ),
    })),
  ];
  return (
    <View style={s.closing}>
      {lines.map((l, i) => {
        const a = i * 0.12;
        const part = v.interpolate({ inputRange: [0, a, a + 0.45, 1], outputRange: [0, 0, 1, 1] });
        return (
          <Animated.View
            key={l.key}
            style={[
              i === 2 && { marginTop: space.lg },
              {
                opacity: part,
                transform: [
                  { translateY: part.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) },
                ],
              },
            ]}
          >
            {l.node}
          </Animated.View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.ground },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: space.lg,
    minHeight: touch,
  },
  dots: { flex: 1, flexDirection: 'row', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.3)' },
  dotOn: { width: 20, backgroundColor: c.hi },
  skip: { minHeight: touch, minWidth: touch, justifyContent: 'center', alignItems: 'flex-end' },
  skipText: { color: c.soft, fontSize: 15, fontWeight: '500' },
  scene: { flex: 1, paddingHorizontal: 22, paddingTop: space.sm, gap: space.md },
  stage: { flex: 1, minHeight: 0 },
  copy: { gap: 6 },
  title: { color: c.ink, fontSize: 28, lineHeight: 33, fontWeight: '700' },
  sub: { color: c.soft, fontSize: 15, lineHeight: 21 },
  foot: { paddingHorizontal: 22, paddingTop: space.lg, paddingBottom: space.xl, gap: space.sm },
  btn: {
    backgroundColor: c.hi,
    borderRadius: radius.lg,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { color: c.onHi, fontSize: 17, fontWeight: '600' },
  trust: { color: c.soft, fontSize: 12, textAlign: 'center' },
  // worry
  thought: {
    maxWidth: '72%',
    backgroundColor: c.card,
    borderRadius: 18,
    paddingVertical: 12,
    paddingHorizontal: 14,
    elevation: 6,
  },
  thoughtText: { color: c.cardInk, fontSize: 16, lineHeight: 22 },
  apart: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center' },
  person: { alignItems: 'center', width: 104, gap: 2 },
  avatar: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: c.avatar,
    borderWidth: 2,
    borderColor: c.line,
    alignItems: 'center',
    justifyContent: 'flex-end',
    overflow: 'hidden',
    marginBottom: space.sm,
  },
  head: { width: 26, height: 26, borderRadius: 13, backgroundColor: c.soft, marginBottom: 4 },
  shoulders: {
    width: 50,
    height: 22,
    borderTopLeftRadius: 25,
    borderTopRightRadius: 25,
    backgroundColor: c.soft,
  },
  personName: { color: c.ink, fontSize: 16, fontWeight: '700' },
  personWhere: { color: c.soft, fontSize: 13 },
  gap: { flex: 1, maxWidth: 140, height: 76, alignItems: 'center', justifyContent: 'center' },
  dotted: {
    position: 'absolute',
    left: 4,
    right: 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  dot2: { width: 4, height: 4, borderRadius: 2, backgroundColor: c.soft, opacity: 0.5 },
  q: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: c.hi,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qText: { color: c.onHi, fontSize: 18, fontWeight: '800' },
  // call
  whose: { color: c.soft, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase' },
  handsetWrap: { alignItems: 'center', justifyContent: 'center', height: 150 },
  handset: {
    width: 116,
    backgroundColor: c.handset,
    borderRadius: 20,
    paddingVertical: 11,
    paddingHorizontal: 9,
    gap: 7,
    alignItems: 'center',
    elevation: 8,
  },
  disp: {
    width: '100%',
    backgroundColor: c.display,
    borderRadius: 8,
    paddingVertical: 7,
    paddingHorizontal: 4,
  },
  dispText: {
    color: c.displayInk,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  keys: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    width: '100%',
    justifyContent: 'space-between',
  },
  key: { width: '30%', height: 10, borderRadius: 5, backgroundColor: c.key },
  wave: {
    position: 'absolute',
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 2,
    borderColor: c.hi,
  },
  spk: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  spkText: {
    color: c.soft,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  bars: { flexDirection: 'row', alignItems: 'center', gap: 2, height: 14 },
  bar: { width: 3, height: 4, borderRadius: 2, backgroundColor: c.hi },
  cap: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 5, rowGap: 2, alignItems: 'center' },
  capText: { color: c.ink, fontSize: 17, lineHeight: 26, fontWeight: '500' },
  name: { backgroundColor: c.hi, borderRadius: 6, paddingHorizontal: 6 },
  nameText: { color: c.onHi, fontSize: 17, lineHeight: 26, fontWeight: '600' },
  meaning: { color: c.soft, fontSize: 13 },
  // know
  knowWrap: { flex: 1, justifyContent: 'center' },
  knowRow: { height: 300, flexDirection: 'row', alignItems: 'stretch', gap: 6 },
  phoneCol: { flex: 1, gap: space.sm },
  phone: {
    flex: 1,
    backgroundColor: c.handset,
    borderRadius: 22,
    padding: 10,
    gap: space.sm,
    elevation: 8,
  },
  bubble: {
    alignSelf: 'flex-start',
    maxWidth: '92%',
    backgroundColor: c.display,
    borderRadius: 14,
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  bubbleNo: { alignSelf: 'flex-end', backgroundColor: c.hi },
  bubbleWho: { color: c.displayInk, fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  bubbleText: { color: c.displayInk, fontSize: 15, lineHeight: 22, fontWeight: '600' },
  bubbleMeaning: { color: c.displayInk, fontSize: 11, lineHeight: 15, opacity: 0.8 },
  send: { width: 22, alignItems: 'center', justifyContent: 'center' },
  sendLine: { position: 'absolute', width: 18, height: 2, backgroundColor: c.line },
  sendHead: { position: 'absolute', right: 0, color: c.soft, fontSize: 18, marginTop: -2 },
  sendDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: c.hi },
  lockTime: {
    color: c.soft,
    fontSize: 30,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: space.sm,
    fontVariant: ['tabular-nums'],
  },
  push: {
    backgroundColor: c.card,
    borderRadius: 14,
    padding: 9,
    gap: 3,
    elevation: 6,
  },
  pushHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ic: {
    width: 18,
    height: 18,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFECD6',
  },
  icText: { color: '#A35A00', fontSize: 11, fontWeight: '800' },
  pushApp: { color: c.cardMuted, fontSize: 11, fontWeight: '600' },
  pushTitle: { color: c.cardInk, fontSize: 13, lineHeight: 17, fontWeight: '700' },
  pushSub: { color: c.cardMuted, fontSize: 11, lineHeight: 15 },
  callBtn: {
    marginTop: 4,
    backgroundColor: c.ground,
    borderRadius: 10,
    paddingVertical: 6,
    alignItems: 'center',
  },
  callBtnText: { color: c.ink, fontSize: 12, fontWeight: '700' },
  // closing
  closing: { flex: 1, justifyContent: 'center', paddingHorizontal: 22, gap: space.md },
  brand: { color: c.hi, fontSize: 40, lineHeight: 46, fontWeight: '800' },
  tagline: { color: c.ink, fontSize: 22, lineHeight: 30, fontWeight: '600' },
  point: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  tick: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: c.picked,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tickText: { color: c.hi, fontSize: 14, fontWeight: '800' },
  pointText: { flex: 1, color: c.soft, fontSize: 16, lineHeight: 22 },
});
