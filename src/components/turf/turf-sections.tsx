import React, { useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter, type Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';

import { ThemedText } from '@/components/themed-text';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatInr } from '@/constants/membership';
import { Colors, Elevation, Layout, Spacing, themed } from '@/constants/theme';
import { imageSource } from '@/constants/venue';
import {
  dayKeyOf,
  formatTime,
  inDateWindow,
  openStatus,
  telUrl,
  weekdayOf,
  whatsappUrl,
  WEEKDAYS,
  type CoachingProgram,
  type CtaAction,
  type TurfSection,
} from '@/services/turf';
import { useTurfStore } from '@/store/turfStore';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

/** Icons come from the database as MaterialCommunityIcons names; unknown ones fall back. */
export const iconOf = (name: string | undefined, fallback: IconName = 'star-four-points-outline'): IconName =>
  name && name in MaterialCommunityIcons.glyphMap ? (name as IconName) : fallback;

const open = (url: string) => Linking.openURL(url).catch(error => console.warn('Could not open link', error));

/** What a staff-configured button does. */
export function useTurfCta() {
  const router = useRouter();
  const profile = useTurfStore(s => s.profile);
  return (action?: CtaAction) => {
    switch (action?.kind ?? 'book') {
      case 'book':
        return router.push('/turf/book' as Href);
      case 'coaching':
        return router.push((action?.target ? `/turf/coaching/${action.target}` : '/turf/coaching') as Href);
      case 'call':
        return profile?.phone ? open(telUrl(profile.phone)) : undefined;
      case 'whatsapp':
        return profile?.whatsapp ? open(whatsappUrl(profile.whatsapp, `Hi ${profile.name}`)) : undefined;
      case 'directions':
        return profile?.mapsUrl ? open(profile.mapsUrl) : undefined;
      case 'url':
        return action?.target?.startsWith('https://') ? WebBrowser.openBrowserAsync(action.target) : undefined;
    }
  };
}

const DAY_LABEL: Record<(typeof WEEKDAYS)[number], string> = {
  mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday',
};

function SectionTitle({ section, fallback }: { section: TurfSection; fallback: string }) {
  return (
    <View style={styles.sectionHead}>
      <ThemedText type="subtitle">{section.title || fallback}</ThemedText>
      {section.subtitle ? <ThemedText type="small" style={styles.muted}>{section.subtitle}</ThemedText> : null}
    </View>
  );
}

/** Call / WhatsApp / Directions, each shown only when staff entered it. */
export function ContactButtons({ message }: { message?: string }) {
  const profile = useTurfStore(s => s.profile);
  if (!profile) return null;
  return (
    <View style={styles.contactRow}>
      {profile.phone ? <Button label="Call" icon="phone-outline" size="sm" variant="secondary" onPress={() => open(telUrl(profile.phone!))} /> : null}
      {profile.whatsapp ? (
        <Button label="WhatsApp" icon="whatsapp" size="sm" variant="secondary" onPress={() => open(whatsappUrl(profile.whatsapp!, message ?? `Hi ${profile.name}`))} />
      ) : null}
      {profile.mapsUrl ? <Button label="Directions" icon="map-marker-outline" size="sm" variant="secondary" onPress={() => open(profile.mapsUrl!)} /> : null}
    </View>
  );
}

