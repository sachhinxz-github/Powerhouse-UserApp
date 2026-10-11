import { useEffect, useState } from 'react';
import { imageSource, type ImageRef } from '@/constants/venue';
import { StyleSheet, View, useWindowDimensions, Platform } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  interpolate,
} from 'react-native-reanimated';
import { useVideoPlayer, VideoView } from 'expo-video';

import { Colors, themed } from '@/constants/theme';

const AnimatedImage = Animated.createAnimatedComponent(Image);

type CinematicBackgroundProps = {
  /** `require(...)` result or a remote URL. Null falls back to animated stills. */
  video?: number | string | null;
  /** Stills cross-faded with a slow pan/zoom when there is no video. */
  images: ImageRef[];
  /** Seconds each still is held before cross-fading. */
  holdSeconds?: number;
  /** 0-1. How heavily the content scrim darkens the backdrop. */
  scrim?: number;
};

/**
 * Full-bleed moving backdrop.
 *
 * Plays a muted looping video when one is supplied. Otherwise it runs a Ken
 * Burns treatment over still photographs - a slow zoom and drift, cross-fading
 * between frames - which reads as footage without shipping a video file.
 *
 * Either way a gradient scrim sits on top so foreground text stays legible
 * regardless of what the imagery is doing underneath.
 */
export function CinematicBackground({
  video = null,
  images,
  holdSeconds = 7,
  scrim = 0.72,
}: CinematicBackgroundProps) {
  if (video) {
    return <VideoBackdrop source={video} scrim={scrim} />;
  }
  return <StillsBackdrop images={images} holdSeconds={holdSeconds} scrim={scrim} />;
}

function Scrim({ scrim }: { scrim: number }) {
  return (
    <LinearGradient
      colors={[
        `rgba(21,23,61,${Math.min(scrim + 0.1, 1)})`,
        `rgba(21,23,61,${scrim * 0.75})`,
        `rgba(21,23,61,${Math.min(scrim + 0.2, 1)})`,
      ]}
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
    />
  );
}

function VideoBackdrop({ source, scrim }: { source: number | string; scrim: number }) {
  const player = useVideoPlayer(source, instance => {
    instance.loop = true;
    instance.muted = true; // decorative: never surprise someone with audio
    instance.play();
  });

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <VideoView
        style={StyleSheet.absoluteFill}
        player={player}
        contentFit="cover"
        nativeControls={false}
        // Decorative only - keep it out of fullscreen and PiP affordances.
        fullscreenOptions={{ enable: false }}
        allowsPictureInPicture={false}
      />
      <Scrim scrim={scrim} />
    </View>
  );
}

function StillsBackdrop({
  images,
  holdSeconds,
  scrim,
}: {
  images: ImageRef[];
  holdSeconds: number;
  scrim: number;
}) {
  const { width, height } = useWindowDimensions();
  const [index, setIndex] = useState(0);

  // Drives the pan/zoom. Reanimated keeps this on the UI thread, so it stays
  // smooth while the sign-in form re-renders on every keystroke.
  const progress = useSharedValue(0);
  const fade = useSharedValue(1);

  useEffect(() => {
    progress.value = 0;
    progress.value = withTiming(1, {
      duration: (holdSeconds + 2) * 1000,
      easing: Easing.inOut(Easing.ease),
    });

    // Fade out just before swapping the source, then back in.
    fade.value = withSequence(
      withTiming(1, { duration: 900 }),
      withTiming(1, { duration: (holdSeconds - 1) * 1000 }),
      withTiming(0.25, { duration: 900 }),
    );

    const timer = setTimeout(() => {
      setIndex(current => (current + 1) % images.length);
    }, holdSeconds * 1000);

    return () => clearTimeout(timer);
  }, [index, images.length, holdSeconds, progress, fade]);

  // Alternate the drift direction so consecutive frames do not feel identical.
  const direction = index % 2 === 0 ? 1 : -1;

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: fade.value,
    transform: [
      { scale: interpolate(progress.value, [0, 1], [1.08, 1.22]) },
      { translateX: interpolate(progress.value, [0, 1], [0, 18 * direction]) },
      { translateY: interpolate(progress.value, [0, 1], [0, -14]) },
    ],
  }));

  return (
    <View style={[StyleSheet.absoluteFill, styles.base]} pointerEvents="none">
      <AnimatedImage
        source={imageSource(images[index])}
        style={[{ width, height }, animatedStyle]}
        contentFit="cover"
        transition={600}
        cachePolicy="memory-disk"
        // Decorative: screen readers should skip it entirely.
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      <Scrim scrim={scrim} />
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  base: {
    backgroundColor: Colors.primary,
    overflow: 'hidden',
    // Web lays the absolute-fill image out differently without this.
    ...Platform.select({ web: { alignItems: 'center', justifyContent: 'center' } }),
  },
}));
