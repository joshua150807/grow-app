import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { SUPPORT_EMAIL, buildSupportMailto } from '../../../constants/support';
import CommunityRulesList from '../components/CommunityRulesList';
import CommunityTopBar from '../components/CommunityTopBar';
import { COMMUNITY_CONTENT_NOTE, COMMUNITY_GUIDELINES_INTRO } from '../data/communityGuidelines';
import { REPORT_THANKS } from '../utils/reportReasons';
import { communityStyles } from '../styles/communityStyles';

// Read-only copy of the rules users accept before using the community (App Store Guideline 1.2:
// terms for user-generated content must stay reachable at any time).
export default function CommunityGuidelinesScreen() {
  return (
    <SafeAreaView style={communityStyles.screen} edges={['top']}>
      <CommunityTopBar backLabel="Zurück" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={communityStyles.content} showsVerticalScrollIndicator={false}>
        <View style={communityStyles.header}>
          <Text style={communityStyles.title}>COMMUNITY-REGELN</Text>
          <Text style={communityStyles.subtitle}>{COMMUNITY_GUIDELINES_INTRO}</Text>
        </View>

        <CommunityRulesList />

        <View style={communityStyles.card}>
          <Text style={styles.text}>{COMMUNITY_CONTENT_NOTE}</Text>
        </View>

        <Text style={communityStyles.sectionTitle}>MELDEN & KONTAKT</Text>
        <View style={communityStyles.card}>
          <Text style={styles.text}>
            Melden kannst du Nachrichten (lange drücken), Profile, Gruppen, Beiträge, Kommentare und Stories (über das Drei-Punkte-Menü). {REPORT_THANKS}
          </Text>
          <Text style={styles.text}>Bei dringenden Fällen oder Fragen erreichst du uns per E-Mail:</Text>
          <Pressable
            onPress={() => {
              Linking.openURL(buildSupportMailto('Grow Community')).catch(() => {
                Alert.alert('Support', `Schreib uns an ${SUPPORT_EMAIL}`);
              });
            }}
            style={({ pressed }) => [styles.mailRow, pressed && communityStyles.pressed]}
            accessibilityRole="link"
          >
            <Ionicons name="mail-outline" size={s(16)} color={COLORS.softGold} />
            <Text style={styles.mailText}>{SUPPORT_EMAIL}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  text: {
    color: COLORS.textSecondary,
    fontSize: sf(14),
    lineHeight: sf(20),
    marginBottom: sv(8),
  },
  mailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: sv(6),
  },
  mailText: {
    color: COLORS.softGold,
    fontSize: sf(14),
    fontWeight: '700',
    marginLeft: s(8),
  },
});