function Hero() {
  const profile = useTurfStore(s => s.profile)!;
  const hours = useTurfStore(s => s.hours);
  const status = openStatus(hours);
  const body = (
    <>
      <View style={styles.heroTop}>
        {profile.logoUrl ? <Image source={imageSource(profile.logoUrl)} style={styles.logo} contentFit="cover" /> : null}
        {status ? (
          <View style={[styles.statusPill, { backgroundColor: status.open ? 'rgba(34,197,94,0.9)' : 'rgba(0,0,0,0.45)' }]}>
            <ThemedText type="smallBold" style={styles.onImage}>{status.label}</ThemedText>
          </View>
        ) : null}
      </View>
      <View style={{ gap: 2 }}>
        <ThemedText type="title" style={styles.onImage}>{profile.name}</ThemedText>
        {profile.subtitle ? <ThemedText type="defaultSemiBold" style={styles.onImageSoft}>{profile.subtitle}</ThemedText> : null}
        {profile.address ? (
          <ThemedText type="small" style={styles.onImageSoft} numberOfLines={2}>
            {profile.address}
          </ThemedText>
        ) : null}
      </View>
    </>
  );
  return (
    <View style={{ gap: Spacing.md }}>
      <View style={[styles.hero, Elevation.lg]}>
        {profile.coverUrl ? <Image source={imageSource(profile.coverUrl)} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} /> : null}
        <LinearGradient
          colors={profile.coverUrl ? ['rgba(21,23,61,0.15)', 'rgba(21,23,61,0.9)'] : ['#15173D', '#2A2D6B']}
          style={[StyleSheet.absoluteFill, styles.heroInner]}
        >
          {body}
        </LinearGradient>
      </View>
      {profile.description ? <ThemedText type="body" style={styles.muted}>{profile.description}</ThemedText> : null}
      <ContactButtons />
    </View>
  );
}

