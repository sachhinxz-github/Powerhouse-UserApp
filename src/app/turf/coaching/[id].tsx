import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { ContactButtons } from '@/components/turf/turf-sections';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { TextField } from '@/components/ui/text-field';
import { formatInr } from '@/constants/membership';
import { Colors, Layout, Spacing, themed } from '@/constants/theme';
import { imageSource } from '@/constants/venue';
import {
  requestCoaching,
  subscribeToMyEnrolments,
  validateEnrolment,
  type CoachingEnrolment,
  type EnrolmentDraft,
  type EnrolmentStatus,
} from '@/services/turf';
import { useTurfStore } from '@/store/turfStore';
import { useUserStore } from '@/store/userStore';

const STATUS: Record<EnrolmentStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: 'Waiting for approval', tone: 'warning' },
  approved: { label: 'Approved', tone: 'success' },
  rejected: { label: 'Not approved', tone: 'danger' },
};

export default function CoachingProgramScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const program = useTurfStore(s => s.programs.find(p => p.id === id));
  const loaded = useTurfStore(s => s.loaded);
  const user = useUserStore(s => s.user);
  const [mine, setMine] = useState<CoachingEnrolment[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [draft, setDraft] = useState<EnrolmentDraft>({
    studentName: '',
    studentAge: '',
    guardianName: user?.name ?? '',
    phone: user?.phone ?? '',
    note: '',
  });
  const [errors, setErrors] = useState<string[]>([]);
  const [sending, setSending] = useState(false);

  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    return subscribeToMyEnrolments(userId, setMine, error => console.warn('Could not load your sign-ups', error));
  }, [userId]);

  if (!program) {
    return (
      <Screen>
        <ScreenHeader title="Coaching" />
        {loaded ? <EmptyState icon="whistle-outline" title="Program not available" message="It may have ended or been removed." /> : null}
      </Screen>
    );
  }

  const forThis = mine.filter(e => e.programId === program.id);
  const set = (key: keyof EnrolmentDraft) => (value: string) => setDraft(d => ({ ...d, [key]: value }));

  const submit = async () => {
    const problems = validateEnrolment(draft);
    setErrors(problems);
    if (problems.length || !userId) return;
    setSending(true);
    try {
      await requestCoaching(userId, program, draft);
      setShowForm(false);
      setDraft(d => ({ ...d, studentName: '', studentAge: '', note: '' }));
    } catch (error) {
      console.warn('Coaching sign-up failed', error);
      setErrors(['Could not send the registration. Check your connection and try again.']);
    } finally {
      setSending(false);
    }
  };

  const facts = [
    program.sessionsPerWeek ? { icon: 'calendar-week' as const, text: `${program.sessionsPerWeek} sessions a week` } : null,
    program.sessionMinutes ? { icon: 'timer-outline' as const, text: `${program.sessionMinutes} min per session` } : null,
    program.ageGroup ? { icon: 'account-child-outline' as const, text: program.ageGroup } : null,
    program.level ? { icon: 'stairs-up' as const, text: program.level } : null,
    program.sports?.length ? { icon: 'whistle-outline' as const, text: program.sports.join(' & ') } : null,
    program.schedule ? { icon: 'clock-outline' as const, text: program.schedule } : null,
  ].filter(Boolean) as { icon: React.ComponentProps<typeof MaterialCommunityIcons>['name']; text: string }[];

  return (
    <Screen>
      <ScreenHeader title={program.name} />
      <View style={{ gap: Spacing.lg }}>
        {program.imageUrl ? <Image source={imageSource(program.imageUrl)} style={styles.image} contentFit="cover" /> : null}

        <View style={{ gap: 4 }}>
          {program.tagline ? <ThemedText type="defaultSemiBold" style={styles.muted}>{program.tagline}</ThemedText> : null}
          {typeof program.monthlyFee === 'number' ? (
            <ThemedText type="title" style={{ color: Colors.accent }}>
              {formatInr(program.monthlyFee)}
              <ThemedText type="body" style={styles.muted}> / month</ThemedText>
            </ThemedText>
          ) : null}
        </View>

        {facts.length ? (
          <Card style={{ gap: Spacing.md }}>
            {facts.map(f => (
              <View key={f.text} style={styles.fact}>
                <MaterialCommunityIcons name={f.icon} size={20} color={Colors.accent} />
                <ThemedText type="body" style={{ flex: 1 }}>{f.text}</ThemedText>
              </View>
            ))}
          </Card>
        ) : null}

        {program.description ? <ThemedText type="body">{program.description}</ThemedText> : null}

        {program.highlights?.length ? (
          <View style={{ gap: 6 }}>
            {program.highlights.map(h => (
              <View key={h} style={styles.fact}>
                <MaterialCommunityIcons name="check-decagram" size={18} color={Colors.accent} />
                <ThemedText type="body" style={{ flex: 1 }}>{h}</ThemedText>
              </View>
            ))}
          </View>
        ) : null}

        {program.coachName ? (
          <Card style={styles.coach}>
            {program.coachPhotoUrl ? <Image source={imageSource(program.coachPhotoUrl)} style={styles.coachPhoto} contentFit="cover" /> : (
              <View style={[styles.coachPhoto, styles.coachFallback]}>
                <MaterialCommunityIcons name="account-tie" size={26} color={Colors.accent} />
              </View>
            )}
            <View>
              <ThemedText type="label" style={styles.muted}>COACH</ThemedText>
              <ThemedText type="heading3">{program.coachName}</ThemedText>
            </View>
          </Card>
        ) : null}

        {forThis.length ? (
          <View style={{ gap: Spacing.sm }}>
            <ThemedText type="subtitle">Your registrations</ThemedText>
            {forThis.map(e => (
              <Card key={e.id} style={styles.enrolment}>
                <View style={{ flex: 1 }}>
                  <ThemedText type="heading3">{e.studentName}</ThemedText>
                  <ThemedText type="small" style={styles.muted}>Age {e.studentAge}</ThemedText>
                </View>
                <Badge label={STATUS[e.status]?.label ?? e.status} tone={STATUS[e.status]?.tone ?? 'neutral'} />
              </Card>
            ))}
          </View>
        ) : null}

        {program.registrationOpen === false ? (
          <Card>
            <ThemedText type="heading3">Registrations are closed</ThemedText>
            <ThemedText type="body" style={styles.muted}>Contact us to join the waiting list.</ThemedText>
          </Card>
        ) : showForm ? (
          <Card style={{ gap: Spacing.sm }}>
            <ThemedText type="subtitle">Register a student</ThemedText>
            <TextField label="Student name" value={draft.studentName} onChangeText={set('studentName')} maxLength={60} />
            <TextField label="Age" value={draft.studentAge} onChangeText={set('studentAge')} keyboardType="number-pad" maxLength={2} />
            <TextField label="Parent / guardian" value={draft.guardianName} onChangeText={set('guardianName')} maxLength={60} />
            <TextField label="Phone" value={draft.phone} onChangeText={set('phone')} keyboardType="phone-pad" maxLength={16} />
            <TextField label="Anything we should know? (optional)" value={draft.note} onChangeText={set('note')} maxLength={200} />
            {errors.length ? <ThemedText type="small" style={{ color: Colors.expiredRed }}>{errors.join('\n')}</ThemedText> : null}
            <View style={styles.actions}>
              <Button label="Cancel" variant="ghost" onPress={() => setShowForm(false)} />
              <Button label="Send registration" icon="send" loading={sending} onPress={submit} />
            </View>
            <ThemedText type="caption" style={styles.muted}>The team will confirm the batch timing and fee payment with you.</ThemedText>
          </Card>
        ) : (
          <Button label={forThis.length ? 'Register another student' : 'Register now'} icon="account-plus-outline" fullWidth onPress={() => setShowForm(true)} />
        )}

        <ContactButtons message={`Hi, I'd like to know more about ${program.name}.`} />
      </View>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  muted: { color: Colors.textMuted },
  image: { width: '100%', height: 200, borderRadius: Layout.radius.xl },
  fact: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  coach: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  coachPhoto: { width: 52, height: 52, borderRadius: 26 },
  coachFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.accentSoft },
  enrolment: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, flexWrap: 'wrap' },
}));
