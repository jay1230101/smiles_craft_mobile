import { Ionicons } from '@expo/vector-icons';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as FileSystem from 'expo-file-system/legacy';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { API_BASE_URL } from '@/api/client';
import { endpoints } from '@/api/endpoints';
import { tokenStorage } from '@/api/storage';
import { ms, s } from '@/lib/responsive';
import { colors, spacing, typography } from '@/theme';

// Plays one inbound WhatsApp voice note. The audio is served by the clinic's
// token-protected /chat_audio/<id> endpoint as WhatsApp's OGG/Opus, so — exactly
// like the web chat — we download the bytes WITH the Bearer header to a local
// cache file first (a player pointed at a bare URL can't attach the header),
// then play that local file. The file is fetched once per chat id and reused.
//
// Platform note: Android decodes OGG/Opus natively; iOS may not, so iOS
// playback must be verified on a real build (Expo Go can mask native audio
// behavior). If iOS can't decode it, the fallback is a server-side transcode.
export function VoiceMessage({ chatId }: { chatId: number }) {
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const [downloadedUri, setDownloadedUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    // Let the note play even when the iOS ringer switch is on silent.
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  }, []);

  const handlePress = async () => {
    setError(false);

    // Already downloaded → just toggle play / pause (restart if it finished).
    if (downloadedUri) {
      if (status.playing) {
        player.pause();
      } else {
        if (status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration)) {
          player.seekTo(0);
        }
        player.play();
      }
      return;
    }

    try {
      setLoading(true);
      const cacheDir = FileSystem.cacheDirectory;
      if (!cacheDir) throw new Error('No cache directory available');
      const target = `${cacheDir}chat_audio_${chatId}.ogg`;

      const info = await FileSystem.getInfoAsync(target);
      if (!info.exists) {
        const token = await tokenStorage.get();
        const res = await FileSystem.downloadAsync(
          `${API_BASE_URL}${endpoints.chats.audio(chatId)}`,
          target,
          token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
        );
        if (res.status !== 200) throw new Error('Could not load voice message');
      }

      player.replace({ uri: target });
      player.play();
      setDownloadedUri(target);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  const iconName: keyof typeof Ionicons.glyphMap = error
    ? 'refresh'
    : status.playing
      ? 'pause'
      : 'play';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={status.playing ? 'Pause voice message' : 'Play voice message'}
      onPress={handlePress}
      style={({ pressed }) => [styles.wrap, pressed && styles.pressed]}>
      <View style={styles.iconCircle}>
        {loading ? (
          <ActivityIndicator size="small" color={colors.primary[500]} />
        ) : (
          <Ionicons name={iconName} size={ms(16)} color={colors.primary[500]} />
        )}
      </View>
      <View style={styles.meta}>
        <Ionicons name="mic-outline" size={ms(14)} color={colors.text.secondary} />
        <Text style={styles.label}>{error ? 'Tap to retry' : 'Voice message'}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  pressed: {
    opacity: 0.6,
  },
  iconCircle: {
    width: s(32),
    height: s(32),
    borderRadius: s(16),
    backgroundColor: colors.primary[0],
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  label: {
    ...typography.body.medium,
    color: colors.text.secondary,
  },
});