function Banners() {
  const banners = useTurfStore(s => s.banners);
  const cta = useTurfCta();
  const { width } = useWindowDimensions();
  const today = dayKeyOf(new Date());
  const live = banners.filter(b => inDateWindow(b, today));
  const cardWidth = Math.min(width - Spacing.lg * 2, 560) - (live.length > 1 ? 24 : 0);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={cardWidth + Spacing.md} decelerationRate="fast" contentContainerStyle={{ gap: Spacing.md }}>
      {live.map(b => (
        <Pressable key={b.id} onPress={() => cta(b.ctaAction)} accessibilityRole="button" style={[styles.banner, { width: cardWidth }, Elevation.md]}>
          {b.imageUrl ? <Image source={imageSource(b.imageUrl)} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
          <LinearGradient colors={b.imageUrl ? ['rgba(152,37,152,0.25)', 'rgba(21,23,61,0.92)'] : [Colors.accent, '#B93BB9']} style={[StyleSheet.absoluteFill, styles.bannerInner]}>
            <ThemedText type="heading2" style={styles.onImage}>{b.title}</ThemedText>
            {b.subtitle ? <ThemedText type="small" style={styles.onImageSoft}>{b.subtitle}</ThemedText> : null}
            {b.ctaLabel ? (
              <View style={styles.bannerCta}>
                <ThemedText type="smallBold" style={{ color: '#15173D' }}>{b.ctaLabel}</ThemedText>
                <MaterialCommunityIcons name="arrow-right" size={14} color="#15173D" />
              </View>
            ) : null}
          </LinearGradient>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function Book({ section }: { section: TurfSection }) {
  const sports = useTurfStore(s => s.sports);
  const cta = useTurfCta();
  const router = useRouter();
  return (
    <LinearGradient colors={['#15173D', '#2A2D6B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.bookCard, Elevation.md]}>
      <View style={{ flex: 1, gap: 4 }}>
        <ThemedText type="heading2" style={styles.onImage}>{section.title || 'Book a slot'}</ThemedText>
        {section.subtitle ? <ThemedText type="small" style={styles.onImageSoft}>{section.subtitle}</ThemedText> : null}
        {sports.length ? (
          <View style={styles.sportPills}>
            {sports.map(s => (
              <View key={s.id} style={styles.sportPill}>
                <MaterialCommunityIcons name={iconOf(s.icon, 'whistle')} size={13} color={Colors.onBrand} />
                <ThemedText type="smallBold" style={styles.onImage}>{s.name}</ThemedText>
              </View>
            ))}
          </View>
        ) : null}
      </View>
      <View style={styles.bookActions}>
        <Pressable onPress={() => cta(section.ctaAction ?? { kind: 'book' })} accessibilityRole="button" style={({ pressed }) => [styles.bookCta, pressed && { opacity: 0.8 }]}>
          <MaterialCommunityIcons name="calendar-clock" size={18} color="#15173D" />
          <ThemedText type="smallBold" style={{ color: '#15173D' }}>{section.ctaLabel || 'Book'}</ThemedText>
        </Pressable>
        <Pressable onPress={() => router.push('/turf/bookings' as Href)} accessibilityRole="button" style={({ pressed }) => [styles.bookLink, pressed && { opacity: 0.7 }]}>
          <ThemedText type="smallBold" style={styles.onImage}>My bookings</ThemedText>
          <MaterialCommunityIcons name="chevron-right" size={16} color={Colors.onBrand} />
        </Pressable>
      </View>
    </LinearGradient>
  );
}

export function ProgramCard({ program, onPress }: { program: CoachingProgram; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [pressed && { opacity: 0.85 }]}>
      <Card padded={false} style={styles.programCard}>
        {program.imageUrl ? <Image source={imageSource(program.imageUrl)} style={styles.programImage} contentFit="cover" /> : null}
        <View style={styles.programBody}>
          <ThemedText type="heading3">{program.name}</ThemedText>
          {program.tagline ? <ThemedText type="small" style={styles.muted}>{program.tagline}</ThemedText> : null}
          <View style={styles.badges}>
            {program.sessionsPerWeek ? <Badge label={`${program.sessionsPerWeek} sessions / week`} tone="accent" /> : null}
            {program.level ? <Badge label={program.level} /> : null}
            {program.registrationOpen === false ? <Badge label="Registrations closed" tone="warning" /> : null}
          </View>
          {typeof program.monthlyFee === 'number' ? (
            <ThemedText type="heading2" style={{ color: Colors.accent }}>
              {formatInr(program.monthlyFee)}
              <ThemedText type="small" style={styles.muted}> / month</ThemedText>
            </ThemedText>
          ) : null}
        </View>
      </Card>
    </Pressable>
  );
}

function Coaching({ section }: { section: TurfSection }) {
  const programs = useTurfStore(s => s.programs);
  const router = useRouter();
  return (
    <View style={{ gap: Spacing.md }}>
      <SectionTitle section={section} fallback="Coaching" />
      {programs.map(p => (
        <ProgramCard key={p.id} program={p} onPress={() => router.push(`/turf/coaching/${p.id}` as Href)} />
      ))}
    </View>
  );
}

function Sports({ section }: { section: TurfSection }) {
  const sports = useTurfStore(s => s.sports);
  return (
    <View style={{ gap: Spacing.md }}>
      <SectionTitle section={section} fallback="Sports" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.md }}>
        {sports.map(s => (
          <Card key={s.id} padded={false} style={styles.sportCard}>
            {s.imageUrl ? (
              <Image source={imageSource(s.imageUrl)} style={styles.sportImage} contentFit="cover" />
            ) : (
              <View style={[styles.sportImage, styles.iconFill]}>
                <MaterialCommunityIcons name={iconOf(s.icon, 'whistle')} size={36} color={Colors.accent} />
              </View>
            )}
            <View style={{ padding: Spacing.md, gap: 2 }}>
              <View style={styles.inline}>
                <MaterialCommunityIcons name={iconOf(s.icon, 'whistle')} size={16} color={Colors.accent} />
                <ThemedText type="heading3">{s.name}</ThemedText>
              </View>
              {s.description ? <ThemedText type="small" style={styles.muted} numberOfLines={3}>{s.description}</ThemedText> : null}
            </View>
          </Card>
        ))}
      </ScrollView>
    </View>
  );
}

function Offers({ section }: { section: TurfSection }) {
  const offers = useTurfStore(s => s.offers);
  const today = dayKeyOf(new Date());
  return (
    <View style={{ gap: Spacing.md }}>
      <SectionTitle section={section} fallback="Offers" />
      {offers
        .filter(o => inDateWindow(o, today))
        .map(o => (
          <Card key={o.id} style={styles.offer}>
            <View style={styles.offerIcon}>
              <MaterialCommunityIcons name="tag-heart-outline" size={22} color={Colors.accent} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <View style={styles.inline}>
                <ThemedText type="heading3" style={{ flexShrink: 1 }}>{o.title}</ThemedText>
                {o.badge ? <Badge label={o.badge} tone="accent" /> : null}
              </View>
              {o.description ? <ThemedText type="small" style={styles.muted}>{o.description}</ThemedText> : null}
              {o.endDate ? <ThemedText type="caption" style={styles.muted}>Valid until {o.endDate}</ThemedText> : null}
            </View>
          </Card>
        ))}
    </View>
  );
}

function Facilities({ section }: { section: TurfSection }) {
  const facilities = useTurfStore(s => s.facilities);
  return (
    <View style={{ gap: Spacing.md }}>
      <SectionTitle section={section} fallback="Facilities" />
      <View style={styles.grid}>
        {facilities.map(f => (
          <View key={f.id} style={styles.facility}>
            <View style={styles.facilityIcon}>
              <MaterialCommunityIcons name={iconOf(f.icon, 'check-circle-outline')} size={22} color={Colors.accent} />
            </View>
            <ThemedText type="smallBold" style={{ textAlign: 'center' }}>{f.name}</ThemedText>
            {f.description ? <ThemedText type="caption" style={[styles.muted, { textAlign: 'center' }]} numberOfLines={2}>{f.description}</ThemedText> : null}
          </View>
        ))}
      </View>
    </View>
  );
}

function Gallery({ section }: { section: TurfSection }) {
  const gallery = useTurfStore(s => s.gallery);
  const [viewing, setViewing] = useState<number | null>(null);
  const { width, height } = useWindowDimensions();
  const photo = viewing === null ? null : gallery[viewing];
  return (
    <View style={{ gap: Spacing.md }}>
      <SectionTitle section={section} fallback="Gallery" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm }}>
        {gallery.map((p, i) => (
          <Pressable key={p.id} onPress={() => setViewing(i)} accessibilityRole="imagebutton" accessibilityLabel={p.caption || 'Photo'}>
            <Image source={imageSource(p.imageUrl)} style={styles.thumb} contentFit="cover" transition={150} />
          </Pressable>
        ))}
      </ScrollView>
      <Modal visible={!!photo} transparent animationType="fade" onRequestClose={() => setViewing(null)}>
        <Pressable style={styles.viewer} onPress={() => setViewing(null)} accessibilityLabel="Close photo">
          {photo ? (
            <>
              <Image source={imageSource(photo.imageUrl)} style={{ width, height: height * 0.7 }} contentFit="contain" />
              {photo.caption ? <ThemedText type="defaultSemiBold" style={[styles.onImage, { textAlign: 'center' }]}>{photo.caption}</ThemedText> : null}
              <View style={styles.viewerNav}>
                <Button label="Previous" size="sm" variant="secondary" disabled={viewing === 0} onPress={() => setViewing(v => Math.max(0, (v ?? 0) - 1))} />
                <Button label="Next" size="sm" variant="secondary" disabled={viewing === gallery.length - 1} onPress={() => setViewing(v => Math.min(gallery.length - 1, (v ?? 0) + 1))} />
              </View>
            </>
          ) : null}
        </Pressable>
      </Modal>
    </View>
  );
}

function Hours({ section }: { section: TurfSection }) {
  const hours = useTurfStore(s => s.hours);
  const today = weekdayOf(new Date());
  return (
    <View style={{ gap: Spacing.md }}>
      <SectionTitle section={section} fallback="Opening hours" />
      <Card>
        {WEEKDAYS.filter(d => hours.week?.[d]).map(d => {
          const h = hours.week![d]!;
          const isToday = d === today;
          return (
            <View key={d} style={[styles.hoursRow, isToday && styles.hoursToday]}>
              <ThemedText type={isToday ? 'smallBold' : 'small'}>{DAY_LABEL[d]}{isToday ? ' (today)' : ''}</ThemedText>
              <ThemedText type={isToday ? 'smallBold' : 'small'} style={!h.open ? { color: Colors.expiredRed } : undefined}>
                {h.open ? `${formatTime(h.from)} - ${formatTime(h.to)}` : 'Closed'}
              </ThemedText>
            </View>
          );
        })}
        {hours.note ? <ThemedText type="caption" style={[styles.muted, { marginTop: Spacing.sm }]}>{hours.note}</ThemedText> : null}
      </Card>
    </View>
  );
}

function Faq({ section }: { section: TurfSection }) {
  const faqs = useTurfStore(s => s.faqs);
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <View style={{ gap: Spacing.md }}>
      <SectionTitle section={section} fallback="FAQs" />
      <Card padded={false}>
        {faqs.map((f, i) => {
          const isOpen = openId === f.id;
          return (
            <Pressable
              key={f.id}
              onPress={() => setOpenId(isOpen ? null : f.id)}
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              style={[styles.faq, i > 0 && styles.divider]}
            >
              <View style={styles.inline}>
                <ThemedText type="defaultSemiBold" style={{ flex: 1 }}>{f.question}</ThemedText>
                <MaterialCommunityIcons name={isOpen ? 'chevron-up' : 'chevron-down'} size={20} color={Colors.textMuted} />
              </View>
              {isOpen ? <ThemedText type="body" style={styles.muted}>{f.answer}</ThemedText> : null}
            </Pressable>
          );
        })}
      </Card>
    </View>
  );
}

function Contact({ section }: { section: TurfSection }) {
  const profile = useTurfStore(s => s.profile)!;
  const rows: { icon: IconName; text: string; onPress?: () => void }[] = [
    profile.address ? { icon: 'map-marker-outline', text: profile.address, onPress: profile.mapsUrl ? () => open(profile.mapsUrl!) : undefined } : null,
    profile.phone ? { icon: 'phone-outline', text: profile.phone, onPress: () => open(telUrl(profile.phone!)) } : null,
    profile.whatsapp ? { icon: 'whatsapp', text: `WhatsApp ${profile.whatsapp}`, onPress: () => open(whatsappUrl(profile.whatsapp!)) } : null,
    profile.email ? { icon: 'email-outline', text: profile.email, onPress: () => open(`mailto:${profile.email}`) } : null,
    profile.supportHours ? { icon: 'clock-outline', text: `Support ${profile.supportHours}` } : null,
  ].filter(Boolean) as { icon: IconName; text: string; onPress?: () => void }[];
  return (
    <View style={{ gap: Spacing.md }}>
      <SectionTitle section={section} fallback="Find us" />
      <Card padded={false}>
        {rows.map((r, i) => (
          <Pressable key={r.text} onPress={r.onPress} disabled={!r.onPress} style={[styles.contactLine, i > 0 && styles.divider]}>
            <MaterialCommunityIcons name={r.icon} size={20} color={Colors.accent} />
            <ThemedText type="body" style={{ flex: 1 }}>{r.text}</ThemedText>
            {r.onPress ? <MaterialCommunityIcons name="chevron-right" size={18} color={Colors.textMuted} /> : null}
          </Pressable>
        ))}
      </Card>
      {profile.rules?.length ? (
        <Card>
          <ThemedText type="label" style={[styles.muted, { marginBottom: Spacing.sm }]}>TURF RULES</ThemedText>
          {profile.rules.map(rule => (
            <View key={rule} style={[styles.inline, { alignItems: 'flex-start', marginBottom: 6 }]}>
              <MaterialCommunityIcons name="check" size={16} color={Colors.accent} style={{ marginTop: 3 }} />
              <ThemedText type="body" style={{ flex: 1 }}>{rule}</ThemedText>
            </View>
          ))}
        </Card>
      ) : null}
    </View>
  );
}

/** One renderer per section type; staff choose which appear and in what order. */
export function TurfSectionView({ section }: { section: TurfSection }) {
  switch (section.type) {
    case 'hero':
      return <Hero />;
    case 'banners':
      return <Banners />;
    case 'book':
      return <Book section={section} />;
    case 'coaching':
      return <Coaching section={section} />;
    case 'sports':
      return <Sports section={section} />;
    case 'offers':
      return <Offers section={section} />;
    case 'facilities':
      return <Facilities section={section} />;
    case 'gallery':
      return <Gallery section={section} />;
    case 'hours':
      return <Hours section={section} />;
    case 'faq':
      return <Faq section={section} />;
    case 'contact':
      return <Contact section={section} />;
    default:
      return null;
  }
}

const styles = themed(() => StyleSheet.create({
  muted: { color: Colors.textMuted },
  onImage: { color: Colors.onBrand },
  onImageSoft: { color: Colors.onBrandSoft },
  sectionHead: { gap: 2 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  divider: { borderTopWidth: 1, borderTopColor: Colors.border },
  hero: { height: 230, borderRadius: Layout.radius.xl, overflow: 'hidden', backgroundColor: '#15173D' },
  heroInner: { padding: Spacing.lg, justifyContent: 'space-between' },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  logo: { width: 52, height: 52, borderRadius: Layout.radius.md, backgroundColor: '#fff' },
  statusPill: { marginLeft: 'auto', paddingHorizontal: Spacing.md, paddingVertical: 5, borderRadius: Layout.radius.full },
  contactRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  banner: { height: 170, borderRadius: Layout.radius.lg, overflow: 'hidden', backgroundColor: '#15173D' },
  bannerInner: { padding: Spacing.lg, justifyContent: 'flex-end', gap: 4 },
  bannerCta: {
    flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', marginTop: Spacing.sm,
    backgroundColor: '#FFFFFF', paddingHorizontal: Spacing.md, paddingVertical: 6, borderRadius: Layout.radius.full,
  },
  bookCard: { borderRadius: Layout.radius.lg, padding: Spacing.lg, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, flexWrap: 'wrap' },
  bookActions: { alignItems: 'center', gap: Spacing.sm },
  bookLink: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 4 },
  bookCta: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFFFFF', paddingHorizontal: Spacing.lg, paddingVertical: 10, borderRadius: Layout.radius.full },
  sportPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: Spacing.sm },
  sportPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: Layout.radius.full, backgroundColor: 'rgba(255,255,255,0.14)' },
  programCard: { overflow: 'hidden' },
  programImage: { width: '100%', height: 140 },
  programBody: { padding: Spacing.lg, gap: 6 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  sportCard: { width: 210, overflow: 'hidden' },
  sportImage: { width: '100%', height: 110 },
  iconFill: { alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.accentSoft },
  offer: { flexDirection: 'row', gap: Spacing.md, alignItems: 'flex-start' },
  offerIcon: { width: 40, height: 40, borderRadius: Layout.radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.accentSoft },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  facility: {
    width: '31%', flexGrow: 1, minWidth: 96, alignItems: 'center', gap: 4, padding: Spacing.md,
    backgroundColor: Colors.surface, borderRadius: Layout.radius.md, borderWidth: 1, borderColor: Colors.border,
  },
  facilityIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.accentSoft },
  thumb: { width: 150, height: 110, borderRadius: Layout.radius.md, backgroundColor: Colors.skeleton },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center', gap: Spacing.md },
  viewerNav: { flexDirection: 'row', gap: Spacing.md },
  hoursRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7, paddingHorizontal: Spacing.sm, borderRadius: Layout.radius.sm },
  hoursToday: { backgroundColor: Colors.accentSoft },
  faq: { padding: Spacing.lg, gap: Spacing.sm },
  contactLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.lg },
}));
