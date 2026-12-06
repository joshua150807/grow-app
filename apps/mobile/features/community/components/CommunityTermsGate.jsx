import { ScrollView, Text, View } from 'react-native';

import AppButton from '../../../components/ui/AppButton';
import { COMMUNITY_GUIDELINES_INTRO } from '../data/communityGuidelines';
import { communityStyles } from '../styles/communityStyles';
import CommunityRulesList from './CommunityRulesList';
import ErrorBanner from './ErrorBanner';

export default function CommunityTermsGate({ onAccept, accepting = false, error = null }) {
  return (
    <ScrollView contentContainerStyle={communityStyles.content} showsVerticalScrollIndicator={false}>
      <View style={communityStyles.header}>
        <Text style={communityStyles.title}>COMMUNITY</Text>
        <Text style={communityStyles.subtitle}>Bevor du loslegst: {COMMUNITY_GUIDELINES_INTRO}</Text>
      </View>

      <CommunityRulesList />

      <ErrorBanner message={error} />

      <AppButton
        title={accepting ? 'Wird gespeichert …' : 'Regeln akzeptieren'}
        onPress={onAccept}
        disabled={accepting}
      />
    </ScrollView>
  );
}
